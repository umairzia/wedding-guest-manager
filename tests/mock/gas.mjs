// A small stand-in for the Google Apps Script services that Code.gs uses,
// so the real back-end code can run and be tested in Node.
// It copies the Sheets behaviours that matter for this app:
//  - text typed into a non-text column turns into a number ("0300..." loses the 0)
//  - strings starting with "=" become formulas unless escaped with a leading '
//  - date-formatted numbers come back from getValues() as Date objects
//  - strict dropdown validation rejects other values written by the script
//  - ranges outside the sheet size throw, as in Apps Script
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86400000;

function tzParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  const p = {};
  for (const x of f.formatToParts(date)) p[x.type] = x.value;
  return p;
}

function formatDate(date, tz, pattern) {
  const p = tzParts(date, tz);
  return pattern
    .replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day)
    .replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
}

// Returns milliseconds; callers wrap them in the script's own Date type.
function parseDateMs(str, tz) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(str);
  if (!m) throw new Error('Unparseable date: ' + str);
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  let guess = wall;
  for (let i = 0; i < 3; i++) {
    const p = tzParts(new Date(guess), tz);
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    guess += wall - asUtc;
  }
  return guess;
}

const isDateFormat = (f) => /yy|dd/i.test(f || '');

class Cell {
  constructor(f = 'General', dv = null) { this.v = ''; this.f = f; this.dv = dv; }
}

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  cells(fn) {
    for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) fn(this.sheet.cell(this.r + i, this.c + j), i, j);
    return this;
  }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sheet.read(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  getValue() { return this.sheet.read(this.r, this.c); }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some((row) => row.length !== this.nc)) {
      throw new Error(`setValues: data has ${vals.length}x${vals[0] && vals[0].length}, range is ${this.nr}x${this.nc}`);
    }
    vals.forEach((row, i) => row.forEach((v, j) => this.sheet.write(this.r + i, this.c + j, v)));
    return this;
  }
  setValue(v) { return this.cells((cell, i, j) => this.sheet.write(this.r + i, this.c + j, v)); }
  setNumberFormat(f) { return this.cells((cell) => { cell.f = f; }); }
  setDataValidation(dv) { return this.cells((cell) => { cell.dv = dv; }); }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setFontColor() { return this; }
  setVerticalAlignment() { return this; }
  protect() { return this.sheet.addProtection('RANGE'); }
}

class Sheet {
  constructor(ss, name) {
    this.ss = ss; this.name = name; this.maxCols = 26;
    this.rows = Array.from({ length: 1000 }, () => this.blankRow());
    this.frozen = 0; this.protections = [];
  }
  blankRow(like) {
    return Array.from({ length: this.maxCols }, (_, j) => new Cell(like ? like[j].f : 'General', like ? like[j].dv : null));
  }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getMaxRows() { return this.rows.length; }
  getLastRow() {
    for (let i = this.rows.length - 1; i >= 0; i--) if (this.rows[i].some((c) => c.v !== '')) return i + 1;
    return 0;
  }
  getLastColumn() {
    let last = 0;
    for (const row of this.rows) for (let j = row.length - 1; j >= last; j--) if (row[j].v !== '') { last = j + 1; break; }
    return last;
  }
  getRange(r, c, nr = 1, nc = 1) {
    if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > this.rows.length || c + nc - 1 > this.maxCols) {
      throw new Error(`The coordinates of the range are outside the dimensions of the sheet (${this.name} r${r} c${c} ${nr}x${nc}, max ${this.rows.length}x${this.maxCols}).`);
    }
    return new Range(this, r, c, nr, nc);
  }
  cell(r, c) { return this.rows[r - 1][c - 1]; }
  read(r, c) {
    const cell = this.cell(r, c);
    if (typeof cell.v === 'number' && isDateFormat(cell.f)) {
      const d = new Date(Math.round(cell.v * DAY_MS) + EPOCH_MS);
      const wall = d.toISOString().slice(0, 19).replace('T', ' ');
      // Dates must come from the script's own sandbox so `instanceof Date` works, as in Apps Script.
      return new this.ss.ScriptDate(parseDateMs(wall, this.ss.tz));
    }
    return cell.v;
  }
  write(r, c, v) {
    const cell = this.cell(r, c);
    if (v === null || v === undefined) v = '';
    if (v instanceof Date || v instanceof this.ss.ScriptDate) {
      const p = tzParts(v, this.ss.tz);
      v = (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - EPOCH_MS) / DAY_MS;
    } else if (typeof v === 'string') {
      if (v.startsWith("'")) v = v.slice(1);
      else if (v.startsWith('=')) throw new Error(`Formula written to ${this.name} r${r}c${c}: ${v}`);
      else if (cell.f !== '@' && /^[+-]?\d+(\.\d+)?$/.test(v.trim())) v = Number(v);
    }
    if (cell.dv && v !== '' && !cell.dv.list.includes(v)) {
      throw new Error(`The data you entered in cell ${this.name} r${r}c${c} (${v}) violates the data validation rules set on this cell.`);
    }
    cell.v = v;
  }
  setFrozenRows(n) { this.frozen = n; }
  setColumnWidth() {}
  insertRowsAfter(after, n) {
    const like = this.rows[after - 1];
    this.rows.splice(after, 0, ...Array.from({ length: n }, () => this.blankRow(like)));
  }
  deleteRows(start, n) {
    if (start < 1 || start + n - 1 > this.rows.length) throw new Error('deleteRows out of range');
    this.rows.splice(start - 1, n);
  }
  addProtection(type) {
    const p = { type, description: '', warning: false };
    const api = {
      setDescription: (d) => { p.description = d; return api; },
      setWarningOnly: (w) => { p.warning = w; return api; },
      getDescription: () => p.description
    };
    this.protections.push(api);
    return api;
  }
  protect() { return this.addProtection('SHEET'); }
  getProtections() { return this.protections; }
  // Test helpers ------------------------------------------------------
  headers() { return this.rows[0].map((c) => c.v).filter((v) => v !== ''); }
  records() {
    const h = this.rows[0].map((c) => c.v);
    const out = [];
    for (let i = 2; i <= this.getLastRow(); i++) {
      const o = {};
      h.forEach((name, j) => { if (name !== '') o[name] = this.read(i, j + 1); });
      out.push(o);
    }
    return out;
  }
  // Emulates a person typing into a cell in the Sheets UI.
  typeInto(rowIndex, header, text) {
    const c = this.rows[0].findIndex((cell) => cell.v === header) + 1;
    if (!c) throw new Error('No column ' + header);
    const cell = this.cell(rowIndex, c);
    if (isDateFormat(cell.f) && typeof text === 'string') {
      const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
      if (m) {
        const mo = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase());
        cell.v = (Date.UTC(+m[3], mo, +m[1]) - EPOCH_MS) / DAY_MS;
        return;
      }
    }
    this.write(rowIndex, c, text);
  }
}

