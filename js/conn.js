// The connection to the sheet for this device: web app URL, passcode and
// device name. Stored only on this device, never in the code or the repo.

import * as api from './api.js';
import * as db from './db.js';
import * as sync from './sync.js';

export async function load() {
  const c = await db.kvGet('conn');
  api.setConn(c || null);
  return c || null;
}

export async function save(c) {
  await db.kvSet('conn', c);
  api.setConn(c);
}

export const get = () => api.getConn();

/** Checks a URL and passcode against the script before saving them. */
export async function test(c) {
  return api.call('ping', {}, { conn: c, timeout: 30000 });
}

export async function disconnect() {
  api.setConn(null);
  await db.clearAll();
  await sync.forget();
}

export function validUrl(u) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u) ||
    /^https:\/\/script\.google\.com\/a\/macros\/[^/]+\/s\/[A-Za-z0-9_-]+\/exec$/.test(u) ||
    /^http:\/\/(localhost|127\.0\.0\.1):\d+\/exec$/.test(u); // local testing only
}
