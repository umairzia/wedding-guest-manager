// Sent records (reads Sent_Log) and Guest history (one person across all weddings).

import { printSentRecords } from '../print.js';
import * as store from '../store.js';
import { ui } from '../state.js';
import { modal, on } from '../ui.js';
import { DATE_HINT, csvCell, esc, fd, fdInput, fdt, localYmd, parseDate, phoneKey, saveFile, title, todayYmd } from '../util.js';

const rerender = () => window.dispatchEvent(new Event('wgm:render'));
export const CHANNELS = ['WhatsApp text', 'WhatsApp with image', 'WhatsApp', 'Printed card'];

/* ---------------- filtering (pure, tested) ---------------- */

function matchText(name, phone, q) {
  const ql = q.trim().toLowerCase();
  if (!ql) return true;
  const qd = phoneKey(q);
  return String(name || '').toLowerCase().includes(ql) || (qd.length >= 4 && phoneKey(phone).includes(qd));
}

/** Newest first; rows logged in the same second keep their Sent_Log order (later row first). */
export function filterRecords(rows, f) {
  const pos = new Map(rows.map((r, i) => [r, i]));
  return rows.filter((r) =>
    (!f.wid || r.weddingId === f.wid) &&
    (!f.ev || String(r.eventIds || '').split(',').includes(f.ev)) &&
    (!f.ch || r.channel === f.ch) &&
    (!f.from || (r.ts && localYmd(r.ts) >= f.from)) &&
    (!f.to || (r.ts && localYmd(r.ts) <= f.to)) &&
    matchText(r.guestName, r.phone, f.q || '')
  ).sort((a, b) => (b.ts ? 1 : 0) - (a.ts ? 1 : 0) || String(b.ts || '').slice(0, 19).localeCompare(String(a.ts || '').slice(0, 19)) || pos.get(b) - pos.get(a));
}

export function countRecords(rows) {
  const sends = rows.filter((r) => r.action !== 'Unmarked');
  const guests = new Map();
  for (const r of sends) if (!guests.has(r.guestId || r.guestName)) guests.set(r.guestId || r.guestName, Number(r.members) || 1);
  const byChannel = {}, byAction = {};
  for (const r of sends) byChannel[r.channel || 'Not recorded'] = (byChannel[r.channel || 'Not recorded'] || 0) + 1;
  for (const r of rows) byAction[r.action] = (byAction[r.action] || 0) + 1;
  return { records: rows.length, guests: guests.size, people: [...guests.values()].reduce((a, b) => a + b, 0), byChannel, byAction };
}

export function guestMatches(q) {
  if (String(q || '').trim().length < 2) return null;
  const gs = store.allGuests().filter((g) => matchText(g.name, g.phone, q));
  const ids = new Set(gs.map((g) => g.id));
  const rows = store.log().filter((r) => ids.has(r.guestId) || matchText(r.guestName, r.phone, q));
  return { guests: gs, rows: filterRecords(rows, {}) };
}

/* ---------------- screen ---------------- */

function filters() {
  const f = ui.sr;
  const wid = f.wid === 'cur' ? ui.cur : f.wid;
  return { wid, ev: wid ? f.ev : '', ch: f.ch, from: f.from, to: f.to, q: f.q };
}

function weddingOptions(sel) {
  const seen = new Map(store.weddings().map((w) => [w.id, title(w) + (w.date ? ' · ' + fd(w.date) : '')]));
  for (const r of store.log()) if (r.weddingId && !seen.has(r.weddingId)) seen.set(r.weddingId, (r.weddingName || 'Deleted wedding') + ' (deleted)');
  return `<option value="">All weddings</option>` + [...seen].map(([id, t]) => `<option value="${esc(id)}" ${sel === id ? 'selected' : ''}>${esc(t)}</option>`).join('');
}

function heading(f) {
  const parts = [];
  const w = f.wid && store.wedding(f.wid);
  parts.push(f.wid ? (w ? title(w) : 'Deleted wedding') : 'All weddings');
  const e = f.ev && store.event(f.ev);
  if (e) parts.push(e.name);
  if (f.ch) parts.push(f.ch);
  if (f.from || f.to) parts.push((f.from ? fd(f.from) : '…') + ' to ' + (f.to ? fd(f.to) : '…'));
  if (f.q) parts.push('"' + f.q + '"');
  return parts.join(' · ');
}

