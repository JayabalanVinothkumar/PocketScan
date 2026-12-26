// Building pages that don't come straight from one photo: imported PDF pages, ID cards (front + back on one
// A4 sheet at real size) and ID photos (one photo + a 10×15 cm print sheet).
import * as store from "./store.js";
import { loadCanvas, scaleCanvas, renderPage, makeThumb, mkCanvas, toBlob, free, rotateCanvas } from "./imaging.js";
import { detectPage } from "./pagefind.js";
import { maxSide } from "./prefs.js";
import { emit } from "./bus.js";

/** Store a finished canvas as a page (no further enhancement; re-editing starts from this image). */
export async function addFinishedPage(d, canvas) {
  const p = store.newPage("original");
  p.quad = [[0, 0], [1, 0], [1, 1], [0, 1]]; p.straight = false; p.adj = { b: 0, c: 0, s: 0 };
  const blob = await toBlob(canvas, "image/jpeg", 0.93);
  await store.putBlob("src_" + p.id, blob); await store.putBlob("out_" + p.id, blob);
  p.ow = canvas.width; p.oh = canvas.height; p.thumb = makeThumb(canvas); p.pending = false; p.v = 1;
  d.pages.push(p); await store.saveDoc(d);
  emit("page", { docId: d.id, pageId: p.id });
  return p;
}

/* ---------- PDF import (pdf.js, vendored) ---------- */
let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import(new URL("../../vendor/pdfjs/pdf.min.mjs", import.meta.url).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs;
}
export async function importPdf(file, onStep) {
  const lib = await loadPdfjs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const d = store.newDoc(); d.name = file.name.replace(/\.pdf$/i, "") || d.name;
  for (let i = 1; i <= pdf.numPages; i++) {
    onStep?.(i, pdf.numPages);
    const page = await pdf.getPage(i), vp0 = page.getViewport({ scale: 1 });
    const scale = Math.min(4, 2480 / Math.max(vp0.width, vp0.height)), vp = page.getViewport({ scale });
    const c = mkCanvas(vp.width, vp.height), x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: x, viewport: vp }).promise;
    await addFinishedPage(d, c); free(c); page.cleanup();
  }
  await pdf.destroy();
  return d;
}

/* ---------- ID card: front + back at real size on one A4 page ---------- */
export async function composeIdCard(blobs, onStep) {
  const DPI = 300, A4 = [2480, 3508], CARD = [Math.round(85.6 / 25.4 * DPI), Math.round(53.98 / 25.4 * DPI)];
  const sheet = mkCanvas(A4[0], A4[1]), x = sheet.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, A4[0], A4[1]);
  for (let i = 0; i < Math.min(2, blobs.length); i++) {
    onStep?.(i, Math.min(2, blobs.length));
    const src = await loadCanvas(blobs[i], maxSide()), prev = scaleCanvas(src, 1400);
    const page = { quad: await detectPage(prev), filter: "auto", adj: { b: 0, c: 0, s: 45 }, rot: 0, straight: false };
    if (prev !== src) free(prev);
    let card = renderPage(src, page, 2000); free(src);
    if (card.height > card.width) { const r = rotateCanvas(card, 1); free(card); card = r; }
    const y = i === 0 ? Math.round(A4[1] * 0.16) : Math.round(A4[1] * 0.52);
    x.save(); x.shadowColor = "rgba(0,0,0,.0)"; x.imageSmoothingQuality = "high";
    x.drawImage(card, (A4[0] - CARD[0]) / 2, y, CARD[0], CARD[1]); x.restore();
    x.strokeStyle = "rgba(0,0,0,.12)"; x.lineWidth = 2; x.strokeRect((A4[0] - CARD[0]) / 2, y, CARD[0], CARD[1]);
    free(card);
  }
  const d = store.newDoc(); d.name = "ID card " + new Date().toISOString().slice(0, 10);
  await addFinishedPage(d, sheet); free(sheet);
  return d;
}

/* ---------- ID photo: one biometric-size photo + a 10×15 cm print sheet ---------- */
export const PHOTO_SIZES = { eu: { label: "35 × 45 mm", w: 35, h: 45 }, us: { label: "2 × 2 in", w: 50.8, h: 50.8 }, sq: { label: "51 × 51 mm", w: 51, h: 51 } };
export async function composeIdPhoto(photoCanvas, sizeKey) {
  const S = PHOTO_SIZES[sizeKey], DPI = 300, mm = (v) => Math.round(v / 25.4 * DPI);
  const pw = mm(S.w), ph = mm(S.h);
  const one = mkCanvas(pw, ph); one.getContext("2d").drawImage(photoCanvas, 0, 0, pw, ph);
  const SH = [mm(101.6), mm(152.4)], sheet = mkCanvas(SH[0], SH[1]), x = sheet.getContext("2d");   // 4×6 in print
  x.fillStyle = "#fff"; x.fillRect(0, 0, SH[0], SH[1]);
  const gap = mm(4), cols = Math.max(1, Math.floor((SH[0] - gap) / (pw + gap))), rows = Math.max(1, Math.floor((SH[1] - gap) / (ph + gap)));
  const ox = (SH[0] - cols * pw - (cols - 1) * gap) / 2, oy = (SH[1] - rows * ph - (rows - 1) * gap) / 2;
  x.strokeStyle = "rgba(0,0,0,.25)"; x.lineWidth = 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const X = ox + c * (pw + gap), Y = oy + r * (ph + gap); x.drawImage(one, X, Y); x.strokeRect(X - 0.5, Y - 0.5, pw + 1, ph + 1); }
  const d = store.newDoc(); d.name = `ID photo ${S.label}`;
  await addFinishedPage(d, one); await addFinishedPage(d, sheet); free(one); free(sheet);
  return d;
}

/* ---------- PDF tools ---------- */
async function copyPage(from, to) {
  const p = JSON.parse(JSON.stringify(from)); p.id = store.uid();
  for (const k of ["raw_", "src_", "out_"]) { const b = await store.getBlob(k + from.id); if (b) await store.putBlob(k + p.id, b); }
  to.pages.push(p);
}
export async function mergeDocs(docs) {
  const d = store.newDoc(); d.name = "Merged " + new Date().toISOString().slice(0, 10);
  for (const s of docs) for (const p of s.pages) await copyPage(p, d);
  await store.saveDoc(d); return d;
}
export async function splitDoc(src) {
  const out = [];
  for (let i = 0; i < src.pages.length; i++) { const d = store.newDoc(); d.name = `${src.name} – p${i + 1}`; d.created = Date.now() + i; await copyPage(src.pages[i], d); await store.saveDoc(d); out.push(d); }
  return out;
}
