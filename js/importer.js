// Import from the old app's backup (file or pasted text), or from this app's
// own "Download a copy" file. Nothing is written until the person confirms
// the dry run.
//
// Old format: {weds:[{id,bride,groom,date,cc,img,bimg,gimg,events:[{id,name,date,loc}],
//   guests:[{id,name,n,phone,addr,mode:"wa"|"print",ev:{eventId:1|2},sent}]}],cur}
// In ev, 1 = invited and 2 = confirmed. img/bimg/gimg are JPEG data URLs.

import { title, uid } from './util.js';

export const IMPORTED_ACTION = 'Imported (date unknown)';

const validYmd = (d) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return '';
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, day));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === day ? d : '';
};

/** Reads pasted text or a file's text. Throws a friendly error if it isn't a backup. */
export function parseBackup(text) {
  let o;
  try {
    o = JSON.parse(String(text || '').trim());
  } catch (e) {
    throw new Error('That is not a valid backup. Use the backup file or the copied backup text from the old app.');
  }
  if (o && o.d && Array.isArray(o.d.weds)) o = o.d; // a saved {t, d} backup
  if (o && Array.isArray(o.weds)) return { format: 'old', ...fromOld(o) };
  if (o && o.format === 'wgm-sheets-1' && Array.isArray(o.weddings)) return { format: 'copy', ...fromCopy(o) };
  throw new Error('That is not a valid backup. Use the backup file or the copied backup text from the old app.');
}

function fromOld(o) {
  const out = { weddings: [], events: [], guests: [], invitations: [], log: [], images: {}, warnings: [] };
  for (const w of o.weds) {
    if (!w || !w.id) continue;
    const wid = String(w.id);
    const date = validYmd(w.date);
    if (w.date && !date) out.warnings.push(`${title(w)}: wedding date "${w.date}" was not a valid date and is left empty.`);
    const wed = { id: wid, bride: w.bride || '', groom: w.groom || '', date, cc: String(w.cc || '92').replace(/\D/g, '') || '92', img: '', bimg: '', gimg: '' };
    out.weddings.push(wed);
    out.images[wid] = {};
    for (const k of ['img', 'bimg', 'gimg']) {
      if (typeof w[k] === 'string' && /^data:image\/[a-z]+;base64,/.test(w[k])) out.images[wid][k] = w[k].split(',')[1];
    }
    const evs = (w.events || []).filter((e) => e && e.id);
    const evById = new Map();
    evs.forEach((e, i) => {
      const ed = validYmd(e.date);
      if (e.date && !ed) out.warnings.push(`${title(w)}: event "${e.name}" date "${e.date}" was not valid and is left empty.`);
      const ev = { id: String(e.id), weddingId: wid, name: e.name || '', date: ed, venue: e.loc || '', order: i + 1 };
      evById.set(ev.id, ev);
      out.events.push(ev);
    });
    let noEvents = 0, noPhone = 0;
    for (const g of w.guests || []) {
      if (!g || !g.id) continue;
      const gid = String(g.id);
      const guest = {
        id: gid, weddingId: wid, name: String(g.name || '').trim(), members: Math.max(1, parseInt(g.n, 10) || 1),
        phone: String(g.phone || '').trim(), address: String(g.addr || '').trim(), sendBy: g.mode === 'print' ? 'print' : 'wa'
      };
      out.guests.push(guest);
      const channel = guest.sendBy === 'print' ? 'Printed card' : 'WhatsApp';
      const invEvents = [];
      for (const [eid, val] of Object.entries(g.ev || {})) {
        const ev = evById.get(eid);
        if (!ev || !(val === 1 || val === 2)) continue;
        invEvents.push(ev);
        out.invitations.push({
          weddingId: wid, guestId: gid, eventId: eid, rsvp: val === 2 ? 'Confirmed' : 'Invited',
          sent: !!g.sent, lastSent: '', channel: g.sent ? channel : ''
        });
      }
      invEvents.sort((a, b) => a.order - b.order);
      if (!invEvents.length) noEvents++;
      if (!guest.phone && guest.sendBy === 'wa') noPhone++;
      if (g.sent) {
        out.log.push({
          ts: '', weddingName: title(wed), guestId: gid, guestName: guest.name, phone: guest.phone, members: guest.members,
          events: invEvents.map((e) => e.name).join(', '), channel, message: '', device: '', action: IMPORTED_ACTION,
          weddingId: wid, eventIds: invEvents.map((e) => e.id).join(','), logId: 'imp-' + wid + '-' + gid
        });
      }
    }
    if (noEvents) out.warnings.push(`${title(w)}: ${noEvents} guest${noEvents > 1 ? 's are' : ' is'} not invited to any event.`);
    if (noPhone) out.warnings.push(`${title(w)}: ${noPhone} WhatsApp guest${noPhone > 1 ? 's have' : ' has'} no phone number.`);
  }
  return out;
}