function countsHtml(k) {
  const ORDER = [...CHANNELS, 'Not recorded', 'Sent', 'Imported (date unknown)', 'Unmarked'];
  const rank = (n) => (ORDER.includes(n) ? ORDER.indexOf(n) : ORDER.length);
  const list = (o) => Object.entries(o).sort((a, b) => rank(a[0]) - rank(b[0])).map(([n, v]) => `${esc(n)}: <b>${v}</b>`).join(' · ') || '–';
  return `<div class="stats"><div class="stat"><b>${k.records}</b>records</div><div class="stat"><b>${k.guests}</b>guests sent to</div><div class="stat"><b>${k.people}</b>people</div></div>
  <p class="small">By channel: ${list(k.byChannel)}<br>By action: ${list(k.byAction)}</p>`;
}

const LIMIT = 300;

function recordsTable(rows, showWedding) {
  if (!rows.length) return '<div class="empty">No sent records match these filters.</div>';
  const T = 'padding:6px 4px;border-top:1px solid var(--bd);vertical-align:top;text-align:left';
  const shown = rows.slice(0, LIMIT);
  return `<div class="tw"><table class="srt" style="width:100%;border-collapse:collapse;min-width:640px"><tr><th style="${T}">Date</th>${showWedding ? `<th style="${T}">Wedding</th>` : ''}<th style="${T}">Guest</th><th style="${T}">Phone</th><th style="${T}">People</th><th style="${T}">Events</th><th style="${T}">Channel</th><th style="${T}">Action</th><th style="${T}">Device</th><th style="${T}"></th></tr>
  ${shown.map((r) => `<tr class="${r.action === 'Unmarked' ? 'unm' : ''}"><td style="${T}">${r.ts ? fdt(r.ts) : 'Date unknown'}${r.pending ? ' <span class="mu">(waiting to sync)</span>' : ''}</td>${showWedding ? `<td style="${T}">${esc(r.weddingName)}</td>` : ''}<td style="${T}"><b>${esc(r.guestName)}</b></td><td style="${T}">${esc(r.phone)}</td><td style="${T};text-align:center">${esc(r.members)}</td><td style="${T}">${esc(r.events)}</td><td style="${T}">${esc(r.channel)}</td><td style="${T}">${esc(r.action)}</td><td style="${T}">${esc(r.device)}</td><td style="${T}">${r.message ? `<button class="sm" data-act="srMsg" data-id="${esc(r.logId)}">Message</button>` : ''}</td></tr>`).join('')}</table></div>
  ${rows.length > LIMIT ? `<p class="mu">Showing the newest ${LIMIT} of ${rows.length}. Print and CSV include all of them.</p>` : ''}`;
}

function resultsHtml() {
  const f = filters();
  const rows = filterRecords(store.log(), f);
  return `<div class="card">${countsHtml(countRecords(rows))}</div>
  <div class="card"><h3>${rows.length} record${rows.length === 1 ? '' : 's'}</h3>${recordsTable(rows, !f.wid)}
  ${rows.length ? '<br><button class="p" data-act="srPrint">Print</button> <button data-act="srCsv">Export CSV</button>' : ''}</div>`;
}

function historyHtml() {
  const m = guestMatches(ui.hq);
  if (!m) return '<p class="mu">Type at least 2 letters of a name, or 4 or more digits of a phone number.</p>';
  if (!m.guests.length && !m.rows.length) return '<div class="empty">Nobody matches that name or number.</div>';
  const people = m.guests.map((g) => {
    const c = store.ctx(g.weddingId);
    const evs = c.invited(g);
    return `<div class="row"><div><b>${esc(g.name)}</b> <span class="mu">· ${esc(g.phone) || 'no number'} · ${g.members} member${g.members > 1 ? 's' : ''}</span>
    <div class="mu">${esc(title(c.w))}${c.w && c.w.date ? ' · ' + fd(c.w.date) : ''}</div>
    <div>${evs.map((e) => { const v = c.inv(g.id, e.id); return `<span class="chip ${v.sent ? 'c' : ''}">${esc(e.name || 'Event')}: ${v.rsvp === 'Confirmed' ? 'confirmed' : 'invited'}, ${v.sent ? 'sent' + (v.lastSent ? ' ' + fd(localYmd(v.lastSent)) : '') : 'not sent'}</span>`; }).join('') || '<span class="mu">Not invited to any event</span>'}</div></div></div>`;
  }).join('');
  return `<div class="card"><h3>In ${new Set(m.guests.map((g) => g.weddingId)).size} wedding(s)</h3>${people || '<div class="empty">No current guest records match (the records below may be from deleted weddings or guests).</div>'}</div>
  <div class="card"><h3>Invitations sent (${m.rows.length})</h3>${recordsTable(m.rows, true)}</div>`;
}

