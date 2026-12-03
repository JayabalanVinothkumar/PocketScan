// Me: your library at a glance (documents, pages, size, searchable pages) plus Settings, Stats and About.
import { h } from "./dom.js";
import * as store from "../core/store.js";
import { on } from "../core/bus.js";
import { pressable } from "../core/spring.js";
import { plural, bytes } from "../core/util.js";
import { VERSION } from "../core/prefs.js";

export function createMe(root, { onSettings, onStats, onHelp }) {
  const tiles = h("div", { class: "tiles" });
  const row = (e, t, d, fn) => { const b = h("button", { class: "row", onclick: fn }, h("span", { style: { fontSize: "20px", width: "26px", textAlign: "center" } }, e), h("div", { class: "grow" }, h("div", { class: "t" }, t), h("div", { class: "d" }, d)), h("span", { class: "chev" }, "›")); return b; };
  const scroller = h("div", { class: "tabscroll scroll" },
    h("div", { class: "tabhead" }, h("h1", {}, "Me"), h("p", {}, "Everything stays on this iPhone — nothing is uploaded.")),
    tiles,
    h("div", { class: "group" }, h("div", { class: "list" },
      row("⚙️", "Settings", "Default enhancement, PDF size, memory saver", () => onSettings()),
      row("📊", "Stats", "Pages scanned per week", () => onStats()),
      row("💡", "Tips", "Getting the best scans", () => onHelp()))),
    h("div", { class: "group" }, h("div", { class: "list" },
      h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "PocketScan Studio"), h("div", { class: "d" }, "Works offline · text recognition built in")), h("div", { class: "v num" }, "v" + VERSION)))));
  const el = h("div", { class: "tabpage" }, scroller);
  root.append(el);
  async function render() {
    const docs = store.docs(), pages = store.pageCount(), ocr = docs.reduce((a, d) => a + d.pages.filter((p) => p.ocr?.text).length, 0);
    const st = (e, v, u, l) => h("div", { class: "stile" }, h("span", { class: "se" }, e), h("div", {}, h("b", { class: "num" }, String(v), u ? h("small", {}, " " + u) : null), h("span", {}, l)));
    const size = h("b", { class: "num" }, "…");
    tiles.replaceChildren(st("🗂️", docs.length, "", plural(docs.length, "document").replace(/^\d+ /, "")), st("📄", pages, "", pages === 1 ? "page" : "pages"),
      h("div", { class: "stile" }, h("span", { class: "se" }, "💾"), h("div", {}, size, h("span", {}, "On this phone"))), st("🔍", ocr, "", "Searchable pages"));
    const all = (await Promise.all(docs.map(store.docBytes))).reduce((a, b) => a + b, 0), b = bytes(all);
    size.replaceChildren(b.v, h("small", {}, " " + b.u));
  }
  on("docs", () => el.style.visibility !== "hidden" && render());
  render();
  return { el, render };
}