function fromCopy(o) {
  const out = {
    weddings: o.weddings || [], events: o.events || [], guests: o.guests || [], invitations: o.invitations || [],
    log: (o.sentLog || []).filter((r) => r.logId), images: {}, warnings: []
  };
  if (out.weddings.some((w) => w.img || w.bimg || w.gimg)) {
    out.warnings.push('A copy file holds image IDs, not the images. Images show only if they are still in this sheet\'s Drive folder.');
  }
  return out;
}

/**
 * Counts for the dry run, given a choice per wedding: 'import', 'skip' or 'copy'.
 * `existing` is the set of wedding IDs already in the sheet.
 */
export function summarise(parsed, choices, existing) {
  const rows = parsed.weddings.map((w) => {
    const evs = parsed.events.filter((e) => e.weddingId === w.id);
    const gs = parsed.guests.filter((g) => g.weddingId === w.id);
    const inv = parsed.invitations.filter((v) => v.weddingId === w.id);
    const imgs = Object.keys(parsed.images[w.id] || {}).length;
    return {
      id: w.id, title: title(w), date: w.date, exists: existing.has(w.id), choice: choices[w.id],
      events: evs.length, guests: gs.length, invitations: inv.length,
      confirmations: inv.filter((v) => v.rsvp === 'Confirmed').length,
      sentFlags: parsed.log.filter((r) => r.weddingId === w.id).length, images: imgs
    };
  });
  const total = { weddings: 0, events: 0, guests: 0, invitations: 0, confirmations: 0, sentFlags: 0, images: 0 };
  for (const r of rows) {
    if (r.choice === 'skip') continue;
    total.weddings++;
    for (const k of ['events', 'guests', 'invitations', 'confirmations', 'sentFlags', 'images']) total[k] += r[k];
  }
  return { rows, total };
}

export const defaultChoices = (parsed, existing) =>
  Object.fromEntries(parsed.weddings.map((w) => [w.id, existing.has(w.id) ? 'skip' : 'import']));

/** Builds the request for the script: data plus images to upload. "copy" gives everything new IDs. */
export function buildRequest(parsed, choices, device) {
  const data = { weddings: [], events: [], guests: [], invitations: [], log: [] };
  const uploads = {};
  for (const w of parsed.weddings) {
    const choice = choices[w.id];
    if (choice === 'skip') continue;
    const copy = choice === 'copy';
    const wid = copy ? uid('W') : w.id;
    const eMap = new Map(), gMap = new Map();
    const wed = { ...w, id: wid };
    for (const [k, b64] of Object.entries(parsed.images[w.id] || {})) {
      const localId = uid('local').replace('local-', 'local-imp' + Date.now().toString(36) + '-');
      uploads[localId] = b64;
      wed[k] = localId;
    }
    data.weddings.push(wed);
    for (const e of parsed.events.filter((x) => x.weddingId === w.id)) {
      const id = copy ? uid('E') : e.id;
      eMap.set(e.id, id);
      data.events.push({ ...e, id, weddingId: wid });
    }
    for (const g of parsed.guests.filter((x) => x.weddingId === w.id)) {
      const id = copy ? uid('G') : g.id;
      gMap.set(g.id, id);
      data.guests.push({ ...g, id, weddingId: wid });
    }
    for (const v of parsed.invitations.filter((x) => x.weddingId === w.id)) {
      if (!eMap.has(v.eventId) || !gMap.has(v.guestId)) continue;
      data.invitations.push({ ...v, weddingId: wid, guestId: gMap.get(v.guestId), eventId: eMap.get(v.eventId) });
    }
    for (const r of parsed.log.filter((x) => x.weddingId === w.id)) {
      const gid = gMap.get(r.guestId) || r.guestId;
      data.log.push({
        ...r, weddingId: wid, guestId: gid, device: r.device || device,
        eventIds: String(r.eventIds || '').split(',').filter(Boolean).map((id) => eMap.get(id) || id).join(','),
        logId: copy ? 'imp-' + wid + '-' + gid : r.logId
      });
    }
  }
  return { data, uploads };
}
