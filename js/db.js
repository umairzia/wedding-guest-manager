// IndexedDB storage on this device: the copy of the sheet, the queue of
// changes waiting to sync, cached images and settings.

const DB_NAME = 'wedding-guest-manager';
const VERSION = 1;
let opening = null;

function open() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
        if (!d.objectStoreNames.contains('images')) d.createObjectStore('images');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return opening;
}

async function run(store, mode, make) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = make(t.objectStore(store));
    t.oncomplete = () => resolve(req && typeof req === 'object' && 'result' in req ? req.result : req);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage transaction aborted'));
  });
}

export const kvGet = (k) => run('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k, v) => run('kv', 'readwrite', (s) => s.put(v, k));
export const kvDel = (k) => run('kv', 'readwrite', (s) => s.delete(k));

export const outboxAll = () => run('outbox', 'readonly', (s) => s.getAll());
export const outboxPut = (op) => run('outbox', 'readwrite', (s) => s.put(op));

/** Adds operations in one transaction and writes their sequence numbers back onto them. */
export async function outboxAdd(ops) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction('outbox', 'readwrite');
    const s = t.objectStore('outbox');
    for (const op of ops) {
      const copy = { ...op };
      delete copy.seq;
      s.add(copy).onsuccess = (e) => { op.seq = e.target.result; };
    }
    t.oncomplete = () => resolve(ops);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage transaction aborted'));
  });
}

export const outboxDelete = (seqs) => run('outbox', 'readwrite', (s) => { seqs.forEach((q) => s.delete(q)); return null; });

export const imgGet = (id) => run('images', 'readonly', (s) => s.get(id));
export const imgPut = (id, v) => run('images', 'readwrite', (s) => s.put(v, id));

export async function clearAll() {
  for (const s of ['kv', 'outbox', 'images']) await run(s, 'readwrite', (st) => st.clear());
}
