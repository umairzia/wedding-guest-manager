/*
 * Wedding Guest Manager: Google Sheets back end (Apps Script)
 * -----------------------------------------------------------
 * Paste this whole file into the sheet's Extensions > Apps Script editor,
 * replacing everything in Code.gs. Save, then run `setup` once.
 * README.md in the GitHub repository has the full step-by-step guide.
 *
 * Ground rules this script keeps:
 *  - It never deletes or moves Drive files. Replaced images stay in the folder.
 *  - Rows deleted from the app are copied to the "Deleted" tab first.
 *  - Sent_Log is append-only: rows are added, never edited or removed.
 *  - Nothing is returned without the passcode stored in Script Properties.
 */

var API_VERSION = 1;
var IMAGE_FOLDER_NAME = 'Wedding Guest Manager images';
var EPOCH_MS = Date.UTC(1899, 11, 30); // day 0 of Google Sheets dates
var DAY_MS = 86400000;
var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Column types: id, text and derived are stored as plain text; derived columns
// are readable copies (couple, guest and event names) kept in step by the script.
var NUMBER_FORMATS = {
  id: '@', text: '@', derived: '@', sendby: '@', rsvp: '@', yesno: '@',
  int: '0', date: 'dd-mmm-yyyy', ts: 'dd-mmm-yyyy hh:mm'
};

var TABLES = {
  weddings: {
    sheet: 'Weddings', prefix: 'W',
    cols: [
      ['id', 'Wedding ID', 'id', 110],
      ['bride', 'Bride', 'text', 160],
      ['groom', 'Groom', 'text', 160],
      ['date', 'Wedding date', 'date', 120],
      ['cc', 'WhatsApp country code', 'id', 110],
      ['img', 'Invitation image file ID', 'id', 160],
      ['bimg', 'Bride photo file ID', 'id', 160],
      ['gimg', 'Groom photo file ID', 'id', 160],
      ['created', 'Created', 'ts', 140],
      ['updated', 'Updated', 'ts', 140],
      ['updatedBy', 'Updated by', 'text', 110]
    ]
  },
  events: {
    sheet: 'Events', prefix: 'E',
    cols: [
      ['id', 'Event ID', 'id', 110],
      ['weddingId', 'Wedding ID', 'id', 110],
      ['weddingName', 'Wedding', 'derived', 200],
      ['name', 'Event', 'text', 140],
      ['date', 'Date', 'date', 120],
      ['venue', 'Venue', 'text', 220],
      ['order', 'Order', 'int', 70]
    ]
  },
  guests: {
    sheet: 'Guests', prefix: 'G',
    cols: [
      ['id', 'Guest ID', 'id', 110],
      ['weddingId', 'Wedding ID', 'id', 110],
      ['weddingName', 'Wedding', 'derived', 200],
      ['name', 'Name', 'text', 200],
      ['members', 'Members', 'int', 80],
      ['phone', 'Phone', 'id', 140],
      ['address', 'Address', 'text', 260],
      ['sendBy', 'Send by', 'sendby', 120],
      ['created', 'Created', 'ts', 140],
      ['updated', 'Updated', 'ts', 140],
      ['updatedBy', 'Updated by', 'text', 110]
    ]
  },
  invitations: {
    sheet: 'Invitations',
    cols: [
      ['weddingId', 'Wedding ID', 'id', 110],
      ['weddingName', 'Wedding', 'derived', 200],
      ['guestId', 'Guest ID', 'id', 110],
      ['guestName', 'Guest name', 'derived', 200],
      ['eventId', 'Event ID', 'id', 110],
      ['eventName', 'Event', 'derived', 130],
      ['rsvp', 'RSVP', 'rsvp', 100],
      ['sent', 'Sent', 'yesno', 70],
      ['lastSent', 'Last sent', 'ts', 140],
      ['channel', 'Channel', 'text', 160]
    ]
  },
  log: {
    sheet: 'Sent_Log',
    cols: [
      ['ts', 'Timestamp', 'ts', 140],
      ['weddingName', 'Wedding', 'text', 200],
      ['guestId', 'Guest ID', 'id', 110],
      ['guestName', 'Guest name', 'text', 200],
      ['phone', 'Phone', 'id', 140],
      ['members', 'Members', 'int', 80],
      ['events', 'Events included', 'text', 200],
      ['channel', 'Channel', 'text', 160],
      ['message', 'Message text', 'text', 320],
      ['device', 'Device', 'text', 110],
      ['action', 'Action', 'text', 170],
      ['weddingId', 'Wedding ID', 'id', 110],
      ['eventIds', 'Event IDs', 'id', 200],
      ['logId', 'Log ID', 'id', 150]
    ]
  },
  deleted: {
    sheet: 'Deleted',
    cols: [
      ['at', 'Deleted at', 'ts', 140],
      ['tab', 'Tab', 'text', 100],
      ['recordId', 'Record ID', 'id', 200],
      ['summary', 'Summary', 'text', 320],
      ['device', 'Device', 'text', 110],
      ['record', 'Full record', 'text', 500]
    ]
  }
};

var MAIN_TABLES = ['weddings', 'events', 'guests', 'invitations'];
var EDITABLE = {
  weddings: ['bride', 'groom', 'date', 'cc', 'img', 'bimg', 'gimg'],
  events: ['name', 'date', 'venue', 'order'],
  guests: ['name', 'members', 'phone', 'address', 'sendBy'],
  invitations: ['rsvp']
};
var KEY_FIELDS = {
  weddings: ['id'], events: ['id', 'weddingId'], guests: ['id', 'weddingId'],
  invitations: ['weddingId', 'guestId', 'eventId']
};
var STAMPED = { weddings: true, guests: true };

