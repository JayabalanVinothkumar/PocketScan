// Page finder: locates the sheet of paper in a photo and returns its four corners.
//   1. Two small neural networks (vendor/pagefind, run offline in WebAssembly) propose corners. "net" copes with pages
//      cut off by the photo's border; "heat" is very precise on whole pages, also with pens or cables lying on them.
//      Each looks more than once (turned, padded, zoomed in), because a single look sometimes misplaces one corner.
//   2. Every proposal is snapped to the real paper edge at higher resolution (a straight-line search per side).
//   3. The proposal with the clearest edges, the most page-like shape and the most agreement wins.
// Without the networks (old iOS, files not cached yet) the brightness-based detectQuad() supplies the proposal.
import { mkCanvas, ctx2, free, clamp, detectQuad, orderQuad, isDefaultQuad, DEFAULT_QUAD } from "./imaging.js";

const NET = 224, FINE = 720;
const base = new URL("../../vendor/pagefind/", import.meta.url);
let netP = null, net = null, heatP = null, heat = null;

/** Load the network once. Resolves to null when it can't run here; a failed download is retried on the next call. */
export const loadPageFinder = () => Promise.all([loadNet(), loadHeat()]);
function loadNet() {
  return netP ||= (async () => {
    const get = async (f) => { const r = await fetch(new URL(f, base)); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); };
    const [wasm, weights] = await Promise.all([get("pagefind.wasm"), get("pagefind.bin")]);
    const { instance: { exports: x } } = await WebAssembly.instantiate(wasm, {});
    const at = x.init();
    if (weights.byteLength !== 4 * x.weights_len()) throw new Error("Page finder weights don't match");
    new Uint8Array(x.memory.buffer, at, weights.byteLength).set(new Uint8Array(weights));
    return (net = x);
  })().catch((e) => { console.warn("Page finder unavailable", e); netP = null; return null; });
}

function loadHeat() {
  return heatP ||= (async () => {
    if (!globalThis.ort) await new Promise((res, rej) => { const s = document.createElement("script"); s.src = new URL("ort.wasm-core.min.js", base).href; s.onload = res; s.onerror = () => { s.remove(); rej(new Error("Runtime didn't load")); }; document.head.append(s); });
    const env = globalThis.ort.env; env.wasm.numThreads = 1; env.wasm.wasmPaths = base.href; env.logLevel = "error";
    const r = await fetch(new URL("corners.onnx", base)); if (!r.ok) throw new Error(`corners.onnx: ${r.status}`);
    return (heat = await globalThis.ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ["wasm"] }));
  })().catch((e) => { console.warn("Second page finder unavailable", e); heatP = null; return null; });
}

/* ---------- networks ---------- */
const HEAT = 256; let heatC = null;
// Second network: one heat map per corner. pad = black margin (fraction) around the region, which helps near the border.
async function lookHeat(src, [rx, ry, rw, rh], pad = 0) {
  heatC ||= mkCanvas(HEAT, HEAT);
  const x = ctx2(heatC), m = pad * HEAT, z = HEAT - 2 * m; x.fillStyle = "#000"; x.fillRect(0, 0, HEAT, HEAT); x.imageSmoothingQuality = "high";
  x.drawImage(src, rx * src.width, ry * src.height, rw * src.width, rh * src.height, m, m, z, z);
  const px = x.getImageData(0, 0, HEAT, HEAT).data, N = HEAT * HEAT, inp = new Float32Array(3 * N);
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) inp[c * N + i] = px[i * 4 + c] / 255;
  const out = (await heat.run({ img: new globalThis.ort.Tensor("float32", inp, [1, 3, HEAT, HEAT]) })).heatmap, [, , H, W] = out.dims, d = out.data, q = []; let p = 1;
  for (let k = 0; k < 4; k++) {
    const o = k * H * W; let mx = 0, at = 0; for (let i = 0; i < H * W; i++) if (d[o + i] > mx) { mx = d[o + i]; at = i; }
    if (mx < 0.12) return null;                                                                     // this corner isn't in view
    const cx = at % W, cy = (at / W) | 0; let s = 0, sx = 0, sy = 0;                                  // centre of the peak
    for (let yy = Math.max(0, cy - 4); yy <= Math.min(H - 1, cy + 4); yy++) for (let xx = Math.max(0, cx - 4); xx <= Math.min(W - 1, cx + 4); xx++) { const v = d[o + yy * W + xx]; if (v > mx * 0.4) { s += v; sx += v * xx; sy += v * yy; } }
    const u = ((sx / s + 0.5) / W - pad) / (1 - 2 * pad), v = ((sy / s + 0.5) / H - pad) / (1 - 2 * pad);
    q.push([clamp(rx + u * rw, 0, 1), clamp(ry + v * rh, 0, 1)]); p = Math.min(p, mx);
  }
  return { q: orderQuad(q), p: Math.min(1, p * 1.3), heat: true };
}

