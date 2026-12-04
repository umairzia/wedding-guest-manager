import { chart, printConfirmedAll, printConfirmedEvent } from '../print.js';
import { current } from '../current.js';
import { ui } from '../state.js';
import { on } from '../ui.js';
import { esc, fd, memberText, people } from '../util.js';
import { evOpts } from './invitations.js';

export function confirmed(c) {
  if (ui.evSel && !c.events.some((e) => e.id === ui.evSel)) ui.evSel = '';
  const td = 'style="padding:6px 4px;border-top:1px solid var(--bd);text-align:center"';
  const tl = td.replace('center', 'left');
  const rows = c.events.map((e) => {
    const iv = c.guests.filter((g) => c.inv(g.id, e.id)), cf = iv.filter((g) => c.confirmed(g, e));
    return `<tr><td ${tl}>${esc(e.name || 'Event')}</td><td ${td}>${iv.length} / ${people(iv)}</td><td ${td}><b>${cf.length} / ${people(cf)}</b></td><td ${td}>${iv.length - cf.length} / ${people(iv) - people(cf)}</td></tr>`;
  }).join('');
  const ia = c.invitedAny(), ca = c.confirmedAny();
  const all = ui.evSel ? '' : `<div class="card"><h3>Summary of all events</h3>${chart(c)}<p class="mu">Table shows guests / people.</p><div class="tw"><table style="width:100%;border-collapse:collapse"><tr class="mu"><th ${tl}>Event</th><th ${td}>Invited</th><th ${td}>Confirmed</th><th ${td}>Awaiting</th></tr>${rows}<tr><td ${tl}><b>All events (each guest counted once)</b></td><td ${td}>${ia.length} / ${people(ia)}</td><td ${td}><b>${ca.length} / ${people(ca)}</b></td><td ${td}>${ia.length - ca.length} / ${people(ia) - people(ca)}</td></tr></table></div></div>
  <div class="card"><h3>Combined confirmed list (${ca.length} guests, ${people(ca)} people)</h3>${ca.length ? ca.map((g, i) => `<div class="row"><span>${i + 1}. <b>${esc(g.name)}</b><div class="mu">${c.confirmedEvents(g).map((e) => esc(e.name)).join(', ')}</div></span><span>${memberText(g.members)}</span></div>`).join('') + '<button data-act="printAll">Print combined list</button>' : '<div class="empty">No confirmations yet. Mark them in the Guests tab.</div>'}</div>`;
  return `<div class="card"><h2>Confirmed guests</h2><label>View</label>${evOpts(c, true)}</div>` + all +
    c.events.filter((e) => !ui.evSel || e.id === ui.evSel).map((e) => {
      const inv = c.guests.filter((g) => c.inv(g.id, e.id)), cf = inv.filter((g) => c.confirmed(g, e));
      return `<div class="card"><h3>${esc(e.name || 'Event')}</h3><div class="mu">${fd(e.date)}${e.venue ? ' · ' + esc(e.venue) : ''}</div>
      <div class="stats"><div class="stat"><b>${cf.length}</b>confirmed guests</div><div class="stat"><b>${people(cf)}</b>confirmed people</div><div class="stat"><b>${inv.length - cf.length}</b>awaiting reply</div><div class="stat"><b>${people(inv)}</b>people invited</div></div>
      ${cf.length ? cf.map((g, i) => `<div class="row"><span>${i + 1}. <b>${esc(g.name)}</b></span><span>${memberText(g.members)}</span></div>`).join('') : '<div class="empty">No confirmations yet. Mark them in the Guests tab.</div>'}
      ${cf.length ? `<button data-act="printConf" data-e="${e.id}">Print list</button>` : ''}</div>`;
    }).join('');
}

on('printAll', () => printConfirmedAll(current()));
on('printConf', (el) => printConfirmedEvent(current(), el.dataset.e));
