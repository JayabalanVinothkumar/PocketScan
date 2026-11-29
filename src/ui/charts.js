// Hand-drawn SVG charts in the Studio palette: bars grow in with a spring, the goal line is dashed.
import { h } from "./dom.js";
import { esc } from "../core/util.js";

const svg = (w, hgt, inner) => h("div", { class: "chart", html: `<svg viewBox="0 0 ${w} ${hgt}" width="100%" preserveAspectRatio="none">${inner}</svg>` });

/** Rounded bars with a dashed reference line (e.g. the weekly average). vals: [{x, y}] */
export function barChart(vals, ref, { height = 150, color = "var(--blue)" } = {}) {
  const W = 340, P = 4, base = height - 20;
  const mx = Math.max(ref * 1.25, ...vals.map((v) => v.y), 1);
  const bw = (W - P * 2) / vals.length;
  const Y = (v) => base - (base - 8) * (v / mx);
  const bars = vals.map((v, i) => {
    const x = P + i * bw + bw * 0.2, w = bw * 0.6, y = Y(v.y), hh = Math.max(0, base - y);
    return `<rect class="grow-bar" style="animation-delay:${i * 30}ms" x="${x}" y="${v.y ? y : base - 3}" width="${w}" height="${v.y ? hh : 3}" rx="${Math.min(6, w / 2)}" fill="${v.y ? color : "var(--hair)"}" opacity="${v.y ? 0.9 : 1}"/>`
      + `<text x="${x + w / 2}" y="${height - 4}" text-anchor="middle">${esc(v.x)}</text>`;
  }).join("");
  return svg(W, height, `${ref > 0 ? `<line x1="0" x2="${W}" y1="${Y(ref)}" y2="${Y(ref)}" stroke="var(--ink-3)" stroke-dasharray="3 5"/>` : ""}${bars}`);
}

/** Labelled progress meter. */
export function meter(label, value, max, color, text) {
  return h("div", { class: "macro" },
    h("div", { class: "mrow" }, h("span", {}, label), h("span", { class: "num" }, text)),
    h("div", { class: "bar" }, h("i", { style: { width: Math.min(100, (value / (max || 1)) * 100) + "%", background: color } })));
}
