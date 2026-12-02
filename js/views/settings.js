import * as A from '../actions.js';
import * as api from '../api.js';
import * as conn from '../conn.js';
import * as images from '../images.js';
import * as imp from '../importer.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { ui } from '../state.js';
import { modal, on, toast } from '../ui.js';
import { $, DATE_HINT, esc, fd, fdInput, fdt, parseDate, saveFile, title, todayYmd } from '../util.js';

const rerender = () => window.dispatchEvent(new Event('wgm:render'));

function phBox(w, k, label) {
  const src = images.url(w[k]);
  return `<div><label>${label} photo</label>${w[k] ? (src ? `<img src="${src}" alt="${label}" class="phprev">` : '<p class="mu">Loading…</p>') : ''}<input type="file" accept="image/*" data-chg="loadPh" data-k="${k}" aria-label="${label} photo">${w[k] ? ` <button class="d" data-act="rmImg" data-k="${k}">Remove</button>` : ''}</div>`;
}

export function settings(c) {
  if (!c || !c.w) return importCard() + deviceCard();
  const w = c.w;
  const img = images.url(w.img);
  return `<div class="card"><h2>Wedding details</h2>
  <div class="g2"><div><label for="sb">Name of bride</label><input type="text" id="sb" value="${esc(w.bride)}" data-inp="wf" data-f="bride"></div>
  <div><label for="sg">Name of groom</label><input type="text" id="sg" value="${esc(w.groom)}" data-inp="wf" data-f="groom"></div>
  <div><label for="sd">Date of marriage</label><input type="text" id="sd" placeholder="dd-mmm-yyyy" value="${fdInput(w.date)}" data-chg="wdate"></div>
  <div><label for="sc">Country code for WhatsApp (e.g. 92)</label><input type="text" id="sc" inputmode="numeric" value="${esc(w.cc)}" data-inp="wf" data-f="cc"></div></div></div>
  <div class="card"><h2>Events</h2><p class="mu">Add each function with its date and location. Guests are invited to these events.</p>
  ${c.events.map((e) => `<div class="g3"><input type="text" id="evn-${e.id}" placeholder="Event name" aria-label="Event name" value="${esc(e.name)}" data-inp="evf" data-id="${e.id}" data-f="name">
  <input type="text" id="evd-${e.id}" placeholder="dd-mmm-yyyy" aria-label="Event date" value="${fdInput(e.date)}" data-chg="evdate" data-id="${e.id}">
  <input type="text" id="evv-${e.id}" placeholder="Location / venue" aria-label="Venue" value="${esc(e.venue)}" data-inp="evf" data-id="${e.id}" data-f="venue">
  <button class="d" data-act="delEv" data-id="${e.id}" aria-label="Remove event">Remove</button></div>`).join('')}
  <button class="p" data-act="addEv">Add event</button></div>
  <div class="card"><h2>Bride and groom photos</h2><p class="mu">Shown on the dashboard of this wedding.</p><div class="g2">${phBox(w, 'bimg', 'Bride')}${phBox(w, 'gimg', 'Groom')}</div></div>
  <div class="card"><h2>Copy from another wedding</h2><p class="mu">Create a new wedding that starts with the events and guest list of an earlier one, then edit everything. Confirmations and sent status start fresh, and event dates are cleared.</p>
  <label for="cf">Copy from</label><select id="cf">${store.weddings().map((x) => `<option value="${x.id}" ${x.id === w.id ? 'selected' : ''}>${esc(title(x))} · ${fd(x.date)}</option>`).join('')}</select>
  <div class="chk"><label><input type="checkbox" id="ce" checked> Events (names and locations)</label><label><input type="checkbox" id="cg" checked> Guest list (names, members, contacts, addresses, events)</label><label><input type="checkbox" id="ci"> Invitation image</label></div>
  <button class="p" data-act="copyWed">Create new wedding from copy</button></div>
  <div class="card"><h2>Invitation image</h2><p class="mu">Upload your invitation card image. It can be attached when you send on WhatsApp.</p>${w.img ? (img ? `<img src="${img}" alt="Invitation card" class="invprev">` : '<p class="mu">Loading…</p>') : ''}<input type="file" accept="image/*" data-chg="loadImg" aria-label="Invitation image"> ${w.img ? '<button class="d" data-act="rmImg" data-k="img">Remove image</button>' : ''}</div>
  ${importCard()}
  <div class="card"><h2>Download a copy</h2><p class="mu">Your records live in your Google Sheet, and the sheet's File › Version history can undo mistakes. This button also saves a copy of every wedding, guest and sent record as a file on this device. Images stay in Drive and are not in the file.</p><button data-act="dlCopy">Download a copy</button></div>
  ${deviceCard()}
  <div class="card"><button class="d" data-act="delWed">Delete this wedding</button> <span class="mu">Removes its events and guests (copies go to the Deleted tab in the sheet; the Sent_Log keeps its records).</span></div>`;
}

