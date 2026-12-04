// Two devices editing at once, and going offline and reconnecting.
import { assert, run, test } from '../lib/t.mjs';
import { IPAD, LAPTOP, appEval, device, setup, sheet, shot, synced, syncNow, tab, text } from './helpers.mjs';

const env = await setup({ appPort: 8580, apiPort: 8581 });
let ipad, laptop, A, B;

const guestId = (page, name) => appEval(page, (store, state, m, n) => store.guestsOf(state.ui.cur).find((g) => g.name === n).id, name);
const guestRow = async (name) => (await sheet(env)).Guests.find((g) => g.Name === name);

async function editGuest(page, id, fields) {
  await tab(page, 'guests');
  await page.click(`[data-act=editG][data-id="${id}"]`);
  await page.waitForSelector('#gform h2:has-text("Edit guest")');
  for (const [sel, v] of Object.entries(fields)) await page.fill(sel, v);
  await page.click('[data-act=saveG]');
  await page.waitForSelector('#gform h2:has-text("Add guest")');
}

test('laptop sets up a wedding; the iPad sees it after syncing', async () => {
  laptop = await device(env, 'Laptop', LAPTOP);
  ipad = await device(env, 'iPad', IPAD);
  const p = laptop.page;
  await p.click('#nw');
  await p.fill('#sb', 'Hina');
  await p.fill('#sg', 'Bilal');
  await tab(p, 'guests');
  for (const [name, phone] of [['Test Family A (sample)', '0300-0000001'], ['Test Family B (sample)', '0300-0000002']]) {
    await p.fill('#gn', name);
    await p.fill('#gp', phone);
    await p.click('[data-act=tickAll][data-v="1"]');
    await p.click('[data-act=saveG]');
    await p.waitForSelector(`.row:has-text("${name}")`);
  }
  await syncNow(p);
  await syncNow(ipad.page);
  await tab(ipad.page, 'guests');
  assert.match(await text(ipad.page, '#v'), /Guest list \(2 · 2 people\)/);
  assert.equal(await text(ipad.page, '#sub'), 'Hina & Bilal · date not set');
  A = await guestId(p, 'Test Family A (sample)');
  B = await guestId(p, 'Test Family B (sample)');
});

test('different guests edited on each device at the same time: both kept', async () => {
  await editGuest(ipad.page, A, { '#gp': '0300-1111111' });
  await editGuest(laptop.page, B, { '#gm': '5' });
  await Promise.all([syncNow(ipad.page), syncNow(laptop.page)]);
  await Promise.all([syncNow(ipad.page), syncNow(laptop.page)]);
  assert.equal((await guestRow('Test Family A (sample)')).Phone, '0300-1111111');
  assert.equal((await guestRow('Test Family B (sample)')).Members, 5);
  for (const d of [ipad, laptop]) {
    const g = await appEval(d.page, (store, s, m, ids) => ids.map((id) => [store.guest(id).phone, store.guest(id).members]), [A, B]);
    assert.deepEqual(g, [['0300-1111111', 1], ['0300-0000002', 5]], d.name);
  }
});

test('same guest, different details, both offline: both changes kept', async () => {
  await ipad.ctx.setOffline(true);
  await laptop.ctx.setOffline(true);
  await editGuest(ipad.page, A, { '#ga': 'House 9, Sample Road' });
  await editGuest(laptop.page, A, { '#gm': '3' });
  assert.match(await text(ipad.page, '#st'), /^Offline · 1 change waiting$/);
  await ipad.ctx.setOffline(false);
  await synced(ipad.page);
  await laptop.ctx.setOffline(false);
  await synced(laptop.page);
  const row = await guestRow('Test Family A (sample)');
  assert.deepEqual([row.Address, row.Members], ['House 9, Sample Road', 3]);
});

test('same detail changed on both: no silent overwrite, "Needs your decision"', async () => {
  await ipad.ctx.setOffline(true);
  await laptop.ctx.setOffline(true);
  await editGuest(ipad.page, A, { '#gp': '0300-2222222' });
  await editGuest(laptop.page, A, { '#gp': '0300-3333333' });
  await ipad.ctx.setOffline(false);
  await synced(ipad.page);
  await laptop.ctx.setOffline(false);
  await synced(laptop.page);
  assert.equal((await guestRow('Test Family A (sample)')).Phone, '0300-2222222', 'first to reach the sheet stays');
  await laptop.page.waitForSelector('text=Needs your decision (1)');
  const t = await text(laptop.page, '.warnc');
  assert.match(t, /Test Family A \(sample\): Phone\s*In the sheet: 0300-2222222\s*On this device: 0300-3333333/);
  await shot(laptop.page, 'laptop-conflict');
  await laptop.page.click('[data-act=cfMine]');
  await syncNow(laptop.page);
  assert.equal((await guestRow('Test Family A (sample)')).Phone, '0300-3333333');
  await laptop.page.waitForSelector('.warnc', { state: 'detached' });
  await syncNow(ipad.page);
  assert.equal(await appEval(ipad.page, (store, s, m, id) => store.guest(id).phone, A), '0300-3333333');
});

