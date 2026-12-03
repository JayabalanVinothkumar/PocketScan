// Offline text recognition (Tesseract.js, vendored under vendor/tesseract: English + German, LSTM, SIMD when
// available). Loaded lazily the first time Extract Text / To Word / searchable PDF needs it.
// Results are stored per page: page.ocr = { lang, text, words: [{ t, b: [x0, y0, x1, y1] (0..1 of the page) }] }.
import * as store from "./store.js";
import { loadCanvas, toBlob, free } from "./imaging.js";

const base = new URL("../../vendor/tesseract/", import.meta.url).href;
let lib = null, worker = null, workerLangs = "";

function simd() {
  try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; }
}
function loadLib() {
  if (lib) return lib;
  lib = new Promise((res, rej) => {
    const s = document.createElement("script"); s.src = base + "tesseract.min.js";
    s.onload = () => res(window.Tesseract); s.onerror = () => { lib = null; rej(new Error("Text recognition files couldn't load — open the app online once")); };
    document.head.append(s);
  });
  return lib;
}
let progressCb = null;
async function getWorker(langs) {
  if (worker && workerLangs === langs) return worker;
  if (worker) { await worker.terminate(); worker = null; }
  const T = await loadLib();
  worker = await T.createWorker(langs.split("+"), 1, {
    workerPath: base + "worker.min.js",
    corePath: base + "core/" + (simd() ? "tesseract-core-simd-lstm.wasm.js" : "tesseract-core-lstm.wasm.js"),
    langPath: base + "lang", gzip: true, workerBlobURL: false,
    logger: (m) => progressCb?.(m),
  });
  workerLangs = langs;
  return worker;
}

/** Recognise one finished page (uses a cached result when the page and language haven't changed). */
export async function ocrPage(d, page, langs = "eng+deu", onProgress) {
  if (page.ocr && page.ocr.lang === langs && page.ocr.v === (page.v || 0)) return page.ocr;
  const blob = await store.getBlob("out_" + page.id); if (!blob) throw new Error("This page isn't finished yet");
  const c = await loadCanvas(blob, 2400);
  const img = await toBlob(c, "image/jpeg", 0.92); const W = c.width, H = c.height; free(c);
  progressCb = onProgress;
  const w = await getWorker(langs);
  const { data } = await w.recognize(img, {}, { text: true, blocks: true });
  progressCb = null;
  const words = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const wd of l.words || []) {
    if (!wd.text?.trim() || wd.confidence < 30) continue;
    const bb = wd.bbox; words.push({ t: wd.text, b: [bb.x0 / W, bb.y0 / H, bb.x1 / W, bb.y1 / H].map((v) => +v.toFixed(4)) });
  }
  page.ocr = { lang: langs, v: page.v || 0, text: (data.text || "").replace(/\n{3,}/g, "\n\n").trim(), words };
  await store.saveDoc(d, { quiet: true });
  return page.ocr;
}

/** Recognise every finished page of a document. onStep(i, n, pct) reports progress. */
export async function ocrDoc(d, langs, onStep) {
  const list = d.pages.filter((p) => !p.pending), out = [];
  for (let i = 0; i < list.length; i++) out.push(await ocrPage(d, list[i], langs, (m) => { if (m.status === "recognizing text") onStep?.(i, list.length, Math.round(m.progress * 100)); else onStep?.(i, list.length, -1, m.status); }));
  return out;
}
export const hasText = (d) => d.pages.some((p) => p.ocr && p.ocr.text);
