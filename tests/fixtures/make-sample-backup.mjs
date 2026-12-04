// Makes an old-app backup file with MADE-UP data (no real guests).
// Format: {weds:[{id,bride,groom,date,cc,img,bimg,gimg,events:[{id,name,date,loc}],
//          guests:[{id,name,n,phone,addr,mode,ev:{eventId:1|2},sent}]}],cur}
// Usage: node tests/fixtures/make-sample-backup.mjs [guestsInFirstWedding] [outFile]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const id = () => Math.floor(rnd() * 36 ** 7).toString(36).padStart(7, '0');

const FAMILY = ['Khan', 'Ahmed', 'Malik', 'Sheikh', 'Qureshi', 'Butt', 'Chaudhry', 'Raza', 'Hussain', 'Siddiqui', 'Mirza', 'Javed'];
const FIRST = ['Imran', 'Nadia', 'Tariq', 'Sadia', 'Faisal', 'Rubina', 'Kamran', 'Shazia', 'Asif', 'Farah', 'Usman', 'Saima'];

async function images() {
  const { chromium } = require('playwright');
  const b = await chromium.launch();
  const p = await b.newPage();
  const make = (w, h, bg, text) => p.evaluate(([w, h, bg, text]) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#e8a317'; x.lineWidth = 10; x.strokeRect(12, 12, w - 24, h - 24);
    x.fillStyle = '#fff'; x.font = 'bold 34px Georgia'; x.textAlign = 'center'; x.fillText(text, w / 2, h / 2);
    return c.toDataURL('image/jpeg', 0.85);
  }, [w, h, bg, text]);
  const out = {
    img: await make(600, 800, '#9b1b30', 'Sample invitation'),
    bimg: await make(300, 300, '#b5294e', 'Bride'),
    gimg: await make(300, 300, '#0f5a4a', 'Groom')
  };
  await b.close();
  return out;
}

export async function makeBackup(nGuests = 24, withImages = true) {
  const im = withImages ? await images() : {};
  const ev1 = [
    { id: id(), name: 'Mehndi', date: '2026-12-18', loc: 'Sample Hall, Lahore' },
    { id: id(), name: 'Barat', date: '2026-12-19', loc: 'Sample Marquee, Lahore' },
    { id: id(), name: 'Walima', date: '2026-12-20', loc: '' }
  ];
  const guests = [];
  for (let i = 1; i <= nGuests; i++) {
    const ev = {};
    for (const e of ev1) if (rnd() < 0.75) ev[e.id] = rnd() < 0.45 ? 2 : 1;
    const n = String(i).padStart(3, '0');
    const phoneStyles = [`0300-0000${n}`, `+92 301 0000${n}`, `0092 302 0000${n}`, `0303 0000${n}`];
    guests.push({
      id: id(), name: `${pick(FIRST)} ${pick(FAMILY)} family (sample ${n})`, n: 1 + Math.floor(rnd() * 6),
      phone: i % 17 === 0 ? '' : pick(phoneStyles), addr: `House ${i}, Street ${1 + (i % 9)}\nSample Town, Lahore`,
      mode: rnd() < 0.25 ? 'print' : 'wa', ev, sent: rnd() < 0.4
    });
  }
  if (guests[0]) guests[0].ev = {}; // invited to nothing
  if (guests[1]) guests[1].ev.oldDeletedEvent = 1; // points at an event that was removed
  const ev2 = [
    { id: id(), name: 'Nikah', date: '2027-03-05', loc: 'Sample Mosque' },
    { id: id(), name: 'Walima', date: '', loc: 'Sample Garden' }
  ];
  const guests2 = [
    { id: id(), name: 'Test Family One (sample)', n: 4, phone: '0333-0000101', addr: '', mode: 'wa', ev: { [ev2[0].id]: 2, [ev2[1].id]: 1 }, sent: true },
    { id: id(), name: 'Test Family Two (sample)', n: 2, phone: '', addr: 'House 7, Sample Road\nKarachi', mode: 'print', ev: { [ev2[1].id]: 1 }, sent: false }
  ];
  return {
    weds: [
      { id: id(), bride: 'Hina', groom: 'Bilal', date: '2026-12-19', cc: '92', img: im.img || '', bimg: im.bimg || '', gimg: im.gimg || '', events: ev1, guests },
      { id: id(), bride: 'Zara', groom: 'Hamza', date: '2027-03-05', cc: '92', events: ev2, guests: guests2 }
    ],
    cur: null
  };
}

if (process.argv[1] && process.argv[1].endsWith('make-sample-backup.mjs')) {
  const n = Number(process.argv[2] || 24);
  const out = process.argv[3] || new URL('./sample-backup.json', import.meta.url).pathname;
  const b = await makeBackup(n);
  b.cur = b.weds[0].id;
  fs.writeFileSync(out, JSON.stringify(b));
  console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
}