/* ---------------- this device ---------------- */

function deviceCard() {
  const cn = conn.get() || {};
  const info = ui.sheetInfo;
  const theme = localStorage.getItem('wgm-theme') || 'auto';
  return `<div class="card"><h2>This device</h2>
  <div class="g2"><div><label for="dn">Device name (shown in the sheet)</label><input type="text" id="dn" value="${esc(cn.device || '')}" data-chg="devName"></div>
  <div><label for="th">Appearance</label><select id="th" data-chg="theme"><option value="auto" ${theme === 'auto' ? 'selected' : ''}>Same as this device</option><option value="light" ${theme === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${theme === 'dark' ? 'selected' : ''}>Dark</option></select></div></div>
  <p>Connected sheet: ${info && info.sheetUrl ? `<a href="${esc(info.sheetUrl)}" target="_blank" rel="noopener">${esc(info.sheetName)}</a>` : '<span class="mu">checking…</span>'}<br>
  Last synced: <span id="devLast">${sync.state.lastSync ? fdt(sync.state.lastSync) : 'not yet'}</span> · Changes waiting: <span id="devWait">${sync.pendingCount()}</span></p>
  <label for="np">New passcode (only if you changed it in the sheet)</label><div class="inl"><input type="password" id="np" autocomplete="off"><button data-act="newPass">Save passcode</button></div>
  <p><button class="p" data-act="syncNow">Sync now</button> <button data-act="copySetup">Setup link for another device</button> <button class="d" data-act="disconnect">Disconnect this device</button></p>
  <p class="mu small">The setup link connects another device or person to this sheet. They also need the passcode, so send that separately.</p></div>`;
}

on('devName', async (el) => {
  const v = el.value.trim();
  if (!v) { el.value = conn.get().device; return; }
  await conn.save({ ...conn.get(), device: v });
  toast('Device name saved');
});

on('copySetup', async () => {
  const link = conn.setupLinkFor((conn.get() || {}).url);
  let copied = false;
  try { await navigator.clipboard.writeText(link); copied = true; } catch (e) { /* show it instead */ }
  modal({
    title: 'Setup link',
    body: `<p>${copied ? 'Copied. ' : ''}Send this link to the person (or open it on the other device). They will also need the passcode: send that separately.</p><textarea rows="4" readonly onclick="this.select()">${esc(link)}</textarea>`
  });
});

on('theme', (el) => {
  localStorage.setItem('wgm-theme', el.value);
  window.dispatchEvent(new Event('wgm:theme'));
});

on('newPass', async () => {
  const p = $('#np').value;
  if (!p) return;
  const c = { ...conn.get(), passcode: p };
  try {
    await conn.test(c);
    await conn.save(c);
    toast('Passcode saved');
    sync.syncNow();
    rerender();
  } catch (e) {
    alert(e.message);
  }
});

on('syncNow', () => { A.flushTyping(); sync.syncNow({ full: true }); });

on('disconnect', async () => {
  const n = sync.pendingCount();
  const warn = n ? `\n\n${n} change${n > 1 ? 's have' : ' has'} not reached the sheet yet and will be lost.` : '';
  if (!confirm('Disconnect this device? This removes the app\'s copy of your records from this device only. The Google Sheet is not changed.' + warn)) return;
  await conn.disconnect();
  rerender();
});

/* ---------------- wedding details and events ---------------- */

on('wf', (el) => {
  if (el.dataset.f === 'cc') el.value = el.value.replace(/\D/g, '');
  A.typed('weddings', ui.cur, el.dataset.f, el.dataset.f === 'cc' ? el.value : el.value.trim());
  // The header follows the boxes as you type (the saved values catch up a moment later).
  const w = { ...store.wedding(ui.cur), bride: $('#sb').value, groom: $('#sg').value };
  const sub = $('#sub');
  if (sub) sub.textContent = title(w) + ' · ' + fd(w.date);
  const opt = $('#ws') && $('#ws').selectedOptions[0];
  if (opt) opt.textContent = title(w);
});

