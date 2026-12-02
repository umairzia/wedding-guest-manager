// Keeps this device and the Google Sheet in step.
//
// Every change is applied on screen at once and queued on the device. A sync
// sends the queue and receives the whole sheet back; the device copy is
// replaced by the sheet's data and any changes still waiting are applied on
// top. The script only overwrites a field if the sheet still holds the value
// this device saw before the edit; otherwise it reports a conflict and the
// person decides.

import * as db from './db.js';
import * as api from './api.js';
import * as store from './store.js';
import * as images from './images.js';
import { uid } from './util.js';

const MAX_OPS = 1500;
const MAX_UPLOAD_CHARS = 6000000;

let queue = [];
let inflight = null;
let running = false;
let again = false;
let wantFull = false;
let timer = null;
let backoff = 0;
let digest = '';
let logCount = 0;
let hasSnapshot = false;
let conflicts = [];
let notices = [];
let loud = false;      // someone asked to see this sync (Sync now, or changes to send)
let waiters = [];      // callers of syncNow() waiting for the current round to finish

// `shown` is true while a sync the person should see is running. Routine checks
// for changes made elsewhere (every minute, on returning to the app) run quietly.
export const state = { lastSync: null, error: null, syncing: false, shown: false, loaded: false };

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = (kind) => listeners.forEach((fn) => fn(kind));

export const pendingCount = () => queue.length;
export const getConflicts = () => conflicts;
export const getNotices = () => notices;
export const hasData = () => hasSnapshot;

export async function init() {
  const [snap, log, q, cf, nt, meta] = await Promise.all([
    db.kvGet('snapshot'), db.kvGet('log'), db.outboxAll(), db.kvGet('conflicts'), db.kvGet('notices'), db.kvGet('meta')
  ]);
  queue = (q || []).sort((a, b) => a.seq - b.seq);
  await replayJournal();
  conflicts = cf || [];
  notices = nt || [];
  hasSnapshot = !!snap;
  digest = (meta && meta.digest) || '';
  logCount = (meta && meta.logCount) || 0;
  state.lastSync = (meta && meta.lastSync) || null;
  store.setBase(store.fromArrays(snap || {}), log || []);
  store.rebuild(queue);
  state.loaded = true;
}

/**
 * Queue changes. `render: false` is used while typing so the screen is not
 * redrawn under the person's fingers.
 */
export async function enqueue(ops, { render = true } = {}) {
  if (!Array.isArray(ops)) ops = [ops];
  const device = (api.getConn() && api.getConn().device) || '';
  const fresh = [];
  const merged = new Set();
  for (const op of ops) {
    op.id = op.id || uid('op');
    op.at = op.at || new Date().toISOString();
    if (op.op === 'sent') op.device = device;
    const last = queue[queue.length - 1];
    if (canMerge(last, op)) {
      for (const f of Object.keys(op.set)) {
        if (!(f in last.set) && op.before && f in op.before) last.before[f] = op.before[f];
        last.set[f] = op.set[f];
      }
      merged.add(last);
    } else {
      fresh.push(op);
      queue.push(op); // in the queue at once so a sync finishing now keeps it on screen
    }
    store.applyLocal(op);
  }
  emit(render ? 'data' : 'status');
  const saving = [...merged, ...fresh];
  journal(saving);
  for (const m of merged) await db.outboxPut(m);
  if (fresh.length) await db.outboxAdd(fresh);
  unjournal(saving);
  emit('status');
  schedule(1500);
}

/*
 * Write-ahead journal: each change is also written synchronously to
 * localStorage until IndexedDB confirms it, so a change made just before the
 * app is closed is not lost. Replayed by init() if needed.
 */
const JOURNAL = 'wgm-journal';

function readJournal() {
  try { return JSON.parse(localStorage.getItem(JOURNAL) || '{}'); } catch (e) { return {}; }
}

function journal(ops) {
  try {
    const j = readJournal();
    for (const op of ops) if (!op.uploads) { const c = { ...op }; delete c.seq; j[op.id] = c; }
    localStorage.setItem(JOURNAL, JSON.stringify(j));
  } catch (e) { /* storage full or private mode: IndexedDB still saves it */ }
}

function unjournal(ops) {
  try {
    const j = readJournal();
    for (const op of ops) delete j[op.id];
    if (Object.keys(j).length) localStorage.setItem(JOURNAL, JSON.stringify(j));
    else localStorage.removeItem(JOURNAL);
  } catch (e) { /* ignore */ }
}

