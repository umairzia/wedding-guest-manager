// The data the screens show: the last copy of the sheet ("base") with any
// changes still waiting to sync applied on top ("view"). All counts used by
// the dashboard, lists and filters are worked out here so every screen agrees.

export const TABLES = ['weddings', 'events', 'guests', 'invitations'];

export const keyOf = (table, r) => (table === 'invitations' ? r.guestId + '|' + r.eventId : r.id);

const empty = () => ({ weddings: new Map(), events: new Map(), guests: new Map(), invitations: new Map() });

let base = empty();
let baseLog = [];
let view = empty();
let viewLog = [];
let rev = 0;
let index = null;

export function fromArrays(data) {
  const d = empty();
  for (const t of TABLES) for (const r of (data && data[t]) || []) d[t].set(keyOf(t, r), r);
  return d;
}

function clone(d) {
  const c = empty();
  for (const t of TABLES) for (const [k, r] of d[t]) c[t].set(k, { ...r });
  return c;
}

export function setBase(data, log) {
  base = data;
  baseLog = log || [];
}

export const baseLogRows = () => baseLog;
export const getBase = () => base;

/** Rebuilds the view from the sheet copy plus the waiting changes. */
export function rebuild(pending) {
  view = clone(base);
  viewLog = baseLog.slice();
  for (const op of pending) applyOp(view, viewLog, op);
  rev++;
  index = null;
}

export function applyLocal(op) {
  applyOp(view, viewLog, op);
  rev++;
  index = null;
}

export const revision = () => rev;

const INV_DEFAULTS = { rsvp: 'Invited', sent: false, lastSent: '', channel: '' };

export function applyOp(d, log, op) {
  switch (op.op) {
    case 'create': {
      const k = keyOf(op.table, op.rec);
      const cur = d[op.table].get(k);
      if (cur) Object.assign(cur, op.rec);
      else d[op.table].set(k, op.table === 'invitations' ? { ...INV_DEFAULTS, ...op.rec } : { ...op.rec });
      break;
    }
    case 'update': {
      const r = d[op.table].get(op.key);
      if (r) Object.assign(r, op.set);
      break;
    }
    case 'delete':
      removeCascade(d, op.table, op.key);
      break;
    case 'sent': {
      for (const eid of op.eventIds) {
        const r = d.invitations.get(op.guestId + '|' + eid);
        if (!r) continue;
        if (op.action === 'Unmarked') Object.assign(r, { sent: false, lastSent: '', channel: '' });
        else Object.assign(r, { sent: true, lastSent: op.at, channel: op.channel });
      }
      log.push(logRowOf(op));
      break;
    }
  }
}

export function logRowOf(op) {
  return {
    ts: op.at, weddingName: op.weddingName, guestId: op.guestId, guestName: op.guestName, phone: op.phone,
    members: op.members, events: (op.eventNames || []).join(', '), channel: op.channel, message: op.message || '',
    device: op.device || '', action: op.action, weddingId: op.weddingId, eventIds: (op.eventIds || []).join(','),
    logId: op.id, pending: true
  };
}

function removeCascade(d, table, key) {
  if (table === 'weddings') {
    for (const [k, e] of d.events) if (e.weddingId === key) d.events.delete(k);
    for (const [k, g] of d.guests) if (g.weddingId === key) d.guests.delete(k);
    for (const [k, v] of d.invitations) if (v.weddingId === key) d.invitations.delete(k);
  } else if (table === 'guests') {
    for (const [k, v] of d.invitations) if (v.guestId === key) d.invitations.delete(k);
  } else if (table === 'events') {
    for (const [k, v] of d.invitations) if (v.eventId === key) d.invitations.delete(k);
  }
  d[table].delete(key);
}

/* ---------------- queries ---------------- */

function idx() {
  if (index) return index;
  const eventsByW = new Map(), guestsByW = new Map(), invByG = new Map();
  for (const e of view.events.values()) {
    if (!eventsByW.has(e.weddingId)) eventsByW.set(e.weddingId, []);
    eventsByW.get(e.weddingId).push(e);
  }
  for (const list of eventsByW.values()) list.sort((a, b) => (a.order || 0) - (b.order || 0));
  for (const g of view.guests.values()) {
    if (!guestsByW.has(g.weddingId)) guestsByW.set(g.weddingId, []);
    guestsByW.get(g.weddingId).push(g);
  }
  for (const v of view.invitations.values()) {
    if (!invByG.has(v.guestId)) invByG.set(v.guestId, new Map());
    invByG.get(v.guestId).set(v.eventId, v);
  }
  index = { eventsByW, guestsByW, invByG };
  return index;
}

export const weddings = () => [...view.weddings.values()];
export const wedding = (id) => view.weddings.get(id);
export const guest = (id) => view.guests.get(id);
export const event = (id) => view.events.get(id);
export const invitation = (gid, eid) => view.invitations.get(gid + '|' + eid);
export const eventsOf = (wid) => idx().eventsByW.get(wid) || [];
export const guestsOf = (wid) => idx().guestsByW.get(wid) || [];
export const allGuests = () => [...view.guests.values()];
export const log = () => viewLog;

export function exportAll() {
  const out = {};
  for (const t of TABLES) out[t] = [...view[t].values()];
  out.sentLog = viewLog.map((r) => { const o = { ...r }; delete o.pending; return o; });
  return out;
}

/**
 * Everything a screen needs about one wedding. `scope` is the event filter
 * ('' = all events). Sent status rules:
 *  - an invitation is one guest at one event, with its own Sent flag
 *  - a guest is "sent" when every invited event in scope is sent,
 *    "partly" when some are, "none" when none are
 */
export function ctx(wid) {
  const I = idx();
  const w = view.weddings.get(wid);
  const events = I.eventsByW.get(wid) || [];
  const guests = I.guestsByW.get(wid) || [];
  const inv = (gid, eid) => {
    const m = I.invByG.get(gid);
    return m ? m.get(eid) : undefined;
  };
  const invited = (g, scope = '') => events.filter((e) => inv(g.id, e.id) && (!scope || e.id === scope));
  const confirmed = (g, e) => {
    const v = inv(g.id, e.id);
    return !!v && v.rsvp === 'Confirmed';
  };
  const confirmedEvents = (g) => events.filter((e) => confirmed(g, e));
  const sentState = (g, scope = '') => {
    const evs = invited(g, scope);
    const sent = evs.filter((e) => inv(g.id, e.id).sent);
    const unsent = evs.filter((e) => !inv(g.id, e.id).sent);
    const status = !evs.length ? 'n/a' : !unsent.length ? 'sent' : sent.length ? 'partly' : 'none';
    return { status, sent, unsent, events: evs };
  };
  const invitedAny = () => guests.filter((g) => invited(g).length);
  const confirmedAny = () => guests.filter((g) => events.some((e) => confirmed(g, e)));
  return { w, wid, events, guests, inv, invited, confirmed, confirmedEvents, sentState, invitedAny, confirmedAny };
}
