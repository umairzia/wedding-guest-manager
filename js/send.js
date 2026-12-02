// Sending invitations: WhatsApp text, WhatsApp with the invitation image,
// printed cards, the "already sent" warning and "Mark as sent?".

import * as store from './store.js';
import * as images from './images.js';
import { enqueue } from './sync.js';
import { modal } from './ui.js';
import { esc, fd, localYmd, title, waNumber } from './util.js';

const PENDING_KEY = 'wgm-pending-send';

/** Events for this guest within the current event filter ('' = all of the guest's events). */
export const scopeEvents = (c, g, scope) => c.invited(g, scope);

/** Same wording as the old app. */
export function message(w, g, evs) {
  const lines = evs.map((e) => `• ${e.name} – ${fd(e.date)}${e.venue ? ', ' + e.venue : ''}`).join('\n');
  return `Assalam-o-Alaikum ${g.name},\nYou and your family (${g.members}) are warmly invited to the wedding of ${title(w)}.\n\n${lines}\n\nYour presence will make our joy complete.`;
}

export const waLink = (w, g, evs) => 'https://wa.me/' + waNumber(g.phone, w.cc) + '?text=' + encodeURIComponent(message(w, g, evs));

/** "Already sent on 12-Nov-2026 by WhatsApp text. Send again?" or '' if nothing in scope was sent. */
export function alreadySentText(c, g, evs) {
  const sent = evs.filter((e) => c.inv(g.id, e.id).sent);
  if (!sent.length) return '';
  const latest = sent.map((e) => c.inv(g.id, e.id)).sort((a, b) => String(b.lastSent || '').localeCompare(String(a.lastSent || '')))[0];
  const who = sent.length === evs.length ? 'Already sent' : sent.map((e) => e.name || 'Event').join(', ') + ' already sent';
  const when = latest.lastSent ? ' on ' + fd(localYmd(latest.lastSent)) : ' (date not recorded)';
  const how = latest.channel ? ' by ' + latest.channel : '';
  return `${who}${when}${how}. Send again?`;
}

function guestContext(gid, scope) {
  const g = store.guest(gid);
  if (!g) return null;
  const c = store.ctx(g.weddingId);
  return { c, g, w: c.w, evs: scopeEvents(c, g, scope) };
}

/** Records a send (or un-send) in Sent_Log and on each invitation. */
export function recordSend({ c, g, w, evs }, channel, action, text) {
  if (!evs.length) return;
  return enqueue({
    op: 'sent', action, channel, message: text || '',
    weddingId: w.id, weddingName: title(w), guestId: g.id, guestName: g.name, phone: g.phone, members: g.members,
    eventIds: evs.map((e) => e.id), eventNames: evs.map((e) => e.name || 'Event')
  });
}

function confirmAgain(x, go) {
  const warn = alreadySentText(x.c, x.g, x.evs);
  if (!warn) return go();
  modal({
    title: 'Already sent', body: `<p>${esc(warn)}</p>`,
    buttons: [{ label: 'Send again', primary: true, fn: go }, { label: 'Cancel' }]
  });
}

export function sendWhatsApp(gid, scope) {
  const x = guestContext(gid, scope);
  if (!x || !x.evs.length) return;
  confirmAgain(x, () => {
    const text = message(x.w, x.g, x.evs);
    window.open(waLink(x.w, x.g, x.evs), '_blank', 'noopener');
    askMarkSent({ gid, scope, channel: 'WhatsApp text', text });
  });
}

export function sendWithImage(gid, scope) {
  const x = guestContext(gid, scope);
  if (!x || !x.evs.length) return;
  confirmAgain(x, () => {
    const text = message(x.w, x.g, x.evs);
    const link = waLink(x.w, x.g, x.evs);
    const file = images.readyFile(x.w.img);
    const pending = { gid, scope, channel: 'WhatsApp with image', text };
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], text })
        .then(() => askMarkSent(pending))
        .catch((e) => {
          if (e && e.name === 'AbortError') return;
          fallback(link, pending);
        });
      return;
    }
    fallback(link, pending);
  });
}

function fallback(link, pending) {
  alert('This browser cannot attach the image automatically. WhatsApp will open with the message; attach the invitation image from your gallery.');
  window.open(link, '_blank', 'noopener');
  askMarkSent(pending);
}

/**
 * The app cannot see whether the message was actually sent, so it asks.
 * The question is saved so it survives the iPad reloading the app.
 */
export function askMarkSent(p) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ ...p, t: Date.now() })); } catch (e) { /* private mode */ }
  showMarkSent(p);
}

function showMarkSent(p) {
  const x = guestContext(p.gid, p.scope);
  const clear = () => { try { localStorage.removeItem(PENDING_KEY); } catch (e) { /* ignore */ } };
  if (!x) { clear(); return; }
  modal({
    id: 'marksent',
    title: 'Mark as sent?',
    body: `<p>Did you send the invitation to <b>${esc(x.g.name)}</b> on WhatsApp?</p><p class="mu">Events: ${x.evs.map((e) => esc(e.name || 'Event')).join(', ')}</p>`,
    buttons: [
      { label: 'Yes, mark as sent', primary: true, fn: () => { clear(); recordSend(x, p.channel, 'Sent', p.text); } },
      { label: 'Not sent', fn: clear }
    ]
  });
}

/** On start-up: ask again if the app was closed while WhatsApp was open. */
export function resumePending() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PENDING_KEY) || 'null'); } catch (e) { /* ignore */ }
  if (p && Date.now() - p.t < 6 * 3600 * 1000) showMarkSent(p);
  else try { localStorage.removeItem(PENDING_KEY); } catch (e) { /* ignore */ }
}

/** The "Sent" / "Card sent" tick box. Ticking marks unsent events in scope; unticking un-marks sent ones. */
export function tick(gid, scope, on) {
  const x = guestContext(gid, scope);
  if (!x) return;
  if (on) {
    const unsent = x.evs.filter((e) => !x.c.inv(x.g.id, e.id).sent);
    recordSend({ ...x, evs: unsent }, x.g.sendBy === 'print' ? 'Printed card' : 'WhatsApp', 'Sent', '');
  } else {
    const sent = x.evs.filter((e) => x.c.inv(x.g.id, e.id).sent);
    const latest = sent.map((e) => x.c.inv(x.g.id, e.id).channel).filter(Boolean)[0] || '';
    recordSend({ ...x, evs: sent }, latest, 'Unmarked', '');
  }
}
