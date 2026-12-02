import * as conn from '../conn.js';
import * as sync from '../sync.js';
import { on } from '../ui.js';
import { $, esc } from '../util.js';

let msg = '';
let busy = false;

export function connect() {
  return `<div class="card connect"><h2>Connect to your Google Sheet</h2>
  <p>Do this once on each device. The README in the GitHub repository explains where to find the web app URL and how to set the passcode.</p>
  <label for="cu">Web app URL (ends with /exec)</label><input type="text" id="cu" data-keep inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://script.google.com/macros/s/.../exec">
  <label for="cp">Passcode</label><input type="password" id="cp" data-keep autocomplete="current-password">
  <label for="cd">Name of this device (shown in the sheet, e.g. iPad or Laptop)</label><input type="text" id="cd" data-keep placeholder="iPad">
  <p><button class="p" data-act="doConnect" ${busy ? 'disabled' : ''}>${busy ? 'Connecting…' : 'Connect'}</button></p>
  ${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ''}
  <p class="mu small">On the iPad, add the app to your Home Screen first and connect from there: the Home Screen app keeps its own data, separate from Safari.</p></div>`;
}

on('doConnect', async () => {
  const c = { url: $('#cu').value.trim(), passcode: $('#cp').value, device: $('#cd').value.trim() };
  if (!conn.validUrl(c.url)) { msg = 'That does not look like an Apps Script web app URL. It starts with https://script.google.com/macros/s/ and ends with /exec.'; done(); return; }
  if (!c.passcode) { msg = 'Enter the passcode.'; done(); return; }
  if (!c.device) { msg = 'Give this device a name, for example iPad or Laptop.'; done(); return; }
  busy = true; msg = ''; done();
  try {
    await conn.test(c);
    await conn.save(c);
    busy = false;
    msg = '';
    window.dispatchEvent(new Event('wgm:connected'));
    sync.syncNow({ full: true });
  } catch (e) {
    busy = false;
    msg = e.message;
    done();
  }
});

function done() { window.dispatchEvent(new Event('wgm:render')); }