async function replayJournal() {
  const j = readJournal();
  const ids = Object.keys(j);
  if (!ids.length) return;
  const byId = new Map(queue.map((o) => [o.id, o]));
  const missing = [];
  for (const id of ids) {
    const op = j[id];
    const have = byId.get(id);
    if (have) { Object.assign(have, op, { seq: have.seq }); await db.outboxPut(have); }
    else missing.push(op);
  }
  missing.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (missing.length) { await db.outboxAdd(missing); queue.push(...missing); }
  localStorage.removeItem(JOURNAL);
}

function canMerge(last, op) {
  return !!last && op.op === 'update' && last.op === 'update' && last.table === op.table && last.key === op.key &&
    !(inflight && inflight.has(last.id)) && !op.uploads && !last.uploads && last.seq !== undefined;
}

export function schedule(ms, quiet = false) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow({ quiet }), ms);
}

const retryable = (e) => !['bad_passcode', 'locked', 'no_passcode', 'not_connected', 'old_script', 'setup_needed', 'not_json'].includes(e.code);

/**
 * Sends waiting changes and fetches the sheet. `quiet: true` is for routine
 * checks: the status keeps saying "Synced" unless there is something to send.
 * If a sync is already running, this waits for it (and one more round) to finish.
 */
export async function syncNow(opts = {}) {
  if (!api.getConn()) return false;
  if (opts.full) wantFull = true;
  if (!opts.quiet) loud = true;
  if (running) {
    again = true;
    if (loud && !state.shown) { state.shown = true; emit('status'); }
    return new Promise((resolve) => waiters.push(resolve));
  }
  clearTimeout(timer);
  if (!navigator.onLine) { state.error = null; loud = false; emit('status'); finish(false); return false; }
  running = true;
  state.syncing = true;
  state.shown = loud || !hasSnapshot || queue.length > 0 || !!state.error;
  loud = false;
  emit('status');
  const batch = takeBatch();
  inflight = new Set(batch.map((o) => o.id));
  const full = wantFull || !hasSnapshot;
  wantFull = false;
  let ok = false;
  try {
    const res = await api.call('sync', {
      ops: batch.map((o) => { const c = { ...o }; delete c.seq; return c; }),
      digest: full ? '' : digest,
      logCount: full ? 0 : logCount
    }, { timeout: 120000 });
    await handle(res, batch);
    state.lastSync = new Date().toISOString();
    state.error = null;
    backoff = 0;
    ok = true;
    await db.kvSet('meta', { digest, logCount, lastSync: state.lastSync });
  } catch (e) {
    state.error = e.code === 'offline' ? null : e;
    if (!(e instanceof api.ApiError)) console.error(e);
    if (retryable(e) && e.code !== 'offline') {
      backoff = Math.min(backoff ? backoff * 2 : 5000, 120000);
      schedule(backoff, true);
    }
  }
  running = false;
  inflight = null;
  const sentIds = new Set(batch.map((o) => o.id));
  const more = ok && queue.some((o) => !sentIds.has(o.id));
  const followUp = again || more;
  if (followUp) schedule(ok ? 200 : 1000, !loud);
  again = false;
  state.syncing = followUp;            // keep showing "Syncing…" across the follow-up round
  if (!followUp) state.shown = false;
  emit('status');
  if (!followUp) finish(ok);
  return ok;
}

function finish(ok) {
  const w = waiters;
  waiters = [];
  w.forEach((resolve) => resolve(ok));
}

function takeBatch() {
  const out = [];
  let size = 0;
  for (const op of queue) {
    if (op.seq === undefined) break; // not stored on the device yet
    const up = op.uploads ? Object.values(op.uploads).reduce((s, x) => s + x.length, 0) : 0;
    if (out.length && (out.length >= MAX_OPS || size + up > MAX_UPLOAD_CHARS)) break;
    out.push(op);
    size += up;
  }
  return out;
}

