// Small shared helpers: escaping, dates, IDs, phone numbers, files.

export const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DATE_HINT = 'Enter the date as dd-mmm-yyyy, for example 15-Dec-2026.';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

export const esc = (t) =>
  String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const pad = (n) => String(n).padStart(2, '0');

/** yyyy-mm-dd -> dd-mmm-yyyy ("date not set" when empty), as in the old app. */
export function fd(d) {
  if (!d) return 'date not set';
  const p = d.split('-');
  return p[2] + '-' + MO[p[1] - 1] + '-' + p[0];
}

/** Same as fd but blank when empty (for input boxes). */
export const fdInput = (d) => (d ? fd(d) : '');

/** Reads a typed date (15-Dec-2026, 15/12/2026, 15 Dec 2026...). Returns yyyy-mm-dd, '' if empty, null if invalid. */
export function parseDate(v) {
  v = String(v || '').trim();
  if (!v) return '';
  const M = MO.map((x) => x.toLowerCase());
  const m = v.match(/^(\d{1,2})[-\/ .](\w{3,9}|\d{1,2})[-\/ .](\d{4})$/);
  if (!m) return null;
  const mo = /^\d+$/.test(m[2]) ? +m[2] - 1 : M.indexOf(m[2].slice(0, 3).toLowerCase());
  const d = +m[1], y = +m[3], t = new Date(y, mo, d);
  if (mo < 0 || t.getMonth() !== mo || t.getDate() !== d) return null;
  return y + '-' + pad(mo + 1) + '-' + pad(d);
}

/** ISO timestamp -> local yyyy-mm-dd */
export function localYmd(iso) {
  const d = new Date(iso);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/** ISO timestamp -> dd-mmm-yyyy hh:mm (local time) */
export function fdt(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return fd(localYmd(iso)) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

export const todayYmd = () => localYmd(new Date().toISOString());

/** Random readable ID such as G-7K3P9QXA (no 0/O/1/I to avoid mix-ups). */
export function uid(prefix) {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const b = crypto.getRandomValues(new Uint8Array(8));
  let s = '';
  for (const x of b) s += A[x & 31];
  return prefix + '-' + s;
}

/** WhatsApp number as in the old app: digits only, drop a 00 prefix, or replace a leading 0 with the country code. */
export function waNumber(phone, cc) {
  let p = String(phone || '').replace(/\D/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  else if (p.startsWith('0')) p = String(cc || '') + p.slice(1);
  return p;
}

/** Last 10 digits: 0300..., +92300... and 0092300... all give the same key. */
export const phoneKey = (p) => String(p || '').replace(/\D/g, '').slice(-10);

export const title = (w) => ((w && w.bride) || 'Bride') + ' & ' + ((w && w.groom) || 'Groom');
export const memberText = (n) => n + ' member' + (n > 1 ? 's' : '');
export const people = (guests) => guests.reduce((s, g) => s + (g.members || 1), 0);

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const isIOS = () => /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Saves a file: share sheet on iPad/iPhone (as the old backup did), download elsewhere. */
export async function saveFile(name, blob) {
  const f = new File([blob], name, { type: blob.type });
  if (isIOS() && navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: name }); } catch (e) { /* cancelled */ }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