let inC = null;
// One look at the region [x, y, w, h] (fractions of the image), turned by rot quarter turns.
function look(src, [rx, ry, rw, rh], rot) {
  inC ||= mkCanvas(NET, NET);
  const x = ctx2(inC); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = "#000"; x.fillRect(0, 0, NET, NET); x.imageSmoothingQuality = "high";
  x.translate(NET / 2, NET / 2); x.rotate(rot * Math.PI / 2);
  x.drawImage(src, rx * src.width, ry * src.height, rw * src.width, rh * src.height, -NET / 2, -NET / 2, NET, NET);
  const px = x.getImageData(0, 0, NET, NET).data;
  new Uint8Array(net.memory.buffer, net.rgba_ptr(), px.length).set(px); net.run_rgba();
  const o = new Float32Array(net.memory.buffer, net.output_ptr(), 9), q = [];
  for (let i = 0; i < 4; i++) {
    let u = o[2 * i] - 0.5, v = o[2 * i + 1] - 0.5;
    for (let r = 0; r < rot; r++) [u, v] = [v, -u];                       // turn back
    q.push([clamp(rx + (u + 0.5) * rw, 0, 1), clamp(ry + (v + 0.5) * rh, 0, 1)]);
  }
  return q.flat().every(Number.isFinite) ? { q: orderQuad(q), p: 1 / (1 + Math.exp(-o[8])) } : null;
}

