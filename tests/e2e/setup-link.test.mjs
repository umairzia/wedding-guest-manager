// Connecting another person with a setup link (they type only the passcode),
// and the iPhone/iPad Home Screen hint.
import { assert, run, test } from '../lib/t.mjs';
import { IPAD, LAPTOP, device, setup, synced, syncNow, tab, text } from './helpers.mjs';
import { PASSCODE } from '../mock/server.mjs';

const env = await setup({ appPort: 8880, apiPort: 8881 });
let owner, link;

test('owner copies a setup link from Settings', async () => {
  owner = await device(env, 'Laptop', LAPTOP);
  await owner.page.click('#nw');
  await owner.page.fill('#sb', 'Hina');
  await syncNow(owner.page);
  await tab(owner.page, 'settings');
  await owner.page.click('[data-act=copySetup]');
  await owner.page.waitForSelector('#modal textarea');
  link = await owner.page.inputValue('#modal textarea');
  assert.ok(link.startsWith(env.srv.appUrl + '#setup='), link);
  assert.match(await text(owner.page, '#modal'), /send that separately/);
  await owner.page.click('#modal button');
});

test('a new person opens the setup link and types only the passcode and their name', async () => {
  const ctx = await env.browser.newContext(LAPTOP);
  const p = await ctx.newPage();
  await p.goto(link);
  assert.equal(await p.$('#cu'), null, 'no link box to fill in');
  assert.match(await text(p, '#v'), /Your setup link has been recognised/);
  await p.fill('#cp', PASSCODE);
  await p.fill('#cd', 'Ali Laptop');
  await p.click('[data-act=doConnect]');
  await synced(p);
  await p.waitForSelector('#nav button');
  assert.match(await text(p, '#sub'), /^Hina & Groom/);
  await ctx.close();
});

test('a pasted setup link also works, and a wrong one is explained', async () => {
  const ctx = await env.browser.newContext(LAPTOP);
  const p = await ctx.newPage();
  await p.goto(env.srv.appUrl);
  await p.fill('#cu', 'hello');
  await p.fill('#cp', PASSCODE);
  await p.fill('#cd', 'Test');
  await p.click('[data-act=doConnect]');
  assert.match(await text(p, '.err'), /That link was not recognised/);
  assert.equal(await p.inputValue('#cp'), PASSCODE, 'what was typed is kept after an error');
  assert.equal(await p.inputValue('#cd'), 'Test');
  await p.fill('#cu', link);
  await p.click('[data-act=doConnect]');
  try { await synced(p); } catch (e) { throw new Error('status=' + await p.textContent('#st') + ' view=' + (await text(p, '#v')).slice(0, 300)); }
  await ctx.close();
});

test('iPad Safari: Home Screen hint shown, no manifest (so the Home Screen icon keeps the setup link)', async () => {
  const ua = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const ctx = await env.browser.newContext({ ...IPAD, userAgent: ua });
  const p = await ctx.newPage();
  await p.goto(link);
  assert.match(await text(p, '#v'), /first add the app to your Home Screen/);
  assert.equal(await p.$('link[rel=manifest]'), null);
  await ctx.close();
  const desk = await env.browser.newContext(LAPTOP);
  const d = await desk.newPage();
  await d.goto(env.srv.appUrl);
  assert.ok(await d.$('link[rel=manifest]'), 'laptop and Android keep the manifest');
  assert.doesNotMatch(await text(d, '#v'), /Home Screen/);
  await desk.close();
});

await run('Setup link for another person');
await env.close();