/* ------------------------------------------------------------------ */
/* Web app entry points                                               */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({
    ok: true, app: 'Wedding Guest Manager', apiVersion: API_VERSION,
    message: 'The Wedding Guest Manager script is running. Open the app to use it.'
  });
}

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkPasscode_(req.passcode);
    var device = String(req.device || '').trim().slice(0, 60) || 'Unknown device';
    switch (req.action) {
      case 'ping': out = apiPing_(); break;
      case 'sync': out = apiSync_(req, device); break;
      case 'image.get': out = apiImageGet_(req); break;
      case 'import': out = apiImport_(req, device); break;
      default: throw apiError_('bad_action', 'Unknown request: ' + req.action);
    }
  } catch (err) {
    out = { ok: false, error: err.code || 'server_error', message: String(err.message || err) };
  }
  return json_(out);
}

// The sheet this script belongs to (falls back to the ID saved by setup).
function book_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  throw apiError_('setup_needed', 'Run setup first: in the sheet, choose Wedding app > Set up or repair the sheet.');
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, message) {
  var e = new Error(message);
  e.code = code;
  return e;
}

/* ------------------------------------------------------------------ */
/* Passcode                                                           */
/* ------------------------------------------------------------------ */

function checkPasscode_(given) {
  var cache = CacheService.getScriptCache();
  if (cache.get('wgm_lockout')) {
    throw apiError_('locked', 'Too many wrong passcodes. Try again in 15 minutes.');
  }
  var real = PropertiesService.getScriptProperties().getProperty('PASSCODE');
  if (!real) {
    throw apiError_('no_passcode', 'No passcode has been set yet. In the sheet, choose Wedding app > Set or change passcode.');
  }
  if (!sameText_(String(given || ''), real)) {
    var fails = Number(cache.get('wgm_fails') || 0) + 1;
    cache.put('wgm_fails', String(fails), 600);
    if (fails >= 10) {
      cache.put('wgm_lockout', '1', 900);
      cache.remove('wgm_fails');
    }
    throw apiError_('bad_passcode', 'That passcode is not right.');
  }
}

function sameText_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ------------------------------------------------------------------ */
/* API: ping, sync, image, import                                     */
/* ------------------------------------------------------------------ */

function apiPing_() {
  var ss = book_();
  var missing = [];
  Object.keys(TABLES).forEach(function (k) {
    if (!ss.getSheetByName(TABLES[k].sheet)) missing.push(TABLES[k].sheet);
  });
  return {
    ok: true, apiVersion: API_VERSION, sheetName: ss.getName(), sheetUrl: ss.getUrl(),
    timeZone: ss.getSpreadsheetTimeZone(), missingTabs: missing
  };
}

function apiSync_(req, device) {
  var ops = req.ops || [];
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var db, results;
  try {
    db = new Db_(device);
    results = ops.map(function (op) {
      try {
        return db.apply(op);
      } catch (err) {
        return { id: op.id, status: 'error', message: String(err.message || err) };
      }
    });
    db.fixup();
    db.flush();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  var snap = db.snapshot();
  var text = JSON.stringify(snap);
  var digest = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text, Utilities.Charset.UTF_8));
  var out = { ok: true, apiVersion: API_VERSION, results: results, digest: digest, serverTime: new Date().toISOString() };
  if (digest !== req.digest) out.data = snap;
  out.log = readLog_(db.ss, db.tz, Number(req.logCount || 0));
  return out;
}

function apiImageGet_(req) {
  var id = String(req.fileId || '');
  var folder = imageFolder_();
  var file;
  try { file = DriveApp.getFileById(id); } catch (err) { file = null; }
  if (!file || !inFolder_(file, folder)) throw apiError_('not_found', 'Image not found in the app\'s Drive folder.');
  var blob = file.getBlob();
  return { ok: true, mime: blob.getContentType() || 'image/jpeg', data: Utilities.base64Encode(blob.getBytes()) };
}

