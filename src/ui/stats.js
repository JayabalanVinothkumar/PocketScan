// Library stats: total pages, how the number breaks down, pages per week (last 8 weeks) and a few tiles.
import { h } from "./dom.js";
import { openSheet } from "./sheet.js";
import * as store from "../core/store.js";
import { barChart } from "./charts.js";
import { plural, bytes, fmtShort } from "../core/util.js";

export function openStats() {
  openSheet(async (body) => {
    const docs = store.docs(), pages = store.pageCount();
    const WEEK = 7 * 864e5, now = Date.now();
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Monday
    const weeks = Array.from({ length: 8 }, (_, i) => ({ from: start.getTime() - (7 - i) * WEEK, y: 0 }));
    for (const d of docs) for (const w of weeks) if (d.created >= w.from && d.created < w.from + WEEK) w.y += d.pages.length;
    const vals = weeks.map((w, i) => ({ x: i === 7 ? "Now" : fmtShort(w.from), y: w.y }));
    const avg = weeks.reduce((a, w) => a + w.y, 0) / weeks.length;
    const month = docs.filter((d) => new Date(d.created).getMonth() === new Date().getMonth() && new Date(d.created).getFullYear() === new Date().getFullYear());
    const busiest = weeks.reduce((a, w) => (w.y > a.y ? w : a), weeks[0]);
    const sizeTxt = h("b", { class: "num" }, "…");
    body.append(h("div", { class: "label" }, "Your library"),
      h("div", { class: "big num" }, pages.toLocaleString(), h("small", {}, pages === 1 ? " page" : " pages")),
      h("div", { class: "eq num" },
        h("div", {}, h("b", {}, String(docs.length)), h("span", {}, "documents")), h("i", {}, "×"),
        h("div", {}, h("b", {}, docs.length ? (pages / docs.length).toFixed(1) : "0"), h("span", {}, "pages each")), h("i", {}, "="),
        h("div", { class: "ok" }, h("b", {}, pages.toLocaleString()), h("span", {}, "pages"))),
      h("div", { class: "pcard" }, h("div", { class: "ph" }, h("span", { class: "pt" }, "Pages scanned per week"), h("span", { class: "ps num" }, `avg ${avg.toFixed(1)}`)),
        pages ? barChart(vals, avg) : h("div", { class: "empty" }, "Scan something and your weeks fill in here.")),
      h("div", { class: "tiles" },
        st("📅", month.length, month.length === 1 ? "doc" : "docs", "This month"),
        st("🔥", busiest.y, busiest.y === 1 ? "page" : "pages", busiest.y ? `Best week · ${fmtShort(busiest.from)}` : "Best week"),
        h("div", { class: "stile" }, h("span", { class: "se" }, "💾"), h("div", {}, sizeTxt, h("span", {}, "On this phone"))),
        st("📄", docs[0] ? fmtShort(docs[0].created) : "—", "", "Last scan")));
    const all = (await Promise.all(docs.map(store.docBytes))).reduce((a, b) => a + b, 0), b = bytes(all);
    sizeTxt.replaceChildren(b.v, h("small", {}, " " + b.u));
  });
}
const st = (e, v, u, l) => h("div", { class: "stile" }, h("span", { class: "se" }, e), h("div", {}, h("b", { class: "num" }, String(v), u ? h("small", {}, " " + u) : null), h("span", {}, l)));
