import * as images from '../images.js';
import { printLabels } from '../print.js';
import * as send from '../send.js';
import { current } from '../current.js';
import { ui } from '../state.js';
import { on } from '../ui.js';
import { esc, fd, memberText } from '../util.js';

const rerender = () => window.dispatchEvent(new Event('wgm:render'));

/** Event filter used by Invitations, Invite list and Confirmed (as in the old app). */
export function evOpts(c, all = true) {
  return `<select data-chg="evSel" aria-label="Event">${all ? '<option value="">All events</option>' : ''}${c.events.map((e) => `<option value="${e.id}" ${ui.evSel === e.id ? 'selected' : ''}>${esc(e.name || 'Event')} · ${fd(e.date)}</option>`).join('')}</select>`;
}

on('evSel', (el) => { ui.evSel = el.value; rerender(); });

function sentBox(c, g, label) {
  const st = c.sentState(g, ui.evSel);
  const note = st.status === 'partly' ? `<div class="mu small">Partly sent (${esc(st.unsent.map((e) => e.name || 'Event').join(', '))} not sent)</div>` : '';
  return `<span class="sentbox"><label class="tick"><input type="checkbox" data-chg="tick" data-g="${g.id}" ${st.status === 'sent' ? 'checked' : ''}> ${label}</label>${note}</span>`;
}

export function invitations(c) {
  const w = c.w;
  const gs = c.guests.filter((g) => c.invited(g, ui.evSel).length);
  const pr = gs.filter((g) => g.sendBy === 'print'), wa = gs.filter((g) => g.sendBy !== 'print');
  const img = images.url(w.img);
  if (w.img) images.prepareFile(w.img);
  return `<div class="card"><h2>Invitations</h2><label>Show guests invited to</label>${evOpts(c, true)}
  <p class="mu small">The WhatsApp message and printed labels include the events in this filter: all of the guest's events, or only the one you pick.</p>
  ${w.img ? (img ? `<img src="${img}" alt="Invitation card" class="invthumb">` : '<p class="mu">Loading the invitation image…</p>') : '<p class="mu">Add an invitation image in Settings to send it with WhatsApp.</p>'}</div>
  <div class="card"><h3>Printed cards (${pr.length})</h3>
  ${pr.length ? pr.map((g) => `<div class="row"><div><b>${esc(g.name)}</b> <span class="mu">· ${memberText(g.members)}</span><div class="mu">${esc(g.phone)}</div><div style="white-space:pre-line">${esc(g.address) || '<span class="mu">No address entered</span>'}</div></div>${sentBox(c, g, 'Card sent')}</div>`).join('') + '<button class="p" data-act="printLabels">Print addresses</button>' : '<div class="empty">No printed invitations for this selection.</div>'}</div>
  <div class="card"><h3>WhatsApp (${wa.length})</h3>
  ${wa.length ? wa.map((g) => `<div class="row"><div><b>${esc(g.name)}</b> <span class="mu">· ${esc(g.phone) || 'no number'}</span></div><div class="rbtns">${g.phone ? `<button class="p" data-act="wa" data-g="${g.id}">WhatsApp message</button> ${w.img ? `<button class="p" data-act="waImg" data-g="${g.id}">Send with image</button>` : ''}` : '<span class="mu">Add a number</span>'} ${sentBox(c, g, 'Sent')}</div></div>`).join('') : '<div class="empty">No WhatsApp invitations for this selection.</div>'}</div>`;
}

on('wa', (el) => send.sendWhatsApp(el.dataset.g, ui.evSel));
on('waImg', (el) => send.sendWithImage(el.dataset.g, ui.evSel));
on('tick', (el) => send.tick(el.dataset.g, ui.evSel, el.checked));
on('printLabels', () => printLabels(current(), ui.evSel));