async function handle(res, batch) {
  const done = new Set();
  const maps = {};
  const byId = new Map(batch.map((o) => [o.id, o]));
  for (const r of res.results || []) {
    done.add(r.id);
    if (r.map) Object.assign(maps, r.map);
    const op = byId.get(r.id);
    if (r.status === 'conflict') addConflicts(op, r.conflicts || []);
    else if (r.status === 'gone') addNotice(describe(op) + ' was not saved: it was deleted on another device or in the sheet.');
    else if (r.status === 'error') addNotice(describe(op) + ' was not saved: ' + (r.message || 'the sheet returned an error') + '.');
  }
  for (const [localId, fileId] of Object.entries(maps)) await images.alias(localId, fileId);
  const finished = batch.filter((o) => done.has(o.id));
  queue = queue.filter((o) => !done.has(o.id));
  await db.outboxDelete(finished.map((o) => o.seq).filter((q) => q !== undefined));
  if (Object.keys(maps).length) {
    for (const o of queue) if (replaceLocal(o, maps)) await db.outboxPut(o);
    conflicts.forEach((c) => { if (maps[c.mine]) c.mine = maps[c.mine]; });
  }
  if (res.data) {
    digest = res.digest;
    hasSnapshot = true;
    await db.kvSet('snapshot', res.data);
  }
  let log = store.baseLogRows();
  if (res.log) {
    if (res.log.from === 0) log = res.log.rows;
    else if (res.log.from === logCount) log = log.concat(res.log.rows);
    else wantFull = true;
    logCount = res.log.from === 0 || res.log.from === logCount ? res.log.total : logCount;
    await db.kvSet('log', log);
  }
  store.setBase(res.data ? store.fromArrays(res.data) : store.getBase(), log);
  store.rebuild(queue);
  await db.kvSet('conflicts', conflicts);
  await db.kvSet('notices', notices);
  emit(res.data || (res.log && res.log.rows.length) || finished.length ? 'data' : 'status');
}

function replaceLocal(op, maps) {
  let changed = false;
  const fix = (obj) => {
    if (!obj) return;
    for (const k of Object.keys(obj)) if (maps[obj[k]]) { obj[k] = maps[obj[k]]; changed = true; }
  };
  fix(op.rec); fix(op.set); fix(op.before);
  return changed;
}

/* ---------------- conflicts and notices ---------------- */

function addConflicts(op, list) {
  for (const c of list) {
    const id = op.table + '|' + op.key + '|' + c.field;
    conflicts = conflicts.filter((x) => x.id !== id);
    conflicts.push({ id, table: op.table, key: op.key, field: c.field, theirs: c.theirs, mine: c.mine, at: new Date().toISOString() });
  }
}

function addNotice(text) {
  notices.push({ id: uid('n'), text, at: new Date().toISOString() });
  if (notices.length > 20) notices = notices.slice(-20);
}

export async function dismissNotice(id) {
  notices = notices.filter((n) => n.id !== id);
  await db.kvSet('notices', notices);
  emit('data');
}

/** "Use mine" re-sends the change against the sheet's current value; "Keep sheet" drops it. */
export async function resolveConflict(id, useMine) {
  const c = conflicts.find((x) => x.id === id);
  conflicts = conflicts.filter((x) => x.id !== id);
  await db.kvSet('conflicts', conflicts);
  if (c && useMine) {
    await enqueue({ op: 'update', table: c.table, key: c.key, set: { [c.field]: c.mine }, before: { [c.field]: c.theirs } });
  } else {
    emit('data');
  }
}

function describe(op) {
  if (!op) return 'A change';
  if (op.op === 'sent') return 'Marking ' + (op.guestName || 'a guest') + ' as ' + (op.action === 'Unmarked' ? 'not sent' : 'sent');
  const names = { weddings: 'wedding', events: 'event', guests: 'guest', invitations: 'invitation' };
  const what = names[op.table] || 'record';
  if (op.op === 'create') return 'A new ' + what;
  if (op.op === 'delete') return 'Deleting a ' + what;
  const rec = op.table === 'guests' ? store.guest(op.key) : op.table === 'events' ? store.event(op.key) : null;
  return 'A change to ' + (rec && rec.name ? rec.name : 'a ' + what);
}

/* ---------------- status pill ---------------- */

export function status() {
  const n = queue.length;
  const waiting = n === 1 ? '1 change waiting' : n + ' changes waiting';
  if (!navigator.onLine) return { kind: 'offline', text: n ? 'Offline · ' + waiting : 'Offline' };
  if (state.syncing && state.shown) return { kind: 'syncing', text: 'Syncing…' };
  if (state.error) return { kind: 'error', text: 'Sync problem – tap for details' };
  if (n) return { kind: 'waiting', text: waiting };
  if (!state.lastSync) return { kind: 'waiting', text: 'Not synced yet' };
  return { kind: 'ok', text: 'Synced' };
}

export async function forget() {
  try { localStorage.removeItem(JOURNAL); } catch (e) { /* ignore */ }
  queue = [];
  conflicts = [];
  notices = [];
  digest = '';
  logCount = 0;
  hasSnapshot = false;
  state.lastSync = null;
  state.error = null;
  store.setBase(store.fromArrays({}), []);
  store.rebuild([]);
}

