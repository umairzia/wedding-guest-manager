// Tests for apps-script/Code.gs, run through the Google services stand-in.
import fs from 'node:fs';
import { assert, run, test } from '../lib/t.mjs';
import { createGas } from '../mock/gas.mjs';
import * as imp from '../../js/importer.js';

const PASS = 'sample-passcode-123';
let n = 0;
const opId = () => 'op-' + ++n;

function fresh() {
  const g = createGas();
  g.context.setup();
  g.props.set('PASSCODE', PASS);
  const call = (action, body = {}, device = 'Laptop') => g.post({ action, passcode: PASS, device, ...body });
  const sync = (ops, device, extra = {}) => call('sync', { ops: ops.map((o) => ({ id: opId(), at: new Date().toISOString(), ...o })), logCount: 0, ...extra }, device);
  return { g, call, sync, rows: (s) => g.sheet(s).records() };
}

function seed(t) {
  const r = t.sync([
    { op: 'create', table: 'weddings', rec: { id: 'W-1', bride: 'Hina', groom: 'Bilal', date: '2026-12-19', cc: '92' } },
    { op: 'create', table: 'events', rec: { id: 'E-1', weddingId: 'W-1', name: 'Mehndi', date: '2026-12-18', venue: 'Hall', order: 1 } },
    { op: 'create', table: 'events', rec: { id: 'E-2', weddingId: 'W-1', name: 'Barat', date: '2026-12-19', venue: '', order: 2 } },
    { op: 'create', table: 'guests', rec: { id: 'G-1', weddingId: 'W-1', name: 'Khan family', members: 4, phone: '03000000001', address: 'House 1', sendBy: 'wa' } },
    { op: 'create', table: 'guests', rec: { id: 'G-2', weddingId: 'W-1', name: 'Ahmed family', members: 2, phone: '+923000000002', address: '', sendBy: 'print' } },
    { op: 'create', table: 'invitations', rec: { guestId: 'G-1', eventId: 'E-1' } },
    { op: 'create', table: 'invitations', rec: { guestId: 'G-1', eventId: 'E-2' } },
    { op: 'create', table: 'invitations', rec: { guestId: 'G-2', eventId: 'E-2' } }
  ]);
  assert.ok(r.results.every((x) => x.status === 'ok'), JSON.stringify(r.results));
  return r;
}

test('setup creates every tab with frozen, plain-English headers and is safe to re-run', () => {
  const t = fresh();
  for (const s of ['Weddings', 'Events', 'Guests', 'Invitations', 'Sent_Log', 'Deleted']) {
    assert.ok(t.g.sheet(s), s);
    assert.equal(t.g.sheet(s).frozen, 1);
  }
  assert.deepEqual(t.g.sheet('Invitations').headers(), ['Wedding ID', 'Wedding', 'Guest ID', 'Guest name', 'Event ID', 'Event', 'RSVP', 'Sent', 'Last sent', 'Channel']);
  assert.deepEqual(t.g.sheet('Sent_Log').headers().slice(0, 11), ['Timestamp', 'Wedding', 'Guest ID', 'Guest name', 'Phone', 'Members', 'Events included', 'Channel', 'Message text', 'Device', 'Action']);
  const msg = t.g.context.setup();
  assert.match(msg, /Setup complete/);
  assert.equal(t.g.ss.sheets.length, 6, 'no duplicate tabs');
  assert.equal(t.g.drive.folders.size, 1, 'one images folder');
});

test('setup run by an editor keeps the owner\'s images folder', () => {
  const t = fresh();
  const id = t.g.props.get('IMAGE_FOLDER_ID');
  t.g.drive.folders.delete(id); // an editor cannot open the owner's folder
  const msg = t.g.context.setup();
  assert.match(msg, /kept as set up by the sheet owner/);
  assert.equal(t.g.props.get('IMAGE_FOLDER_ID'), id);
});

test('wrong passcode returns nothing, and 10 wrong tries lock the script', () => {
  const t = fresh();
  const bad = t.g.post({ action: 'sync', passcode: 'nope', ops: [] });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'bad_passcode');
  assert.equal(bad.data, undefined);
  for (let i = 0; i < 9; i++) t.g.post({ action: 'ping', passcode: 'nope' });
  assert.equal(t.call('ping').error, 'locked');
  const get = JSON.parse(t.g.context.doGet().getContent());
  assert.equal(get.data, undefined);
});

