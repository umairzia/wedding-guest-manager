import * as images from '../images.js';
import { chart } from '../print.js';
import { ui } from '../state.js';
import { on } from '../ui.js';
import { esc, fd, people, title } from '../util.js';

export function dashboard(c) {
  const w = c.w;
  const ia = c.invitedAny(), ca = c.confirmedAny();
  const states = ia.map((g) => c.sentState(g).status);
  const full = states.filter((s) => s === 'sent').length;
  const partly = states.filter((s) => s === 'partly').length;
  let cd = '';
  if (w.date) {
    const n = Math.round((new Date(w.date + 'T00:00') - new Date(new Date().toDateString())) / 864e5);
    cd = n > 1 ? n + ' days to go' : n === 1 ? '1 day to go' : n === 0 ? 'The big day is today'
      : Math.abs(n) + (n === -1 ? ' day' : ' days') + ' since the wedding';
  }
  const ph = (id, nm) => {
    const src = images.url(id);
    return `<div class="ph">${src ? `<img src="${src}" alt="${esc(nm)}">` : esc((nm || '?').charAt(0).toUpperCase())}</div>`;
  };
  const tile = (n, l, extra = '') => `<div class="tile"><b>${n}</b>${l}${extra}</div>`;
  return `<div class="hero"><div class="couple">${ph(w.bimg, w.bride)}<span class="amp">&amp;</span>${ph(w.gimg, w.groom)}</div><h2>${esc(title(w))}</h2><div>${fd(w.date)}</div><div style="opacity:.9">${cd}</div></div>
  <div class="tiles">${tile(c.guests.length, 'Guests entered')}${tile(people(ia), 'People invited')}${tile(people(ca), 'People confirmed')}${tile(people(ia) - people(ca), 'People awaiting')}${tile(full + ' / ' + ia.length, 'Invitations sent', partly ? `<small class="mu">${partly} partly sent</small>` : '')}</div>
  <div class="card"><h3>Confirmation overview</h3>${chart(c)}</div>
  <h3 style="margin:6px 0 8px">Events</h3>${c.events.map((e) => {
    const iv = c.guests.filter((g) => c.inv(g.id, e.id)), cf = iv.filter((g) => c.confirmed(g, e));
    return `<div class="card evc"><b class="evn">${esc(e.name || 'Event')}</b><div class="mu">${fd(e.date)}${e.venue ? ' · ' + esc(e.venue) : ''}</div><div>${iv.length} guests / ${people(iv)} people invited, <b style="color:var(--ok)">${people(cf)} confirmed</b></div></div>`;
  }).join('') || '<div class="empty">No events yet. Add them in Settings.</div>'}
  <div class="card"><button class="p" data-act="goto" data-tab="guests">Add guests</button> <button data-act="goto" data-tab="invite">Send invitations</button> <button data-act="goto" data-tab="confirmed">See confirmations</button></div>`;
}

on('goto', (el) => { ui.tab = el.dataset.tab; ui.edit = null; window.dispatchEvent(new Event('wgm:render')); });
