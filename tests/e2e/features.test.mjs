// The feature checklist, driven through the real screens on a laptop-sized
// window, checking what lands in the (stand-in) Google Sheet.
import fs from 'node:fs';
import { assert, run, test } from '../lib/t.mjs';
import { OUT, appEval, control, device, setup, sheet, shot, syncNow, tab, text, waitText } from './helpers.mjs';

const backup = JSON.parse(fs.readFileSync(new URL('../fixtures/sample-backup.json', import.meta.url), 'utf8'));
for (const k of ['img', 'bimg', 'gimg']) fs.writeFileSync(OUT + k + '.jpg', Buffer.from(backup.weds[0][k].split(',')[1], 'base64'));

const env = await setup({ appPort: 8380, apiPort: 8381 });
let d, p, wid;
const today = () => { const t = new Date(); return String(t.getDate()).padStart(2, '0') + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][t.getMonth()] + '-' + t.getFullYear(); };
const guestId = (name) => appEval(p, (store, state, m, n) => store.guestsOf(state.ui.cur).find((g) => g.name === n).id, name);
const modalText = async () => (await p.textContent('#modal')).replace(/\s+/g, ' ').trim();
const clickModal = (label) => p.click(`#modal button:has-text("${label}")`);
const lastDialog = () => p.dialogs[p.dialogs.length - 1];

test('header and welcome screen, no footer credit', async () => {
  d = await device(env, 'Laptop');
  p = d.page;
  assert.equal(await p.$('footer'), null);
  assert.doesNotMatch(await p.textContent('body'), /Developed By/);
  assert.equal(await text(p, 'h1'), 'Wedding Guest Manager');
  assert.equal(await text(p, '#nw'), 'New wedding');
  assert.equal(await text(p, '#sv'), 'Sync now');
  assert.equal(await text(p, '#ex'), 'Exit');
  assert.equal(await text(p, '#st'), 'Synced');
  assert.match(await text(p, '#v'), /There are no weddings in your sheet yet/);
});

test('new wedding starts with Mehndi, Barat, Walima and opens Settings', async () => {
  await p.click('#nw');
  await p.waitForSelector('#sb');
  const names = await p.$$eval('[data-f=name]', (els) => els.map((e) => e.value));
  assert.deepEqual(names, ['Mehndi', 'Barat', 'Walima']);
  wid = await appEval(p, (store, state) => state.ui.cur);
});

test('wedding details: names, dd-mmm-yyyy date check, country code digits only', async () => {
  await p.fill('#sb', 'Hina');
  await p.fill('#sg', 'Bilal');
  await p.fill('#sd', '31-Feb-2026');
  await p.press('#sd', 'Tab');
  assert.equal(lastDialog(), 'Enter the date as dd-mmm-yyyy, for example 15-Dec-2026.');
  await p.fill('#sd', '19/12/2026');
  await p.press('#sd', 'Tab');
  assert.equal(await p.inputValue('#sd'), '19-Dec-2026');
  await p.fill('#sc', '+92');
  assert.equal(await p.inputValue('#sc'), '92');
  assert.equal(await text(p, '#sub'), 'Hina & Bilal · 19-Dec-2026');
});

test('events: dates, venues, add and remove', async () => {
  const dates = ['18-Dec-2026', '19-Dec-2026', '20-Dec-2026'];
  const ids = await p.$$eval('.g3 [data-chg=evdate]', (els) => els.map((e) => e.dataset.id));
  for (let i = 0; i < 3; i++) {
    await p.fill('#evd-' + ids[i], dates[i]);
    await p.press('#evd-' + ids[i], 'Tab');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'evv-' + ids[i], 'focus stays in the next box');
    await p.fill('#evv-' + ids[i], i === 2 ? '' : 'Sample Hall ' + (i + 1));
  }
  await p.click('[data-act=addEv]');
  await p.waitForFunction(() => document.querySelectorAll('.g3').length === 4);
  await p.fill('.g3:nth-of-type(4) [data-f=name]', 'Dholki');
  await syncNow(p);
  let s = await sheet(env);
  assert.deepEqual(s.Events.map((e) => e.Event), ['Mehndi', 'Barat', 'Walima', 'Dholki']);
  await p.click('.g3:nth-of-type(4) [data-act=delEv]');
  assert.equal(lastDialog(), 'Remove this event and its invitations?');
  await syncNow(p);
  s = await sheet(env);
  assert.deepEqual(s.Events.map((e) => e.Event), ['Mehndi', 'Barat', 'Walima']);
  assert.equal(s.Events[0].Venue, 'Sample Hall 1');
  assert.equal(Object.prototype.toString.call(new Date(s.Events[0].Date)), '[object Date]');
  const w = s.Weddings[0];
  assert.deepEqual([w.Bride, w.Groom, w['WhatsApp country code']], ['Hina', 'Bilal', '92']);
  assert.ok(s.Deleted.some((r) => r.Tab === 'Events' && /Dholki/.test(r.Summary)));
});