/* ---------- edge snapping ---------- */
// Tuned on labelled phone photos (see docs/DESIGN.md → Page finder).
const T = { K: 6, out: 0.1, dist: 0.1, R: 0.015, R2: 0.006, wa: 0.35, wb: 0.25, ws: 0.35, wg: 0.4, wp: 0.15, wh: 0.3 };
function fineImage(src, [rx, ry, rw, rh]) {
  const sw = rw * src.width, sh = rh * src.height, k = Math.min(1, FINE / Math.max(sw, sh)), w = Math.max(16, Math.round(sw * k)), h = Math.max(16, Math.round(sh * k));
  const c = mkCanvas(w, h), x = ctx2(c); x.imageSmoothingQuality = "high"; x.drawImage(src, rx * src.width, ry * src.height, sw, sh, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data; free(c);
  return { d, w, h };
}
// Colour step across a side: resp[i * nd + j] = strength at sample i along the side, offset j across it (0…1).
function profile({ d, w, h }, A, B, R, n) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L, nd = 2 * R + 1;
  const resp = new Float32Array(n * nd), m = nd + 6, col = new Float32Array(m * 3);
  const tx = dx / L, ty = dy / L;
  for (let i = 0; i < n; i++) {
    const t = 0.04 + 0.92 * i / (n - 1), cx = A[0] + dx * t, cy = A[1] + dy * t;
    for (let j = 0; j < m; j++) { let r = 0, g = 0, b = 0; const o = j - R - 3;
      for (let s = -2; s <= 2; s++) { const ix = clamp(Math.round(cx + nx * o + tx * s), 0, w - 1), iy = clamp(Math.round(cy + ny * o + ty * s), 0, h - 1), p = (iy * w + ix) * 4; r += d[p]; g += d[p + 1]; b += d[p + 2]; }
      col[j * 3] = r / 5; col[j * 3 + 1] = g / 5; col[j * 3 + 2] = b / 5; }
    for (let j = 0; j < nd; j++) { const a = j * 3, q = (j + 4) * 3; let s = 0;   // mean of 3 px outside vs. 3 px inside
      for (let c = 0; c < 3; c++) { const v = (col[a + c] + col[a + 3 + c] - col[q + c] - col[q + 3 + c]) / 2; s += v * v; }
      const e = Math.sqrt(s / 3); resp[i * nd + j] = e / (e + T.K); }
  }
  return resp;
}
// Best straight line near A→B: tries every pair of end offsets, prefers strong unbroken edges and small moves.
function snapSide(im, A, B, R) {
  const n = 40, nd = 2 * R + 1, resp = profile(im, A, B, R, n), st = R > 14 ? 2 : 1; let best = -1, b0 = 0, b1 = 0, sup = 0;
  const test = (o0, o1) => { let s = 0;
    for (let i = 0; i < n; i++) { const t = 0.04 + 0.92 * i / (n - 1), j = Math.round(o0 + (o1 - o0) * t) + R; s += resp[i * nd + (j < 0 ? 0 : j >= nd ? nd - 1 : j)]; }
    s /= n; const v = s * (1 + T.out * (o0 + o1) / (2 * R)) - T.dist * (Math.abs(o0) + Math.abs(o1)) / (2 * R); if (v > best) { best = v; b0 = o0; b1 = o1; sup = s; } };
  for (let a = -R; a <= R; a += st) for (let b = -R; b <= R; b += st) test(a, b);
  if (st > 1) { const a0 = b0, a1 = b1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) test(clamp(a0 + a, -R, R), clamp(a1 + b, -R, R)); }
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (B[1] - A[1]) / L, ny = -(B[0] - A[0]) / L;
  return { p: [A[0] + nx * b0, A[1] + ny * b0], q: [B[0] + nx * b1, B[1] + ny * b1], sup };
}
function cross(a, b) {
  const [x1, y1] = a.p, [x2, y2] = a.q, [x3, y3] = b.p, [x4, y4] = b.q, D = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(D) < 1e-6) return null;
  const u = x1 * y2 - y1 * x2, v = x3 * y4 - y3 * x4;
  return [(u * (x3 - x4) - (x1 - x2) * v) / D, (u * (y3 - y4) - (y1 - y2) * v) / D];
}
const onFrame = (a, b, w, h) => { const m = 0.012 * Math.max(w, h); return (a[0] < m && b[0] < m) || (a[1] < m && b[1] < m) || (a[0] > w - m && b[0] > w - m) || (a[1] > h - m && b[1] > h - m); };
// Snap all four sides. Returns pixel corners and each side's edge support; sides on the photo's border stay put.
function snap(im, q, frac) {
  const { w, h } = im, R = Math.max(4, Math.round(frac * Math.hypot(w, h)));
  const sides = q.map((a, i) => { const b = q[(i + 1) % 4]; return onFrame(a, b, w, h) ? { p: a, q: b, sup: 0.5 } : snapSide(im, a, b, R); });
  const out = sides.map((s, i) => cross(sides[(i + 3) % 4], s)), lim = 3 * R;
  for (let i = 0; i < 4; i++) { if (!out[i] || Math.hypot(out[i][0] - q[i][0], out[i][1] - q[i][1]) > lim) return { q, sup: sides.map((s) => s.sup * 0.7) }; out[i] = [clamp(out[i][0], 0, w), clamp(out[i][1], 0, h)]; }
  return { q: out, sup: sides.map((s) => s.sup) };
}

/* ---------- choosing ---------- */
const area = (q) => { let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// 1 for a rectangle seen at a mild angle, falling to 0 for kites and slivers.
function shape(q) {
  let worst = 0; const len = [];
  for (let i = 0; i < 4; i++) { const p = q[(i + 3) % 4], a = q[i], b = q[(i + 1) % 4], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - a[0], vy = b[1] - a[1];
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); len.push(lv); if (ux * vy - uy * vx >= 0) return 0;   // must stay convex
    worst = Math.max(worst, Math.abs(ux * vx + uy * vy) / (lu * lv || 1)); }
  const r = Math.min(len[0], len[2]) / Math.max(len[0], len[2], 1) * Math.min(len[1], len[3]) / Math.max(len[1], len[3], 1);
  return clamp(1.25 - worst, 0, 1) * (0.5 + 0.5 * Math.min(1, r * 1.25));
}
const far = (a, b, D) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]))) / D;

