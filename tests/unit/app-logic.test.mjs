// Unit tests for the app's pure logic: dates, phone numbers, message wording, import.
import fs from 'node:fs';
import { assert, run, test } from '../lib/t.mjs';
import { fd, parseDate, phoneKey, waNumber, title, uid } from '../../js/util.js';
import { alreadySentText, message, waLink } from '../../js/message.js';
import * as imp from '../../js/importer.js';

const backup = fs.readFileSync(new URL('../fixtures/sample-backup.json', import.meta.url), 'utf8');

test('dates show as dd-mmm-yyyy and blank dates as "date not set"', () => {
  assert.equal(fd('2026-12-05'), '05-Dec-2026');
  assert.equal(fd(''), 'date not set');
});

test('typed dates are checked like the old app', () => {
  assert.equal(parseDate('15-Dec-2026'), '2026-12-15');
  assert.equal(parseDate('5/12/2026'), '2026-12-05');
  assert.equal(parseDate('15 december 2026'), '2026-12-15');
  assert.equal(parseDate(''), '');
  assert.equal(parseDate('31-Feb-2026'), null);
  assert.equal(parseDate('2026-12-15'), null);
  assert.equal(parseDate('hello'), null);
});

test('WhatsApp numbers: strip non-digits, drop 00, swap leading 0 for country code', () => {
  assert.equal(waNumber('0300-1234567', '92'), '923001234567');
  assert.equal(waNumber('+92 300 1234567', '92'), '923001234567');
  assert.equal(waNumber('0092 300 1234567', '92'), '923001234567');
  assert.equal(waNumber('(0300) 123 4567', '44'), '443001234567');
});

test('phone key matches the same person written three ways', () => {
  assert.equal(phoneKey('0300-1234567'), phoneKey('+92 300 1234567'));
  assert.equal(phoneKey('0092 300 1234567'), phoneKey('03001234567'));
});

test('IDs are readable and unique', () => {
  const s = new Set(Array.from({ length: 5000 }, () => uid('G')));
  assert.equal(s.size, 5000);
  assert.match([...s][0], /^G-[2-9A-HJ-NP-Z]{8}$/);
});

test('message wording matches the old app exactly', () => {
  const w = { bride: 'Hina', groom: 'Bilal', cc: '92' };
  const g = { name: 'Khan family', members: 4, phone: '0300-0000001' };
  const evs = [{ name: 'Mehndi', date: '2026-12-18', venue: 'Sample Hall' }, { name: 'Walima', date: '', venue: '' }];
  assert.equal(message(w, g, evs),
    'Assalam-o-Alaikum Khan family,\nYou and your family (4) are warmly invited to the wedding of Hina & Bilal.\n\n' +
    '• Mehndi – 18-Dec-2026, Sample Hall\n• Walima – date not set\n\nYour presence will make our joy complete.');
  assert.ok(waLink(w, g, evs).startsWith('https://wa.me/923000000001?text=Assalam-o-Alaikum%20Khan%20family'));
  assert.equal(title({ bride: '', groom: 'Bilal' }), 'Bride & Bilal');
});

test('already-sent warning names the date and channel', () => {
  const evs = [{ id: 'a', name: 'Mehndi' }, { id: 'b', name: 'Barat' }];
  const inv = { a: { sent: true, lastSent: '2026-11-12T10:00:00Z', channel: 'WhatsApp text' }, b: { sent: true, lastSent: '2026-11-10T10:00:00Z', channel: 'Printed card' } };
  assert.equal(alreadySentText(evs, (id) => inv[id]), 'Already sent on 12-Nov-2026 by WhatsApp text. Send again?');
  inv.b = { sent: false };
  assert.equal(alreadySentText(evs, (id) => inv[id]), 'Mehndi already sent on 12-Nov-2026 by WhatsApp text. Send again?');
  inv.a = { sent: true, lastSent: '', channel: 'WhatsApp' };
  assert.equal(alreadySentText(evs, (id) => inv[id]), 'Mehndi already sent (date not recorded) by WhatsApp. Send again?');
  inv.a = { sent: false };
  assert.equal(alreadySentText(evs, (id) => inv[id]), '');
});

test('import: old backup is read and counted correctly', () => {
  const raw = JSON.parse(backup);
  const p = imp.parseBackup(backup);
  assert.equal(p.format, 'old');
  assert.equal(p.weddings.length, 2);
  const guests = raw.weds.flatMap((w) => w.guests);
  assert.equal(p.guests.length, guests.length);
  const validEv = new Set(raw.weds.flatMap((w) => w.events.map((e) => e.id)));
  const invs = guests.flatMap((g) => Object.entries(g.ev).filter(([k, v]) => validEv.has(k) && (v === 1 || v === 2)));
  assert.equal(p.invitations.length, invs.length, 'one invitation per guest per known event');
  assert.equal(p.invitations.filter((v) => v.rsvp === 'Confirmed').length, invs.filter(([, v]) => v === 2).length);
  assert.equal(p.log.length, guests.filter((g) => g.sent).length, 'one Sent_Log row per sent guest');
  assert.ok(p.log.every((r) => r.action === 'Imported (date unknown)' && r.ts === ''));
  assert.equal(Object.keys(p.images[raw.weds[0].id]).length, 3);
  assert.ok(p.warnings.some((w) => /not invited to any event/.test(w)));
  const sentInv = p.invitations.filter((v) => v.sent);
  assert.ok(sentInv.every((v) => v.channel === 'WhatsApp' || v.channel === 'Printed card'));
});

test('import: summary honours skip / copy choices and copies get new IDs', () => {
  const p = imp.parseBackup(backup);
  const existing = new Set([p.weddings[0].id]);
  const choices = imp.defaultChoices(p, existing);
  assert.equal(choices[p.weddings[0].id], 'skip');
  assert.equal(choices[p.weddings[1].id], 'import');
  const s = imp.summarise(p, choices, existing);
  assert.equal(s.total.weddings, 1);
  assert.equal(s.total.guests, p.guests.filter((g) => g.weddingId === p.weddings[1].id).length);
  choices[p.weddings[0].id] = 'copy';
  const req = imp.buildRequest(p, choices, 'Laptop');
  assert.equal(req.data.weddings.length, 2);
  const copied = req.data.weddings[0];
  assert.notEqual(copied.id, p.weddings[0].id);
  const gIds = new Set(req.data.guests.filter((g) => g.weddingId === copied.id).map((g) => g.id));
  assert.ok(req.data.invitations.filter((v) => v.weddingId === copied.id).every((v) => gIds.has(v.guestId)));
  assert.ok(req.data.log.filter((r) => r.weddingId === copied.id).every((r) => gIds.has(r.guestId) && r.logId.startsWith('imp-' + copied.id)));
  assert.equal(Object.keys(req.uploads).length, 3);
  assert.ok(copied.img.startsWith('local-'));
});

test('import: rejects text that is not a backup', () => {
  assert.throws(() => imp.parseBackup('{"hello":1}'), /not a valid backup/);
  assert.throws(() => imp.parseBackup('not json'), /not a valid backup/);
  assert.equal(imp.parseBackup(JSON.stringify({ t: 'x', d: JSON.parse(backup) })).format, 'old');
});

await run('App logic');
