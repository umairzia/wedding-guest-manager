// Turning taps into changes: every edit becomes a small change that is
// queued for the sheet. Field edits carry the value this device saw before,
// so the script can spot when someone else changed the same field.

import * as store from './store.js';
import { enqueue } from './sync.js';
import { uid } from './util.js';

const DEFAULT_EVENTS = ['Mehndi', 'Barat', 'Walima'];

/** Changes only the fields that differ; `render: false` while typing. */
export function update(table, key, fields, opts) {
  const rec = table === 'weddings' ? store.wedding(key) : table === 'events' ? store.event(key)
    : table === 'guests' ? store.guest(key) : store.invitation(...String(key).split('|'));
  if (!rec) return null;
  const set = {}, before = {};
  for (const [f, v] of Object.entries(fields)) {
    if (String(rec[f] == null ? '' : rec[f]) === String(v == null ? '' : v)) continue;
    set[f] = v;
    before[f] = rec[f] == null ? '' : rec[f];
  }
  if (!Object.keys(set).length) return null;
  return enqueue({ op: 'update', table, key, set, before }, opts);
}

export function newWedding() {
  const id = uid('W');
  const ops = [{ op: 'create', table: 'weddings', rec: { id, bride: '', groom: '', date: '', cc: '92', img: '', bimg: '', gimg: '' } }];
  DEFAULT_EVENTS.forEach((name, i) => {
    ops.push({ op: 'create', table: 'events', rec: { id: uid('E'), weddingId: id, name, date: '', venue: '', order: i + 1 } });
  });
  enqueue(ops);
  return id;
}

export function addEvent(wid) {
  const order = Math.max(0, ...store.eventsOf(wid).map((e) => e.order || 0)) + 1;
  return enqueue({ op: 'create', table: 'events', rec: { id: uid('E'), weddingId: wid, name: '', date: '', venue: '', order } });
}

export const remove = (table, key) => enqueue({ op: 'delete', table, key });

/** Saves the guest form: the guest record plus one invitation per ticked event. */
export function saveGuest(wid, gid, rec, eventIds) {
  const ops = [];
  const want = new Set(eventIds);
  if (gid && store.guest(gid)) {
    const g = store.guest(gid);
    const set = {}, before = {};
    for (const f of ['name', 'members', 'phone', 'address', 'sendBy']) {
      if (String(g[f]) !== String(rec[f])) { set[f] = rec[f]; before[f] = g[f]; }
    }
    if (Object.keys(set).length) ops.push({ op: 'update', table: 'guests', key: gid, set, before });
    for (const e of store.eventsOf(wid)) {
      const has = !!store.invitation(gid, e.id);
      if (want.has(e.id) && !has) ops.push({ op: 'create', table: 'invitations', rec: { weddingId: wid, guestId: gid, eventId: e.id, rsvp: 'Invited' } });
      if (!want.has(e.id) && has) ops.push({ op: 'delete', table: 'invitations', key: gid + '|' + e.id });
    }
  } else {
    gid = uid('G');
    ops.push({ op: 'create', table: 'guests', rec: { id: gid, weddingId: wid, ...rec } });
    for (const eid of want) ops.push({ op: 'create', table: 'invitations', rec: { weddingId: wid, guestId: gid, eventId: eid, rsvp: 'Invited' } });
  }
  if (ops.length) enqueue(ops);
  return gid;
}

/** Tap an event chip: Invited <-> Confirmed. */
export function toggleRsvp(gid, eid) {
  const v = store.invitation(gid, eid);
  if (!v) return;
  const next = v.rsvp === 'Confirmed' ? 'Invited' : 'Confirmed';
  enqueue({ op: 'update', table: 'invitations', key: gid + '|' + eid, set: { rsvp: next }, before: { rsvp: v.rsvp } });
}

/**
 * New wedding copied from another: events (names and venues, dates cleared),
 * guest list (with their events, all back to Invited and not sent) and,
 * optionally, the invitation image.
 */
export function copyWedding(srcId, { events, guests, image }) {
  const s = store.wedding(srcId);
  if (!s) return null;
  const id = uid('W');
  const ops = [{ op: 'create', table: 'weddings', rec: { id, bride: '', groom: '', date: '', cc: s.cc, img: image ? s.img || '' : '', bimg: '', gimg: '' } }];
  const map = new Map();
  if (events) {
    store.eventsOf(srcId).forEach((e, i) => {
      const eid = uid('E');
      map.set(e.id, eid);
      ops.push({ op: 'create', table: 'events', rec: { id: eid, weddingId: id, name: e.name, date: '', venue: e.venue, order: i + 1 } });
    });
  }
  if (guests) {
    for (const g of store.guestsOf(srcId)) {
      const gid = uid('G');
      ops.push({ op: 'create', table: 'guests', rec: { id: gid, weddingId: id, name: g.name, members: g.members, phone: g.phone, address: g.address, sendBy: g.sendBy } });
      for (const e of store.eventsOf(srcId)) {
        if (store.invitation(g.id, e.id) && map.has(e.id)) {
          ops.push({ op: 'create', table: 'invitations', rec: { weddingId: id, guestId: gid, eventId: map.get(e.id), rsvp: 'Invited' } });
        }
      }
    }
  }
  enqueue(ops);
  return id;
}

/** New image: kept on the device now, uploaded to Drive with the next sync. */
export function setImage(wid, field, localId, b64) {
  const w = store.wedding(wid);
  return enqueue({ op: 'update', table: 'weddings', key: wid, set: { [field]: localId }, before: { [field]: w[field] || '' }, uploads: { [localId]: b64 } });
}

/* Typing in a box: the change is queued shortly after the last key press,
   without redrawing the screen. flushTyping() saves anything still pending. */
const typing = new Map();

export function typed(table, key, field, value) {
  const id = table + '|' + key + '|' + field;
  clearTimeout(typing.has(id) ? typing.get(id).t : 0);
  const run = () => { typing.delete(id); update(table, key, { [field]: value }, { render: false }); };
  typing.set(id, { t: setTimeout(run, 600), run });
}

export function flushTyping() {
  for (const { t, run } of [...typing.values()]) { clearTimeout(t); run(); }
}