test('bride, groom and invitation images upload to Drive and show on the dashboard', async () => {
  await p.setInputFiles('[data-chg=loadPh][data-k=bimg]', OUT + 'bimg.jpg');
  await p.waitForSelector('img.phprev[alt=Bride]');
  await p.setInputFiles('[data-chg=loadPh][data-k=gimg]', OUT + 'gimg.jpg');
  await p.waitForSelector('img.phprev[alt=Groom]');
  await p.setInputFiles('[data-chg=loadImg]', OUT + 'img.jpg');
  await p.waitForSelector('img.invprev');
  await syncNow(p);
  const w = (await sheet(env)).Weddings[0];
  for (const k of ['Invitation image file ID', 'Bride photo file ID', 'Groom photo file ID']) assert.match(w[k], /^file\d+$/, k);
  const size = await p.$eval('img.invprev', (i) => Math.max(i.naturalWidth, i.naturalHeight));
  assert.ok(size <= 1100, 'invitation resized to 1100px at most');
  await tab(p, 'dash');
  await p.waitForFunction(() => document.querySelectorAll('.hero .ph img').length === 2);
  assert.match(await text(p, '.hero'), /Hina & Bilal\s*19-Dec-2026\s*(\d+ days? (to go|since the wedding)|The big day is today)$/);
});

async function addGuest({ name, members, phone, sendBy, address, events }) {
  await tab(p, 'guests');
  await p.fill('#gn', name);
  await p.fill('#gm', String(members));
  await p.fill('#gp', phone);
  await p.selectOption('#gx', sendBy);
  await p.fill('#ga', address);
  await p.click('[data-act=tickAll][data-v="0"]');
  const evs = await appEval(p, (store, state) => store.eventsOf(state.ui.cur).map((e) => [e.name, e.id]));
  for (const [n, id] of evs) if (events === 'all' || events.includes(n)) await p.check('#ec-' + id);
  await p.click('[data-act=saveG]');
  await p.waitForSelector(`.row:has-text("${name}")`);
}

test('guests: add, tick all / clear, empty-name check, edit, delete', async () => {
  await tab(p, 'guests');
  await p.click('[data-act=saveG]');
  assert.equal(lastDialog(), 'Enter the guest name.');
  await addGuest({ name: 'Test Family A (sample)', members: 4, phone: '0300-0000001', sendBy: 'wa', address: '', events: 'all' });
  await addGuest({ name: 'Test Family B (sample)', members: 2, phone: '', sendBy: 'print', address: 'House 1\nStreet 2', events: ['Mehndi'] });
  await addGuest({ name: 'Test Family C (sample)', members: 3, phone: '+92 301 0000003', sendBy: 'wa', address: '', events: ['Barat', 'Walima'] });
  await addGuest({ name: 'Temporary guest', members: 1, phone: '', sendBy: 'wa', address: '', events: [] });
  const c = await guestId('Test Family C (sample)');
  await p.click(`[data-act=editG][data-id="${c}"]`);
  await p.waitForSelector('#gform h2:has-text("Edit guest")');
  assert.equal(await p.inputValue('#gn'), 'Test Family C (sample)');
  await p.fill('#gm', '5');
  await p.click('[data-act=saveG]');
  const tmp = await guestId('Temporary guest');
  await p.click(`[data-act=delG][data-id="${tmp}"]`);
  assert.equal(lastDialog(), 'Delete this guest?');
  await p.waitForFunction(() => !document.body.textContent.includes('Temporary guest'));
  assert.match(await text(p, '#v'), /Guest list \(3 · 11 people\)/);
  assert.match(await text(p, '#v'), /Test Family B \(sample\) · 2 members · printed card/);
  await syncNow(p);
  const s = await sheet(env);
  assert.equal(s.Guests.length, 3);
  assert.equal(s.Guests[2].Members, 5);
  assert.equal(s.Guests[0].Phone, '0300-0000001');
  assert.equal(s.Guests[1].Address, 'House 1\nStreet 2');
  assert.equal(s.Guests[1]['Send by'], 'Printed card');
  assert.equal(s.Invitations.length, 3 + 1 + 2);
  assert.ok(s.Deleted.some((r) => r.Tab === 'Guests' && /Temporary guest/.test(r.Summary)));
});

