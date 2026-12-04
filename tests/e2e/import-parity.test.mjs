// Import an old-app backup through the new app's Settings screen, then check
// the new app shows the same numbers, WhatsApp links and printouts as the old
// app (reference/Wedding_Guest_Manager_iPad_Laptop.html) does with that backup.
import fs from 'node:fs';
import { assert, run, test } from '../lib/t.mjs';
import { appEval, device, setup, sheet, shot, synced, tab, text } from './helpers.mjs';

const FIXTURE = new URL('../fixtures/sample-backup.json', import.meta.url).pathname;
const OLD_APP = 'file://' + new URL('../../reference/Wedding_Guest_Manager_iPad_Laptop.html', import.meta.url).pathname;
const backupText = fs.readFileSync(FIXTURE, 'utf8');
const backup = JSON.parse(backupText);

const env = await setup({ appPort: 8280, apiPort: 8281 });
let laptop, old;

test('dry run shows the counts and writes nothing until confirmed', async () => {
  laptop = await device(env, 'Laptop');
  const p = laptop.page;
  await p.setInputFiles('[data-chg=impFile]', FIXTURE);
  await p.waitForSelector('text=Dry run: nothing has been written yet.');
  const guests = backup.weds.reduce((s, w) => s + w.guests.length, 0);
  const sentFlags = backup.weds.reduce((s, w) => s + w.guests.filter((g) => g.sent).length, 0);
  const t = await text(p, '#impcard');
  assert.match(t, new RegExp(`This will create 2 weddings, 5 events, ${guests} guests`));
  assert.match(t, new RegExp(`${sentFlags} sent flags become ${sentFlags} Sent_Log rows marked "Imported \\(date unknown\\)"`));
  assert.match(t, /3 images will be saved/);
  assert.match(t, /not invited to any event/);
  await shot(p, 'import-dry-run');
  const s = await sheet(env);
  assert.equal(s.Weddings.length, 0, 'nothing written yet');
});

test('import writes weddings, events, guests, invitations, Sent_Log and images to the sheet', async () => {
  const p = laptop.page;
  await p.click('[data-act=impGo]');
  await p.waitForSelector('#modal >> text=Import finished', { timeout: 30000 });
  assert.match(await text(p, '#modal'), /Added 2 wedding\(s\)/);
  await p.click('#modal button');
  await synced(p);
  const s = await sheet(env);
  const guests = backup.weds.flatMap((w) => w.guests);
  assert.equal(s.Weddings.length, 2);
  assert.equal(s.Events.length, 5);
  assert.equal(s.Guests.length, guests.length);
  const valid = new Set(backup.weds.flatMap((w) => w.events.map((e) => e.id)));
  const invs = guests.flatMap((g) => Object.entries(g.ev).filter(([k]) => valid.has(k)).map(([, v]) => v));
  assert.equal(s.Invitations.length, invs.length);
  assert.equal(s.Invitations.filter((r) => r.RSVP === 'Confirmed').length, invs.filter((v) => v === 2).length);
  assert.equal(s.Sent_Log.length, guests.filter((g) => g.sent).length);
  assert.ok(s.Sent_Log.every((r) => r.Action === 'Imported (date unknown)' && r.Device === 'Laptop'));
  assert.ok(s.Weddings[0]['Invitation image file ID'].startsWith('file'), 'image saved to Drive, ID in the sheet');
  assert.equal((await (await fetch(env.srv.apiUrl.replace('/exec', '/__drive'))).json()).files, 3);
});

test('importing the same backup again is caught and skipped', async () => {
  const p = laptop.page;
  await tab(p, 'settings');
  await p.click('[data-act=impCancel]');
  await p.setInputFiles('[data-chg=impFile]', FIXTURE);
  await p.waitForSelector('text=Dry run: nothing has been written yet.');
  const t = await text(p, '#impcard');
  assert.match(t, /Already in the sheet/);
  assert.match(t, /This will create 0 weddings/);
  assert.ok(await p.isDisabled('[data-act=impGo]'));
  await p.click('[data-act=impCancel]');
});

async function oldApp() {
  const ctx = await env.browser.newContext({ viewport: { width: 1366, height: 900 } });
  // Load the backup before the old app's own script runs (it saves over localStorage when a page is left).
  await ctx.addInitScript((b) => { window.print = () => {}; localStorage.setItem('wgm', b); }, backupText);
  const page = await ctx.newPage();
  await page.goto(OLD_APP);
  return page;
}