test('readable sheet: real dates, kept leading zeros, readable names next to IDs, no formulas', () => {
  const t = fresh();
  seed(t);
  t.sync([{ op: 'update', table: 'guests', key: 'G-2', set: { name: '=HYPERLINK("x")' }, before: { name: 'Ahmed family' } }]);
  const w = t.rows('Weddings')[0];
  assert.equal(Object.prototype.toString.call(w['Wedding date']), '[object Date]', 'wedding date is a real date');
  const guests = t.rows('Guests');
  assert.equal(guests[0].Phone, '03000000001');
  assert.equal(guests[1].Phone, '+923000000002');
  assert.equal(guests[1].Name, '=HYPERLINK("x")', 'stored as text, not a formula');
  assert.equal(guests[0]['Send by'], 'WhatsApp');
  assert.equal(guests[1]['Send by'], 'Printed card');
  const inv = t.rows('Invitations');
  assert.deepEqual([inv[0].Wedding, inv[0]['Guest name'], inv[0].Event, inv[0].RSVP, inv[0].Sent], ['Hina & Bilal', 'Khan family', 'Mehndi', 'Invited', 'No']);
  assert.equal(t.rows('Events')[0].Wedding, 'Hina & Bilal');
});

test('field-level merge: different fields from two devices both land', () => {
  const t = fresh();
  seed(t);
  const a = t.sync([{ op: 'update', table: 'guests', key: 'G-1', set: { phone: '03001111111' }, before: { phone: '03000000001' } }], 'iPad');
  const b = t.sync([{ op: 'update', table: 'guests', key: 'G-1', set: { members: 6 }, before: { members: 4 } }], 'Laptop');
  assert.equal(a.results[0].status, 'ok');
  assert.equal(b.results[0].status, 'ok');
  const g = b.data.guests.find((x) => x.id === 'G-1');
  assert.equal(g.phone, '03001111111');
  assert.equal(g.members, 6);
  assert.equal(t.rows('Guests')[0]['Updated by'], 'Laptop');
});

test('conflict: same field changed on two devices is not overwritten', () => {
  const t = fresh();
  seed(t);
  t.sync([{ op: 'update', table: 'guests', key: 'G-1', set: { phone: '03001111111' }, before: { phone: '03000000001' } }], 'iPad');
  const r = t.sync([{ op: 'update', table: 'guests', key: 'G-1', set: { phone: '03002222222', members: 5 }, before: { phone: '03000000001', members: 4 } }], 'Laptop');
  assert.equal(r.results[0].status, 'conflict');
  assert.deepEqual(r.results[0].conflicts, [{ field: 'phone', theirs: '03001111111', mine: '03002222222' }]);
  const g = r.data.guests.find((x) => x.id === 'G-1');
  assert.equal(g.phone, '03001111111', 'sheet value kept');
  assert.equal(g.members, 5, 'non-conflicting field still applied');
});

test('both devices making the same change is not a conflict', () => {
  const t = fresh();
  seed(t);
  const op = { op: 'update', table: 'invitations', key: 'G-1|E-1', set: { rsvp: 'Confirmed' }, before: { rsvp: 'Invited' } };
  t.sync([op], 'iPad');
  const r = t.sync([op], 'Laptop');
  assert.equal(r.results[0].status, 'ok');
});

test('a manual edit in the sheet shows up, and is protected from stale edits', () => {
  const t = fresh();
  seed(t);
  t.g.sheet('Guests').typeInto(2, 'Phone', '03009999999');
  t.g.sheet('Events').typeInto(2, 'Date', '25-Dec-2026');
  const r = t.sync([]);
  assert.equal(r.data.guests.find((g) => g.id === 'G-1').phone, '03009999999');
  assert.equal(r.data.events.find((e) => e.id === 'E-1').date, '2026-12-25');
  const c = t.sync([{ op: 'update', table: 'guests', key: 'G-1', set: { phone: '03007777777' }, before: { phone: '03000000001' } }]);
  assert.equal(c.results[0].status, 'conflict');
});

test('renaming in the sheet or app keeps readable copies in step', () => {
  const t = fresh();
  seed(t);
  t.g.sheet('Guests').typeInto(2, 'Name', 'Khan family (Lahore)');
  t.sync([{ op: 'update', table: 'weddings', key: 'W-1', set: { bride: 'Hina B' }, before: { bride: 'Hina' } }]);
  const inv = t.rows('Invitations');
  assert.equal(inv[0]['Guest name'], 'Khan family (Lahore)');
  assert.ok(inv.every((r) => r.Wedding === 'Hina B & Bilal'));
  assert.ok(t.rows('Events').every((r) => r.Wedding === 'Hina B & Bilal'));
});