test('tap an event chip to toggle confirmed', async () => {
  const a = await guestId('Test Family A (sample)');
  const mehndi = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[0].id);
  await p.click(`[data-act=rsvp][data-g="${a}"][data-e="${mehndi}"]`);
  await p.waitForSelector(`[data-act=rsvp][data-g="${a}"][data-e="${mehndi}"].c`);
  assert.match(await p.textContent(`[data-act=rsvp][data-g="${a}"][data-e="${mehndi}"]`), /Mehndi ✔/);
  await syncNow(p);
  const s = await sheet(env);
  assert.equal(s.Invitations.find((r) => r['Guest name'] === 'Test Family A (sample)' && r.Event === 'Mehndi').RSVP, 'Confirmed');
});

test('WhatsApp message: same wording, normalised number, then "Mark as sent?"', async () => {
  await tab(p, 'invite');
  assert.match(await text(p, '#v'), /Printed cards \(1\).*WhatsApp \(2\)/);
  const a = await guestId('Test Family A (sample)');
  const expected = await appEval(p, (store, state, m, id) => { const c = store.ctx(state.ui.cur); const g = store.guest(id); return m.waLink(c.w, g, c.invited(g)); }, a);
  await p.click(`[data-act=wa][data-g="${a}"]`);
  const opened = await p.evaluate(() => window.__opened.slice(-1)[0]);
  assert.equal(opened, expected);
  assert.ok(opened.startsWith('https://wa.me/923000000001?text='));
  const msg = decodeURIComponent(opened.split('?text=')[1]);
  assert.equal(msg, 'Assalam-o-Alaikum Test Family A (sample),\nYou and your family (4) are warmly invited to the wedding of Hina & Bilal.\n\n• Mehndi – 18-Dec-2026, Sample Hall 1\n• Barat – 19-Dec-2026, Sample Hall 2\n• Walima – 20-Dec-2026\n\nYour presence will make our joy complete.');
  await p.waitForSelector('#modal >> text=Mark as sent?');
  assert.match(await modalText(), /Did you send the invitation to Test Family A \(sample\) on WhatsApp\?\s*Events: Mehndi, Barat, Walima/);
  await clickModal('Yes, mark as sent');
  await syncNow(p);
  const s = await sheet(env);
  const row = s.Sent_Log[0];
  assert.deepEqual([row['Guest name'], row['Events included'], row.Channel, row.Action, row.Device, row.Members], ['Test Family A (sample)', 'Mehndi, Barat, Walima', 'WhatsApp text', 'Sent', 'Laptop', 4]);
  assert.equal(row['Message text'], msg);
  assert.equal(row.Phone, '0300-0000001');
  const inv = s.Invitations.filter((r) => r['Guest name'] === 'Test Family A (sample)');
  assert.ok(inv.every((r) => r.Sent === 'Yes' && r.Channel === 'WhatsApp text' && r['Last sent']));
});

test('already sent: warns with date and channel before sending again', async () => {
  const a = await guestId('Test Family A (sample)');
  const before = await p.evaluate(() => window.__opened.length);
  await p.click(`[data-act=wa][data-g="${a}"]`);
  await p.waitForSelector('#modal >> text=Already sent');
  assert.equal(await p.textContent('#modal .mbody'), `Already sent on ${today()} by WhatsApp text. Send again?`);
  await clickModal('Cancel');
  assert.equal(await p.evaluate(() => window.__opened.length), before, 'nothing opened after Cancel');
});

test('event filter: message holds only the chosen event; "Not sent" logs nothing', async () => {
  const walima = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[2].id);
  await p.selectOption('[data-chg=evSel]', walima);
  const c = await guestId('Test Family C (sample)');
  await p.click(`[data-act=wa][data-g="${c}"]`);
  const msg = decodeURIComponent((await p.evaluate(() => window.__opened.slice(-1)[0])).split('?text=')[1]);
  assert.match(msg, /• Walima – 20-Dec-2026\n\nYour presence/);
  assert.doesNotMatch(msg, /Barat/);
  assert.ok((await p.evaluate(() => window.__opened.slice(-1)[0])).startsWith('https://wa.me/923010000003?'));
  await clickModal('Not sent');
  await syncNow(p);
  assert.equal((await sheet(env)).Sent_Log.length, 1);
});

