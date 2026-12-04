// The WhatsApp invitation text and link, worded exactly as in the old app.
import { fd, localYmd, title, waNumber } from './util.js';

export function message(w, g, evs) {
  const lines = evs.map((e) => `• ${e.name} – ${fd(e.date)}${e.venue ? ', ' + e.venue : ''}`).join('\n');
  return `Assalam-o-Alaikum ${g.name},\nYou and your family (${g.members}) are warmly invited to the wedding of ${title(w)}.\n\n${lines}\n\nYour presence will make our joy complete.`;
}

export const waLink = (w, g, evs) => 'https://wa.me/' + waNumber(g.phone, w.cc) + '?text=' + encodeURIComponent(message(w, g, evs));

/**
 * "Already sent on 12-Nov-2026 by WhatsApp text. Send again?", or '' when
 * none of the events in scope has been sent. `inv(eventId)` returns the invitation.
 */
export function alreadySentText(evs, inv) {
  const sent = evs.filter((e) => inv(e.id).sent);
  if (!sent.length) return '';
  const latest = sent.map((e) => inv(e.id)).sort((a, b) => String(b.lastSent || '').localeCompare(String(a.lastSent || '')))[0];
  const who = sent.length === evs.length ? 'Already sent' : sent.map((e) => e.name || 'Event').join(', ') + ' already sent';
  const when = latest.lastSent ? ' on ' + fd(localYmd(latest.lastSent)) : ' (date not recorded)';
  const how = latest.channel ? ' by ' + latest.channel : '';
  return `${who}${when}${how}. Send again?`;
}