class Spreadsheet {
  constructor(tz) { this.tz = tz; this.ScriptDate = Date; this.sheets = [new Sheet(this, 'Sheet1')]; }
  getName() { return 'Test wedding sheet'; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/TEST/edit'; }
  getId() { return 'TEST'; }
  getSpreadsheetTimeZone() { return this.tz; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(this, n); this.sheets.push(s); return s; }
  toast() {}
}

class Blob {
  constructor(bytes, type, name) { this.bytes = Buffer.from(bytes.map ? bytes.map((b) => b & 255) : bytes); this.type = type; this.name = name; }
  getBytes() { return Array.from(this.bytes).map((b) => (b > 127 ? b - 256 : b)); }
  getContentType() { return this.type; }
  getName() { return this.name; }
}

export function createGas({ tz = 'Asia/Karachi' } = {}) {
  const ss = new Spreadsheet(tz);
  const props = new Map();
  const cache = new Map();
  const logs = [];
  const drive = { folders: new Map(), files: new Map(), n: 0 };
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };

  const makeFolder = (name) => {
    const id = 'folder' + ++drive.n;
    const folder = {
      getId: () => id, getName: () => name,
      createFile: (blob) => {
        const fid = 'file' + ++drive.n;
        const file = {
          getId: () => fid, getName: () => blob.getName(), getBlob: () => blob,
          getMimeType: () => blob.getContentType(), getParents: () => iter([folder])
        };
        drive.files.set(fid, file);
        return file;
      },
      getFilesByName: (n) => iter([...drive.files.values()].filter((f) => f.getName() === n && f.getParents().next().getId() === id))
    };
    drive.folders.set(id, folder);
    return folder;
  };

  const globals = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      getActive: () => ss,
      flush: () => {},
      getUi: () => { throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); },
      ProtectionType: { SHEET: 'SHEET', RANGE: 'RANGE' },
      newDataValidation: () => {
        const rule = { list: [] };
        const b = {
          requireValueInList: (list) => { rule.list = list; return b; },
          setAllowInvalid: () => b,
          build: () => rule
        };
        return b;
      }
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); },
        deleteProperty: (k) => { props.delete(k); }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { const e = cache.get(k); return e && e.until > Date.now() ? e.v : null; },
        put: (k, v, s) => { cache.set(k, { v, until: Date.now() + (s || 600) * 1000 }); },
        remove: (k) => { cache.delete(k); }
      })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => { const o = { content: s, setMimeType: () => o, getContent: () => s }; return o; }
    },
    Utilities: {
      formatDate,
      parseDate: (s, tz) => new ss.ScriptDate(parseDateMs(s, tz)),
      DigestAlgorithm: { MD5: 'md5' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, text) => Array.from(crypto.createHash(alg).update(text, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      base64Encode: (x) => Buffer.from(typeof x === 'string' ? x : x.map((b) => b & 255)).toString('base64'),
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')).map((b) => (b > 127 ? b - 256 : b)),
      newBlob: (bytes, type, name) => new Blob(bytes, type, name)
    },
    DriveApp: {
      createFolder: (name) => makeFolder(name),
      getFolderById: (id) => { if (!drive.folders.has(id)) throw new Error('No folder ' + id); return drive.folders.get(id); },
      getFileById: (id) => { if (!drive.files.has(id)) throw new Error('No file ' + id); return drive.files.get(id); }
    },
    Logger: { log: (m) => logs.push(m) },
    console
  };

  const context = vm.createContext(globals);
  ss.ScriptDate = vm.runInContext('Date', context);
  const code = fs.readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8');
  vm.runInContext(code, context, { filename: 'Code.gs' });

  const post = (body) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body), type: 'text/plain' } }).getContent());

  return { ss, props, drive, logs, context, post, sheet: (n) => ss.getSheetByName(n) };
}
