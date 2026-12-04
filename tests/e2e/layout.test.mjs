// iPad portrait and laptop layouts: every tab, touch sizes, no sideways
// scrolling, 16px inputs. Screenshots go to tests/output/screenshots/.
import { assert, run, test } from '../lib/t.mjs';
import { IPAD, LAPTOP, device, setup, shot, synced, tab } from './helpers.mjs';

const FIXTURE = new URL('../fixtures/sample-backup.json', import.meta.url).pathname;
const TABS = ['dash', 'guests', 'invite', 'list', 'confirmed', 'sent', 'settings'];
const env = await setup({ appPort: 8780, apiPort: 8781 });
let ipad, laptop;

async function importSample(page) {
  await page.setInputFiles('[data-chg=impFile]', FIXTURE);
  await page.click('[data-act=impGo]');
  await page.waitForSelector('#modal >> text=Import finished', { timeout: 30000 });
  await page.click('#modal button');
  await synced(page);
}

async function checkTab(page, id, prefix) {
  await tab(page, id);
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 0, `${id}: page scrolls sideways by ${overflow}px`);
  await shot(page, `${prefix}-${id}`);
}

test('iPad portrait (820 x 1180, touch): every tab fits, screenshots taken', async () => {
  ipad = await device(env, 'iPad', IPAD);
  await importSample(ipad.page);
  await ipad.page.waitForFunction(() => document.querySelectorAll('.hero .ph img').length === 2, null, { timeout: 10000 });
  for (const id of TABS) await checkTab(ipad.page, id, 'ipad');
});

test('iPad: buttons and boxes are at least 44px tall; inputs are 16px (no zoom)', async () => {
  const p = ipad.page;
  for (const id of ['guests', 'invite', 'settings', 'sent']) {
    await tab(p, id);
    const small = await p.evaluate(() => [...document.querySelectorAll('#v button, #v select, #v input[type=text], #v input[type=tel], #v input[type=number], #v input[type=search], #nav button, header button, header select')]
      .filter((e) => e.offsetParent)
      .map((e) => [e.tagName + '#' + (e.id || e.dataset.act || '') + ' ' + (e.tagName === 'SELECT' ? '' : e.textContent.trim().slice(0, 20)), Math.round(e.getBoundingClientRect().height)])
      .filter(([, h]) => h < 44));
    assert.equal(JSON.stringify(small), '[]', id);
    const fonts = await p.evaluate(() => [...document.querySelectorAll('#v input, #v select, #v textarea')].filter((e) => e.offsetParent && e.type !== 'checkbox' && e.type !== 'file').map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((f) => f < 16));
    assert.deepEqual(fonts, [], id + ' inputs under 16px');
  }
  await tab(p, 'guests');
  const cb = await p.evaluate(() => document.querySelector('#v input[type=checkbox]').getBoundingClientRect().height);
  assert.ok(cb >= 24);
});

test('iPad: safe-area padding and the Home Screen settings are in place', async () => {
  const p = ipad.page;
  const css = await p.evaluate(() => [...document.styleSheets].filter((s) => s.href && s.href.startsWith(location.origin)).flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n'));
  assert.match(css, /safe-area-inset-top/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /safe-area-inset-left/);
  const meta = await p.evaluate(() => ({
    viewport: document.querySelector('meta[name=viewport]').content,
    capable: document.querySelector('meta[name=apple-mobile-web-app-capable]').content,
    title: document.querySelector('meta[name=apple-mobile-web-app-title]').content,
    icon: document.querySelector('link[rel=apple-touch-icon]').href,
    theme: document.querySelector('meta[name=theme-color]').content
  }));
  assert.match(meta.viewport, /viewport-fit=cover/);
  assert.equal(meta.capable, 'yes');
  assert.equal(meta.title, 'Shaadi Guests');
  assert.equal(meta.theme, '#9b1b30');
  assert.equal((await fetch(meta.icon)).status, 200);
  const manifest = await (await fetch(env.srv.appUrl + 'manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
});

test('iPad: dark mode follows the device setting', async () => {
  await ipad.page.emulateMedia({ colorScheme: 'dark' });
  await tab(ipad.page, 'dash');
  assert.equal(await ipad.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(17, 26, 23)');
  await shot(ipad.page, 'ipad-dash-dark');
  await ipad.page.emulateMedia({ colorScheme: 'light' });
});

test('laptop (1440 x 900): side menu, every tab fits, screenshots taken', async () => {
  laptop = await device(env, 'Laptop', LAPTOP);
  const nav = await laptop.page.evaluate(() => getComputedStyle(document.querySelector('#nav')).flexDirection);
  assert.equal(nav, 'column');
  for (const id of TABS) await checkTab(laptop.page, id, 'laptop');
});

test('narrow window (iPad split view, 600px): menu moves to the top and nothing scrolls sideways', async () => {
  const ctx = await env.browser.newContext({ viewport: { width: 600, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(env.srv.appUrl);
  await page.fill('#cu', env.srv.apiUrl);
  await page.fill('#cp', 'sample-passcode-123');
  await page.fill('#cd', 'Narrow');
  await page.click('[data-act=doConnect]');
  await synced(page);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#nav')).flexDirection), 'row');
  for (const id of TABS) await checkTab(page, id, 'narrow');
});

test('no errors in the browser console', async () => {
  assert.deepEqual(ipad.page.errors, []);
  assert.deepEqual(laptop.page.errors, []);
});

await run('Layouts: iPad portrait, laptop, narrow');
await env.close();