function apiImport_(req, device) {
  var data = req.data || {};
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var added = { weddings: 0, events: 0, guests: 0, invitations: 0, log: 0, images: 0 };
  var skipped = [];
  try {
    var db = new Db_(device);
    if (req.uploads) added.images = db.saveUploads(req.uploads, {});
    var W = db.tbl('weddings'), E = db.tbl('events'), G = db.tbl('guests'), I = db.tbl('invitations');
    var okWedding = {}, okEvent = {}, okGuest = {};
    (data.weddings || []).forEach(function (w) {
      if (!w.id || W.find(w.id)) { skipped.push({ table: 'weddings', id: w.id, reason: 'already in the sheet' }); return; }
      var o = db.pick('weddings', w, true);
      o.created = db.now; o.updated = db.now; o.updatedBy = device;
      W.insert(o); okWedding[w.id] = true; added.weddings++;
    });
    (data.events || []).forEach(function (e) {
      if (!okWedding[e.weddingId]) return;
      if (!e.id || E.find(e.id)) { skipped.push({ table: 'events', id: e.id, reason: 'ID already used' }); return; }
      E.insert(db.pick('events', e, true)); okEvent[e.id] = e.weddingId; added.events++;
    });
    (data.guests || []).forEach(function (g) {
      if (!okWedding[g.weddingId]) return;
      if (!g.id || G.find(g.id)) { skipped.push({ table: 'guests', id: g.id, reason: 'ID already used' }); return; }
      var o = db.pick('guests', g, true);
      o.created = db.now; o.updated = db.now; o.updatedBy = device;
      G.insert(o); okGuest[g.id] = g.weddingId; added.guests++;
    });
    (data.invitations || []).forEach(function (v) {
      if (!okGuest[v.guestId] || !okEvent[v.eventId]) return;
      if (I.find(v.guestId + '|' + v.eventId)) return;
      var o = db.pick('invitations', v, true);
      o.weddingId = okGuest[v.guestId];
      o.sent = !!v.sent; o.lastSent = v.lastSent || ''; o.channel = v.channel || '';
      I.insert(o); added.invitations++;
    });
    var L = db.log();
    (data.log || []).forEach(function (r) {
      if (!okWedding[r.weddingId] || !r.logId || L.has(r.logId)) return;
      L.append({
        ts: r.ts || '', weddingName: r.weddingName || '', guestId: r.guestId || '', guestName: r.guestName || '',
        phone: r.phone || '', members: Number(r.members) || 1, events: r.events || '', channel: r.channel || '',
        message: r.message || '', device: r.device || device, action: r.action || 'Sent',
        weddingId: r.weddingId || '', eventIds: r.eventIds || '', logId: r.logId
      });
      added.log++;
    });
    db.fixup();
    db.flush();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return { ok: true, added: added, skipped: skipped };
}

/* ------------------------------------------------------------------ */
/* Db_: one request's view of the sheet                               */
/* ------------------------------------------------------------------ */

function Db_(device) {
  this.ss = book_();
  this.tz = this.ss.getSpreadsheetTimeZone();
  this.device = device;
  this.now = new Date().toISOString();
  this.t = {};
  this.uploadMap = {};
}

Db_.prototype.tbl = function (name) {
  if (!this.t[name]) this.t[name] = new Table_(this.ss, name, this.tz);
  return this.t[name];
};

Db_.prototype.log = function () {
  if (!this.logT) this.logT = new Appender_(this.ss, 'log', this.tz, 'logId');
  return this.logT;
};

Db_.prototype.deleted = function () {
  if (!this.delT) this.delT = new Appender_(this.ss, 'deleted', this.tz, null);
  return this.delT;
};

Db_.prototype.flush = function () {
  // Archive copies and log rows first, then edit and delete main rows.
  if (this.delT) this.delT.flush();
  if (this.logT) this.logT.flush();
  for (var i = 0; i < MAIN_TABLES.length; i++) if (this.t[MAIN_TABLES[i]]) this.t[MAIN_TABLES[i]].flush();
};

Db_.prototype.snapshot = function () {
  var out = {};
  for (var i = 0; i < MAIN_TABLES.length; i++) out[MAIN_TABLES[i]] = this.tbl(MAIN_TABLES[i]).list();
  return out;
};

Db_.prototype.pick = function (table, rec, withKeys) {
  var o = {}, self = this;
  var fields = (withKeys ? KEY_FIELDS[table] : []).concat(EDITABLE[table]);
  fields.forEach(function (f) { o[f] = clean_(table, f, self.resolve(rec[f])); });
  return o;
};

Db_.prototype.resolve = function (v) {
  if (typeof v !== 'string' || v.indexOf('local-') !== 0) return v;
  if (this.uploadMap[v]) return this.uploadMap[v];
  var files = imageFolder_().getFilesByName(v + '.jpg');
  if (files.hasNext()) return (this.uploadMap[v] = files.next().getId());
  return '';
};

Db_.prototype.saveUploads = function (uploads, result) {
  var folder = imageFolder_(), n = 0, self = this;
  Object.keys(uploads).forEach(function (localId) {
    if (!/^local-[A-Za-z0-9-]+$/.test(localId)) return;
    var files = folder.getFilesByName(localId + '.jpg');
    var id;
    if (files.hasNext()) {
      id = files.next().getId();
    } else {
      var blob = Utilities.newBlob(Utilities.base64Decode(uploads[localId]), 'image/jpeg', localId + '.jpg');
      id = folder.createFile(blob).getId();
      n++;
    }
    self.uploadMap[localId] = id;
    result.map = result.map || {};
    result.map[localId] = id;
  });
  return n;
};

Db_.prototype.apply = function (op) {
  var r = { id: op.id, status: 'ok' };
  if (op.uploads) this.saveUploads(op.uploads, r);
  if (op.op !== 'sent' && !EDITABLE[op.table]) throw apiError_('bad_op', 'Unknown table: ' + op.table);
  switch (op.op) {
    case 'create': return this.create_(op, r);
    case 'update': return this.update_(op, r);
    case 'delete': return this.remove_(op, r);
    case 'sent': return this.sent_(op, r);
  }
  throw apiError_('bad_op', 'Unknown change type: ' + op.op);
};

Db_.prototype.create_ = function (op, r) {
  var table = op.table, rec = op.rec || {}, t = this.tbl(table);
  if (table === 'events' || table === 'guests') {
    if (!this.tbl('weddings').find(rec.weddingId)) return gone_(r, 'its wedding');
  }
  if (table === 'invitations') {
    var G = this.tbl('guests'), g = G.find(rec.guestId);
    if (!g || !this.tbl('events').find(rec.eventId)) return gone_(r, 'its guest or event');
    rec.weddingId = G.get(g, 'weddingId');
  }
  var key = keyOf_(table, rec);
  if (!key || key === '|') throw apiError_('bad_op', 'Missing ID');
  var row = t.find(key);
  if (row) {
    var self = this;
    EDITABLE[table].forEach(function (f) { if (f in rec) t.set(row, f, clean_(table, f, self.resolve(rec[f]))); });
    return r;
  }
  var o = this.pick(table, rec, true);
  if (table === 'invitations') { o.sent = false; o.lastSent = ''; o.channel = ''; }
  if (STAMPED[table]) { o.created = op.at || this.now; o.updated = this.now; o.updatedBy = this.device; }
  t.insert(o);
  return r;
};

Db_.prototype.update_ = function (op, r) {
  var table = op.table, t = this.tbl(table), row = t.find(op.key);
  if (!row) return gone_(r, 'it');
  var self = this, changed = false, conflicts = [], set = op.set || {}, before = op.before || {};
  Object.keys(set).forEach(function (f) {
    if (EDITABLE[table].indexOf(f) < 0) return;
    var mine = clean_(table, f, self.resolve(set[f]));
    var cur = t.get(row, f);
    if (canon_(cur) === canon_(mine)) return;
    if (Object.prototype.hasOwnProperty.call(before, f)) {
      var was = clean_(table, f, self.resolve(before[f]));
      if (canon_(cur) !== canon_(was)) { conflicts.push({ field: f, theirs: cur, mine: mine }); return; }
    }
    t.set(row, f, mine);
    changed = true;
  });
  if (changed && STAMPED[table]) { t.set(row, 'updated', this.now); t.set(row, 'updatedBy', this.device); }
  if (conflicts.length) { r.status = 'conflict'; r.conflicts = conflicts; }
  return r;
};

Db_.prototype.remove_ = function (op, r) {
  var table = op.table, t = this.tbl(table), row = t.find(op.key);
  if (!row) return r; // already gone: nothing to do
  var I = this.tbl('invitations'), self = this;
  if (table === 'weddings') {
    var wid = op.key, gone = {};
    ['events', 'guests'].forEach(function (n) {
      var T = self.tbl(n);
      T.rows.forEach(function (x) {
        if (!x.del && T.get(x, 'weddingId') === wid) { gone[T.get(x, 'id')] = true; self.archive_(n, x); }
      });
    });
    I.rows.forEach(function (x) {
      if (x.del) return;
      if (I.get(x, 'weddingId') === wid || gone[I.get(x, 'guestId')] || gone[I.get(x, 'eventId')]) self.archive_('invitations', x);
    });
  } else if (table === 'guests' || table === 'events') {
    var f = table === 'guests' ? 'guestId' : 'eventId';
    I.rows.forEach(function (x) { if (!x.del && I.get(x, f) === op.key) self.archive_('invitations', x); });
  }
  this.archive_(table, row);
  return r;
};

Db_.prototype.archive_ = function (table, row) {
  var t = this.tbl(table), rec = {}, tz = this.tz;
  t.header.forEach(function (h, i) {
    var v = row.v[i];
    if (h === '' || v === '' || v == null) return;
    rec[h] = v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm') : v;
  });
  this.deleted().append({
    at: this.now, tab: t.def.sheet, recordId: t.keyOf(row), summary: this.summary_(table, row),
    device: this.device, record: JSON.stringify(rec)
  });
  t.remove(row);
};

Db_.prototype.summary_ = function (table, row) {
  var t = this.tbl(table);
  var couple = function (wid) {
    var W = this.tbl('weddings'), w = W.find(wid);
    return w ? (W.get(w, 'bride') || 'Bride') + ' & ' + (W.get(w, 'groom') || 'Groom') : '';
  }.bind(this);
  if (table === 'weddings') return 'Wedding: ' + couple(t.get(row, 'id')) + (t.get(row, 'date') ? ' (' + niceDate_(t.get(row, 'date')) + ')' : '');
  if (table === 'events') return 'Event: ' + (t.get(row, 'name') || 'Event') + ' (' + couple(t.get(row, 'weddingId')) + ')';
  if (table === 'guests') return 'Guest: ' + t.get(row, 'name') + ' (' + couple(t.get(row, 'weddingId')) + ')';
  var G = this.tbl('guests'), E = this.tbl('events'), g = G.find(t.get(row, 'guestId')), e = E.find(t.get(row, 'eventId'));
  return 'Invitation: ' + (g ? G.get(g, 'name') : t.get(row, 'guestId')) + ' to ' + (e ? E.get(e, 'name') : t.get(row, 'eventId')) +
    ' (' + couple(t.get(row, 'weddingId')) + ')';
};

Db_.prototype.sent_ = function (op, r) {
  var L = this.log();
  if (!L.has(op.id)) {
    L.append({
      ts: op.at || this.now, weddingName: op.weddingName || '', guestId: op.guestId || '', guestName: op.guestName || '',
      phone: op.phone || '', members: Number(op.members) || 1, events: (op.eventNames || []).join(', '),
      channel: op.channel || '', message: op.message || '', device: this.device, action: op.action || 'Sent',
      weddingId: op.weddingId || '', eventIds: (op.eventIds || []).join(','), logId: op.id
    });
  }
  var I = this.tbl('invitations');
  (op.eventIds || []).forEach(function (eid) {
    var row = I.find(op.guestId + '|' + eid);
    if (!row) return;
    if (op.action === 'Unmarked') {
      I.set(row, 'sent', false); I.set(row, 'lastSent', ''); I.set(row, 'channel', '');
    } else {
      I.set(row, 'sent', true); I.set(row, 'lastSent', op.at || this.now); I.set(row, 'channel', op.channel || '');
    }
  }, this);
  return r;
};

// Keeps readable copies (couple, guest and event names) in step, and gives IDs
// to rows typed directly into the sheet. Writes only cells that differ.
Db_.prototype.fixup = function () {
  var W = this.tbl('weddings'), E = this.tbl('events'), G = this.tbl('guests'), I = this.tbl('invitations');
  var self = this;
  var giveIds = function (T, table, needs) {
    T.rows.forEach(function (row) {
      if (row.del || T.get(row, 'id')) return;
      if (!needs(row)) return;
      var id = newId_(TABLES[table].prefix);
      T.set(row, 'id', id);
      T.byKey[id] = row;
      if (STAMPED[table] && !T.get(row, 'created')) T.set(row, 'created', self.now);
    });
  };
  giveIds(W, 'weddings', function (row) { return W.get(row, 'bride') || W.get(row, 'groom'); });
  giveIds(E, 'events', function (row) { return E.get(row, 'name') && W.find(E.get(row, 'weddingId')); });
  giveIds(G, 'guests', function (row) { return G.get(row, 'name') && W.find(G.get(row, 'weddingId')); });

  var couple = {};
  W.rows.forEach(function (row) {
    if (!row.del) couple[W.get(row, 'id')] = (W.get(row, 'bride') || 'Bride') + ' & ' + (W.get(row, 'groom') || 'Groom');
  });
  var name = function (T) {
    var m = {};
    T.rows.forEach(function (row) { if (!row.del) m[T.get(row, 'id')] = T.get(row, 'name'); });
    return m;
  };
  var gName = name(G), eName = name(E), gWed = {};
  G.rows.forEach(function (row) { if (!row.del) gWed[G.get(row, 'id')] = G.get(row, 'weddingId'); });
  E.rows.forEach(function (row) { if (!row.del) E.set(row, 'weddingName', couple[E.get(row, 'weddingId')] || ''); });
  G.rows.forEach(function (row) { if (!row.del) G.set(row, 'weddingName', couple[G.get(row, 'weddingId')] || ''); });
  I.rows.forEach(function (row) {
    if (row.del) return;
    var gid = I.get(row, 'guestId');
    if (!I.get(row, 'weddingId') && gWed[gid]) I.set(row, 'weddingId', gWed[gid]);
    I.set(row, 'weddingName', couple[I.get(row, 'weddingId')] || '');
    I.set(row, 'guestName', gName[gid] || '');
    I.set(row, 'eventName', eName[I.get(row, 'eventId')] || '');
  });
};

function gone_(r, what) {
  r.status = 'gone';
  r.message = 'Not saved: ' + what + ' is no longer in the sheet (deleted on another device or in the sheet).';
  return r;
}

function keyOf_(table, o) {
  return table === 'invitations' ? (o.guestId || '') + '|' + (o.eventId || '') : (o.id || '');
}

/* ------------------------------------------------------------------ */
/* Table_: reads a tab once, edits in memory, writes only what changed */
/* ------------------------------------------------------------------ */

function Table_(ss, name, tz) {
  var def = TABLES[name];
  var sheet = ss.getSheetByName(def.sheet);
  if (!sheet) throw apiError_('setup_needed', 'The "' + def.sheet + '" tab is missing. In the sheet, choose Wedding app > Set up or repair the sheet.');
  this.name = name; this.def = def; this.sheet = sheet; this.tz = tz;
  var lastRow = sheet.getLastRow(), lastCol = Math.max(sheet.getLastColumn(), 1);
  var values = lastRow > 0 ? sheet.getRange(1, 1, lastRow, lastCol).getValues() : [[]];
  this.header = values[0].map(function (h) { return String(h).trim(); });
  this.width = lastCol;
  this.col = {}; this.type = {};
  for (var c = 0; c < def.cols.length; c++) {
    var idx = this.header.indexOf(def.cols[c][1]);
    if (idx < 0) throw apiError_('setup_needed', 'Column "' + def.cols[c][1] + '" is missing in the "' + def.sheet + '" tab. In the sheet, choose Wedding app > Set up or repair the sheet.');
    this.col[def.cols[c][0]] = idx;
    this.type[def.cols[c][0]] = def.cols[c][2];
  }
  this.rows = [];
  this.byKey = {};
  this.existing = Math.max(lastRow - 1, 0);
  for (var i = 1; i < values.length; i++) {
    var row = { n: i + 1, v: values[i], del: false, fresh: false };
    this.rows.push(row);
    var k = this.keyOf(row);
    if (k && k !== '|' && !this.byKey[k]) this.byKey[k] = row; // first row wins if an ID is duplicated
  }
  this.dirty = {};
  this.fresh = [];
}

Table_.prototype.keyOf = function (row) {
  return this.name === 'invitations' ? this.get(row, 'guestId') + '|' + this.get(row, 'eventId') : this.get(row, 'id');
};

Table_.prototype.get = function (row, f) {
  var v = fromCell_(this.type[f], row.v[this.col[f]], this.tz);
  if (this.type[f] === 'int' && v === null) v = f === 'members' ? 1 : 0;
  if (f === 'members' && v < 1) v = 1;
  return v;
};

Table_.prototype.obj = function (row) {
  var o = {};
  for (var i = 0; i < this.def.cols.length; i++) {
    var c = this.def.cols[i];
    if (c[2] !== 'derived') o[c[0]] = this.get(row, c[0]);
  }
  return o;
};

Table_.prototype.list = function () {
  var out = [];
  for (var i = 0; i < this.rows.length; i++) {
    var row = this.rows[i];
    if (!row.del && this.byKey[this.keyOf(row)] === row) out.push(this.obj(row));
  }
  return out;
};

Table_.prototype.find = function (key) {
  var row = this.byKey[key];
  return row && !row.del ? row : null;
};

Table_.prototype.set = function (row, f, value) {
  var c = this.col[f], type = this.type[f];
  var cell = toCell_(type, value, this.tz);
  if (canon_(fromCell_(type, row.v[c], this.tz)) === canon_(fromCell_(type, cell, this.tz))) return false;
  row.v[c] = cell;
  if (!row.fresh) this.dirty[row.n + ':' + c] = true;
  return true;
};

Table_.prototype.insert = function (o) {
  var v = [];
  for (var i = 0; i < this.width; i++) v.push('');
  var row = { n: this.existing + 2 + this.fresh.length, v: v, del: false, fresh: true };
  for (var f in o) if (this.col.hasOwnProperty(f)) row.v[this.col[f]] = toCell_(this.type[f], o[f], this.tz);
  this.rows.push(row);
  this.fresh.push(row);
  var k = this.keyOf(row);
  if (k) this.byKey[k] = row;
  return row;
};

Table_.prototype.remove = function (row) {
  row.del = true;
  var k = this.keyOf(row);
  if (this.byKey[k] === row) delete this.byKey[k];
};

Table_.prototype.flush = function () {
  var sh = this.sheet, self = this;
  // 1. Changed cells in existing rows.
  var byCol = {};
  Object.keys(this.dirty).forEach(function (k) {
    var p = k.split(':');
    (byCol[p[1]] = byCol[p[1]] || []).push(Number(p[0]));
  });
  Object.keys(byCol).forEach(function (cs) {
    var c = Number(cs), ns = byCol[cs], type = self.typeAt(c);
    if (ns.length > 25) {
      var block = [];
      for (var i = 0; i < self.existing; i++) block.push([outCell_(type, self.rows[i].v[c])]);
      sh.getRange(2, c + 1, self.existing, 1).setValues(block);
    } else {
      ns.forEach(function (n) { sh.getRange(n, c + 1).setValue(outCell_(type, self.rows[n - 2].v[c])); });
    }
  });
  // 2. New rows: number formats first so phone numbers keep their leading 0.
  if (this.fresh.length) {
    var start = this.fresh[0].n, count = this.fresh.length;
    ensureRows_(sh, start + count - 1);
    this.def.cols.forEach(function (cd) {
      sh.getRange(start, self.col[cd[0]] + 1, count, 1).setNumberFormat(NUMBER_FORMATS[cd[2]]);
    });
    sh.getRange(start, 1, count, this.width).setValues(this.fresh.map(function (row) {
      return row.v.map(function (x, c) { return outCell_(self.typeAt(c), x); });
    }));
  }
  // 3. Deleted rows, bottom first, in runs of neighbouring rows.
  var gone = this.rows.filter(function (row) { return row.del; }).map(function (row) { return row.n; }).sort(function (a, b) { return b - a; });
  var i = 0;
  while (i < gone.length) {
    var hi = gone[i], lo = hi;
    while (i + 1 < gone.length && gone[i + 1] === lo - 1) { i++; lo = gone[i]; }
    sh.deleteRows(lo, hi - lo + 1);
    i++;
  }
};

Table_.prototype.typeAt = function (c) {
  for (var f in this.col) if (this.col[f] === c) return this.type[f];
  return 'other';
};

/* Append-only tabs: Sent_Log and Deleted. Reads only the header and the ID column. */
function Appender_(ss, name, tz, idField) {
  var def = TABLES[name];
  var sheet = ss.getSheetByName(def.sheet);
  if (!sheet) throw apiError_('setup_needed', 'The "' + def.sheet + '" tab is missing. In the sheet, choose Wedding app > Set up or repair the sheet.');
  this.def = def; this.sheet = sheet; this.tz = tz; this.idField = idField;
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  this.header = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  this.width = lastCol;
  this.col = {}; this.type = {};
  for (var c = 0; c < def.cols.length; c++) {
    var idx = this.header.indexOf(def.cols[c][1]);
    if (idx < 0) throw apiError_('setup_needed', 'Column "' + def.cols[c][1] + '" is missing in the "' + def.sheet + '" tab. In the sheet, choose Wedding app > Set up or repair the sheet.');
    this.col[def.cols[c][0]] = idx;
    this.type[def.cols[c][0]] = def.cols[c][2];
  }
  this.lastRow = Math.max(sheet.getLastRow(), 1);
  this.rows = [];
  this.ids = null;
}

Appender_.prototype.has = function (id) {
  if (!this.ids) {
    this.ids = {};
    var n = this.lastRow - 1;
    if (n > 0) {
      var vals = this.sheet.getRange(2, this.col[this.idField] + 1, n, 1).getValues();
      for (var i = 0; i < vals.length; i++) this.ids[String(vals[i][0])] = true;
    }
  }
  return !!this.ids[id];
};

Appender_.prototype.append = function (o) {
  var v = [];
  for (var i = 0; i < this.width; i++) v.push('');
  for (var f in o) if (this.col.hasOwnProperty(f)) v[this.col[f]] = outCell_(this.type[f], toCell_(this.type[f], o[f], this.tz));
  this.rows.push(v);
  if (this.idField) { this.has(''); this.ids[o[this.idField]] = true; }
};

Appender_.prototype.flush = function () {
  if (!this.rows.length) return;
  var sh = this.sheet, start = this.lastRow + 1, count = this.rows.length, self = this;
  ensureRows_(sh, start + count - 1);
  this.def.cols.forEach(function (cd) {
    sh.getRange(start, self.col[cd[0]] + 1, count, 1).setNumberFormat(NUMBER_FORMATS[cd[2]]);
  });
  sh.getRange(start, 1, count, this.width).setValues(this.rows);
  this.lastRow += count;
  this.rows = [];
};

function readLog_(ss, tz, count) {
  var def = TABLES.log, sh = ss.getSheetByName(def.sheet);
  if (!sh) return { total: 0, from: 0, rows: [] };
  var last = sh.getLastRow(), total = Math.max(last - 1, 0);
  var from = count > 0 && count <= total ? count : 0;
  if (total - from <= 0) return { total: total, from: from, rows: [] };
  var lastCol = sh.getLastColumn();
  var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  var vals = sh.getRange(2 + from, 1, total - from, lastCol).getValues();
  var idx = def.cols.map(function (c) { return [c[0], header.indexOf(c[1]), c[2]]; });
  var rows = vals.map(function (v) {
    var o = {};
    idx.forEach(function (x) { o[x[0]] = x[1] < 0 ? '' : fromCell_(x[2], v[x[1]], tz); });
    if (o.members === null) o.members = 1;
    return o;
  });
  return { total: total, from: from, rows: rows };
}

function ensureRows_(sh, lastNeeded) {
  var max = sh.getMaxRows();
  if (max < lastNeeded) sh.insertRowsAfter(max, lastNeeded - max + 100);
}

/* ------------------------------------------------------------------ */
/* Value conversion between the app and sheet cells                   */
/* ------------------------------------------------------------------ */

function fromCell_(type, v, tz) {
  if (v === null || v === undefined) v = '';
  switch (type) {
    case 'int':
      var n = parseInt(v, 10);
      return isNaN(n) ? null : n;
    case 'date': return toYmd_(v, tz);
    case 'ts': return toIso_(v, tz);
    case 'yesno': return v === true || /^(yes|y|true|sent|1|✔|✓)$/i.test(String(v).trim());
    case 'sendby': return /print|card|address|post/i.test(String(v)) ? 'print' : 'wa';
    case 'rsvp': return /^(conf|yes|coming|✔|✓)/i.test(String(v).trim()) ? 'Confirmed' : 'Invited';
    default:
      if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
      return String(v).replace(/\r\n?/g, '\n').trim();
  }
}

function toCell_(type, v, tz) {
  switch (type) {
    case 'int': return Number(v) || 0;
    case 'date': return v ? ymdToSerial_(String(v)) : '';
    case 'ts': return v ? isoToSerial_(String(v), tz) : '';
    case 'yesno': return v ? 'Yes' : 'No';
    case 'sendby': return v === 'print' ? 'Printed card' : 'WhatsApp';
    case 'rsvp': return v === 'Confirmed' ? 'Confirmed' : 'Invited';
    default: return v === null || v === undefined ? '' : String(v);
  }
}

// A leading apostrophe stops Sheets reading text such as "=..." or "+92..." as a formula or number.
function outCell_(type, v) {
  if (typeof v === 'string' && /^[=+\-]/.test(v) && (NUMBER_FORMATS[type] === '@' || type === 'other')) return "'" + v;
  return v;
}

function clean_(table, f, v) {
  if (v === null || v === undefined) v = '';
  switch (f) {
    case 'members': return Math.max(1, parseInt(v, 10) || 1);
    case 'order': return parseInt(v, 10) || 0;
    case 'sendBy': return v === 'print' ? 'print' : 'wa';
    case 'rsvp': return v === 'Confirmed' ? 'Confirmed' : 'Invited';
    case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : '';
    case 'cc': return String(v).replace(/\D/g, '');
    default: return String(v).replace(/\r\n?/g, '\n').trim().slice(0, 5000);
  }
}

function canon_(v) {
  return String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').trim();
}

function pad_(n) { return (n < 10 ? '0' : '') + n; }

function ymdToSerial_(ymd) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return '';
  return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - EPOCH_MS) / DAY_MS;
}

