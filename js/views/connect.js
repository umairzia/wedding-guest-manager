import * as conn from '../conn.js';
import * as sync from '../sync.js';
import { on } from '../ui.js';
import { $, esc, isIOS } from '../util.js';

let msg = '';
let busy = false;

const standalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

export function connect() {
  const setupUrl = conn.fromSetupLink(location.href);
  const iosBrowser = isIOS() && !standalone();
  return `<div class="card connect"><h2>Welcome to Wedding Guest Manager</h2>
  ${iosBrowser ? `<div class="card warnc"><b>On iPad or iPhone, first add the app to your Home Screen:</b><ol><li>Tap the Share button (a square with an arrow pointing up).</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Close Safari and open the <b>Shaadi Guests</b> icon. Connect there.</li></ol></div>` : ''}
  ${setupUrl
    ? '<p class="okmsg">✓ Your setup link has been recognised. Just type the passcode and your name.</p>'
    : `<p>Open the setup link you were sent, or paste it here.</p>
  <label for="cu">Setup link</label><input type="text" id="cu" data-keep inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Paste the setup link">`}
  <label for="cp">Passcode</label><input type="password" id="cp" data-keep autocomplete="current-password">
  <label for="cd">Your name and this device (for example: Ali iPad)</label><input type="text" id="cd" data-keep>
  <p><button class="p" data-act="doConnect" ${busy ? 'disabled' : ''}>${busy ? 'Connecting…' : 'Connect'}</button></p>
  ${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ''}</div>`;
}

on('doConnect', async () => {
  const typed = $('#cu') ? $('#cu').value.trim() : '';
  const url = conn.fromSetupLink(location.href) || conn.fromSetupLink(typed) || typed;
  const c = { url, passcode: $('#cp').value, device: $('#cd').value.trim() };
  if (!conn.validUrl(c.url)) { msg = 'That link was not recognised. Please open the setup link you were sent, or copy and paste all of it.'; done(); return; }
  if (!c.passcode) { msg = 'Please type the passcode.'; done(); return; }
  if (!c.device) { msg = 'Please type your name and device, for example: Ali iPad.'; done(); return; }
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
