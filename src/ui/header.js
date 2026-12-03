// Top bar of the document view: back, split-flap document title pill, and the page gauge (ring + page count).
import { h, icon } from "./dom.js";
import { spring, SPRINGS, pressable } from "../core/spring.js";
import { plural, fmtDay } from "../core/util.js";

export function createHeader(root, { onGrid, onTitle, onGauge }) {
  const gridBtn = h("button", { class: "glass glass-btn", "aria-label": "Back", onclick: onGrid }, icon("back"));
  const flip = h("div", { class: "flip" }, h("div", { class: "t" }), h("div", { class: "s" }));
  const pill = h("button", { class: "glass titlepill", "aria-label": "Rename document", onclick: () => onTitle() }, flip);
  const R = 12, C = 2 * Math.PI * R;
  const ring = h("span", { html: `<svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="${R}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="3.2"/><circle class="arc" cx="15" cy="15" r="${R}" fill="none" stroke="var(--good)" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="0 ${C}"/></svg>` }).firstChild;
  const val = h("div", {}, h("div", { class: "v num" }), h("div", { class: "u" }, "pages"));
  const gauge = h("button", { class: "glass gauge", "aria-label": "Document details", onclick: () => onGauge() }, ring, val);
  const bar = h("div", { class: "topbar" }, gridBtn, pill, gauge);
  root.append(bar);
  [gridBtn, pill, gauge].forEach((b) => pressable(b));

  let key = null, shown = { n: 0, frac: 0 }, anim;
  const texts = (d) => d ? [d.name, `${plural(d.pages.length, "page")} · ${fmtDay(d.created)}`] : ["PocketScan", "No scans yet"];

  function set(d, dir = 0) {
    const [t1, s1] = texts(d), k = d ? d.id : "";
    const tEl = flip.querySelector(".t"), sEl = flip.querySelector(".s");
    if (!dir || key === null) { tEl.textContent = t1; sEl.textContent = s1; key = k; gaugeTo(d, false); return; }
    key = k;
    // split-flap: the old title tips away, the new one swings in from the direction of travel
    spring({ from: { k: 0 }, to: { k: 1 }, config: SPRINGS.snappy, onUpdate: ({ k: q }) => {
      flip.style.transform = `translateX(${-dir * 26 * q}px) rotateY(${dir * 70 * q}deg)`; flip.style.opacity = 1 - q; flip.style.filter = `blur(${q * 4}px)`;
    } }).promise.then(() => {
      tEl.textContent = t1; sEl.textContent = s1;
      spring({ from: { k: 1 }, to: { k: 0 }, config: SPRINGS.bouncy, onUpdate: ({ k: q }) => {
        flip.style.transform = `translateX(${dir * 26 * q}px) rotateY(${-dir * 70 * q}deg)`; flip.style.opacity = 1 - Math.min(1, q); flip.style.filter = `blur(${Math.max(0, q) * 4}px)`;
      } });
    });
    gaugeTo(d, true);
  }
  function gaugeTo(d, animate) {
    const n = d ? d.pages.length : 0, done = d ? d.pages.filter((p) => !p.pending).length : 0;
    const to = { n, frac: n ? done / n : 0 };
    val.querySelector(".u").textContent = n === 1 ? "page" : "pages";
    const arc = ring.querySelector(".arc");
    arc.style.stroke = to.frac < 1 && n ? "var(--amber)" : "var(--good)";
    const draw = (v) => { val.querySelector(".v").textContent = Math.round(v.n).toLocaleString(); arc.setAttribute("stroke-dasharray", `${Math.max(0.001, v.frac * C)} ${C}`); arc.style.opacity = v.frac > 0.01 ? 1 : 0; shown = v; };
    anim?.stop();
    if (!animate) return draw(to);
    anim = spring({ from: shown, to, config: SPRINGS.gentle, onUpdate: draw });
  }
  return { set, refresh: (d) => { const [t1, s1] = texts(d); flip.querySelector(".t").textContent = t1; flip.querySelector(".s").textContent = s1; gaugeTo(d, true); }, el: bar };
}
