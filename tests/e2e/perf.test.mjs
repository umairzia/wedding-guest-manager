// Speed with 300 guests: import, every tab, typical taps.
import fs from 'node:fs';
import { assert, run, test } from '../lib/t.mjs';
import { makeBackup } from '../fixtures/make-sample-backup.mjs';
import { IPAD, OUT, appEval, device, setup, sheet, synced } from './helpers.mjs';

const env = await setup({ appPort: 8680, apiPort: 8681 });
const file = OUT + 'backup-300.json';
const b = await makeBackup(300);
fs.writeFileSync(file, JSON.stringify(b));
let d;
const timings = {};

/** Time from a tap to the screen being drawn, measured inside the page. */
const timeTap = (page, selector) => page.evaluate(async (sel) => {
  const el = document.querySelector(sel);
  const t0 = performance.now();
  el.click();
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  return Math.round(performance.now() - t0);
}, selector);

test('import 300 guests (plus a second wedding)', async () => {
  d = await device(env, 'iPad', IPAD);
  const p = d.page;
  await p.setInputFiles('[data-chg=impFile]', file);
  const t0 = Date.now();
  await p.click('[data-act=impGo]');
  await p.waitForSelector('#modal >> text=Import finished', { timeout: 60000 });
  await p.click('#modal button');
  await synced(p);
  timings.import = Date.now() - t0;
  const s = await sheet(env);
  assert.equal(s.Guests.length, 302);
});

test('every tab draws quickly with 300 guests (iPad-sized screen)', async () => {
  const p = d.page;
  await p.selectOption('#ws', b.weds[0].id);
  for (const id of ['dash', 'guests', 'invite', 'list', 'confirmed', 'sent', 'settings', 'dash']) {
    const ms = await timeTap(p, `#nav [data-tab=${id}]`);
    timings['tab ' + id] = Math.max(timings['tab ' + id] || 0, ms);
    assert.ok(ms < 500, `${id} took ${ms} ms`);
  }
});

test('typical taps stay quick: confirm a guest, save a guest, mark sent', async () => {
  const p = d.page;
  await p.click('#nav [data-tab=guests]');
  const chip = await p.$('[data-act=rsvp]');
  const sel = `[data-act=rsvp][data-g="${await chip.getAttribute('data-g')}"][data-e="${await chip.getAttribute('data-e')}"]`;
  timings['toggle confirmed'] = await timeTap(p, sel);
  await p.fill('#gn', 'Speed test guest (sample)');
  await p.click('[data-act=tickAll][data-v="1"]');
  timings['save guest'] = await timeTap(p, '[data-act=saveG]');
  await p.click('#nav [data-tab=invite]');
  const tick = await p.$('[data-chg=tick]:not(:checked)');
  const t0 = Date.now();
  await tick.check();
  timings['tick sent'] = Date.now() - t0;
  for (const k of ['toggle confirmed', 'save guest']) assert.ok(timings[k] < 500, `${k} took ${timings[k]} ms`);
  await synced(p);
});

test('a full sync of the whole sheet with 300 guests', async () => {
  const p = d.page;
  const t0 = Date.now();
  await p.click('#sv');
  await synced(p);
  timings['full sync (local stand-in)'] = Date.now() - t0;
  const n = await appEval(p, (store) => store.allGuests().length);
  assert.equal(n, 303);
});

test('no errors in the browser console', async () => {
  assert.deepEqual(d.page.errors, []);
  console.log('  timings (ms): ' + JSON.stringify(timings));
  fs.writeFileSync(OUT + 'timings.json', JSON.stringify(timings, null, 1));
});

await run('Speed with 300 guests');
await env.close();