function isoToSerial_(iso, tz) {
  var d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  var w = Utilities.formatDate(d, tz, 'yyyy-MM-dd HH:mm:ss').split(/[- :]/);
  return (Date.UTC(+w[0], +w[1] - 1, +w[2], +w[3], +w[4], +w[5]) - EPOCH_MS) / DAY_MS;
}

function serialWall_(n) {
  var d = new Date(Math.round(n * DAY_MS) + EPOCH_MS);
  return d.getUTCFullYear() + '-' + pad_(d.getUTCMonth() + 1) + '-' + pad_(d.getUTCDate()) + ' ' +
    pad_(d.getUTCHours()) + ':' + pad_(d.getUTCMinutes()) + ':' + pad_(d.getUTCSeconds());
}

function toYmd_(v, tz) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  if (typeof v === 'number') return serialWall_(v).slice(0, 10);
  var s = String(v).trim();
  if (!s) return '';
  var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return validYmd_(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-\/ .]([A-Za-z]{3,9}|\d{1,2})[-\/ .](\d{4})$/.exec(s);
  if (m) {
    var mo = /^\d+$/.test(m[2]) ? +m[2] : MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    return validYmd_(+m[3], mo, +m[1]);
  }
  return '';
}

function validYmd_(y, m, d) {
  var t = new Date(Date.UTC(y, m - 1, d));
  if (m < 1 || m > 12 || t.getUTCDate() !== d) return '';
  return y + '-' + pad_(m) + '-' + pad_(d);
}