const toText = (p, html) => p.evaluate((h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/\s+/g, ' ').trim(); }, html);
const lastPrint = async (p) => toText(p, await p.evaluate(() => window.__printed[window.__printed.length - 1]));

test('dashboard numbers match the old app', async () => {
  old = await oldApp();
  const oldTiles = await old.$$eval('.tiles .tile', (els) => els.map((e) => e.textContent.trim()));
  const p = laptop.page;
  await p.selectOption('#ws', backup.weds[0].id);
  await tab(p, 'dash');
  const newTiles = await p.$$eval('.tiles .tile', (els) => els.map((e) => e.firstChild.textContent + e.childNodes[1].textContent));
  assert.deepEqual(newTiles, oldTiles);
  const oldChart = await old.$eval('.card', (e) => e.textContent.replace(/\s+/g, ' '));
  const newChart = await p.$eval('#v .card', (e) => e.textContent.replace(/\s+/g, ' '));
  assert.equal(newChart, oldChart, 'confirmation overview');
  await p.waitForFunction(() => document.querySelectorAll('.hero .ph img').length === 2, null, { timeout: 10000 });
  await shot(p, 'laptop-dashboard');
});

test('every WhatsApp link matches the old app (all events)', async () => {
  const w = backup.weds[0];
  const oldLinks = await old.evaluate(() => W().guests.filter((g) => g.phone).map((g) => [g.id, waLink(g)]));
  const newLinks = await appEval(laptop.page, (store, state, message, wid) => {
    const c = store.ctx(wid);
    return c.guests.filter((g) => g.phone).map((g) => [g.id, message.waLink(c.w, g, c.invited(g))]);
  }, w.id);
  assert.equal(newLinks.length, oldLinks.length);
  assert.deepEqual(newLinks, oldLinks);
});

test('printouts match the old app: labels, confirmed lists, invite list', async () => {
  const p = laptop.page;
  const e0 = backup.weds[0].events[0].id;
  const oldPrints = await old.evaluate((eid) => {
    const out = {};
    const pa = () => document.getElementById('pa').textContent.replace(/\s+/g, ' ').trim();
    printLabels(); out.labels = pa();
    printAll(); out.all = pa();
    printConf(eid); out.event = pa();
    evSel = ''; sf = ''; printList(); out.list = pa();
    sf = 's'; printList(); out.listSent = pa();
    return out;
  }, e0);
  await tab(p, 'invite');
  await p.click('[data-act=printLabels]');
  assert.equal(await lastPrint(p), oldPrints.labels, 'address labels');
  assert.ok(oldPrints.labels.length > 100);
  await tab(p, 'confirmed');
  await p.click('[data-act=printAll]');
  assert.equal(await lastPrint(p), oldPrints.all, 'combined confirmed list');
  await p.click(`[data-act=printConf][data-e="${e0}"]`);
  assert.equal(await lastPrint(p), oldPrints.event, 'per-event confirmed list');
  await tab(p, 'list');
  await p.click('[data-act=printList]');
  assert.equal(await lastPrint(p), oldPrints.list, 'invite list');
  await p.selectOption('#sf', 's');
  await p.click('[data-act=printList]');
  assert.equal(await lastPrint(p), oldPrints.listSent, 'invite list, sent only');
  await p.selectOption('#sf', '');
});

test('Confirmed and Invite list screens match the old app', async () => {
  const p = laptop.page;
  await old.evaluate(() => { tab = 'confirmed'; evSel = ''; render(); });
  await tab(p, 'confirmed');
  const o = await old.$eval('#v', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  const n = await p.$eval('#v', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  assert.equal(n, o);
  await old.evaluate(() => { tab = 'list'; sf = ''; render(); });
  await tab(p, 'list');
  const ol = await old.$eval('#v', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  const nl = (await p.$eval('#v', (e) => e.textContent.replace(/\s+/g, ' ').trim()))
    .replace(' With All events, Sent means every invitation for that guest has gone. Not sent includes guests with an event still to send.', '');
  assert.equal(nl, ol);
});

test('no errors in the browser console', async () => {
  assert.deepEqual(laptop.page.errors, []);
});

await run('Import and old-app parity');
await env.close();
