// Print layouts (same designs as the old app) and the confirmation chart.
// Printing fills the hidden #pa area and opens the browser's print dialog.

import { esc, fd, fdt, title, people } from './util.js';

const fill = (html) => {
  document.getElementById('pa').innerHTML = html;
  window.print();
};
const flowers = '<div class="fl">❀ ✿ ❀ ✿ ❀</div>';

/** Donut and per-event bars (people confirmed vs awaiting). */
export function chart(c) {
  const d = c.events.map((e) => {
    const iv = c.guests.filter((g) => c.inv(g.id, e.id));
    return { n: e.name || 'Event', t: people(iv), cf: people(iv.filter((g) => c.confirmed(g, e))) };
  });
  const mx = Math.max(1, ...d.map((x) => x.t));
  const T = people(c.invitedAny()), C = people(c.confirmedAny()), p = T ? Math.round((C / T) * 100) : 0;
  return `<div class="chart"><div class="donut" style="background:conic-gradient(#1b7a43 ${p}%,#e8a317 0)"><div>${p}%</div></div>
  <div class="bars">${d.map((x) => `<div class="bl">${esc(x.n)}: <b>${x.cf}</b> of ${x.t} people</div><div class="br" style="width:${(x.t / mx) * 100}%"><i style="width:${x.t ? (x.cf / x.t) * 100 : 0}%;background:#1b7a43"></i><i style="flex:1;background:#e8a317"></i></div>`).join('')}
  <div class="legend"><span style="color:#1b7a43">■</span> Confirmed &nbsp;<span style="color:#e8a317">■</span> Awaiting</div></div></div>`;
}

/** Decorative 2-column address labels for printed cards. */
export function printLabels(c, scope) {
  const gs = c.guests.filter((g) => g.sendBy === 'print' && c.invited(g, scope).length);
  fill(gs.map((g) => `<div class="lb"><small>Wedding invitation for</small><h4>${esc(g.name)}</h4><div>Family of ${g.members}</div><div class="ad">${esc(g.address) || '-'}</div>${g.phone ? `<div>☎ ${esc(g.phone)}</div>` : ''}<small>${c.invited(g, scope).map((e) => esc(e.name)).join(' · ')}</small></div>`).join(''));
}

const sentMark = (s) => (s.status === 'sent' ? '✔ sent' : s.status === 'partly' ? '◐ partly sent' : '✘ not sent');

function guestTable(c, list, withEvents, scope) {
  return `<table class="pt"><tr style="background:#fbe9ee"><th align="left">#</th><th align="left">Guest</th><th>People</th><th align="left">Contact and address</th><th>Invitation</th></tr>${list.map((g, i) => `<tr style="border-top:1px solid #e8c9a0"><td>${i + 1}</td><td><b>${esc(g.name)}</b>${withEvents ? `<br><small>${c.confirmedEvents(g).map((e) => esc(e.name)).join(', ')}</small>` : ''}</td><td align="center">${g.members}</td><td>${esc(g.phone)}<br>${esc(g.address).replace(/\n/g, ', ')}</td><td align="center">${g.sendBy === 'print' ? 'Printed' : 'WhatsApp'} ${sentMark(c.sentState(g, scope))}</td></tr>`).join('')}</table>`;
}

export function printConfirmedEvent(c, eid) {
  const e = c.events.find((x) => x.id === eid);
  const iv = c.guests.filter((g) => c.inv(g.id, eid));
  const cf = iv.filter((g) => c.confirmed(g, e));
  fill(`<div class="rp">${flowers}<h2>${esc(title(c.w))}</h2><h3>${esc(e.name)} - ${fd(e.date)}${e.venue ? ', ' + esc(e.venue) : ''}</h3><p style="text-align:center"><b>${cf.length}</b> guests / <b>${people(cf)}</b> people confirmed, ${iv.length - cf.length} awaiting</p>${guestTable(c, cf, false, eid)}</div>`);
}

export function printConfirmedAll(c) {
  const ca = c.confirmedAny();
  fill(`<div class="rp">${flowers}<h2>${esc(title(c.w))}</h2><h3>Confirmed guests - ${fd(c.w.date)}</h3><p style="text-align:center"><b>${ca.length}</b> guests / <b>${people(ca)}</b> people</p>${chart(c)}<br>${guestTable(c, ca, true, '')}</div>`);
}

export function printInviteList(c, scope, sf, summaryHtml, listHtml) {
  const ev = c.events.find((e) => e.id === scope);
  fill(`<div class="rp">${flowers}<h2>${esc(title(c.w))}</h2><h3>Invite list - ${ev ? esc(ev.name) : 'All events'}${sf ? ', ' + (sf === 's' ? 'sent' : 'not sent') : ''}</h3>${summaryHtml}<br>${listHtml}</div>`);
}

export function printSentRecords(heading, countsHtml, rows, showWedding) {
  fill(`<div class="rp">${flowers}<h2>Sent records</h2><h3>${esc(heading)}</h3>${countsHtml}<table class="pt"><tr style="background:#fbe9ee"><th align="left">Date</th>${showWedding ? '<th align="left">Wedding</th>' : ''}<th align="left">Guest</th><th align="left">Phone</th><th>People</th><th align="left">Events</th><th align="left">Channel</th><th align="left">Action</th><th align="left">Device</th></tr>${rows.map((r) => `<tr style="border-top:1px solid #e8c9a0"><td>${r.ts ? fdt(r.ts) : 'Date unknown'}</td>${showWedding ? `<td>${esc(r.weddingName)}</td>` : ''}<td><b>${esc(r.guestName)}</b></td><td>${esc(r.phone)}</td><td align="center">${r.members}</td><td>${esc(r.events)}</td><td>${esc(r.channel)}</td><td>${esc(r.action)}</td><td>${esc(r.device)}</td></tr>`).join('')}</table></div>`);
}
