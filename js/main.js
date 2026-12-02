// Start-up, header, tabs and redrawing. Screens live in js/views/.

import * as A from './actions.js';
import * as api from './api.js';
import * as conn from './conn.js';
import * as images from './images.js';
import * as send from './send.js';
import * as store from './store.js';
import * as sync from './sync.js';
import { TABS, remember, ui } from './state.js';
import { isTyping, modal, modalIsOpen, on, toast } from './ui.js';
import { $, $$, esc, fd, fdt, title } from './util.js';
import { connect } from './views/connect.js';
import { dashboard } from './views/dashboard.js';
import { guests } from './views/guests.js';
import { invitations } from './views/invitations.js';
import { inviteList } from './views/invitelist.js';
import { confirmed } from './views/confirmed.js';
import { sentRecords } from './views/sentrecords.js';
import { settings } from './views/settings.js';

const VIEWS = { dash: dashboard, guests, invite: invitations, list: inviteList, confirmed, sent: sentRecords, settings };

/* ---------------- theme ---------------- */

function applyTheme() {
  const t = localStorage.getItem('wgm-theme') || 'auto';
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}
applyTheme();
window.addEventListener('wgm:theme', applyTheme);

/* ---------------- rendering ---------------- */

let lastKey = '';
let deferred = false;

function viewKey() { return ui.tab + '|' + ui.cur + '|' + (ui.edit || ''); }

