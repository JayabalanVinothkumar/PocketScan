// Tiny dependency-free PDF writer (JPEG pages via DCTDecode) + export helpers.
import { loadCanvas, toBlob, free } from "./imaging.js";
import * as store from "./store.js";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* ================= PDF writer (no libraries) ================= */
export function buildPDF(pages, title) {
  const enc = new TextEncoder(), chunks = []; let len = 0; const offs = [];
  const push = s => { const b = typeof s === 'string' ? enc.encode(s) : s; chunks.push(b); len += b.length; };
  const n = pages.length, total = 2 + 3 * n;
  push('%PDF-1.4\n%âãÏÓ\n');
  const obj = (num, body) => { offs[num] = len; push(num + ' 0 obj\n' + body + '\nendobj\n'); };
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ')}] /Count ${n} >>`);
  const f = v => (+v).toFixed(2);
  pages.forEach((p, i) => {
    const po = 3 + 3 * i, co = po + 1, io = po + 2;
    obj(po, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(p.pw)} ${f(p.ph)}] /Resources << /XObject << /Im${i} ${io} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${co} 0 R >>`);
    const cs = `q ${f(p.dw)} 0 0 ${f(p.dh)} ${f(p.x)} ${f(p.y)} cm /Im${i} Do Q`;
    obj(co, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
    offs[io] = len;
    push(`${io} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`);
    push(p.jpg); push('\nendstream\nendobj\n');
  });
  const xo = len;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let k = 1; k <= total; k++) x += String(offs[k]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xo}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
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
export async function makePdf(doc, size, quality, onProg) {
  const pages = [], list = doc.pages.filter(p => !p.pending);
  if (!list.length) throw new Error('No finished pages yet');
  for (let i = 0; i < list.length; i++) { onProg && onProg(i); const { blob, w, h } = await pageJpeg(list[i], quality);
    pages.push(Object.assign({ jpg: new Uint8Array(await blob.arrayBuffer()), w, h }, pageGeom(w, h, size))); }
  return buildPDF(pages, doc.name);
}
export async function shareFiles(files, title) {
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files, title }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const file of files) { const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); await sleep(300); }
}