test('send with image: iPad share sheet with the invitation file, then mark as sent', async () => {
  await p.evaluate(() => {
    navigator.canShare = (d) => !!(d && d.files && d.files.length);
    navigator.share = async (d) => { window.__shared = { files: d.files.map((f) => [f.name, f.type, f.size]), text: d.text }; };
  });
  const c = await guestId('Test Family C (sample)');
  await p.click(`[data-act=waImg][data-g="${c}"]`);
  await p.waitForSelector('#modal >> text=Mark as sent?');
  const shared = await p.evaluate(() => window.__shared);
  assert.equal(shared.files[0][0], 'invitation.jpg');
  assert.equal(shared.files[0][1], 'image/jpeg');
  assert.ok(shared.files[0][2] > 1000);
  assert.match(shared.text, /^Assalam-o-Alaikum Test Family C \(sample\),\nYou and your family \(5\)/);
  await clickModal('Yes, mark as sent');
  await syncNow(p);
  const row = (await sheet(env)).Sent_Log[1];
  assert.deepEqual([row.Channel, row['Events included']], ['WhatsApp with image', 'Walima']);
});

test('send with image falls back to WhatsApp with the old message when sharing is not possible', async () => {
  await p.evaluate(() => { delete navigator.share; navigator.canShare = () => false; });
  await p.selectOption('[data-chg=evSel]', '');
  const c = await guestId('Test Family C (sample)');
  await p.click(`[data-act=waImg][data-g="${c}"]`);
  await p.waitForSelector('#modal >> text=Already sent');
  assert.equal(await p.textContent('#modal .mbody'), `Walima already sent on ${today()} by WhatsApp with image. Send again?`);
  const before = await p.evaluate(() => window.__opened.length);
  await clickModal('Send again');
  assert.equal(lastDialog(), 'This browser cannot attach the image automatically. WhatsApp will open with the message; attach the invitation image from your gallery.');
  assert.equal(await p.evaluate(() => window.__opened.length), before + 1);
  await clickModal('Not sent');
});

test('printed card: tick logs "Printed card", untick appends "Unmarked"', async () => {
  const b = await guestId('Test Family B (sample)');
  await p.check(`[data-chg=tick][data-g="${b}"]`);
  await syncNow(p);
  await p.uncheck(`[data-chg=tick][data-g="${b}"]`);
  await syncNow(p);
  let s = await sheet(env);
  assert.deepEqual(s.Sent_Log.slice(2).map((r) => [r['Guest name'], r.Channel, r.Action]), [['Test Family B (sample)', 'Printed card', 'Sent'], ['Test Family B (sample)', 'Printed card', 'Unmarked']]);
  assert.equal(s.Invitations.find((r) => r['Guest name'] === 'Test Family B (sample)').Sent, 'No');
  await p.check(`[data-chg=tick][data-g="${b}"]`);
  await syncNow(p);
  s = await sheet(env);
  assert.equal(s.Sent_Log.length, 5);
  assert.equal(s.Invitations.find((r) => r['Guest name'] === 'Test Family B (sample)').Sent, 'Yes');
});

test('print addresses: decorative labels for printed-card guests', async () => {
  await p.click('[data-act=printLabels]');
  const html = await p.evaluate(() => window.__printed.slice(-1)[0]);
  assert.equal((html.match(/class="lb"/g) || []).length, 1);
  assert.match(html, /Wedding invitation for<\/small><h4>Test Family B \(sample\)<\/h4><div>Family of 2<\/div><div class="ad">House 1\nStreet 2<\/div>/);
});

test('partly sent: per-event status in Invitations, Invite list and Dashboard', async () => {
  await tab(p, 'invite');
  const c = await guestId('Test Family C (sample)');
  assert.match(await text(p, `.row:has([data-g="${c}"])`), /Partly sent \(Barat not sent\)/);
  assert.equal(await p.isChecked(`[data-chg=tick][data-g="${c}"]`), false);
  await tab(p, 'list');
  await p.selectOption('#sf', 's');
  await waitText(p, '#v', /2 guests, 6 people/);
  await p.selectOption('#sf', 'n');
  const t = await waitText(p, '#v', /1 guests, 5 people/);
  assert.match(t, /◐ Partly sent \(Barat not sent\)/);
  const walima = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[2].id);
  await p.selectOption('[data-chg=evSel]', walima);
  await p.selectOption('#sf', 's');
  await waitText(p, '#v', /2 guests, 9 people/);
  assert.match(await text(p, '#v'), /All events \(each guest once\)\s*3 \/ 11\s*2 \/ 9\s*1 \/ 2\s*2 \/ 6\s*1 \/ 5/);
  await p.selectOption('#sf', '');
  await p.selectOption('[data-chg=evSel]', '');
  await tab(p, 'dash');
  await waitText(p, '.tiles', /^3\s*Guests entered\s*11\s*People invited\s*4\s*People confirmed\s*7\s*People awaiting\s*2 \/ 3\s*Invitations sent\s*1 partly sent$/);
});