/** Keeps half-typed form values and the focused box across a redraw. */
function capture() {
  const keep = {};
  for (const el of $$('#v [data-keep]')) if (el.id) keep[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  const a = document.activeElement;
  const focus = a && a.id && a.closest('#v') ? { id: a.id, s: a.selectionStart, e: a.selectionEnd } : null;
  return { keep, focus };
}

function restore({ keep, focus }) {
  for (const [id, v] of Object.entries(keep)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = v; else el.value = v;
  }
  if (focus) {
    const el = document.getElementById(focus.id);
    if (el) {
      el.focus({ preventScroll: true });
      try { if (focus.s != null) el.setSelectionRange(focus.s, focus.e); } catch (e) { /* not a text box */ }
    }
  }
}

function renderHeader(ws) {
  const sel = $('#ws');
  const w = ui.cur && store.wedding(ui.cur);
  sel.hidden = !ws.length;
  sel.innerHTML = ws.map((x) => `<option value="${x.id}" ${x.id === ui.cur ? 'selected' : ''}>${esc(title(x))}</option>`).join('');
  $('#sub').textContent = w ? title(w) + ' · ' + fd(w.date) : 'Shaadi guest list, invitations and confirmations';
  const connected = !!conn.get();
  for (const id of ['#nw', '#sv', '#ex']) $(id).hidden = !connected;
  renderStatus();
}

function renderStatus() {
  const st = $('#st');
  if (!conn.get()) { st.hidden = true; return; }
  const s = sync.status();
  st.hidden = false;
  st.className = 'pill ' + s.kind;
  st.textContent = s.text;
  const last = $('#devLast'), wait = $('#devWait');
  if (last) last.textContent = sync.state.lastSync ? fdt(sync.state.lastSync) : 'not yet';
  if (wait) wait.textContent = sync.pendingCount();
}

function banners() {
  const cf = sync.getConflicts(), nt = sync.getNotices();
  let html = '';
  if (cf.length) {
    html += `<div class="card warnc"><h3>Needs your decision (${cf.length})</h3><p class="mu">The same detail was changed on another device or in the sheet before this device synced. Choose which value to keep.</p>
    ${cf.map((c) => `<div class="row"><div><b>${esc(conflictLabel(c))}</b><div>In the sheet: <b>${esc(conflictValue(c, c.theirs))}</b></div><div>On this device: <b>${esc(conflictValue(c, c.mine))}</b></div></div>
    <div class="rbtns"><button data-act="cfKeep" data-id="${esc(c.id)}">Keep sheet</button> <button class="p" data-act="cfMine" data-id="${esc(c.id)}">Use mine</button></div></div>`).join('')}</div>`;
  }
  if (nt.length) {
    html += `<div class="card notec">${nt.map((n) => `<div class="row"><span>${esc(n.text)} <span class="mu small">${fdt(n.at)}</span></span><button data-act="ntOk" data-id="${n.id}">OK</button></div>`).join('')}</div>`;
  }
  return html;
}

const FIELD_NAMES = {
  bride: 'Bride', groom: 'Groom', date: 'Date', cc: 'WhatsApp country code', img: 'Invitation image', bimg: 'Bride photo',
  gimg: 'Groom photo', name: 'Name', venue: 'Venue', order: 'Order', members: 'Members', phone: 'Phone', address: 'Address',
  sendBy: 'Send by', rsvp: 'RSVP'
};

function conflictLabel(c) {
  const f = FIELD_NAMES[c.field] || c.field;
  if (c.table === 'weddings') { const w = store.wedding(c.key); return (w ? title(w) : 'Wedding') + ': ' + f; }
  if (c.table === 'events') { const e = store.event(c.key); return 'Event ' + (e ? e.name : '') + ': ' + f; }
  if (c.table === 'guests') { const g = store.guest(c.key); return (g ? g.name : 'Guest') + ': ' + f; }
  const [gid, eid] = c.key.split('|');
  const g = store.guest(gid), e = store.event(eid);
  return (g ? g.name : 'Guest') + ', ' + (e ? e.name : 'event') + ': RSVP';
}

function conflictValue(c, v) {
  if (v === '' || v == null) return '(empty)';
  if (c.field === 'date') return fd(v);
  if (c.field === 'sendBy') return v === 'print' ? 'Printed card' : 'WhatsApp';
  if (['img', 'bimg', 'gimg'].includes(c.field)) return 'a different image';
  return String(v);
}

function welcome() {
  return `<div class="card" style="text-align:center"><h2>Welcome</h2><p>There are no weddings in your sheet yet.</p>
  <p><button class="p" data-act="newWed">New wedding</button></p><p class="mu">Or bring in your records from the old app below.</p></div>` + settings(null);
}

function loading() {
  const offline = !navigator.onLine;
  const err = sync.state.error;
  return `<div class="card" style="text-align:center"><h2>${offline ? 'You are offline' : err ? 'Could not load your sheet' : 'Loading your sheet…'}</h2>
  <p>${offline ? 'Connect to the internet to load your records for the first time. After that the app also works offline.' : err ? esc(err.message) : 'This takes a few seconds the first time.'}</p>
  ${err || offline ? '<button class="p" data-act="syncNow">Try again</button> <button data-act="disconnect">Change connection</button>' : ''}</div>`;
}

let exitScreen = null;

export function render() {
  A.flushTyping(); // anything half-typed is saved first, so the redraw shows it
  const v = $('#v'), nav = $('#nav');
  if (!conn.get()) {
    renderHeader([]);
    nav.hidden = true;
    const kept = lastKey === 'connect' ? capture() : null; // keep what was typed if connecting failed
    v.innerHTML = connect();
    if (kept) restore(kept);
    lastKey = 'connect';
    return;
  }
  const ws = store.weddings();
  if (ws.length && (!ui.cur || !store.wedding(ui.cur))) ui.cur = ws[0].id;
  if (!ws.length) ui.cur = null;
  if (ui.evSel && !store.event(ui.evSel)) ui.evSel = '';
  remember();
  renderHeader(ws);
  if (exitScreen) {
    nav.hidden = true;
    v.innerHTML = exitScreen;
    return;
  }
  const key = viewKey();
  const kept = key === lastKey && !ui.resetForm ? capture() : null;
  ui.resetForm = false;
  if (!sync.hasData()) {
    nav.hidden = true;
    v.innerHTML = loading();
  } else if (!ws.length) {
    nav.hidden = true;
    v.innerHTML = banners() + welcome();
  } else {
    nav.hidden = false;
    nav.innerHTML = TABS.map(([id, label]) => `<button class="${ui.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}" ${ui.tab === id ? 'aria-current="page"' : ''}>${label}</button>`).join('');
    v.innerHTML = banners() + VIEWS[ui.tab](store.ctx(ui.cur));
  }
  if (kept) restore(kept);
  lastKey = key;
}

let raf = 0;
let foreground = false;

/**
 * Redraw on the next frame. Redraws caused by a background sync wait while
 * the person is typing or a dialog is open. The check runs just before
 * drawing, once focus has settled on the next box.
 */
function requestRender(background = false) {
  if (!background) foreground = true;
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    const force = foreground;
    foreground = false;
    if (!force && (isTyping() || modalIsOpen())) { deferRender(); return; }
    render();
  });
}

function deferRender() {
  if (deferred) return;
  deferred = true;
  const again = () => { deferred = false; requestRender(true); };
  if (modalIsOpen()) setTimeout(again, 800);
  else document.addEventListener('focusout', () => setTimeout(again, 50), { once: true });
}