test('rows typed straight into the sheet get IDs', () => {
  const t = fresh();
  seed(t);
  const sh = t.g.sheet('Guests');
  sh.typeInto(4, 'Wedding ID', 'W-1');
  sh.typeInto(4, 'Name', 'Typed in sheet');
  sh.typeInto(4, 'Members', '3');
  const r = t.sync([]);
  const g = r.data.guests.find((x) => x.name === 'Typed in sheet');
  assert.match(g.id, /^G-[A-Z0-9]{8}$/);
  assert.equal(g.members, 3);
});

test('delete moves rows to the Deleted tab, cascades invitations, never touches Sent_Log', () => {
  const t = fresh();
  seed(t);
  t.sync([{ op: 'sent', weddingId: 'W-1', guestId: 'G-1', eventIds: ['E-1', 'E-2'], eventNames: ['Mehndi', 'Barat'], channel: 'WhatsApp text', action: 'Sent', guestName: 'Khan family', phone: '03000000001', members: 4, weddingName: 'Hina & Bilal', message: 'hi' }]);
  const r = t.sync([{ op: 'delete', table: 'guests', key: 'G-1' }], 'iPad');
  assert.equal(r.data.guests.length, 1);
  assert.equal(r.data.invitations.length, 1);
  const del = t.rows('Deleted');
  assert.equal(del.length, 3);
  assert.ok(del.some((d) => d.Tab === 'Guests' && /Khan family/.test(d.Summary) && JSON.parse(d['Full record']).Phone === '03000000001'));
  assert.equal(del[0].Device, 'iPad');
  assert.equal(t.rows('Sent_Log').length, 1);
  const w = t.sync([{ op: 'delete', table: 'weddings', key: 'W-1' }]);
  assert.equal(w.data.weddings.length + w.data.events.length + w.data.guests.length + w.data.invitations.length, 0);
  assert.equal(t.rows('Sent_Log').length, 1);
});

test('a change to something deleted elsewhere is reported, not resurrected', () => {
  const t = fresh();
  seed(t);
  t.sync([{ op: 'delete', table: 'guests', key: 'G-2' }], 'Laptop');
  const r = t.sync([
    { op: 'update', table: 'guests', key: 'G-2', set: { phone: '1' }, before: { phone: '+923000000002' } },
    { op: 'create', table: 'invitations', rec: { guestId: 'G-2', eventId: 'E-1' } }
  ], 'iPad');
  assert.deepEqual(r.results.map((x) => x.status), ['gone', 'gone']);
  assert.equal(r.data.guests.find((g) => g.id === 'G-2'), undefined);
});

test('sent and unmarked: per event, logged, and safe to retry', () => {
  const t = fresh();
  seed(t);
  const sent = { id: 'op-sent-1', at: '2026-11-12T10:00:00.000Z', op: 'sent', weddingId: 'W-1', guestId: 'G-1', eventIds: ['E-1'], eventNames: ['Mehndi'], channel: 'WhatsApp text', action: 'Sent', guestName: 'Khan family', phone: '03000000001', members: 4, weddingName: 'Hina & Bilal', message: 'Assalam-o-Alaikum' };
  t.call('sync', { ops: [sent] });
  const again = t.call('sync', { ops: [sent], logCount: 0 }, 'iPad');
  assert.equal(again.log.rows.length, 1, 'retry does not log twice');
  const inv = again.data.invitations;
  const mehndi = inv.find((v) => v.guestId === 'G-1' && v.eventId === 'E-1');
  const barat = inv.find((v) => v.guestId === 'G-1' && v.eventId === 'E-2');
  assert.equal(mehndi.sent, true);
  assert.equal(mehndi.channel, 'WhatsApp text');
  assert.equal(mehndi.lastSent, '2026-11-12T10:00:00.000Z');
  assert.equal(barat.sent, false, 'other event not marked');
  const un = t.sync([{ op: 'sent', weddingId: 'W-1', guestId: 'G-1', eventIds: ['E-1'], eventNames: ['Mehndi'], channel: 'WhatsApp text', action: 'Unmarked', guestName: 'Khan family', phone: '03000000001', members: 4, weddingName: 'Hina & Bilal' }], 'iPad', { logCount: 1 });
  assert.equal(un.log.from, 1);
  assert.equal(un.log.rows.length, 1, 'only new log rows are sent');
  assert.equal(un.log.rows[0].action, 'Unmarked');
  assert.equal(un.log.rows[0].device, 'iPad');
  assert.equal(un.data.invitations.find((v) => v.guestId === 'G-1' && v.eventId === 'E-1').sent, false);
  const log = t.rows('Sent_Log');
  assert.deepEqual(log.map((r) => r.Action), ['Sent', 'Unmarked']);
  assert.equal(log[0]['Message text'], 'Assalam-o-Alaikum');
});

