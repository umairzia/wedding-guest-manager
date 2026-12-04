import { printInviteList } from '../print.js';
import { current } from '../current.js';
import { ui } from '../state.js';
import { on } from '../ui.js';
import { esc, people } from '../util.js';
import { evOpts } from './invitations.js';

const rerender = () => window.dispatchEvent(new Event('wgm:render'));

/**
 * Status filter. With one event picked it uses that event's Sent flag.
 * With All events: "Sent" = every invited event sent; "Not sent" = anything
 * still to send (includes partly sent guests).
 */
export function listGuests(c) {
  return c.guests.filter((g) => {
    const st = c.sentState(g, ui.evSel);
    if (st.status === 'n/a') return false;
    if (ui.sf === 's') return st.status === 'sent';
    if (ui.sf === 'n') return st.status !== 'sent';
    return true;
  });
}

const sentLabel = (st) => (st.status === 'sent' ? '✔ Sent' : st.status === 'partly'
  ? `◐ Partly sent (${st.unsent.map((e) => esc(e.name || 'Event')).join(', ')} not sent)` : '✘ Not sent');

/** Summary table: per-event rows use that event's Sent flag; the last row counts each guest once. */
export function summaryTable(c) {
  const cnt = (a) => a.length + ' / ' + people(a);
  const T = 'padding:6px 4px;border-top:1px solid #c9b88f;text-align:center', L = T.replace('center', 'left');
  const row = (name, a, isSent, bold) => `<tr${bold ? ' style="font-weight:700;background:rgba(232,163,23,.18)"' : ''}><td style="${L}">${esc(name)}</td><td style="${T}">${cnt(a)}</td><td style="${T}">${cnt(a.filter((g) => g.sendBy !== 'print'))}</td><td style="${T}">${cnt(a.filter((g) => g.sendBy === 'print'))}</td><td style="${T}">${cnt(a.filter(isSent))}</td><td style="${T}">${cnt(a.filter((g) => !isSent(g)))}</td></tr>`;
  const rows = c.events.map((e) => row(e.name || 'Event', c.guests.filter((g) => c.inv(g.id, e.id)), (g) => c.inv(g.id, e.id).sent)).join('');
  const all = row('All events (each guest once)', c.invitedAny(), (g) => c.sentState(g).status === 'sent', true);
  return `<div class="tw"><table style="width:100%;border-collapse:collapse;min-width:480px"><tr><th style="${L}">Event</th><th style="${T}">Invited</th><th style="${T}">WhatsApp</th><th style="${T}">Address (print)</th><th style="${T}">Sent</th><th style="${T}">Not sent</th></tr>${rows}${all}</table></div>`;
}

export function listTable(c, a) {
  const T = 'padding:6px 4px;border-top:1px solid #c9b88f;vertical-align:top';
  return `<div class="tw"><table style="width:100%;border-collapse:collapse;min-width:560px"><tr><th style="${T};text-align:left">#</th><th style="${T};text-align:left">Guest</th><th style="${T}">People</th><th style="${T};text-align:left">Events</th><th style="${T};text-align:left">Contact</th><th style="${T}">Invitation type</th><th style="${T}">Sent</th></tr>${a.map((g, i) => `<tr><td style="${T}">${i + 1}</td><td style="${T}"><b>${esc(g.name)}</b></td><td style="${T};text-align:center">${g.members}</td><td style="${T}">${c.invited(g, ui.evSel).map((e) => esc(e.name)).join(', ')}</td><td style="${T}">${esc(g.phone)}${g.sendBy === 'print' && g.address ? '<br>' + esc(g.address).replace(/\n/g, ', ') : ''}</td><td style="${T};text-align:center">${g.sendBy === 'print' ? 'Address (print)' : 'WhatsApp'}</td><td style="${T};text-align:center">${sentLabel(c.sentState(g, ui.evSel))}</td></tr>`).join('')}</table></div>`;
}

export function inviteList(c) {
  const a = listGuests(c);
  return `<div class="card"><h2>Invite list</h2><div class="g2"><div><label>Event</label>${evOpts(c, true)}</div><div><label for="sf">Invitation status</label><select id="sf" data-chg="sf"><option value="">All</option><option value="s" ${ui.sf === 's' ? 'selected' : ''}>Sent</option><option value="n" ${ui.sf === 'n' ? 'selected' : ''}>Not sent</option></select></div></div>
  <p class="mu small">With All events, Sent means every invitation for that guest has gone. Not sent includes guests with an event still to send.</p></div>
  <div class="card"><h3>Summary (guests / people)</h3>${summaryTable(c)}</div>
  <div class="card"><h3>${a.length} guests, ${people(a)} people</h3>${a.length ? listTable(c, a) + '<br><button class="p" data-act="printList">Print list</button>' : '<div class="empty">No guests match this selection.</div>'}</div>`;
}

on('sf', (el) => { ui.sf = el.value; rerender(); });
on('printList', () => {
  const c = current();
  printInviteList(c, ui.evSel, ui.sf, summaryTable(c), listTable(c, listGuests(c)));
});