const FULL = [0, 0, 1, 1];
// Region around corners, with a margin, as [x, y, w, h].
function around(q, m) {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = m * (x1 - x0) + 0.02, my = m * (y1 - y0) + 0.02;
  const a = Math.max(0, x0 - mx), b = Math.max(0, y0 - my); return [a, b, Math.min(1, x1 + mx) - a, Math.min(1, y1 + my) - b];
}
async function search(src, quick = false) {
  const looks = []; let zone = FULL;
  if (net) {
    for (let r = 0; r < (quick ? 1 : 4); r++) { const o = look(src, FULL, r); if (o) looks.push(o); }
    // corner-wise median of the four looks: ignores one bad look
    if (looks.length === 4) {
      const mid = [0, 1, 2, 3].map((i) => [0, 1].map((k) => { const v = looks.map((c) => c.q[i][k]).sort((a, b) => a - b); return (v[1] + v[2]) / 2; }));
      const p = looks.reduce((s, c) => s + c.p, 0) / 4; looks.push({ q: mid, p });
      for (const r of [0, 1, 2, 3]) { const o = look(src, around(mid, 0.14), r); if (o) looks.push({ q: o.q, p: (o.p + p) / 2 }); }
    }
  }
  if (heat) {
    const a = await lookHeat(src, FULL), b = quick ? null : await lookHeat(src, FULL, 0.12); for (const o of [a, b]) if (o) looks.push(o);
    if (!quick && (a || b)) { const o = await lookHeat(src, around((a || b).q, 0.2)); if (o) looks.push(o); }
  }
  if (looks.length) zone = around(looks.flatMap((o) => o.q), 0.05);
  const cl = detectQuad(src); if (!isDefaultQuad(cl)) looks.push({ q: cl, p: net || heat ? 0.3 : 1 });
  const im = fineImage(src, zone), { w, h } = im, D = Math.hypot(w, h), [zx, zy, zw, zh] = zone;
  const cands = looks.map((o) => ({ raw: o.q.map((p) => [(p[0] - zx) / zw * w, (p[1] - zy) / zh * h]), p: o.p, heat: !!o.heat }))
    .filter((c) => area(c.raw) * zw * zh > 0.02 * w * h && c.raw.every((p) => p[0] > -2 && p[1] > -2 && p[0] < w + 2 && p[1] < h + 2));
  if (!cands.length) return null;
  // precise corners that several looks of the second network agree on need (and get) only a small correction
  for (const c of cands) c.sure = c.heat && cands.filter((o) => o.heat && far(o.raw, c.raw, D) < 0.025).length > 1;
  for (const c of cands) { const a = snap(im, c.raw, c.sure ? T.R2 : T.R), b = snap(im, a.q, T.R2); c.q = b.q; c.sup = b.sup; }
  for (const c of cands) {
    const s = c.sup.slice().sort((a, b) => a - b), agree = cands.filter((o) => far(o.q, c.q, D) < 0.03).length / cands.length;
    c.score = T.wa * (s[0] + s[1]) / 2 + T.wb * (s[2] + s[3]) / 2 + T.ws * shape(c.q) + T.wg * agree + T.wp * c.p + (c.sure ? T.wh : c.heat ? 0.1 : 0);
  }
  cands.sort((a, b) => b.score - a.score);
  const c = cands[0];
  return { quad: c.q.map((p) => [clamp(zx + p[0] / w * zw, 0, 1), clamp(zy + p[1] / h * zh, 0, 1)]), score: c.score, p: c.p };
}

// Pull the outline in by a hair (about half a millimetre on A4), so no line of desk shows along the edges.
const trim = (q) => { const c = [0, 1].map((k) => q.reduce((s, p) => s + p[k], 0) / 4); return q.map((p) => p.map((v, k) => v + (c[k] - v) * 0.005)); };
/** Best page outline for a photo, as four fractions-of-image corners. Never throws. */
export async function detectPage(src) {
  await loadPageFinder();
  try { const r = await search(src); if (r) return trim(orderQuad(r.quad)); } catch (e) { console.warn(e); }
  return DEFAULT_QUAD();
}
/** Fast version for the live camera: the corners, or null when no page is in view. Uses whatever networks are loaded. */
export async function detectLive(src) {
  loadPageFinder();
  if (!net && !heat) { const q = detectQuad(src); return isDefaultQuad(q) ? null : q; }
  try { const r = await search(src, true); return r && r.p > 0.4 ? orderQuad(r.quad) : null; } catch { return null; }
}