function toIso_(v, tz) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString();
  if (typeof v === 'number') return Utilities.parseDate(serialWall_(v), tz, 'yyyy-MM-dd HH:mm:ss').toISOString();
  var s = String(v).trim();
  if (!s) return '';
  var m = /^(.+?)(?:[ T](\d{1,2}):(\d{2}))?$/.exec(s);
  var ymd = m ? toYmd_(m[1], tz) : '';
  if (!ymd) {
    var d = new Date(s);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }
  var hh = m[2] ? pad_(+m[2]) : '00', mm = m[3] || '00';
  return Utilities.parseDate(ymd + ' ' + hh + ':' + mm + ':00', tz, 'yyyy-MM-dd HH:mm:ss').toISOString();
}

function niceDate_(ymd) {
  var p = ymd.split('-');
  return p[2] + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1] + '-' + p[0];
}

function newId_(prefix) {
  var A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', s = '';
  for (var i = 0; i < 8; i++) s += A.charAt(Math.floor(Math.random() * 32));
  return prefix + '-' + s;
}

/* ------------------------------------------------------------------ */
/* Drive images                                                       */
/* ------------------------------------------------------------------ */

function imageFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('IMAGE_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (err) { /* folder no longer reachable: make a new one */ }
  }
  var folder = DriveApp.createFolder(IMAGE_FOLDER_NAME);
  props.setProperty('IMAGE_FOLDER_ID', folder.getId());
  return folder;
}

