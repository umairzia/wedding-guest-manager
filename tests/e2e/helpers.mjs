// Shared browser-test helpers (Playwright + Chromium).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { PASSCODE, startServers } from '../mock/server.mjs';

const require = createRequire(import.meta.url);
export const { chromium, devices } = require('playwright');

export const OUT = new URL('../output/', import.meta.url).pathname;
fs.mkdirSync(OUT + 'screenshots', { recursive: true });

export const IPAD = { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
export const LAPTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

export async function setup(ports) {
  const srv = await startServers(ports);
  const browser = await chromium.launch();
  return { srv, browser, close: async () => { await browser.close(); await srv.close(); } };
}

/**
 * A "device": its own browser profile (own IndexedDB), with window.open,
 * window.print and dialogs recorded so tests can check them.
 */
export async function device(env, name, profile = LAPTOP, { connect = true } = {}) {
  const ctx = await env.browser.newContext({ ...profile, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__opened = [];
    window.__printed = [];
    window.open = (u) => { window.__opened.push(u); return null; };
    window.print = () => { window.__printed.push(document.getElementById('pa').innerHTML); };
  });
  const page = await ctx.newPage();
  page.errors = [];
  page.dialogs = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  page.on('dialog', async (d) => { page.dialogs.push(d.message()); await d.accept(); });
  await page.goto(env.srv.appUrl);
  if (connect) {
    await page.fill('#cu', env.srv.apiUrl);
    await page.fill('#cp', PASSCODE);
    await page.fill('#cd', name);
    await page.click('[data-act=doConnect]');
    await page.waitForFunction(() => !document.querySelector('#cu'), null, { timeout: 15000 });
    await synced(page);
  }
  return { ctx, page, name };
}

/** Presses Sync now and waits for "Synced". */
export async function syncNow(page) {
  await page.click('#sv');
  await synced(page);
}

export async function synced(page, timeout = 15000) {
  await page.waitForFunction(() => document.querySelector('#st').textContent === 'Synced', null, { timeout });
}

export async function sheet(env) {
  return (await fetch(env.srv.apiUrl.replace('/exec', '/__dump'))).json();
}

export async function typeInSheet(env, body) {
  const r = await fetch(env.srv.apiUrl.replace('/exec', '/__type'), { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error('sheet edit failed');
}

export async function control(env, body) {
  return (await fetch(env.srv.apiUrl.replace('/exec', '/__control'), { method: 'POST', body: JSON.stringify(body) })).json();
}

export const tab = (page, id) => page.click(`#nav [data-tab=${id}]`);

export async function shot(page, name) {
  await page.screenshot({ path: OUT + 'screenshots/' + name + '.png', fullPage: true });
}

/** The app's own modules, for reading what the screen is based on. */
export function appEval(page, fn, arg) {
  return page.evaluate(async ([src, a]) => {
    const store = await import('/js/store.js');
    const state = await import('/js/state.js');
    const message = await import('/js/message.js');
    // eslint-disable-next-line no-new-func
    return new Function('store', 'state', 'message', 'a', 'return (' + src + ')(store, state, message, a)')(store, state, message, a);
  }, [fn.toString(), arg]);
}

export const text = async (page, sel) => (await page.textContent(sel)).replace(/\s+/g, ' ').trim();
