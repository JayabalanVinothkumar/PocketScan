// Tiny dependency-free PDF writer (JPEG pages via DCTDecode) + export helpers.
import { loadCanvas, toBlob, free } from "./imaging.js";
import * as store from "./store.js";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* ================= PDF writer (no libraries) =================
   JPEG pages via DCTDecode. When a page has recognised text (OCR), an invisible text layer (render mode 3,
   Helvetica/WinAnsi) is laid exactly over each word, so the PDF is searchable and text can be selected/copied. */
const latin1 = (str) => { const b = new Uint8Array(str.length); for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); b[i] = c < 256 ? c : 63; } return b; };
const pdfStr = (t) => "(" + t.replace(/[\\()]/g, (m) => "\\" + m).replace(/[\r\n]/g, " ") + ")";
export function buildPDF(pages, title) {
  const chunks = []; let len = 0; const offs = [];
  const push = (s) => { const b = typeof s === "string" ? latin1(s) : s; chunks.push(b); len += b.length; };
  const n = pages.length, FONT = 3 + 3 * n, total = FONT;
  push("%PDF-1.4\n%âãÏÓ\n");
  const obj = (num, body) => { offs[num] = len; push(num + " 0 obj\n" + body + "\nendobj\n"); };
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => (3 + 3 * i) + " 0 R").join(" ")}] /Count ${n} >>`);
  const f = (v) => (+v).toFixed(2);
  pages.forEach((p, i) => {
    const po = 3 + 3 * i, co = po + 1, io = po + 2;
    obj(po, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.pw)} ${f(p.ph)}] /Resources << /XObject << /Im${i} ${io} 0 R >> /Font << /F1 ${FONT} 0 R >> /ProcSet [/PDF /Text /ImageC] >> /Contents ${co} 0 R >>`);
    let cs = `q ${f(p.dw)} 0 0 ${f(p.dh)} ${f(p.x)} ${f(p.y)} cm /Im${i} Do Q`;
    if (p.words && p.words.length) {
      cs += "\nBT 3 Tr";
      for (const wd of p.words) {
        const t = wd.t.trim(); if (!t) continue;
        const x0 = p.x + wd.b[0] * p.dw, x1 = p.x + wd.b[2] * p.dw, top = p.y + p.dh * (1 - wd.b[1]), bot = p.y + p.dh * (1 - wd.b[3]);
        const size = Math.max(1, (top - bot) * 0.92), est = 0.52 * size * t.length;
        cs += `\n/F1 ${f(size)} Tf ${f(Math.max(10, Math.min(400, ((x1 - x0) / est) * 100)))} Tz 1 0 0 1 ${f(x0)} ${f(bot + (top - bot) * 0.18)} Tm ${pdfStr(t)} Tj`;
      }
      cs += "\nET";
    }
    const csb = latin1(cs);
    offs[co] = len; push(`${co} 0 obj\n<< /Length ${csb.length} >>\nstream\n`); push(csb); push("\nendstream\nendobj\n");
    offs[io] = len;
    push(`${io} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`);
    push(p.jpg); push("\nendstream\nendobj\n");
  });
  obj(FONT, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const xo = len;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let k = 1; k <= total; k++) x += String(offs[k]).padStart(10, "0") + " 00000 n \n";
  push(x + `trailer\n<< /Size ${total + 1} /Root 1 0 R /Info << /Title ${pdfStr(title || "Scan")} /Producer (PocketScan) >> >>\nstartxref\n${xo}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}
export function pageGeom(w, h, size) {
  const land = w > h;
  if (size === 'auto') { const L = 841.89; const pw = land ? L : L * w / h, ph = land ? L * h / w : L; return { pw, ph, x: 0, y: 0, dw: pw, dh: ph }; }
  const S = size === 'letter' ? [612, 792] : [595.28, 841.89];
  const pw = land ? S[1] : S[0], ph = land ? S[0] : S[1], k = Math.min(pw / w, ph / h), dw = w * k, dh = h * k;
  return { pw, ph, x: (pw - dw) / 2, y: (ph - dh) / 2, dw, dh };
}
export const QUAL = { high: null, medium: { max: 2400, q: 0.82 }, small: { max: 1600, q: 0.68 } };
export async function pageJpeg(p, quality) {
  let blob = await store.getBlob('out_' + p.id), w = p.ow, h = p.oh;
  const Q = QUAL[quality];
  if (Q) { const c = await loadCanvas(blob, Q.max); blob = await toBlob(c, 'image/jpeg', Q.q); w = c.width; h = c.height; free(c); }
  return { blob, w, h };
}
/** PDF of one document (or of several: pass {name, pages}). Pages with OCR get a searchable text layer. */
export async function makePdf(doc, size, quality, onProg) {
  const pages = [], list = doc.pages.filter(p => !p.pending);
  if (!list.length) throw new Error('No finished pages yet');
  for (let i = 0; i < list.length; i++) { onProg && onProg(i); const { blob, w, h } = await pageJpeg(list[i], quality);
    pages.push(Object.assign({ jpg: new Uint8Array(await blob.arrayBuffer()), w, h, words: list[i].ocr?.words || null }, pageGeom(w, h, size))); }
  return buildPDF(pages, doc.name);
}
export async function shareFiles(files, title) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const file of files) { const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); await sleep(300); }
}