test('an event added to a guest later shows as not sent', async () => {
  await tab(p, 'guests');
  const b = await guestId('Test Family B (sample)');
  await p.click(`[data-act=editG][data-id="${b}"]`);
  const barat = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[1].id);
  await p.check('#ec-' + barat);
  await p.click('[data-act=saveG]');
  await waitText(p, `.row:has([data-id="${b}"])`, /Partly sent/);
  await tab(p, 'dash');
  await waitText(p, '.tiles', /1 \/ 3\s*Invitations sent\s*2 partly sent/);
  await syncNow(p);
  const inv = (await sheet(env)).Invitations.find((r) => r['Guest name'] === 'Test Family B (sample)' && r.Event === 'Barat');
  assert.equal(inv.Sent, 'No');
});

test('Confirmed tab and its printouts', async () => {
  await tab(p, 'confirmed');
  assert.match(await text(p, '#v'), /Combined confirmed list \(1 guests, 4 people\)/);
  await p.click('[data-act=printAll]');
  assert.match(await p.evaluate(() => window.__printed.slice(-1)[0]), /Confirmed guests - 19-Dec-2026/);
  const mehndi = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[0].id);
  await p.click(`[data-act=printConf][data-e="${mehndi}"]`);
  assert.match(await p.evaluate(() => window.__printed.slice(-1)[0]), /Mehndi - 18-Dec-2026, Sample Hall 1/);
  await shot(p, 'laptop-confirmed');
});

test('Sent records: filters, counts, message, print and CSV', async () => {
  await tab(p, 'sent');
  const t = await waitText(p, '#srres', /^5\s*records\s*3\s*guests sent to\s*11\s*people/);
  assert.match(t, /By channel: WhatsApp text: 1 · WhatsApp with image: 1 · Printed card: 2/);
  assert.match(t, /By action: Sent: 4 · Unmarked: 1/);
  await p.selectOption('#srC', 'Printed card');
  await waitText(p, '#srres', /^3\s*records/);
  await p.selectOption('#srC', '');
  const walima = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[2].id);
  await p.selectOption('#srE', walima);
  await waitText(p, '#srres', /^2\s*records/);
  await p.selectOption('#srE', '');
  await p.selectOption('#srW', '');
  await p.waitForSelector('#srE:disabled');
  await waitText(p, '#srres', /^5\s*records/);
  await p.selectOption('#srW', wid);
  await p.waitForSelector('#srE:enabled');
  await p.fill('#srQ', '+92 300 0000001');
  await waitText(p, '#srres', /^1\s*records/);
  await p.fill('#srQ', '');
  await p.fill('#srF', 'tomorrow');
  await p.press('#srF', 'Tab');
  assert.equal(lastDialog(), 'Enter the date as dd-mmm-yyyy, for example 15-Dec-2026.');
  await p.fill('#srF', today());
  await p.press('#srF', 'Tab');
  await p.fill('#srT', today());
  await p.press('#srT', 'Tab');
  await waitText(p, '#srres', /^5\s*records/);
  await p.click('[data-act=srMsg]');
  assert.match(await modalText(), /Assalam-o-Alaikum/);
  await clickModal('OK');
  await p.click('[data-act=srPrint]');
  assert.match(await p.evaluate(() => window.__printed.slice(-1)[0]), /<h2>Sent records<\/h2><h3>Hina &amp; Bilal/);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=srCsv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  assert.ok(csv.startsWith('﻿Timestamp,Wedding,Guest name,Phone,Members,Events included,Channel,Action,Device,Message text'));
  assert.equal(csv.trim().split(/\r\n(?=\d|Date)/).length, 6);
  assert.match(dl.suggestedFilename(), /^Sent_records_\d\d-[A-Z][a-z]{2}-\d{4}\.csv$/);
  await shot(p, 'laptop-sent-records');
  await p.click('[data-act=srClear]');
});