function inFolder_(file, folder) {
  var parents = file.getParents(), fid = folder.getId();
  while (parents.hasNext()) if (parents.next().getId() === fid) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Setup, menu and passcode (run these from the sheet or the editor)   */
/* ------------------------------------------------------------------ */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Wedding app')
    .addItem('Set up or repair the sheet', 'setup')
    .addItem('Set or change passcode', 'setPasscode')
    .addToUi();
}

/**
 * Creates any missing tabs and columns, formats them, and creates the Drive
 * folder for images. Safe to run again: it only adds, it never removes.
 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId());
  var notes = [];
  Object.keys(TABLES).forEach(function (name) {
    var def = TABLES[name];
    var sh = ss.getSheetByName(def.sheet);
    if (!sh && name === 'weddings') {
      var first = ss.getSheets()[0];
      if (ss.getSheets().length === 1 && first.getLastRow() === 0 && first.getLastColumn() === 0) {
        sh = first.setName(def.sheet);
      }
    }
    if (!sh) { sh = ss.insertSheet(def.sheet); notes.push('Added tab ' + def.sheet); }
    var lastCol = sh.getLastColumn();
    var header = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); }) : [];
    def.cols.forEach(function (cd) {
      if (header.indexOf(cd[1]) < 0) {
        header.push(cd[1]);
        sh.getRange(1, header.length).setValue(cd[1]);
        if (lastCol) notes.push('Added column "' + cd[1] + '" to ' + def.sheet);
      }
    });
    var width = header.length;
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#f6e7c1').setFontColor('#7d1126').setVerticalAlignment('middle');
    var rows = Math.max(sh.getMaxRows() - 1, 1);
    def.cols.forEach(function (cd) {
      var c = header.indexOf(cd[1]) + 1;
      sh.getRange(2, c, rows, 1).setNumberFormat(NUMBER_FORMATS[cd[2]]);
      sh.setColumnWidth(c, cd[3]);
      var list = cd[2] === 'sendby' ? ['WhatsApp', 'Printed card'] : cd[2] === 'rsvp' ? ['Invited', 'Confirmed'] : cd[2] === 'yesno' ? ['Yes', 'No'] : null;
      if (list) {
        sh.getRange(2, c, rows, 1).setDataValidation(
          SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build());
      }
    });
    var label = 'Wedding Guest Manager: ' + def.sheet;
    var has = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).concat(sh.getProtections(SpreadsheetApp.ProtectionType.RANGE))
      .some(function (p) { return p.getDescription() === label; });
    if (!has) {
      var target = name === 'log' || name === 'deleted' ? sh : sh.getRange(1, 1, 1, width);
      target.protect().setDescription(label).setWarningOnly(true);
    }
  });
  // The images folder belongs to the sheet's owner. If someone else runs setup
  // (an editor), keep the owner's folder rather than making a new one in their Drive.
  var props = PropertiesService.getScriptProperties();
  var folderNote;
  if (props.getProperty('IMAGE_FOLDER_ID')) {
    try { folderNote = 'Images folder in Drive: "' + DriveApp.getFolderById(props.getProperty('IMAGE_FOLDER_ID')).getName() + '". '; }
    catch (err) { folderNote = 'Images folder: kept as set up by the sheet owner. '; }
  } else {
    folderNote = 'Images folder in Drive: "' + imageFolder_().getName() + '". ';
  }
  var hasPass = !!props.getProperty('PASSCODE');
  var msg = 'Setup complete. ' + (notes.length ? notes.join('. ') + '. ' : '') + folderNote +
    (hasPass ? 'A passcode is set.' : 'Next: set a passcode (Wedding app > Set or change passcode).');
  Logger.log(msg);
  try { ss.toast(msg, 'Wedding Guest Manager', 10); } catch (err) { /* run from the editor */ }
  return msg;
}

function setPasscode() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Set or change passcode',
    'Choose a passcode of at least 8 characters (a short phrase is easiest). You will type it once on each device.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var p = r.getResponseText().trim();
  if (p.length < 8) { ui.alert('Please use at least 8 characters. Nothing was changed.'); return; }
  PropertiesService.getScriptProperties().setProperty('PASSCODE', p);
  ui.alert('Passcode saved. A device that used an older passcode will ask for the new one.');
}
