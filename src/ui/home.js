// Home (CamScanner layout, Studio look): search, a 4×2 tool grid, and Recents — the newest document
// expanded with Share / To Word / View, every row with a select circle for batch actions.
import { h, icon } from "./dom.js";
import { tile } from "./tile.js";
import * as store from "../core/store.js";
import { on } from "../core/bus.js";
import { pressable, spring, SPRINGS } from "../core/spring.js";
import { TOOLS, toolButton } from "./tools.js";
import { plural } from "../core/util.js";

const stamp = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, "0"); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} ${p(d.getHours())}:${p(d.getMinutes())}`; };

export function createHome(root, { onTranslate, onTool, onOpen, onShare, onWord, onViewAll, onSettings, onScan, onSelection }) {
  const input = h("input", { type: "search", placeholder: "Search your scans", enterkeyhint: "search", "aria-label": "Search your scans", autocomplete: "off" });
  const clear = h("button", { class: "sclear hidden", "aria-label": "Clear search", onclick: () => { input.value = ""; input.dispatchEvent(new Event("input")); input.blur(); } }, icon("close"));
  const search = h("label", { class: "search glass" }, icon("search"), input, clear);
  const gear = h("button", { class: "glass glass-btn", "aria-label": "Settings", onclick: () => onSettings() }, icon("gear"));
  const tools = h("div", { class: "hgrid" }, ...TOOLS.slice(0, 8).map((t) => toolButton(t, onTool)));
  const banner = h("button", { class: "trbanner glass card", onclick: () => onTranslate() }, h("span", { class: "tre" }, "🌐"),
    h("div", { class: "grow" }, h("b", {}, "Scan & Translate"), h("span", {}, "German letter → English summary, to-dos & due dates")), h("span", { class: "chev" }, "›"));
  pressable(banner, { scale: 0.98 });
  const listHead = h("div", { class: "rhead" }, h("h2", {}, "Recents"), h("button", { class: "viewall", onclick: () => onViewAll() }, "View all ›"));
  const list = h("div", { class: "rlist" });
  const scroller = h("div", { class: "tabscroll scroll home" }, h("div", { class: "hbar" }, search, gear), tools, banner, listHead, list);
  const el = h("div", { class: "tabpage" }, scroller);
  root.append(el);
  pressable(gear);

  const sel = new Set();
  let q = "";
  input.addEventListener("input", () => { q = input.value.trim().toLowerCase(); clear.classList.toggle("hidden", !q); tools.classList.toggle("hidden", !!q); banner.classList.toggle("hidden", !!q); render(); });

  function match(d) {
    if (!q) return true;
    return d.name.toLowerCase().includes(q) || (d.notes || "").toLowerCase().includes(q) || (d.translation ? (d.translation.title + " " + d.translation.summary + " " + d.translation.pages.join(" ")).toLowerCase().includes(q) : false) || d.pages.some((p) => p.ocr?.text?.toLowerCase().includes(q));
  }
  function row(d, expanded) {
    const first = d.pages.find((p) => p.thumb) || d.pages[0];
    const t = tile({ src: first?.thumb || "", docId: d.id, pending: !first?.thumb });
    const check = h("button", { class: "check" + (sel.has(d.id) ? " on" : ""), "aria-label": "Select " + d.name, onclick: (e) => { e.stopPropagation(); toggle(d.id, check); } }, icon("check"));
    const hit = q && !d.name.toLowerCase().includes(q) ? d.pages.find((p) => p.ocr?.text?.toLowerCase().includes(q)) : null;
    const snippet = hit ? (() => { const tx = hit.ocr.text, i = tx.toLowerCase().indexOf(q); return "…" + tx.slice(Math.max(0, i - 24), i + q.length + 30).replace(/\s+/g, " ") + "…"; })() : null;
    const main = h("button", { class: "rmain", onclick: () => (sel.size ? toggle(d.id, check) : onOpen(d.id, t)) }, t,
      h("div", { class: "rtext" }, h("div", { class: "rn" }, d.name),
        h("div", { class: "rm num" }, stamp(d.updated), h("span", { class: "sep" }), icon("doc"), String(d.pages.length), d.translation ? h("span", { class: "trbadge" }, "EN") : null),
        snippet ? h("div", { class: "rs" }, snippet) : null), check);
    const r = h("div", { class: "rrow" + (expanded ? " first" : "") }, main);
    if (expanded) {
      const b = (label, fn) => { const x = h("button", { class: "ract", onclick: () => fn(d.id) }, label); pressable(x, { scale: 0.95 }); return x; };
      r.append(h("div", { class: "racts" }, b("Share", onShare), b("To Word", onWord), b("View", (id) => onOpen(id, t))));
    }
    return r;
  }
  function toggle(id, btn) {
    sel.has(id) ? sel.delete(id) : sel.add(id);
    btn.classList.toggle("on", sel.has(id));
    spring({ from: { s: 0.7 }, to: { s: 1 }, config: SPRINGS.bouncy, onUpdate: ({ s }) => (btn.style.transform = `scale(${s})`) });
    onSelection([...sel]);
  }
  function render() {
    const docs = store.docs().filter(match);
    for (const id of [...sel]) if (!store.doc(id)) sel.delete(id);
    listHead.firstChild.textContent = q ? `Results` : "Recents";
    listHead.lastChild.classList.toggle("hidden", !!q || !docs.length);
    if (!docs.length) {
      const b = h("button", { class: "btn primary", onclick: () => onScan() }, icon("camera"), "Scan a document"); pressable(b);
      list.replaceChildren(q ? h("div", { class: "rempty" }, `Nothing matches “${input.value.trim()}”. Try a word from the page — text you've extracted is searchable too.`)
        : h("div", { class: "rempty" }, h("div", { class: "remo" }, "📄"), "Your first scan is one tap away.", b));
      return;
    }
    list.replaceChildren(...docs.slice(0, q ? 50 : 12).map((d, i) => row(d, i === 0 && !q && !sel.size)));
  }
  on("docs", () => { if (el.isConnected) render(); });
  render();

  return {
    el, render,
    clearSelection() { sel.clear(); render(); onSelection([]); },
    tileFor: (id) => list.querySelector(`.tile[data-doc="${id}"]`),
    visibleTiles: () => [...list.querySelectorAll(".tile")],
  };
}