test('unchanged data is not sent again (digest)', () => {
  const t = fresh();
  const r1 = seed(t);
  const r2 = t.sync([], 'Laptop', { digest: r1.digest, logCount: 0 });
  assert.equal(r2.data, undefined);
  t.g.sheet('Guests').typeInto(2, 'Members', '9');
  const r3 = t.sync([], 'Laptop', { digest: r1.digest });
  assert.ok(r3.data, 'a manual sheet edit changes the digest');
});

test('images: saved to the Drive folder once, readable only with the passcode', () => {
  const t = fresh();
  seed(t);
  const b64 = Buffer.from('fake-jpeg-bytes').toString('base64');
  const op = { id: 'op-img', at: new Date().toISOString(), op: 'update', table: 'weddings', key: 'W-1', set: { img: 'local-abc-123' }, before: { img: '' }, uploads: { 'local-abc-123': b64 } };
  const r1 = t.call('sync', { ops: [op] });
  const r2 = t.call('sync', { ops: [op] });
  const fid = r1.results[0].map['local-abc-123'];
  assert.ok(fid);
  assert.equal(r2.results[0].map['local-abc-123'], fid, 'retry reuses the same file');
  assert.equal(t.g.drive.files.size, 1);
  assert.equal(r1.data.weddings[0].img, fid);
  const got = t.call('image.get', { fileId: fid });
  assert.equal(Buffer.from(got.data, 'base64').toString(), 'fake-jpeg-bytes');
  assert.equal(t.g.post({ action: 'image.get', passcode: 'x', fileId: fid }).ok, false);
  const rm = t.sync([{ op: 'update', table: 'weddings', key: 'W-1', set: { img: '' }, before: { img: fid } }]);
  assert.equal(rm.data.weddings[0].img, '');
  assert.equal(t.g.drive.files.size, 1, 'removing an image never deletes the Drive file');
});

test('import writes everything once and skips weddings already in the sheet', () => {
  const t = fresh();
  const p = imp.parseBackup(fs.readFileSync(new URL('../fixtures/sample-backup.json', import.meta.url), 'utf8'));
  const req = imp.buildRequest(p, imp.defaultChoices(p, new Set()), 'Laptop');
  const r = t.call('import', req);
  assert.equal(r.added.weddings, 2);
  assert.equal(r.added.guests, p.guests.length);
  assert.equal(r.added.invitations, p.invitations.length);
  assert.equal(r.added.log, p.log.length);
  assert.equal(r.added.images, 3);
  const log = t.rows('Sent_Log');
  assert.ok(log.every((x) => x.Action === 'Imported (date unknown)' && x.Timestamp === ''));
  const again = t.call('import', req);
  assert.equal(again.added.weddings, 0);
  assert.equal(again.skipped.filter((s) => s.table === 'weddings').length, 2);
  assert.equal(t.rows('Sent_Log').length, log.length);
  const s = t.sync([]);
  assert.ok(s.data.weddings[0].img && !s.data.weddings[0].img.startsWith('local-'));
});

test('300 guests x 3 events: one sync of 1,200 changes', () => {
  const t = fresh();
  seed(t);
  const ops = [];
  for (let i = 0; i < 300; i++) {
    ops.push({ op: 'create', table: 'guests', rec: { id: 'G-B' + i, weddingId: 'W-1', name: 'Bulk ' + i, members: 3, phone: '0300' + String(i).padStart(7, '0'), address: '', sendBy: 'wa' } });
    for (const e of ['E-1', 'E-2']) ops.push({ op: 'create', table: 'invitations', rec: { guestId: 'G-B' + i, eventId: e } });
  }
  const t0 = Date.now();
  const r = t.sync(ops);
  const ms = Date.now() - t0;
  assert.ok(r.results.every((x) => x.status === 'ok'));
  assert.equal(r.data.guests.length, 302);
  assert.equal(t.rows('Invitations').length, 603);
  assert.ok(ms < 5000, 'took ' + ms + ' ms');
});

await run('Apps Script back end (Code.gs)');
