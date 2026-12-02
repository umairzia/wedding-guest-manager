// Images: resized on the device (as the old app did), saved to the Drive
// folder through the script, and cached on the device so they show offline.

import * as db from './db.js';
import * as api from './api.js';
import { uid } from './util.js';

const urls = new Map();
const loading = new Map();
const failedAt = new Map();
const files = new Map();
let onLoad = () => {};

export const setOnLoad = (fn) => { onLoad = fn; };

/** Resize like the old app: longest side at most `max` px, JPEG quality 0.85. */
export function resize(file, max) {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * k);
      c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(src);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that image.'))), 'image/jpeg', 0.85);
    };
    im.onerror = () => { URL.revokeObjectURL(src); reject(new Error('Could not read that image.')); };
    im.src = src;
  });
}

export async function blobToBase64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export function base64ToBlob(b64, type = 'image/jpeg') {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}

/** Stores a new image on this device; it uploads with the next sync. */
export async function saveLocal(blob) {
  const id = uid('local').replace('local-', 'local-' + Date.now().toString(36) + '-');
  await db.imgPut(id, { type: blob.type, buf: await blob.arrayBuffer() });
  urls.set(id, URL.createObjectURL(blob));
  return id;
}

/** Once the script returns the Drive file ID, keep the cached copy under that ID too. */
export async function alias(localId, fileId) {
  const rec = await db.imgGet(localId);
  if (rec) await db.imgPut(fileId, rec);
  if (urls.has(localId)) urls.set(fileId, urls.get(localId));
}

/** Object URL for an image, or '' while it loads (the screen refreshes when it arrives). */
export function url(id) {
  if (!id) return '';
  if (urls.has(id)) return urls.get(id);
  if (!loading.has(id) && !(failedAt.has(id) && Date.now() - failedAt.get(id) < 60000)) {
    loading.set(id, load(id).finally(() => loading.delete(id)));
  }
  return '';
}

async function load(id) {
  let rec = await db.imgGet(id);
  if (!rec && !id.startsWith('local-') && api.getConn() && navigator.onLine) {
    try {
      const r = await api.call('image.get', { fileId: id });
      const blob = base64ToBlob(r.data, r.mime);
      rec = { type: blob.type, buf: await blob.arrayBuffer() };
      await db.imgPut(id, rec);
    } catch (e) {
      failedAt.set(id, Date.now());
      return;
    }
  }
  if (!rec) { failedAt.set(id, Date.now()); return; }
  urls.set(id, URL.createObjectURL(new Blob([rec.buf], { type: rec.type })));
  onLoad();
}

export async function getBlob(id) {
  const rec = await db.imgGet(id);
  if (rec) return new Blob([rec.buf], { type: rec.type });
  await load(id);
  const again = await db.imgGet(id);
  return again ? new Blob([again.buf], { type: again.type }) : null;
}

/**
 * The share sheet must open straight from the tap, so the invitation image
 * is prepared as a File in advance when the Invitations tab is shown.
 */
export function prepareFile(id) {
  if (!id || files.has(id)) return;
  files.set(id, null);
  getBlob(id).then((b) => {
    if (b) files.set(id, new File([b], 'invitation.jpg', { type: 'image/jpeg' }));
    else files.delete(id);
  });
}

export const readyFile = (id) => files.get(id) || null;
