// Document store on IndexedDB. Same database and record shapes as PocketScan v1,
// so every existing scan carries over untouched.
//   docs  : { id, name, created, updated, notes?, pages: [{ id, quad, rot, filter, adj, thumb, ow, oh, pending? }] }
//   blobs : 'raw_<page>' original photo · 'src_<page>' normalised source · 'out_<page>' finished scan (JPEG)
import { emit } from "./bus.js";

let db = null;
const cache = new Map(); // id -> doc

function tx(store, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode); const q = fn(t.objectStore(store)); let out;
    if (q) q.onsuccess = () => (out = q.result);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}

export async function init() {
  db = await new Promise((res, rej) => {
    const r = indexedDB.open("pocketscan", 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("docs", { keyPath: "id" }); d.createObjectStore("blobs"); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  for (const d of await tx("docs", "readonly", (s) => s.getAll())) cache.set(d.id, d);
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** All documents, newest first (by creation, so paging order never jumps while you edit). */
export const docs = () => [...cache.values()].sort((a, b) => b.created - a.created);
export const doc = (id) => cache.get(id) || null;
export const pageCount = () => docs().reduce((a, d) => a + d.pages.length, 0);

export function newDoc() {
  const now = Date.now(), d = new Date();
  return { id: uid(), name: "Scan " + d.toISOString().slice(0, 10) + " " + d.toTimeString().slice(0, 5).replace(":", "."), created: now, updated: now, notes: "", pages: [] };
}
export function newPage(filter) { return { id: uid(), quad: null, rot: 0, filter, adj: { b: 0, c: 0, s: 40 }, thumb: "", ow: 0, oh: 0 }; }

export async function saveDoc(d, { quiet = false } = {}) {
  d.updated = Date.now();
  cache.set(d.id, d);
  await tx("docs", "readwrite", (s) => s.put(d));
  if (!quiet) emit("docs", { id: d.id, op: "save" });
}
export async function deleteDoc(d) {
  for (const p of d.pages) for (const k of ["raw_", "src_", "out_"]) await delBlob(k + p.id);
  cache.delete(d.id);
  await tx("docs", "readwrite", (s) => s.delete(d.id));
  emit("docs", { id: d.id, op: "delete" });
}
/** Remove one page; deletes the document when it was the last page. Returns true if the doc is gone. */
export async function deletePage(d, pageId) {
  const i = d.pages.findIndex((p) => p.id === pageId); if (i < 0) return false;
  d.pages.splice(i, 1);
  for (const k of ["raw_", "src_", "out_"]) await delBlob(k + pageId);
  if (!d.pages.length) { await deleteDoc(d); return true; }
  await saveDoc(d); return false;
}

export async function putBlob(k, blob) { const buf = await blob.arrayBuffer(); await tx("blobs", "readwrite", (s) => s.put({ type: blob.type, buf }, k)); }
export async function getBlob(k) { const v = await tx("blobs", "readonly", (s) => s.get(k)); return v ? new Blob([v.buf], { type: v.type }) : null; }
export async function delBlob(k) { await tx("blobs", "readwrite", (s) => s.delete(k)); }
/** Approximate bytes used by one document's finished pages. */
export async function docBytes(d) {
  let n = 0;
  for (const p of d.pages) { const v = await tx("blobs", "readonly", (s) => s.get("out_" + p.id)); if (v) n += v.buf.byteLength; }
  return n;
}
