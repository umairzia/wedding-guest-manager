// What the screen is showing (tab, wedding, filters). Not part of the sheet.

const saved = (() => {
  try { return JSON.parse(localStorage.getItem('wgm-ui') || '{}'); } catch (e) { return {}; }
})();

export const ui = {
  tab: saved.tab || 'dash',
  cur: saved.cur || null,
  edit: null,          // guest being edited
  evSel: '',           // event filter shared by Invitations, Invite list and Confirmed
  sf: '',              // Invite list status filter: '', 's' sent, 'n' not sent
  sr: { mode: 'records', wid: 'cur', ev: '', ch: '', from: '', to: '', q: '' },
  hq: '',              // guest history search
  resetForm: false,
  imp: null            // import in progress
};

export function remember() {
  try { localStorage.setItem('wgm-ui', JSON.stringify({ tab: ui.tab, cur: ui.cur })); } catch (e) { /* ignore */ }
}

export const TABS = [
  ['dash', 'Dashboard'], ['guests', 'Guests'], ['invite', 'Invitations'], ['list', 'Invite list'],
  ['confirmed', 'Confirmed'], ['sent', 'Sent records'], ['settings', 'Settings']
];
