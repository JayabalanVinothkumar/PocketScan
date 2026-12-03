// Overview: every document as one square tile in a calm, uniform grid, grouped by month (sticky headers).
// Tap a tile to fly back into that document; long-press to peek.
import { h, icon, $$ } from "./dom.js";
import { tile } from "./tile.js";
import * as store from "../core/store.js";
import { on } from "../core/bus.js";
import { gestures } from "../core/gestures.js";
import { pressable, spring, SPRINGS } from "../core/spring.js";
import { monthKey, monthTitle, plural, fmtDay } from "../core/util.js";

export function docTile(d, size) {
  const first = d.pages.find((p) => p.thumb) || d.pages[0];
  const t = tile({ src: first?.thumb || "", docId: d.id, pending: !first?.thumb, size });
  if (d.pages.length > 1) t.append(h("span", { class: "badge num" }, String(d.pages.length)));
  return t;
}

export function createGrid(root, { onOpen, onBack, onSettings, onScan, pinch }) {
  const scroller = h("div", { class: "gscroll scroll" });
  const back = h("button", { class: "glass glass-btn" + (onBack ? "" : " hidden"), "aria-label": "Back to document", onclick: () => onBack?.() }, icon("doc"));
  const gear = h("button", { class: "glass glass-btn", "aria-label": "Settings", onclick: () => onSettings() }, icon("gear"));
  const bar = h("div", { class: "gbar" }, back, h("div", { class: "sp" }), gear);
  const el = h("div", { id: "grid" }, scroller, bar);
  root.append(el);
  [back, gear].forEach((b) => pressable(b));
  let dirty = true;

  function build() {
    const docs = store.docs(), pages = store.pageCount();
    const title = h("div", { class: "gtitle" }, h("h1", {}, "Your scans"),
      h("p", { class: "num" }, docs.length ? `${plural(docs.length, "document")} · ${plural(pages, "page")}` : "Everything you scan gathers here."));
    const groups = new Map();
    for (const d of docs) { const k = monthKey(d.created); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); }
    const secs = [...groups.values()].map((ds) => h("section", { class: "gsec" },
      h("div", { class: "ghead" }, h("span", { class: "d" }, monthTitle(ds[0].created)), h("span", { class: "k num" }, plural(ds.length, "scan"))),
      h("div", { class: "gtiles" }, ...ds.map((d) => docTile(d)))));
    const emptyBtn = h("button", { class: "btn primary", style: { margin: "16px auto 0" }, onclick: () => onScan() }, icon("camera"), "Scan a document");
    scroller.replaceChildren(h("div", { class: "ginner" }, title, ...(secs.length ? secs : [h("div", { class: "gempty" }, "Nothing here yet — your first scan is one tap away.", emptyBtn)])));
    dirty = false;
  }
  on("docs", () => { dirty = true; if (el.classList.contains("on")) build(); });

  let peekEl = null;
  scroller.addEventListener("click", (e) => {
    const t = e.target.closest(".tile"); if (!t || peekEl) return;
    onOpen(t.dataset.doc, t);
  });
  gestures(scroller, {
    longPress: (target) => { const t = target.closest?.(".tile"); if (t) peek(t); },
    longPressEnd: () => unpeek(),
    ...pinch,
  });
  function peek(t) {
    const d = store.doc(t.dataset.doc); if (!d) return;
    const r = t.getBoundingClientRect();
    peekEl = h("div", { class: "peek glass card" }, docTile(d),
      h("div", { class: "n" }, d.name), h("div", { class: "m num" }, `${plural(d.pages.length, "page")} · ${fmtDay(d.created)}`));
    document.body.append(peekEl);
    const x = Math.min(innerWidth - 262, Math.max(12, r.left + r.width / 2 - 125)), y = Math.max(90, Math.min(innerHeight - 380, r.top - 60));
    peekEl.style.left = x + "px"; peekEl.style.top = y + "px";
    spring({ from: { s: 0.5, o: 0 }, to: { s: 1, o: 1 }, config: SPRINGS.bouncy, onUpdate: ({ s, o }) => { if (peekEl) { peekEl.style.transform = `scale(${s})`; peekEl.style.opacity = Math.min(1, o); } } });
  }
  function unpeek() {
    const p = peekEl; if (!p) return;
    setTimeout(() => (peekEl = null), 50);
    spring({ from: { s: 1 }, to: { s: 0.7 }, config: SPRINGS.snappy, onUpdate: ({ s }) => { p.style.transform = `scale(${s})`; p.style.opacity = Math.max(0, (s - 0.7) / 0.3); } }).promise.then(() => p.remove());
  }

  return {
    el, scroller,
    prepare(docId) {
      if (dirty || !scroller.children.length) build();
      el.classList.add("on");
      const t = docId && scroller.querySelector(`.tile[data-doc="${docId}"]`);
      scroller.scrollTop = 0;
      if (t) { const r = t.getBoundingClientRect(); if (r.bottom > innerHeight - 40) scroller.scrollTop = r.top - innerHeight * 0.4; }
    },
    hide() { el.classList.remove("on"); },
    tileFor: (id) => scroller.querySelector(`.tile[data-doc="${id}"]`),
    visibleTiles() { const vh = innerHeight; return $$(".gtiles .tile", scroller).filter((t) => { const r = t.getBoundingClientRect(); return r.bottom > 0 && r.top < vh; }); },
  };
}
