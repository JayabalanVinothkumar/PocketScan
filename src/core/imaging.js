// Image pipeline: decoding, edge detection, perspective warp and the enhancement modes.
// Pure functions over canvases / ImageData; no DOM views here.
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export function free(c) { if (c && c.width) { c.width = 0; c.height = 0; } }   // release canvas memory now (iPhone has a hard canvas budget)
export function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }
export const ctx2 = c => { const x = c.getContext('2d', { willReadFrequently: true }); if (!x) throw new Error('Not enough memory for this image'); return x; };
export const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Image encoding failed')), type, q));
/* ================= image loading ================= */
export function loadImg(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob); const img = new Image();
    img.onload = () => { res(img); setTimeout(() => URL.revokeObjectURL(url), 4000); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read this image')); };
    img.src = url;
  });
}
export async function loadCanvas(blob, max) {
  const img = await loadImg(blob);
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = mkCanvas(Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
  const x = c.getContext('2d'); if (!x) throw new Error('Not enough memory for this image'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
  img.src = ''; return c;
}
export function scaleCanvas(src, max) {
  const k = Math.min(1, max / Math.max(src.width, src.height)); if (k === 1) return src;
  const c = mkCanvas(Math.round(src.width * k), Math.round(src.height * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c;
}

/* ================= edge detection ================= */
export function blurGray(g, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { const row = y * w; let s = 0;
    for (let x = -r; x <= r; x++) s += g[row + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) { t[row + x] = s / n; s += g[row + Math.min(w - 1, x + r + 1)] - g[row + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0;
    for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  return o;
}
export const DEFAULT_QUAD = () => [[0.04, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96]];
export const isDefaultQuad = q => q[0][0] === 0.04 && q[0][1] === 0.04 && q[2][0] === 0.96;
export function convexHull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
export function orderQuad(q) {
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  q = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let tl = 0; for (let i = 1; i < 4; i++) if (q[i][0] + q[i][1] < q[tl][0] + q[tl][1]) tl = i;
  return [0, 1, 2, 3].map(i => q[(tl + i) % 4]);
}
export function detectQuad(src) {
  try {
    const S = 320, k = S / Math.max(src.width, src.height);
    const w = Math.max(16, Math.round(src.width * k)), h = Math.max(16, Math.round(src.height * k)), N = w * h;
    const c = mkCanvas(w, h), x = ctx2(c); x.drawImage(src, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data; free(c);
    let g = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) g[i] = .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2];
    g = blurGray(g, w, h, 2);
    // Otsu threshold
    const hist = new Float64Array(256); for (let i = 0; i < N; i++) hist[g[i] | 0]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, t = 128;
    for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = N - wB; if (!wF) break; sB += i * hist[i];
      const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; t = i; } }
    // largest bright connected region
    const lab = new Int32Array(N).fill(-1), stack = new Int32Array(N);
    let cur = 0, bestLab = -1, bestArea = 0;
    for (let i = 0; i < N; i++) {
      if (lab[i] !== -1) continue; if (g[i] <= t) { lab[i] = 0; continue; }
      cur++; let sp = 0, area = 0; stack[sp++] = i; lab[i] = cur;
      while (sp) { const p = stack[--sp]; area++; const px = p % w;
        const nb = [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, p - w, p + w];
        for (const q of nb) { if (q < 0 || q >= N || lab[q] !== -1) continue; if (g[q] > t) { lab[q] = cur; stack[sp++] = q; } else lab[q] = 0; } }
      if (area > bestArea) { bestArea = area; bestLab = cur; }
    }
    if (bestArea < N * 0.08) return DEFAULT_QUAD();
    const pts = [];
    for (let y = 0; y < h; y++) { let a = -1, b = -1; for (let xx = 0; xx < w; xx++) if (lab[y * w + xx] === bestLab) { if (a < 0) a = xx; b = xx; } if (a >= 0) { pts.push([a, y]); if (b !== a) pts.push([b, y]); } }
    const H = convexHull(pts), n = H.length; if (n < 4) return DEFAULT_QUAD();
    const tri = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    let bestA = -1, bq = null;
    for (let i = 0; i < n; i++) for (let kk = i + 2; kk < n; kk++) {
      let aj = -1, bj = -1; for (let j = i + 1; j < kk; j++) { const a = tri(H[i], H[j], H[kk]); if (a > aj) { aj = a; bj = j; } }
      let al = -1, bl = -1; for (let l = kk + 1; l < n + i; l++) { const L = l % n; const a = tri(H[i], H[L], H[kk]); if (a > al) { al = a; bl = L; } }
      if (bj < 0 || bl < 0) continue;
      if (aj + al > bestA) { bestA = aj + al; bq = [H[i], H[bj], H[kk], H[bl]]; }
    }
    if (!bq || bestA / 2 < N * 0.08) return DEFAULT_QUAD();
    return orderQuad(bq).map(p => [clamp((p[0] + 0.5) / w, 0, 1), clamp((p[1] + 0.5) / h, 0, 1)]);
  } catch (e) { console.warn(e); return DEFAULT_QUAD(); }
}

/* ================= perspective warp ================= */
// Real width ÷ height of a flat rectangle photographed at an angle (q = pixel corners tl,tr,br,bl; Zhang & He 2006).
export function trueAspect(q, W, H) {
  const s = Math.max(W, H), m = i => [(q[i][0] - W / 2) / s, (q[i][1] - H / 2) / s, 1], m1 = m(0), m2 = m(1), m3 = m(3), m4 = m(2);
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const k2 = dot(cr(m1, m4), m3) / dot(cr(m2, m4), m3), k3 = dot(cr(m1, m4), m2) / dot(cr(m3, m4), m2);
  const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
  let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  if (!(Math.abs(n2[2] * n3[2]) > 1e-4) || !(f2 > 0.25 && f2 < 9)) f2 = 0.65;                 // no usable vanishing points: assume a phone's main camera
  return Math.sqrt(((n2[0] ** 2 + n2[1] ** 2) / f2 + n2[2] ** 2) / ((n3[0] ** 2 + n3[1] ** 2) / f2 + n3[2] ** 2));
}
const A4 = Math.SQRT2;
export function warp(src, quadN, maxOut) {
  const W = src.width, H = src.height;
  const q = quadN.map(p => [p[0] * W, p[1] * H]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let ow = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), oh = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  // A page that measures close to A4 gets exact A4 proportions, however tilted the photo was.
  const ta = trueAspect(q, W, H), r = Math.max(ta, 1 / ta);
  if (r > 1.33 && r < 1.54 && Math.max(ow, oh) < 1.95 * Math.min(ow, oh)) { const area = ow * oh; ow = Math.sqrt(area * (ta > 1 ? A4 : 1 / A4)); oh = area / ow; }
  const k = Math.min(1, maxOut / Math.max(ow, oh)); ow = Math.max(2, Math.round(ow * k)); oh = Math.max(2, Math.round(oh * k));
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  let a, b, c, d, e, f, g, h;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  if (Math.abs(sx) < 1e-6 && Math.abs(sy) < 1e-6) { a = x1 - x0; b = x3 - x0; c = x0; d = y1 - y0; e = y3 - y0; f = y0; g = 0; h = 0; }
  else { const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den; h = (dx1 * sy - sx * dy1) / den;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0; }
  const sd = ctx2(src).getImageData(0, 0, W, H).data;
  const out = new ImageData(ow, oh), od = out.data, W4 = W * 4, maxX = W - 1.001, maxY = H - 1.001;
  let o = 0;
  for (let yy = 0; yy < oh; yy++) { const v = (yy + 0.5) / oh;
    for (let xx = 0; xx < ow; xx++) { const u = (xx + 0.5) / ow; const den = g * u + h * v + 1;
      let px = (a * u + b * v + c) / den - 0.5, py = (d * u + e * v + f) / den - 0.5;
      px = px < 0 ? 0 : px > maxX ? maxX : px; py = py < 0 ? 0 : py > maxY ? maxY : py;
      const ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy, i00 = iy * W4 + ix * 4, i01 = i00 + W4;
      for (let ch = 0; ch < 3; ch++) { const t0 = sd[i00 + ch] + (sd[i00 + 4 + ch] - sd[i00 + ch]) * fx, t1 = sd[i01 + ch] + (sd[i01 + 4 + ch] - sd[i01 + ch]) * fx; od[o + ch] = t0 + (t1 - t0) * fy; }
      od[o + 3] = 255; o += 4; } }
  return out;
}

/* ================= enhancement filters ================= */
// Flatten: estimates the paper colour everywhere on the page (morphological closing on a
// low-res grid) and divides it out -> removes shadows, gradients and colour casts.
export function morph(a, t, w, h, R, isMax) {
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) { let m = a[r + x]; for (let k = -R; k <= R; k++) { const v = a[r + clamp(x + k, 0, w - 1)]; if (isMax ? v > m : v < m) m = v; } t[r + x] = m; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = t[y * w + x]; for (let k = -R; k <= R; k++) { const v = t[clamp(y + k, 0, h - 1) * w + x]; if (isMax ? v > m : v < m) m = v; } a[y * w + x] = m; }
}
export function flatten(id) {
  const { width: w, height: h, data: d } = id;
  const bs = Math.max(1, Math.ceil(Math.max(w, h) / 300)), sw = Math.ceil(w / bs), sh = Math.ceil(h / bs), M = sw * sh;
  const sum = new Float32Array(M * 3), cnt = new Float32Array(M);
  for (let y = 0; y < h; y++) { const by = ((y / bs) | 0) * sw; for (let x = 0, i = y * w * 4; x < w; x++, i += 4) { const b = by + ((x / bs) | 0); sum[b * 3] += d[i]; sum[b * 3 + 1] += d[i + 1]; sum[b * 3 + 2] += d[i + 2]; cnt[b]++; } }
  const bg = [], tmp = new Float32Array(M);
  for (let c = 0; c < 3; c++) { const a = new Float32Array(M); for (let b = 0; b < M; b++) a[b] = sum[b * 3 + c] / cnt[b];
    morph(a, tmp, sw, sh, 4, true); morph(a, tmp, sw, sh, 2, false);
    bg.push(blurGray(blurGray(a, sw, sh, 3), sw, sh, 3)); }
  const xi = new Int32Array(w), xf = new Float32Array(w);
  for (let x = 0; x < w; x++) { const fx = clamp((x + 0.5) / bs - 0.5, 0, Math.max(0, sw - 1.001)); xi[x] = fx | 0; xf[x] = fx - (fx | 0); }
  const [B0, B1, B2] = bg;
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + 0.5) / bs - 0.5, 0, Math.max(0, sh - 1.001)), y0 = fy | 0, wy = fy - y0, r0 = y0 * sw, r1 = Math.min(sh - 1, y0 + 1) * sw;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
      const x0 = xi[x], x1 = Math.min(sw - 1, x0 + 1), wx = xf[x], a = r0 + x0, b = r0 + x1, c = r1 + x0, e = r1 + x1;
      const w00 = (1 - wx) * (1 - wy), w10 = wx * (1 - wy), w01 = (1 - wx) * wy, w11 = wx * wy;
      const g0 = B0[a] * w00 + B0[b] * w10 + B0[c] * w01 + B0[e] * w11, g1 = B1[a] * w00 + B1[b] * w10 + B1[c] * w01 + B1[e] * w11, g2 = B2[a] * w00 + B2[b] * w10 + B2[c] * w01 + B2[e] * w11;
      d[i] = d[i] * 255 / (g0 > 24 ? g0 : 24); d[i + 1] = d[i + 1] * 255 / (g1 > 24 ? g1 : 24); d[i + 2] = d[i + 2] * 255 / (g2 > 24 ? g2 : 24);
    }
  }
}
// Page analysis: ink & paper levels and how colourful the page is (drives the Auto mode)
export function lumaStats(d) {
  const hist = new Uint32Array(256); let n = 0, col = 0;
  for (let i = 0; i < d.length; i += 32) { const r = d[i], g = d[i + 1], b = d[i + 2]; hist[(r * 77 + g * 150 + b * 29) >> 8]++; n++;
    const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b); if (mx - mn > 48) col++; }
  const pct = p => { const t = n * p; let a = 0; for (let v = 0; v < 256; v++) { a += hist[v]; if (a >= t) return v; } return 255; };
  return { ink: pct(0.01), paper: pct(0.6), colorful: col / Math.max(1, n) };
}
// Luminance-only unsharp mask (5-tap Gaussian) with noise threshold: crisp text, no colour fringes
export function sharpenY(id, amt) {
  if (amt <= 0) return;
  const { width: w, height: h, data: d } = id, N = w * h, Y = new Float32Array(N), T = new Float32Array(N);
  for (let p = 0, i = 0; p < N; p++, i += 4) Y[p] = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) { const p = r + x;
    T[p] = (Y[r + Math.max(0, x - 2)] + 4 * Y[r + Math.max(0, x - 1)] + 6 * Y[p] + 4 * Y[r + Math.min(w - 1, x + 1)] + Y[r + Math.min(w - 1, x + 2)]) * 0.0625; } }
  for (let y = 0; y < h; y++) { const r = y * w, u2 = Math.max(0, y - 2) * w, u1 = Math.max(0, y - 1) * w, d1 = Math.min(h - 1, y + 1) * w, d2 = Math.min(h - 1, y + 2) * w;
    for (let x = 0; x < w; x++) { const p = r + x, bl = (T[u2 + x] + 4 * T[u1 + x] + 6 * T[p] + 4 * T[d1 + x] + T[d2 + x]) * 0.0625, dl = Y[p] - bl;
      if (dl > -2.5 && dl < 2.5) continue; const a = dl * amt, i = p * 4; d[i] += a; d[i + 1] += a; d[i + 2] += a; } }
}
// Fold & crease removal: a fine paper-shading map from luminance (block max → small dilate → light blur)
// compared with a wide reference. Mild, narrow shadows (folds, creases, crumples) are divided out; big dark
// objects (photos, filled boxes, redaction bars) are left alone because their ratio is far below paper.
export function unfold(id) {
  const { width: w, height: h, data: d } = id;
  const bs = Math.max(2, Math.round(Math.max(w, h) / 700)), sw = Math.ceil(w / bs), sh = Math.ceil(h / bs), M = sw * sh;
  const a = new Float32Array(M), t = new Float32Array(M);
  for (let y = 0; y < h; y++) { const by = ((y / bs) | 0) * sw; for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
    const l = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2], b = by + ((x / bs) | 0); if (l > a[b]) a[b] = l; } }
  morph(a, t, sw, sh, 2, true);                           // erase text strokes (≈ 5 cells)
  const ref = new Float32Array(a); morph(ref, t, sw, sh, 9, true);
  const R = blurGray(blurGray(ref, sw, sh, 6), sw, sh, 6), F = blurGray(blurGray(a, sw, sh, 2), sw, sh, 1);
  const corr = new Float32Array(M);
  for (let b = 0; b < M; b++) {
    const r = clamp(F[b] / Math.max(R[b], 1), 0, 1);
    let k = (r - 0.45) / 0.2; k = k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k);  // 0 for big dark objects, 1 for shading
    corr[b] = 1 - (1 - r) * k;
  }
  const xi = new Int32Array(w), xf = new Float32Array(w);
  for (let x = 0; x < w; x++) { const fx = clamp((x + 0.5) / bs - 0.5, 0, Math.max(0, sw - 1.001)); xi[x] = fx | 0; xf[x] = fx - (fx | 0); }
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + 0.5) / bs - 0.5, 0, Math.max(0, sh - 1.001)), y0 = fy | 0, wy = fy - y0, r0 = y0 * sw, r1 = Math.min(sh - 1, y0 + 1) * sw;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
      const x0 = xi[x], x1 = Math.min(sw - 1, x0 + 1), wx = xf[x];
      const c = (corr[r0 + x0] * (1 - wx) + corr[r0 + x1] * wx) * (1 - wy) + (corr[r1 + x0] * (1 - wx) + corr[r1 + x1] * wx) * wy;
      if (c > 0.995) continue;
      const m = 1 / Math.max(c, 0.45); d[i] *= m; d[i + 1] *= m; d[i + 2] *= m;
    }
  }
}
// Edge clean-up: dark background that is still visible along the page edges (crumpled or curled borders)
// is flood-filled from the border inside a narrow band and painted paper white.
export function cleanEdges(id) {
  const { width: w, height: h, data: d } = id;
  const bs = Math.max(1, Math.round(Math.max(w, h) / 500)), sw = Math.ceil(w / bs), sh = Math.ceil(h / bs), M = sw * sh;
  const sum = new Float32Array(M), cnt = new Float32Array(M);
  for (let y = 0; y < h; y++) { const by = ((y / bs) | 0) * sw; for (let x = 0, i = y * w * 4; x < w; x++, i += 4) { const b = by + ((x / bs) | 0); sum[b] += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; cnt[b]++; } }
  const dark = new Uint8Array(M); for (let b = 0; b < M; b++) dark[b] = sum[b] / cnt[b] < 140 ? 1 : 0;
  const bx = Math.max(2, Math.round(sw * 0.05)), by = Math.max(2, Math.round(sh * 0.05));
  const inBand = (x, y) => x < bx || y < by || x >= sw - bx || y >= sh - by;
  // Connected dark regions inside the edge band that touch the border. Only solid ones are background:
  // a shadow sliver is almost all deep black; a line of text cut by the edge is mostly grey cells and must stay.
  const lab = new Int32Array(M), keep = new Uint8Array(M);
  let next = 0;
  for (let s0 = 0; s0 < M; s0++) {
    const x0 = s0 % sw, y0 = (s0 / sw) | 0;
    if (!dark[s0] || lab[s0] || !inBand(x0, y0)) continue;
    const comp = [s0]; lab[s0] = ++next;
    let border = 0, deep = 0;
    for (let k = 0; k < comp.length; k++) {
      const b = comp[k], x = b % sw, y = (b / sw) | 0;
      if (x === 0 || y === 0 || x === sw - 1 || y === sh - 1) border++;
      if (sum[b] / cnt[b] < 90) deep++;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= sw || ny >= sh || !inBand(nx, ny)) continue;
        const nb = ny * sw + nx; if (dark[nb] && !lab[nb]) { lab[nb] = next; comp.push(nb); }
      }
    }
    if (border >= 6 && deep / comp.length > 0.75) for (const b of comp) keep[b] = 1;   // solid shadow, not text
  }
  let any = 0; for (let b = 0; b < M; b++) any |= keep[b]; if (!any) return;
  const grown = new Uint8Array(keep);                    // cover the soft fringe next to the shadow
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) if (keep[y * sw + x]) for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) { const nx = x + j, ny = y + k; if (nx >= 0 && ny >= 0 && nx < sw && ny < sh && inBand(nx, ny)) grown[ny * sw + nx] = 1; }
  for (let y = 0; y < h; y++) { const row = ((y / bs) | 0) * sw; for (let x = 0, i = y * w * 4; x < w; x++, i += 4) if (grown[row + ((x / bs) | 0)]) { d[i] = d[i + 1] = d[i + 2] = 255; } }
}
const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
export const MODES = {
  original: {},
  lighten: { gamma: 0.72, hi: 246, sat: 1.08 },
  auto: { flat: 1, auto: 1, gamma: 1.2, sat: 1.2, clean: 1, white: 0.86 },          // "Omni": adapts to each page
  magic: { flat: 1, auto: 1, gamma: 1.32, sat: 1.55, clean: 0.5, color: 1, white: 0.84 },
  noshadow: { flat: 1, auto: 0.5, gamma: 1.05, sat: 1.05, white: 0.93 },
  gray: { flat: 1, auto: 1, gamma: 1.22, mono: 1, white: 0.86 },
  bw: { flat: 1, bw: 1 }
};
export function applyFilter(id, filter, adj) {
  adj = adj || {}; const o = MODES[filter] || MODES.auto, d = id.data, n = d.length;
  if (o.flat) { flatten(id); unfold(id); cleanEdges(id); }
  const st = (o.auto || o.bw) ? lumaStats(d) : null;
  const bri = adj.b || 0, cf = Math.tan(((adj.c || 0) / 100 * 0.85 + 1) * Math.PI / 4);
  if (o.bw) {
    const span = Math.max(40, st.paper - st.ink), band = span * 0.22 / cf, t0 = st.ink + span * 0.52 - bri * 0.7 - band / 2;
    for (let i = 0; i < n; i += 4) { const l = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
      let x = (l - t0) / band; x = x < 0 ? 0 : x > 1 ? 1 : x; x = x * x * (3 - 2 * x); d[i] = d[i + 1] = d[i + 2] = x * 255; }
    if ((adj.s || 0) > 0) sharpenY(id, adj.s / 100 * 0.5);
    return id;
  }
  let lo = o.lo || 0, hi = o.hi || 255;
  if (o.auto) { const L = clamp(st.ink + 8, 0, 100), H = clamp(st.paper - 8, 150, 250); lo = L * o.auto; hi = 255 - (255 - H) * o.auto; if (hi - lo < 60) lo = Math.max(0, hi - 60); }
  const g = o.gamma || 1, lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) { let x = clamp((v - lo) / (hi - lo), 0, 1); x = Math.pow(x, g) * 255; lut[v] = (x - 128) * cf + 128 + bri; }
  const isColor = o.color || (st && st.colorful > 0.03);
  const sat = o.sat || 1, clean = o.clean ? (isColor ? 0.45 : 1) * o.clean : 0, c0 = 10 * clean, c1 = 34 * clean;
  // soft white point: near-paper greys (left-over crease shading, paper texture) become clean white;
  // the knee moves with the brightness slider, colour is protected.
  const W1 = o.white ? clamp(o.white + bri / 400, 0.6, 0.98) : 0, W0 = W1 - 0.16;
  for (let i = 0; i < n; i += 4) {
    let r = d[i], gg = d[i + 1], b = d[i + 2]; const l = .299 * r + .587 * gg + .114 * b;
    if (o.mono) { let v = lut[l | 0]; if (W1) v += (255 - v) * smooth(W0, W1, v / 255); d[i] = d[i + 1] = d[i + 2] = v; continue; }
    const mx = r > gg ? (r > b ? r : b) : (gg > b ? gg : b), mn = r < gg ? (r < b ? r : b) : (gg < b ? gg : b), ch = mx - mn;
    let s = sat;
    if (clean) s *= ch <= c0 ? 0 : ch >= c1 ? 1 : (ch - c0) / (c1 - c0);
    if (s !== 1) { r = clamp(l + (r - l) * s, 0, 255); gg = clamp(l + (gg - l) * s, 0, 255); b = clamp(l + (b - l) * s, 0, 255); }
    r = lut[r | 0]; gg = lut[gg | 0]; b = lut[b | 0];
    if (W1) { const t = smooth(W0, W1, (.299 * r + .587 * gg + .114 * b) / 255) * (1 - smooth(18, 60, ch)); if (t > 0) { r += (255 - r) * t; gg += (255 - gg) * t; b += (255 - b) * t; } }
    d[i] = r; d[i + 1] = gg; d[i + 2] = b;
  }
  if ((adj.s || 0) > 0) sharpenY(id, adj.s / 100 * 1.3);
  return id;
}
// Straighten (page dewarp): finds every text line and table rule, traces its centre line, and fits ONE smooth
// model of how the whole sheet is bent: a vertical displacement D(x, y) = Σ a_ij·x^i·y^j (cubic across, quadratic
// down) under which every traced line becomes perfectly level. The page is then resampled through D. Because the
// model is global, short lines are guided by the rest of the page and nothing gets tile seams or local wobbles.
// Pages with too few lines, or where the model would not clearly help, are left untouched.
const DW_TERMS = [[1, 0], [2, 0], [3, 0], [1, 1], [2, 1], [3, 1], [1, 2], [2, 2]];
export function pageModel(id) {
  const c = imageDataToCanvas(id), sm = scaleCanvas(c, 1000); if (sm !== c) free(c);
  const sid = ctx2(sm).getImageData(0, 0, sm.width, sm.height); free(sm);
  applyFilter(sid, "bw", {});
  const w = sid.width, h = sid.height, d = sid.data, N = w * h;
  const ink = new Uint8Array(N);
  const mx = Math.round(w * 0.03), my = Math.round(h * 0.02);
  for (let y = my; y < h - my; y++) for (let x = mx; x < w - mx; x++) ink[y * w + x] = d[(y * w + x) * 4] < 128 ? 1 : 0;
  // smear horizontally so the letters and words of one line join into one blob (table columns stay apart)
  const R = Math.max(5, Math.round(w / 90)), sm2 = new Uint8Array(N);
  for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (ink[y * w + x]) run = x; if (x - run <= R) sm2[y * w + x] = 1; }
    run = 1e9; for (let x = w - 1; x >= 0; x--) { if (ink[y * w + x]) run = x; if (run - x <= R) sm2[y * w + x] = 1; } }
  const lab = new Int32Array(N), stack = new Int32Array(N), lines = [];
  let next = 0;
  for (let i = 0; i < N; i++) {
    if (!sm2[i] || lab[i]) continue;
    let sp = 0; stack[sp++] = i; lab[i] = ++next;
    let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0;
    while (sp) { const p = stack[--sp], x = p % w, y = (p / w) | 0; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && sm2[p - 1] && !lab[p - 1]) { lab[p - 1] = next; stack[sp++] = p - 1; }
      if (x < w - 1 && sm2[p + 1] && !lab[p + 1]) { lab[p + 1] = next; stack[sp++] = p + 1; }
      if (y > 0 && sm2[p - w] && !lab[p - w]) { lab[p - w] = next; stack[sp++] = p - w; }
      if (y < h - 1 && sm2[p + w] && !lab[p + w]) { lab[p + w] = next; stack[sp++] = p + w; } }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw < w * 0.06 || bh < 3 || bh > h * 0.06 || bw < bh * 4) continue;      // keep line-shaped blobs only
    // trace the centre line: mean y of the real ink per column strip
    const step = Math.max(4, Math.round(w / 160)), pts = [];
    for (let x = x0; x <= x1 - step + 1; x += step) {
      let sy = 0, cnt = 0;
      for (let yy = y0; yy <= y1; yy++) for (let xx = x; xx < x + step; xx++) { const q = yy * w + xx; if (lab[q] === next && ink[q]) { sy += yy; cnt++; } }
      if (cnt >= 2) pts.push(x + step / 2, sy / cnt);
    }
    if (pts.length >= 8) lines.push(pts);
  }
  pageModel.last = { lines: lines.length };
  if (lines.length < 6) return null;
  const T = DW_TERMS.length, nx = (x) => (x - w / 2) / (w / 2), ny = (y) => (y - h / 2) / (h / 2);
  const basis = (x, y) => { const X = nx(x), Y = ny(y); return DW_TERMS.map(([i, j]) => X ** i * Y ** j); };
  // per line: centre the targets and features (eliminates each line's own height), then least squares
  let use = lines.map((pts) => pts.map(() => true));
  let coef = null, rmsBefore = 0, rmsAfter = 0;
  for (let iter = 0; iter < 3; iter++) {
    const A = Array.from({ length: T }, () => new Float64Array(T)), B = new Float64Array(T);
    let sb = 0, nb = 0;
    lines.forEach((pts, k) => {
      const idx = []; for (let i = 0; i < pts.length; i += 2) if (use[k][i / 2]) idx.push(i);
      if (idx.length < 6) return;
      const wgt = 1 / Math.sqrt(idx.length);
      const F = idx.map((i) => basis(pts[i], pts[i + 1])), Yv = idx.map((i) => pts[i + 1]);
      const mF = new Float64Array(T), mY = Yv.reduce((a, v) => a + v, 0) / Yv.length;
      F.forEach((f) => f.forEach((v, t) => (mF[t] += v / F.length)));
      F.forEach((f, r) => { const fy = -(Yv[r] - mY) / (h / 2); sb += fy * fy; nb++;
        for (let t = 0; t < T; t++) { const ft = f[t] - mF[t]; B[t] += wgt * ft * fy; for (let u = 0; u < T; u++) A[t][u] += wgt * ft * (f[u] - mF[u]); } });
    });
    for (let t = 0; t < T; t++) A[t][t] += 1e-3;                                  // gentle ridge keeps the model tame
    coef = solve(A, B); if (!coef) return null;
    rmsBefore = Math.sqrt(sb / Math.max(1, nb));
    // residuals → drop outliers (stray marks, slanted handwriting) and refit
    const res = []; lines.forEach((pts, k) => {
      const idx = []; for (let i = 0; i < pts.length; i += 2) if (use[k][i / 2]) idx.push(i);
      if (idx.length < 6) return;
      const v = idx.map((i) => (pts[i + 1] - h / 2) / (h / 2) + basis(pts[i], pts[i + 1]).reduce((a, f, t) => a + f * coef[t], 0));
      const m = v.reduce((a, x) => a + x, 0) / v.length;
      idx.forEach((i, r) => res.push([k, i / 2, v[r] - m]));
    });
    const sd = Math.sqrt(res.reduce((a, r) => a + r[2] * r[2], 0) / Math.max(1, res.length));
    rmsAfter = sd;
    res.forEach(([k, j, r]) => { if (Math.abs(r) > 2.5 * sd + 1e-4) use[k][j] = false; });
  }
  // the model is trusted only where there was text; outside that box it is held constant (no wild corners)
  let bx0 = 1, bx1 = -1, by0 = 1, by1 = -1;
  lines.forEach((pts) => { for (let i = 0; i < pts.length; i += 2) { const X = nx(pts[i]), Y = ny(pts[i + 1]); if (X < bx0) bx0 = X; if (X > bx1) bx1 = X; if (Y < by0) by0 = Y; if (Y > by1) by1 = Y; } });
  const box = [bx0, bx1, by0, by1];
  // keep it only when it clearly helps and stays physically plausible
  let maxD = 0; for (let gy = 0; gy <= 1; gy += 0.1) for (let gx = 0; gx <= 1; gx += 0.1) { const v = dwEval(coef, box, -1 + 2 * gx, -1 + 2 * gy); maxD = Math.max(maxD, Math.abs(v)); }
  pageModel.last = { lines: lines.length, rmsBefore, rmsAfter, maxD };
  if (maxD < 0.0015 || maxD > 0.22 || rmsAfter > rmsBefore * 0.8) return null;
  return { coef, box, lines: lines.length };
}
function dwEval(coef, box, X, Y) {
  X = X < box[0] ? box[0] : X > box[1] ? box[1] : X; Y = Y < box[2] ? box[2] : Y > box[3] ? box[3] : Y;
  let v = 0; for (let t = 0; t < DW_TERMS.length; t++) v += coef[t] * X ** DW_TERMS[t][0] * Y ** DW_TERMS[t][1];
  return v;
}
function solve(A, B) {
  const n = B.length, M = A.map((r, i) => [...r, B[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
export function straighten(id, model = pageModel(id)) {
  if (!model) return id;
  const { width: w, height: h, data: d } = id, { coef, box } = model;
  // D in normalised units (fraction of half the height); output row Y samples source row y with y + D(x, y) = Y
  const Dn = (X, Y) => dwEval(coef, box, X, Y);
  const GX = 64, GY = 64, S = new Float32Array(GX * GY);
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const X = (i / (GX - 1)) * 2 - 1, Yo = (j / (GY - 1)) * 2 - 1;
    let Ys = Yo; for (let k = 0; k < 4; k++) Ys = Yo - Dn(X, Ys);                  // invert by fixed-point iteration
    S[j * GX + i] = (Ys - Yo) * (h / 2);                                          // source offset in pixels
  }
  const src = new Uint8ClampedArray(d), W4 = w * 4, off = new Float32Array(w);
  for (let y = 0; y < h; y++) {
    const fy = (y / Math.max(1, h - 1)) * (GY - 1), j0 = Math.min(GY - 2, fy | 0), ay = fy - j0;
    for (let x = 0; x < w; x++) { const fx = (x / Math.max(1, w - 1)) * (GX - 1), i0 = Math.min(GX - 2, fx | 0), ax = fx - i0;
      off[x] = (S[j0 * GX + i0] * (1 - ax) + S[j0 * GX + i0 + 1] * ax) * (1 - ay) + (S[(j0 + 1) * GX + i0] * (1 - ax) + S[(j0 + 1) * GX + i0 + 1] * ax) * ay; }
    for (let x = 0, o = y * W4; x < w; x++, o += 4) {
      let sy = y + off[x];
      if (sy < 0 || sy > h - 1.001) { d[o] = d[o + 1] = d[o + 2] = 255; continue; }   // revealed margin = paper
      const y0 = sy | 0, f = sy - y0, a = y0 * W4 + x * 4, b = a + W4;
      d[o] = src[a] + (src[b] - src[a]) * f; d[o + 1] = src[a + 1] + (src[b + 1] - src[a + 1]) * f; d[o + 2] = src[a + 2] + (src[b + 2] - src[a + 2]) * f;
    }
  }
  return id;
}
export function rotateCanvas(c, rot) {
  rot = ((rot % 4) + 4) % 4; if (!rot) return c;
  const w = c.width, h = c.height, o = mkCanvas(rot % 2 ? h : w, rot % 2 ? w : h), x = o.getContext('2d');
  x.translate(o.width / 2, o.height / 2); x.rotate(rot * Math.PI / 2); x.drawImage(c, -w / 2, -h / 2); return o;
}
export function imageDataToCanvas(id) { const c = mkCanvas(id.width, id.height); c.getContext('2d').putImageData(id, 0, 0); return c; }
export function renderPage(src, page, maxOut) { const wp = warp(src, page.quad, maxOut); if (page.straight !== false) straighten(wp); const c = imageDataToCanvas(applyFilter(wp, page.filter, page.adj)); const r = rotateCanvas(c, page.rot); if (r !== c) free(c); return r; }
export function makeThumb(c) { const t = scaleCanvas(c, 360), u = t.toDataURL('image/jpeg', 0.72); if (t !== c) free(t); return u; }