test('"Keep sheet" drops this device\'s value', async () => {
  await ipad.ctx.setOffline(true);
  await laptop.ctx.setOffline(true);
  await editGuest(ipad.page, B, { '#gn': 'Test Family B renamed (sample)' });
  await editGuest(laptop.page, B, { '#gn': 'Test Family B other (sample)' });
  await ipad.ctx.setOffline(false);
  await synced(ipad.page);
  await laptop.ctx.setOffline(false);
  await synced(laptop.page);
  await laptop.page.waitForSelector('text=Needs your decision (1)');
  await laptop.page.click('[data-act=cfKeep]');
  await syncNow(laptop.page);
  assert.equal(await appEval(laptop.page, (store, s, m, id) => store.guest(id).name, B), 'Test Family B renamed (sample)');
});

test('deleted on one device while edited on the other: delete wins, with a note', async () => {
  await laptop.ctx.setOffline(true);
  await editGuest(laptop.page, B, { '#gm': '7' });
  await tab(ipad.page, 'guests');
  await ipad.page.click(`[data-act=delG][data-id="${B}"]`);
  await syncNow(ipad.page);
  await laptop.ctx.setOffline(false);
  await synced(laptop.page);
  await laptop.page.waitForSelector('.notec');
  assert.match(await text(laptop.page, '.notec'), /was not saved: it was deleted on another device or in the sheet/);
  assert.equal(await appEval(laptop.page, (store, s, m, id) => !!store.guest(id), B), false);
  await laptop.page.click('[data-act=ntOk]');
  await laptop.page.waitForSelector('.notec', { state: 'detached' });
});

test('both devices mark the same guest as sent: both sends logged, no duplicates', async () => {
  for (const d of [ipad, laptop]) {
    await tab(d.page, 'invite');
    await d.ctx.setOffline(true);
    await d.page.check(`[data-chg=tick][data-g="${A}"]`);
  }
  for (const d of [ipad, laptop]) { await d.ctx.setOffline(false); await synced(d.page); }
  await syncNow(ipad.page);
  await syncNow(laptop.page);
  const log = (await sheet(env)).Sent_Log;
  assert.deepEqual(log.map((r) => r.Device).sort(), ['Laptop', 'iPad']);
  const n = await appEval(ipad.page, (store) => store.log().length);
  assert.equal(n, 2);
});

test('offline: the app opens from the device, keeps changes, and syncs when back online', async () => {
  const p = ipad.page;
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await synced(p);
  await ipad.ctx.setOffline(true);
  await tab(p, 'guests');
  await p.fill('#gn', 'Added offline (sample)');
  await p.click('[data-act=tickAll][data-v="1"]');
  await p.click('[data-act=saveG]');
  await p.waitForSelector('.row:has-text("Added offline (sample)")');
  const mehndi = await appEval(p, (store, state) => store.eventsOf(state.ui.cur)[0].id);
  await p.click(`[data-act=rsvp][data-g="${A}"][data-e="${mehndi}"]`);
  await p.waitForFunction(() => /^Offline · \d+ changes waiting$/.test(document.querySelector('#st').textContent));
  const waiting = await text(p, '#st');
  await p.reload();
  await p.waitForSelector('#nav button');
  assert.equal(await text(p, '#st'), waiting, 'still waiting after reopening offline');
  await tab(p, 'guests');
  assert.match(await text(p, '#v'), /Added offline \(sample\)/);
  await shot(p, 'ipad-offline');
  assert.equal((await sheet(env)).Guests.some((g) => g.Name === 'Added offline (sample)'), false, 'not in the sheet yet');
  await ipad.ctx.setOffline(false);
  await synced(p);
  const s = await sheet(env);
  assert.ok(s.Guests.some((g) => g.Name === 'Added offline (sample)'));
  assert.equal(s.Invitations.find((r) => r['Guest name'] === 'Test Family A (sample)' && r.Event === 'Mehndi').RSVP, 'Confirmed');
});

test('script unreachable: changes wait, status explains, then catches up', async () => {
  const p = laptop.page;
  await fetch(env.srv.apiUrl.replace('/exec', '/__control'), { method: 'POST', body: JSON.stringify({ down: true }) });
  await editGuest(p, A, { '#gm': '6' });
  await p.waitForFunction(() => /Sync problem/.test(document.querySelector('#st').textContent), null, { timeout: 15000 });
  await p.click('#st');
  assert.match(await text(p, '#modal'), /Changes waiting on this device: 1/);
  await p.click('#modal button:has-text("Close")');
  await fetch(env.srv.apiUrl.replace('/exec', '/__control'), { method: 'POST', body: JSON.stringify({ down: false }) });
  await syncNow(p);
  assert.equal((await guestRow('Test Family A (sample)')).Members, 6);
});

test('no errors in either browser console', async () => {
  console.log('  messages seen:', ipad.page.messages, laptop.page.messages, ipad.page.errors.slice(0, 3), laptop.page.errors.slice(0, 3), laptop.page.dialogs.slice(0, 3));
  const filter = (errs) => errs.filter((e) => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|ERR_EMPTY_RESPONSE|ERR_CONNECTION/.test(e));
  assert.deepEqual(filter(ipad.page.errors), []);
  assert.deepEqual(filter(laptop.page.errors), []);
});

await run('Two devices, offline and reconnecting');
await env.close();
