import * as A from '../actions.js';
import * as store from '../store.js';
import { ui } from '../state.js';
import { on } from '../ui.js';
import { $, $$, esc, memberText, people } from '../util.js';

const rerender = () => window.dispatchEvent(new Event('wgm:render'));
const STATUS_CHIP = { sent: ['c', 'Invitation sent'], partly: ['pt', 'Partly sent'], none: ['', 'Not sent'], 'n/a': ['', 'Not sent'] };

export function guests(c) {
  const g = (ui.edit && store.guest(ui.edit)) || { name: '', members: 1, phone: '', address: '', sendBy: 'wa' };
  const editing = !!(ui.edit && store.guest(ui.edit));
  const list = c.guests.length ? c.guests.map((x) => {
    const st = c.sentState(x);
    const chip = STATUS_CHIP[st.status];
    const evs = c.invited(x);
    return `<div class="row"><div><b>${esc(x.name)}</b> <span class="mu">· ${memberText(x.members)} · ${x.sendBy === 'print' ? 'printed card' : 'WhatsApp'}</span> <span class="chip ${chip[0]}" title="${st.status === 'partly' ? 'Not sent: ' + esc(st.unsent.map((e) => e.name).join(', ')) : ''}">${chip[1]}</span>
    <div class="mu">${esc(x.phone)}${x.phone && x.address ? ' · ' : ''}${esc(x.address).replace(/\n/g, ', ')}</div>
    <div>${evs.map((e) => { const cf = c.confirmed(x, e); return `<button class="chip ${cf ? 'c' : ''}" data-act="rsvp" data-g="${x.id}" data-e="${e.id}" title="Tap to mark confirmed or not">${esc(e.name || 'Event')}${cf ? ' ✔' : ''}</button>`; }).join('') || '<span class="mu">Not invited to any event</span>'}</div></div>
    <div class="rbtns"><button data-act="editG" data-id="${x.id}">Edit</button> <button data-act="histG" data-id="${x.id}">History</button> <button class="d" data-act="delG" data-id="${x.id}">Delete</button></div></div>`;
  }).join('') : '<div class="empty">No guests yet. Add the first guest above.</div>';

  return `<div class="card" id="gform"><h2>${editing ? 'Edit guest' : 'Add guest'}</h2>
  <div class="g2"><div><label for="gn">Guest / family name</label><input type="text" id="gn" data-keep value="${esc(g.name)}" autocomplete="off"></div>
  <div><label for="gm">Number of members</label><input type="number" id="gm" data-keep min="1" inputmode="numeric" value="${g.members}"></div>
  <div><label for="gp">Mobile / WhatsApp number</label><input type="tel" id="gp" data-keep value="${esc(g.phone)}"></div>
  <div><label for="gx">Send invitation by</label><select id="gx" data-keep><option value="wa" ${g.sendBy !== 'print' ? 'selected' : ''}>WhatsApp</option><option value="print" ${g.sendBy === 'print' ? 'selected' : ''}>Printed card (print address)</option></select></div></div>
  <label for="ga">Address (for printed card)</label><textarea id="ga" data-keep rows="2">${esc(g.address)}</textarea>
  <label>Invited to (the selected events go into the invitation)</label><button type="button" data-act="tickAll" data-v="1">Tick all</button> <button type="button" data-act="tickAll" data-v="0">Clear</button>
  <div class="chk">${c.events.map((e) => `<label><input type="checkbox" class="ec" id="ec-${e.id}" data-keep value="${e.id}" ${editing && store.invitation(g.id, e.id) ? 'checked' : ''}> ${esc(e.name || 'Event')}</label>`).join('') || '<span class="mu">Add events in Settings first.</span>'}</div>
  <button class="p" data-act="saveG">Save guest record</button> <button data-act="cancelG">Cancel</button></div>
  <div class="card"><h2>Guest list (${c.guests.length} · ${people(c.guests)} people)</h2><p class="mu">Tap an event tag to mark it confirmed.</p>${list}</div>`;
}

on('tickAll', (el) => $$('.ec').forEach((x) => { x.checked = el.dataset.v === '1'; }));

on('saveG', () => {
  const name = $('#gn').value.trim();
  if (!name) { alert('Enter the guest name.'); return; }
  const rec = {
    name, members: Math.max(1, parseInt($('#gm').value, 10) || 1), phone: $('#gp').value.trim(),
    address: $('#ga').value.trim(), sendBy: $('#gx').value
  };
  A.saveGuest(ui.cur, ui.edit, rec, $$('.ec:checked').map((x) => x.value));
  ui.edit = null;
  ui.resetForm = true;
  rerender();
});

on('cancelG', () => { ui.edit = null; ui.resetForm = true; rerender(); });

on('editG', (el) => {
  ui.edit = el.dataset.id;
  ui.resetForm = true;
  rerender();
  window.scrollTo(0, 0);
});

on('delG', (el) => {
  if (!confirm('Delete this guest?')) return;
  if (ui.edit === el.dataset.id) ui.edit = null;
  A.remove('guests', el.dataset.id);
});

on('rsvp', (el) => A.toggleRsvp(el.dataset.g, el.dataset.e));

on('histG', (el) => {
  const g = store.guest(el.dataset.id);
  if (!g) return;
  ui.tab = 'sent';
  ui.sr.mode = 'history';
  ui.hq = g.phone || g.name;
  rerender();
  window.scrollTo(0, 0);
});