export function sentRecords() {
  const f = ui.sr;
  const fx = filters();
  const head = `<div class="card"><h2>Sent records</h2><div class="seg" role="tablist"><button class="${f.mode === 'records' ? 'on' : ''}" data-act="srMode" data-m="records">Sent records</button><button class="${f.mode === 'history' ? 'on' : ''}" data-act="srMode" data-m="history">Guest history</button></div>`;
  if (f.mode === 'history') {
    return head + `<p class="mu">Search a name or phone number across all weddings. Numbers match on the last 10 digits, so 0300…, +92 300… and 0092 300… are the same person.</p>
    <label for="hq">Name or phone</label><input type="search" id="hq" data-inp="hq" value="${esc(ui.hq)}" autocomplete="off"></div><div id="hres">${historyHtml()}</div>`;
  }
  const evs = fx.wid ? store.eventsOf(fx.wid) : [];
  return head + `<div class="g2">
  <div><label for="srW">Wedding</label><select id="srW" data-chg="srW">${weddingOptions(fx.wid)}</select></div>
  <div><label for="srE">Event</label><select id="srE" data-chg="srE" ${fx.wid ? '' : 'disabled'}><option value="">All events</option>${evs.map((e) => `<option value="${e.id}" ${fx.ev === e.id ? 'selected' : ''}>${esc(e.name || 'Event')}</option>`).join('')}</select></div>
  <div><label for="srC">Channel</label><select id="srC" data-chg="srC"><option value="">All channels</option>${CHANNELS.map((ch) => `<option ${f.ch === ch ? 'selected' : ''}>${ch}</option>`).join('')}</select></div>
  <div><label for="srQ">Search name or phone</label><input type="search" id="srQ" data-inp="srQ" value="${esc(f.q)}" autocomplete="off"></div>
  <div><label for="srF">From date</label><input type="text" id="srF" data-chg="srDate" data-k="from" placeholder="dd-mmm-yyyy" value="${fdInput(f.from)}"></div>
  <div><label for="srT">To date</label><input type="text" id="srT" data-chg="srDate" data-k="to" placeholder="dd-mmm-yyyy" value="${fdInput(f.to)}"></div>
  </div><p><button data-act="srClear">Clear filters</button></p></div><div id="srres">${resultsHtml()}</div>`;
}

on('srMode', (el) => { ui.sr.mode = el.dataset.m; rerender(); });
on('srW', (el) => { ui.sr.wid = el.value; ui.sr.ev = ''; rerender(); });
on('srE', (el) => { ui.sr.ev = el.value; rerender(); });
on('srC', (el) => { ui.sr.ch = el.value; rerender(); });
on('srDate', (el) => {
  const v = parseDate(el.value);
  if (v === null) { alert(DATE_HINT); el.value = fdInput(ui.sr[el.dataset.k]); return; }
  ui.sr[el.dataset.k] = v;
  rerender();
});
on('srClear', () => { Object.assign(ui.sr, { wid: 'cur', ev: '', ch: '', from: '', to: '', q: '' }); rerender(); });

// Typing in a search box refreshes only the results, so the keyboard stays open.
let t1, t2;
on('srQ', (el) => {
  ui.sr.q = el.value;
  clearTimeout(t1);
  t1 = setTimeout(() => { const r = document.getElementById('srres'); if (r) r.innerHTML = resultsHtml(); }, 200);
});
on('hq', (el) => {
  ui.hq = el.value;
  clearTimeout(t2);
  t2 = setTimeout(() => { const r = document.getElementById('hres'); if (r) r.innerHTML = historyHtml(); }, 200);
});

on('srMsg', (el) => {
  const r = store.log().find((x) => x.logId === el.dataset.id);
  if (r) modal({ title: 'Message sent to ' + r.guestName, body: `<pre class="msg">${esc(r.message)}</pre>` });
});

on('srPrint', () => {
  const f = filters();
  const rows = filterRecords(store.log(), f);
  printSentRecords(heading(f), countsHtml(countRecords(rows)), rows, !f.wid);
});

on('srCsv', () => {
  const f = filters();
  const rows = filterRecords(store.log(), f);
  const head = ['Timestamp', 'Wedding', 'Guest name', 'Phone', 'Members', 'Events included', 'Channel', 'Action', 'Device', 'Message text'];
  const lines = [head.join(',')].concat(rows.map((r) => [r.ts ? fdt(r.ts) : 'Date unknown', r.weddingName, r.guestName, r.phone, r.members, r.events, r.channel, r.action, r.device, r.message].map(csvCell).join(',')));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  saveFile('Sent_records_' + fd(todayYmd()) + '.csv', blob);
});