window.addEventListener('wgm:render', () => requestRender(false));
window.addEventListener('wgm:connected', () => { ui.tab = ui.tab || 'dash'; requestRender(false); refreshSheetInfo(); });

/* ---------------- header and tab actions ---------------- */

on('tab', (el) => { A.flushTyping(); ui.tab = el.dataset.tab; ui.edit = null; exitScreen = null; render(); window.scrollTo(0, 0); });
on('newWed', () => newWedding());
on('cfKeep', (el) => sync.resolveConflict(el.dataset.id, false));
on('cfMine', (el) => sync.resolveConflict(el.dataset.id, true));
on('ntOk', (el) => sync.dismissNotice(el.dataset.id));
on('reopen', () => { exitScreen = null; render(); });

function newWedding() {
  A.flushTyping();
  ui.cur = A.newWedding();
  ui.tab = 'settings';
  ui.edit = null;
  exitScreen = null;
  render();
  window.scrollTo(0, 0);
}

$('#nw').addEventListener('click', newWedding);
$('#ws').addEventListener('change', (e) => { A.flushTyping(); ui.cur = e.target.value; ui.edit = null; ui.evSel = ''; render(); });
$('#sv').addEventListener('click', () => syncButton());
$('#ex').addEventListener('click', () => exit());
$('#st').addEventListener('click', () => statusDetails());

async function syncButton() {
  A.flushTyping();
  if (!navigator.onLine) { toast('Offline: changes are kept on this device and sync when you are back online.'); return; }
  const ok = await sync.syncNow({ full: true });
  toast(ok ? (sync.pendingCount() ? 'Synced; more changes still sending' : 'Synced ' + fdt(new Date().toISOString()).slice(-5)) : (sync.state.error ? sync.state.error.message : 'Could not sync'));
}

async function exit() {
  A.flushTyping();
  if (navigator.onLine) await sync.syncNow();
  const n = sync.pendingCount();
  exitScreen = n
    ? `<div class="card" style="text-align:center"><h2>${n === 1 ? '1 change' : n + ' changes'} waiting</h2><p>${n === 1 ? 'It is' : 'They are'} saved on this device and will sync to your Google Sheet next time the app is open with internet.</p><button class="p" data-act="reopen">Open again</button></div>`
    : '<div class="card" style="text-align:center"><h2>All changes synced</h2><p>Everything is saved in your Google Sheet. You can now close this page or switch to another app.</p><button class="p" data-act="reopen">Open again</button></div>';
  render();
  try { window.close(); } catch (e) { /* most browsers keep the page open */ }
}

function statusDetails() {
  const s = sync.status();
  const err = sync.state.error;
  modal({
    title: 'Sync status',
    body: `<p><b>${esc(s.text)}</b></p><p>Last synced: ${sync.state.lastSync ? fdt(sync.state.lastSync) : 'not yet'}<br>Changes waiting on this device: ${sync.pendingCount()}<br>Internet: ${navigator.onLine ? 'connected' : 'offline'}</p>${err ? `<p class="err">${esc(err.message)}</p>` : ''}<p class="mu small">Changes are saved on this device straight away and sent to the Google Sheet in the background.</p>`,
    buttons: [{ label: 'Sync now', primary: true, fn: () => syncButton() }, { label: 'Close' }]
  });
}

addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); syncButton(); }
});

/* ---------------- sync triggers ---------------- */

sync.onChange((kind) => {
  renderStatus();
  if (kind === 'data') requestRender(true);
});
images.setOnLoad(() => requestRender(true));

addEventListener('online', () => { renderStatus(); sync.syncNow({ quiet: true }); });
addEventListener('offline', () => renderStatus());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { A.flushTyping(); return; }
  sync.syncNow({ quiet: true });
});
addEventListener('pagehide', () => A.flushTyping());
setInterval(() => { if (!document.hidden) sync.syncNow({ quiet: true }); }, 60000);

async function refreshSheetInfo() {
  try {
    ui.sheetInfo = await api.call('ping');
    if (ui.tab === 'settings') requestRender(true);
  } catch (e) { /* shown by the status pill */ }
}

/* ---------------- start ---------------- */

async function start() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  await conn.load();
  await sync.init();
  render();
  if (conn.get()) {
    send.resumePending();
    sync.syncNow({ full: true, quiet: true });
    refreshSheetInfo();
  }
}

start().catch((e) => {
  console.error(e);
  $('#v').innerHTML = `<div class="card"><h2>Something went wrong while starting</h2><p>${esc(e.message)}</p><p class="mu">If this is Safari in private browsing, use a normal window: the app needs to store your records on this device.</p></div>`;
});