function dateField(el, done) {
  const v = parseDate(el.value);
  if (v === null) { alert(DATE_HINT); return; }
  el.value = fdInput(v);
  done(v);
}

on('wdate', (el) => dateField(el, (v) => A.update('weddings', ui.cur, { date: v })));
on('evf', (el) => A.typed('events', el.dataset.id, el.dataset.f, el.value.trim()));
on('evdate', (el) => dateField(el, (v) => A.update('events', el.dataset.id, { date: v })));
on('addEv', () => { A.flushTyping(); A.addEvent(ui.cur); });
on('delEv', (el) => {
  if (!confirm('Remove this event and its invitations?')) return;
  A.flushTyping();
  A.remove('events', el.dataset.id);
});

on('delWed', () => {
  if (!confirm('Delete this wedding and all its guests?')) return;
  const id = ui.cur;
  A.remove('weddings', id);
  const next = store.weddings()[0];
  ui.cur = next ? next.id : null;
  rerender();
});

on('copyWed', () => {
  const id = A.copyWedding($('#cf').value, { events: $('#ce').checked, guests: $('#cg').checked, image: $('#ci').checked });
  if (!id) return;
  ui.cur = id;
  ui.tab = 'settings';
  rerender();
  window.scrollTo(0, 0);
  alert('New wedding created. Enter the bride and groom names and dates, then edit the guests as needed.');
});

/* ---------------- images ---------------- */

async function pick(el, field, max) {
  const f = el.files && el.files[0];
  if (!f) return;
  try {
    const blob = await images.resize(f, max);
    const localId = await images.saveLocal(blob);
    await A.setImage(ui.cur, field, localId, await images.blobToBase64(blob));
    toast(navigator.onLine ? 'Image saved' : 'Image saved on this device; it uploads when you are online');
  } catch (e) {
    alert(e.message || 'Could not read that image.');
  }
  el.value = '';
}

on('loadImg', (el) => pick(el, 'img', 1100));
on('loadPh', (el) => pick(el, el.dataset.k, 500));
on('rmImg', (el) => A.update('weddings', ui.cur, { [el.dataset.k]: '' }));

/* ---------------- download a copy ---------------- */

on('dlCopy', () => {
  const data = { format: 'wgm-sheets-1', exportedAt: new Date().toISOString(), ...store.exportAll() };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  saveFile('Wedding_Guests_Copy_' + fd(todayYmd()) + '.json', blob);
});

/* ---------------- import ---------------- */