test('copy from another wedding: events and guests, dates cleared, confirmations and sent reset', async () => {
  await tab(p, 'settings');
  await p.check('#ci');
  await p.click('[data-act=copyWed]');
  assert.equal(lastDialog(), 'New wedding created. Enter the bride and groom names and dates, then edit the guests as needed.');
  const copy = await appEval(p, (store, state) => {
    const c = store.ctx(state.ui.cur);
    return {
      id: c.w.id, img: c.w.img, bride: c.w.bride, events: c.events.map((e) => [e.name, e.date, e.venue]), guests: c.guests.length,
      inv: c.guests.flatMap((g) => c.events.filter((e) => c.inv(g.id, e.id)).map((e) => c.inv(g.id, e.id)))
    };
  });
  assert.notEqual(copy.id, wid);
  assert.equal(copy.bride, '');
  assert.deepEqual(copy.events, [['Mehndi', '', 'Sample Hall 1'], ['Barat', '', 'Sample Hall 2'], ['Walima', '', '']]);
  assert.equal(copy.guests, 3);
  assert.equal(copy.inv.length, 7);
  assert.ok(copy.inv.every((v) => v.rsvp === 'Invited' && !v.sent));
  assert.match(copy.img, /^file\d+$/);
  await p.fill('#sb', 'Zara');
  await p.fill('#sg', 'Hamza');
  await syncNow(p);
  assert.equal((await sheet(env)).Weddings.length, 2);
});

test('guest history: same person across weddings, phone in any format', async () => {
  await tab(p, 'invite');
  const a2 = await guestId('Test Family A (sample)');
  await p.check(`[data-chg=tick][data-g="${a2}"]`);
  await tab(p, 'guests');
  await p.click(`[data-act=histG][data-id="${a2}"]`);
  await p.waitForSelector('#hq');
  assert.equal(await p.inputValue('#hq'), '0300-0000001');
  await p.fill('#hq', '0092 300 0000001');
  await p.waitForFunction(() => /In 2 wedding/.test(document.querySelector('#hres').textContent));
  const t = await text(p, '#hres');
  assert.match(t, /Hina & Bilal/);
  assert.match(t, /Zara & Hamza/);
  assert.match(t, /Invitations sent \(2\)/);
  await shot(p, 'laptop-guest-history');
});

test('wedding switcher and delete wedding (with confirm)', async () => {
  await p.selectOption('#ws', wid);
  assert.equal(await text(p, '#sub'), 'Hina & Bilal · 19-Dec-2026');
  const other = await appEval(p, (store, state, m, w) => store.weddings().find((x) => x.id !== w).id, wid);
  await p.selectOption('#ws', other);
  await tab(p, 'settings');
  await p.click('[data-act=delWed]');
  assert.equal(lastDialog(), 'Delete this wedding and all its guests?');
  await syncNow(p);
  const s = await sheet(env);
  assert.equal(s.Weddings.length, 1);
  assert.ok(s.Deleted.some((r) => r.Tab === 'Weddings' && /Zara & Hamza/.test(r.Summary)));
  assert.equal(s.Sent_Log.length, 6, 'Sent_Log keeps the deleted wedding\'s records');
  assert.equal(await text(p, '#sub'), 'Hina & Bilal · 19-Dec-2026');
});

test('a fix made directly in the sheet shows after a refresh', async () => {
  await typeInSheet({ sheet: 'Guests', match: { Name: 'Test Family B (sample)' }, header: 'Phone', value: '0321-5550000' });
  await syncNow(p);
  await tab(p, 'guests');
  await waitText(p, '#v', /0321-5550000/);
});

test('dark mode, Cmd/Ctrl+S and Exit', async () => {
  await tab(p, 'settings');
  await p.selectOption('#th', 'dark');
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(17, 26, 23)');
  await shot(p, 'laptop-settings-dark');
  await p.selectOption('#th', 'light');
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(243, 245, 241)');
  const before = (await control(env, {})).calls;
  await p.keyboard.press('Control+s');
  await p.waitForTimeout(500);
  assert.ok((await control(env, {})).calls > before, 'Ctrl+S syncs');
  await p.click('#ex');
  await p.waitForSelector('text=All changes synced');
  await p.click('[data-act=reopen]');
  await p.waitForSelector('#nav button');
});

test('no errors in the browser console', async () => {
  assert.deepEqual(p.errors, []);
});

async function typeInSheet(body) {
  const r = await fetch(env.srv.apiUrl.replace('/exec', '/__type'), { method: 'POST', body: JSON.stringify(body) });
  assert.ok(r.ok);
}

await run('Feature checklist (laptop)');
await env.close();
