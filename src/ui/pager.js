// The primary surface: one document at a time, its pages as big picture cards.
// Swipe left/right to move between documents (spring paging, rubber-band at the ends, velocity hand-off).
import { h, icon, $$ } from "./dom.js";
import * as store from "../core/store.js";
import { on } from "../core/bus.js";
import { spring, rubber, SPRINGS, pressable } from "../core/spring.js";
import { gestures } from "../core/gestures.js";
import { MODES_LABEL } from "./labels.js";
import { tile } from "./tile.js";
import { plural, bytes } from "../core/util.js";
import * as fx from "../gl/fx.js";

const urls = new Map(); // pageId -> { url, key } full-resolution object URLs for the cards

async function fullUrl(p) {
  const key = p.ow + "x" + p.oh + ":" + p.thumb.length + ":" + (p.v || 0);
  const c = urls.get(p.id);
  if (c && c.key === key) return c.url;
  const b = await store.getBlob("out_" + p.id); if (!b) return null;
  if (c) URL.revokeObjectURL(c.url);
  const url = URL.createObjectURL(b); urls.set(p.id, { url, key }); return url;
}
export const forgetUrl = (id) => { const c = urls.get(id); if (c) { URL.revokeObjectURL(c.url); urls.delete(id); } };

export function createPager(root, { onChange, onOpenPage, onPageMenu, onAddPage, onScan, topCard, pinch = {} }) {
  const pager = h("div", { id: "pager" });
  const track = h("div", { class: "track" });
  pager.append(track); root.append(pager);
  const mounted = new Map(); // docId -> el
  let list = store.docs(), idx = 0, x = 0, anim = null, W = innerWidth, panned = 0;
  // a swipe must never also count as a tap on the card underneath
  pager.addEventListener("click", (e) => { if (performance.now() - panned < 450) { e.stopPropagation(); e.preventDefault(); } }, true);

  const cur = () => list[idx] || null;

  function card(d, p, i) {
    const img = h("img", { alt: `Page ${i + 1}`, draggable: "false", decoding: "async" });
    const shot = h("div", { class: "shot" });
    shot._tile = { src: p.thumb };
    if (p.pending || !p.thumb) {
      shot.append(h("div", { class: "pend" }, h("b", {}, p.pending === "raw" ? "Photo saved" : "Almost there"), "Tap to finish this page"));
      requestAnimationFrame(() => { if (shot.isConnected) { const c = h("canvas", { class: "fx", width: 256, height: 256 }); shot.prepend(c); fx.shimmer(c, ["#C9D3FF", "#F6DFC0"]); } });
    } else {
      img.src = p.thumb; shot.append(img);
      fullUrl(p).then((u) => { if (u && img.isConnected) img.src = u; });
    }
    const label = p.pending ? "Waiting" : (MODES_LABEL[p.filter] || "Auto");
    const more = h("button", { class: "mini", "aria-label": `Page ${i + 1} options`, onclick: (e) => { e.stopPropagation(); onPageMenu(d.id, p.id); } }, icon("more"));
    const el = h("div", { class: "scard glass card", "data-page": p.id, style: { animationDelay: Math.min(i, 6) * 45 + "ms" } },
      shot,
      h("div", { class: "foot" }, h("span", { class: "n num" }, String(i + 1)),
        h("div", { class: "m" }, h("b", {}, label), p.ow ? `${p.ow.toLocaleString()} × ${p.oh.toLocaleString()} px` : "Not enhanced yet"), more));
    shot.addEventListener("click", () => onOpenPage(d.id, p.id, shot));
    pressable(more, { scale: 0.86 });
    return el;
  }

  function render(d) {
    const pages = h("div", { class: "pages" });
    const tc = topCard?.(d); if (tc) pages.append(tc);
    d.pages.forEach((p, i) => pages.append(card(d, p, i)));
    const add = h("button", { class: "addcard", onclick: () => onAddPage(d.id) }, icon("plus"), "Add a page");
    pressable(add, { scale: 0.97 });
    const foot = h("div", { class: "doc-foot num" }, h("span", { class: "dsize" }, plural(d.pages.length, "page")));
    store.docBytes(d).then((n) => { const b = bytes(n); foot.firstChild.textContent = `${plural(d.pages.length, "page")} · ${b.v} ${b.u}`; });
    pages.append(add, foot);
    return pages;
  }
  function empty() {
    const t = tile({ emoji: "📄" });
    const b = h("button", { class: "btn primary", onclick: () => onScan() }, icon("camera"), "Scan a document");
    pressable(b);
    return h("div", { class: "hello" }, t, h("div", { class: "greet" }, "Your first scan is one tap away."),
      h("div", { class: "sub" }, "Point the camera at any page. Edges, shadows and colour are fixed for you."), b);
  }

  function pageEl(d) {
    const key = d ? d.id : "_empty";
    if (mounted.has(key)) return mounted.get(key);
    const scroller = h("div", { class: "dscroll scroll" }, d ? render(d) : empty());
    const el = h("div", { class: "dpage", "data-doc": key }, scroller);
    el._scroller = scroller;
    mounted.set(key, el);
    return el;
  }
  function rerender(id) {
    const el = mounted.get(id); if (!el) return;
    const d = store.doc(id); if (!d) return;
    const top = el._scroller.scrollTop;
    el._scroller.replaceChildren(render(d));
    el._scroller.querySelectorAll(".scard").forEach((c) => (c.style.animation = "none"));
    el._scroller.scrollTop = top;
  }

  function layout() {
    W = innerWidth;
    const keep = new Set();
    if (!list.length) {
      const el = pageEl(null); keep.add("_empty"); el.style.transform = "translateX(0)"; if (!el.isConnected) track.append(el);
    } else for (let k = -1; k <= 1; k++) {
      const d = list[idx + k]; if (!d) continue;
      const el = pageEl(d); keep.add(d.id);
      el.style.transform = `translateX(${k * 100}%)`;
      if (!el.isConnected) track.append(el);
    }
    for (const [k, el] of mounted) if (!keep.has(k)) { el.remove(); mounted.delete(k); }
    track.style.transform = `translateX(${x}px)`;
  }

  on("docs", ({ id, op }) => {
    const before = cur()?.id;
    list = store.docs();
    if (op === "delete") { mounted.get(id)?.remove(); mounted.delete(id); }
    else rerender(id);
    if (!list.length) mounted.get("_empty")?.remove(), mounted.delete("_empty");
    let i = list.findIndex((d) => d.id === before);
    if (i < 0) i = Math.min(idx, list.length - 1);
    idx = Math.max(0, i);
    if (list.length) mounted.get("_empty")?.remove(), mounted.delete("_empty");
    layout();
    if (cur()?.id !== before) onChange?.(cur(), 0);
  });

  // ---------- paging ----------
  gestures(pager, {
    panStart: () => { if (list.length < 2) { /* still rubber-band */ } anim?.stop(); return true; },
    panMove: ({ dx }) => {
      const atEnd = (dx < 0 && idx >= list.length - 1) || (dx > 0 && idx <= 0);
      x = atEnd ? rubber(dx, W) : dx;
      track.style.transform = `translateX(${x}px)`;
    },
    panEnd: ({ dx, vx }) => {
      panned = performance.now();
      const projected = dx + vx * 0.18;
      let dir = 0;
      if (projected < -W * 0.35 && idx < list.length - 1) dir = 1;
      else if (projected > W * 0.35 && idx > 0) dir = -1;
      go(dir, vx);
    },
    ...pinch,
  });
  function go(dir, vx = 0) {
    const target = -dir * W;
    anim?.stop();
    anim = spring({ from: { x }, to: { x: target }, velocity: { x: vx }, config: SPRINGS.default, onUpdate: (v) => { x = v.x; track.style.transform = `translateX(${x}px)`; },
      onRest: () => { if (dir) { idx += dir; x = 0; layout(); onChange?.(cur(), dir); } } });
  }
  addEventListener("resize", () => { W = innerWidth; layout(); });
  layout();

  return {
    el: pager,
    current: cur,
    go,
    show(id, dir = 0) {
      list = store.docs();
      const i = list.findIndex((d) => d.id === id); if (i < 0) return;
      const prev = idx; idx = i; x = 0; layout();
      onChange?.(cur(), dir || (i > prev ? 1 : i < prev ? -1 : 0));
    },
    scrollToPage(pageId) {
      const el = mounted.get(cur()?.id); const c = el?.querySelector(`.scard[data-page="${pageId}"]`);
      if (c) el._scroller.scrollTop += c.getBoundingClientRect().top - innerHeight * 0.22;
      return c;
    },
    /** The cover card of the current document, used as the shared element with the grid. */
    coverShot() {
      const el = mounted.get(cur()?.id); if (!el) return null;
      const shots = $$(".scard .shot", el).filter((s) => { const r = s.getBoundingClientRect(); return r.bottom > 60 && r.top < innerHeight; });
      return shots[0] || null;
    },
    shotFor(pageId) { const el = mounted.get(cur()?.id); return el?.querySelector(`.scard[data-page="${pageId}"] .shot`) || null; },
  };
}