function importCard() {
  const s = ui.imp;
  let body = '';
  if (!s || s.step === 'pick') {
    body = `<p class="mu">Bring in records from the old Wedding Guest Manager. In the old app, open Settings › Backup and use <b>Save backup file</b> or <b>Copy backup text</b>. Do this from the device with your newest records. Nothing is written until you check the summary and confirm.</p>
    <label class="filebtn"><span>Choose backup file</span><input type="file" accept=".json,application/json,text/plain" data-chg="impFile"></label>
    <label for="impText">Or paste the backup text</label><textarea id="impText" rows="3" data-keep></textarea>
    <button data-act="impPaste">Check pasted text</button>
    ${s && s.error ? `<p class="err" role="alert">${esc(s.error)}</p>` : ''}`;
  } else if (s.step === 'review') {
    const sum = imp.summarise(s.parsed, s.choices, s.existing);
    const t = sum.total;
    body = `<p><b>Dry run: nothing has been written yet.</b></p>
    <div class="tw"><table class="imt"><tr><th align="left">Wedding</th><th>Events</th><th>Guests</th><th>Invitations</th><th>Confirmed</th><th>Sent flags</th><th>Images</th><th align="left">What to do</th></tr>
    ${sum.rows.map((r) => `<tr><td>${esc(r.title)}${r.date ? ' · ' + fd(r.date) : ''}${r.exists ? '<br><small class="err">Already in the sheet</small>' : ''}</td><td>${r.events}</td><td>${r.guests}</td><td>${r.invitations}</td><td>${r.confirmations}</td><td>${r.sentFlags}</td><td>${r.images}</td>
    <td><select data-chg="impChoice" data-id="${esc(r.id)}" aria-label="What to do with ${esc(r.title)}">${r.exists ? '' : `<option value="import" ${r.choice === 'import' ? 'selected' : ''}>Import</option>`}<option value="skip" ${r.choice === 'skip' ? 'selected' : ''}>Skip</option><option value="copy" ${r.choice === 'copy' ? 'selected' : ''}>Import as a separate copy</option></select></td></tr>`).join('')}</table></div>
    <p>This will create <b>${t.weddings}</b> wedding${t.weddings === 1 ? '' : 's'}, <b>${t.events}</b> events, <b>${t.guests}</b> guests and <b>${t.invitations}</b> invitations (<b>${t.confirmations}</b> confirmed). <b>${t.sentFlags}</b> sent flag${t.sentFlags === 1 ? '' : 's'} become${t.sentFlags === 1 ? 's' : ''} ${t.sentFlags} Sent_Log row${t.sentFlags === 1 ? '' : 's'} marked "${imp.IMPORTED_ACTION}". ${t.images ? `<b>${t.images}</b> image${t.images === 1 ? '' : 's'} will be saved to the Drive folder.` : ''}</p>
    ${s.parsed.warnings.length ? `<details open><summary>Please check (${s.parsed.warnings.length})</summary><ul>${s.parsed.warnings.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : ''}
    <p><button class="p" data-act="impGo" ${t.weddings ? '' : 'disabled'}>Import to the sheet</button> <button data-act="impCancel">Cancel</button></p>`;
  } else if (s.step === 'working') {
    body = '<p><b>Importing…</b> Keep this page open. Large lists and images can take a minute.</p>';
  } else if (s.step === 'done') {
    const a = s.result.added;
    body = `<p><b>Import finished.</b> Added ${a.weddings} wedding(s), ${a.events} events, ${a.guests} guests, ${a.invitations} invitations, ${a.log} Sent_Log rows and ${a.images} image(s).</p>
    ${s.result.skipped.length ? `<p class="mu">Skipped ${s.result.skipped.length} record(s) that were already in the sheet.</p>` : ''}<button data-act="impCancel">Done</button>`;
  }
  return `<div class="card" id="impcard"><h2>Import from old app</h2>${body}</div>`;
}

function startReview(text) {
  try {
    const parsed = imp.parseBackup(text);
    if (!parsed.weddings.length) throw new Error('That backup has no weddings in it.');
    const existing = new Set(store.weddings().map((w) => w.id));
    ui.imp = { step: 'review', parsed, existing, choices: imp.defaultChoices(parsed, existing) };
  } catch (e) {
    ui.imp = { step: 'pick', error: e.message };
  }
  rerender();
  const card = $('#impcard');
  if (card) card.scrollIntoView({ block: 'start' });
}

on('impFile', (el) => {
  const f = el.files && el.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => startReview(r.result);
  r.readAsText(f);
  el.value = '';
});

on('impPaste', () => startReview($('#impText').value));
on('impChoice', (el) => { ui.imp.choices[el.dataset.id] = el.value; rerender(); });
on('impCancel', () => { ui.imp = null; rerender(); });

on('impGo', async () => {
  const s = ui.imp;
  if (!navigator.onLine) { alert('Importing needs an internet connection.'); return; }
  const req = imp.buildRequest(s.parsed, s.choices, (conn.get() || {}).device || '');
  ui.imp = { ...s, step: 'working' };
  rerender();
  try {
    await sync.syncNow(); // send any waiting changes first
    const result = await api.call('import', req, { timeout: 300000 });
    ui.imp = { step: 'done', result };
    const first = req.data.weddings[0];
    await sync.syncNow({ full: true });
    if (first && store.wedding(first.id)) ui.cur = first.id;
    const a = result.added;
    modal({
      title: 'Import finished',
      body: `<p>Added ${a.weddings} wedding(s), ${a.events} events, ${a.guests} guests, ${a.invitations} invitations, ${a.log} Sent_Log rows and ${a.images} image(s) to your Google Sheet.</p>` +
        (result.skipped.length ? `<p class="mu">Skipped ${result.skipped.length} record(s) that were already in the sheet.</p>` : '')
    });
  } catch (e) {
    ui.imp = { ...s, step: 'review' };
    alert('The import did not finish: ' + e.message + '\n\nNothing is lost: you can try again. Weddings that did make it into the sheet will show as "Already in the sheet".');
  }
  rerender();
});
