// Shared UI plumbing: tap/change handlers, dialogs and short messages.
// Screens are plain HTML strings; buttons carry data-act="name" and the
// handlers are registered here with on(name, fn).

import { esc } from './util.js';

const actions = {};
export const on = (name, fn) => { actions[name] = fn; };

function dispatch(attr, e) {
  const el = e.target.closest('[' + attr + ']');
  if (!el || el.disabled) return;
  const fn = actions[el.getAttribute(attr)];
  if (fn) fn(el, e);
}

document.addEventListener('click', (e) => dispatch('data-act', e));
document.addEventListener('change', (e) => dispatch('data-chg', e));
document.addEventListener('input', (e) => dispatch('data-inp', e));

/* ---------------- dialogs ---------------- */

let modalQueue = [];
let modalOpen = null;

/**
 * Shows a dialog. Buttons run their fn straight from the tap, so a button can
 * open WhatsApp or the share sheet (browsers only allow that from a tap).
 */
export function modal({ title, body, buttons = [{ label: 'OK', primary: true }], id = '' }) {
  if (id && (modalOpen && modalOpen.id === id || modalQueue.some((m) => m.id === id))) return;
  modalQueue.push({ title, body, buttons, id });
  if (!modalOpen) showNext();
}

function showNext() {
  const m = modalQueue.shift();
  modalOpen = m || null;
  const root = document.getElementById('modal');
  if (!m) { root.hidden = true; root.innerHTML = ''; return; }
  root.hidden = false;
  root.innerHTML = `<div class="mbox" role="dialog" aria-modal="true" aria-labelledby="mtitle">
    <h3 id="mtitle">${esc(m.title)}</h3><div class="mbody">${m.body}</div>
    <div class="mbtns">${m.buttons.map((b, i) => `<button type="button" data-mi="${i}" class="${b.primary ? 'p' : ''} ${b.danger ? 'd' : ''}">${esc(b.label)}</button>`).join('')}</div></div>`;
  root.onclick = (e) => {
    const btn = e.target.closest('[data-mi]');
    if (!btn) return;
    const b = m.buttons[+btn.dataset.mi];
    showNext();
    if (b && b.fn) b.fn();
  };
  const first = root.querySelector('button.p') || root.querySelector('button');
  if (first) first.focus();
}

export const modalIsOpen = () => !!modalOpen;

let toastTimer;
export function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/** True while the person is typing in a box on the page. */
export function isTyping() {
  const a = document.activeElement;
  return !!a && a.closest('#v') && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button'].includes(a.type)));
}
