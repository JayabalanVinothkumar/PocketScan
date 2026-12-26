// Capture → store → detect → render. Every photo is written to IndexedDB *before* any heavy work,
// so nothing is lost if iOS restarts the app for memory while a page is processing.
import * as store from "./store.js";
import { emit } from "./bus.js";
import { prefs, maxSide, PREV } from "./prefs.js";
import { loadCanvas, scaleCanvas, renderPage, makeThumb, toBlob, free } from "./imaging.js";
import { detectPage } from "./pagefind.js";

export const markBusy = (on) => (prefs.busy = on);

/** Store raw photos as pending pages. Creates the document when docId is empty. */
export async function addRaw(blobs, docId) {
  let d = docId ? store.doc(docId) : null;
  if (!d) d = store.newDoc();
  const pages = [];
  for (const b of blobs) { const p = store.newPage(prefs.filter); p.pending = "raw"; await store.putBlob("raw_" + p.id, b); d.pages.push(p); pages.push(p); }
  await store.saveDoc(d);
  return { doc: d, pages };
}

/** raw photo -> normalised source (orientation baked in, size capped) + detected corners. */
export async function prepareSource(d, page) {
  markBusy(true);
  const raw = await store.getBlob("raw_" + page.id);
  if (!raw) throw new Error("Photo data is missing");
  const canvas = await loadCanvas(raw, maxSide());
  const blob = await toBlob(canvas, "image/jpeg", 0.95);
  const prev = scaleCanvas(canvas, PREV);
  page.quad = await detectPage(prev);
  await store.putBlob("src_" + page.id, blob); await store.delBlob("raw_" + page.id);
  page.pending = "src"; await store.saveDoc(d);
  markBusy(false);
  return { canvas, prev };
}

/** Render a page at full resolution and store the finished JPEG + thumbnail. */
export async function finishPage(d, page, src) {
  markBusy(true);
  const own = !src;
  if (own) src = await loadCanvas(await store.getBlob("src_" + page.id), maxSide());
  const out = renderPage(src, page, maxSide());
  if (own) free(src);
  const blob = await toBlob(out, "image/jpeg", 0.92);
  await store.putBlob("out_" + page.id, blob);
  page.ow = out.width; page.oh = out.height; page.thumb = makeThumb(out); page.pending = false; page.v = (page.v || 0) + 1;
  free(out);
  const i = d.pages.findIndex((p) => p.id === page.id);
  if (i >= 0) d.pages[i] = page; else d.pages.push(page);
  await store.saveDoc(d);
  markBusy(false);
  emit("page", { docId: d.id, pageId: page.id });
}

/** Fully automatic: detect + enhance with the current default mode (batch import / multi-shot). */
export async function autoProcess(d, page) {
  const r = await prepareSource(d, page);
  if (r.prev !== r.canvas) free(r.prev);
  await finishPage(d, page, r.canvas);
  free(r.canvas);
}

/** Load a page's preview source for the editor (prepares it first when still raw). */
export async function previewSource(d, page) {
  if (page.pending === "raw") { const r = await prepareSource(d, page); if (r.prev !== r.canvas) free(r.canvas); return r.prev; }
  return loadCanvas(await store.getBlob("src_" + page.id), PREV);
}
