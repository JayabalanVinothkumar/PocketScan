// The document dashboard (tap the page gauge): headline page count, the equation that explains it,
// meters, a 2×2 stat grid, the page list with ⋯ menus, notes and footer buttons.
// Also hosts the per-page and per-document menus.
import { h, icon, toast } from "./dom.js";
import { openSheet } from "./sheet.js";
import { tile } from "./tile.js";
import * as store from "../core/store.js";
import { on } from "../core/bus.js";
import { meter } from "./charts.js";
import { MODES_LABEL } from "./labels.js";
import { confirmSheet, promptSheet } from "./confirm.js";
import { prefs } from "../core/prefs.js";
import { plural, bytes, fmtDay, fmtTime } from "../core/util.js";
import { shareFiles } from "../core/pdf.js";
import { forgetUrl } from "./pager.js";

const go = (sheet, fn) => () => { sheet.close(); setTimeout(fn, 240); };

export function openDocSheet(docId, { onEditPage, onExport, onStats, onSettings, onDeleted } = {}) {
  const offs = [];
  openSheet((body, sheet) => {
    const top = h("div"), mid = h("div");
    const notes = h("textarea", { class: "notes", rows: 3, placeholder: "Notes about this document — who it's for, where the original is…" });
    let nt;
    notes.addEventListener("input", () => { clearTimeout(nt); nt = setTimeout(() => { const d = store.doc(docId); if (d) { d.notes = notes.value; store.saveDoc(d, { quiet: true }); } }, 300); });
    async function draw() {
      const d = store.doc(docId); if (!d) return sheet.close();
      const ready = d.pages.filter((p) => !p.pending).length, waiting = d.pages.length - ready;
      const [mine, all] = await Promise.all([store.docBytes(d), Promise.all(store.docs().map(store.docBytes)).then((a) => a.reduce((x, y) => x + y, 0))]);
      const b = bytes(mine), modes = {};
      d.pages.forEach((p) => (modes[p.filter] = (modes[p.filter] || 0) + 1));
      const topMode = Object.entries(modes).sort((a, c) => c[1] - a[1])[0]?.[0] || "auto";
      const titleBtn = h("button", { class: "mini", "aria-label": "Rename", onclick: () => rename(docId) }, icon("edit"));
      top.replaceChildren(
        h("div", { class: "label" }, `Document · ${fmtDay(d.created)}`),
        h("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, h("h2", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, d.name), titleBtn),
        h("div", { class: "big num" }, d.pages.length.toLocaleString(), h("small", {}, d.pages.length === 1 ? " page" : " pages")),
        h("div", { class: "eq num" },
          h("div", { class: "ok" }, h("b", {}, String(ready)), h("span", {}, "enhanced")), h("i", {}, "+"),
          h("div", { class: waiting ? "warn" : "" }, h("b", {}, String(waiting)), h("span", {}, "to finish")), h("i", {}, "="),
          h("div", {}, h("b", {}, String(d.pages.length)), h("span", {}, "pages"))),
        meter("Pages enhanced", ready, d.pages.length || 1, "var(--good)", `${ready} / ${d.pages.length}`),
        meter("Share of your library", mine, all || 1, "var(--pink)", `${b.v} ${b.u} of ${bytes(all).v} ${bytes(all).u}`),
        h("div", { class: "tiles" },
          stile("💾", b.v, b.u, "Size on phone", go(sheet, () => onStats?.())),
          stile("📐", prefs.pageSize === "letter" ? "Letter" : prefs.pageSize === "auto" ? "Fit" : "A4", "", "PDF page size", go(sheet, () => onExport?.(docId))),
          stile("🎨", MODES_LABEL[topMode] || "Auto", "", "Enhancement", d.pages[0] ? go(sheet, () => onEditPage?.(docId, d.pages[0].id)) : null),
          stile("🕰️", fmtTime(d.updated), "", `Edited ${fmtDay(d.updated)}`, null)));
      const rows = d.pages.map((p, i) => h("div", { class: "row" },
        tile({ src: p.thumb, pending: !p.thumb, size: 42 }),
        h("button", { class: "grow", style: { textAlign: "left" }, onclick: go(sheet, () => onEditPage?.(docId, p.id)) },
          h("div", { class: "t" }, `Page ${i + 1}`), h("div", { class: "d" }, p.pending ? "Tap to finish" : `${MODES_LABEL[p.filter] || "Auto"} · ${p.ow} × ${p.oh}`)),
        h("button", { class: "mini", "aria-label": `Page ${i + 1} options`, onclick: go(sheet, () => openPageMenu(docId, p.id, { onEditPage, onDeleted })) }, icon("more"))));
      mid.replaceChildren(h("div", { class: "group" },
        h("div", { class: "gh" }, h("span", { class: "label" }, "Pages"), h("button", { class: "mini", "aria-label": "Document options", onclick: go(sheet, () => openDocMenu(docId, { onExport, onDeleted })) }, icon("more"))),
        h("div", { class: "list" }, ...rows)));
    }
    notes.value = store.doc(docId)?.notes || "";
    body.append(top, mid,
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Notes")), notes),
      h("div", { class: "actions three" },
        h("button", { class: "btn", onclick: go(sheet, () => onExport?.(docId)) }, icon("share"), "Export"),
        h("button", { class: "btn", onclick: go(sheet, () => onStats?.()) }, "Stats"),
        h("button", { class: "btn", onclick: go(sheet, () => onSettings?.()) }, icon("gear"), "Settings")));
    draw();
    offs.push(on("docs", ({ id }) => id === docId && draw()));
  }, { tall: true, onClose: () => offs.forEach((f) => f()) });
}

function stile(emoji, value, unit, label, onclick) {
  return h(onclick ? "button" : "div", { class: "stile", onclick }, h("span", { class: "se" }, emoji),
    h("div", {}, h("b", { class: "num" }, String(value), unit ? h("small", {}, " " + unit) : null), h("span", {}, label)));
}

export async function rename(docId) {
  const d = store.doc(docId); if (!d) return;
  const v = await promptSheet({ title: "Rename document", value: d.name });
  if (v && v !== d.name) { d.name = v; await store.saveDoc(d); toast("Renamed"); }
}

export function openDocMenu(docId, { onExport, onDeleted } = {}) {
  const d = store.doc(docId); if (!d) return;
  openSheet((body, sheet) => {
    body.append(h("h2", {}, d.name), h("div", { class: "muted" }, `${plural(d.pages.length, "page")} · ${fmtDay(d.created)}`),
      h("div", { class: "list", style: { marginTop: "14px" } },
        row("✏️", "Rename", go(sheet, () => rename(docId))),
        row("📤", "Export PDF or images", go(sheet, () => onExport?.(docId))),
        row("🗑️", "Delete document", go(sheet, async () => {
          if (await confirmSheet({ title: "Delete this document?", text: `“${d.name}” and its ${plural(d.pages.length, "page")} will be removed from this phone.` })) {
            d.pages.forEach((p) => forgetUrl(p.id)); await store.deleteDoc(d); toast("Document deleted"); onDeleted?.();
          }
        }), true)));
  });
}

export function openPageMenu(docId, pageId, { onEditPage, onDeleted } = {}) {
  const d = store.doc(docId); if (!d) return;
  const i = d.pages.findIndex((p) => p.id === pageId), p = d.pages[i]; if (!p) return;
  const move = async (k) => { const j = i + k; [d.pages[i], d.pages[j]] = [d.pages[j], d.pages[i]]; await store.saveDoc(d); toast(k < 0 ? "Moved earlier" : "Moved later"); };
  openSheet((body, sheet) => {
    body.append(h("div", { class: "hero" }, tile({ src: p.thumb, pending: !p.thumb })),
      h("h2", { class: "center" }, `Page ${i + 1}`), h("div", { class: "muted center" }, p.pending ? "Not finished yet" : `${MODES_LABEL[p.filter] || "Auto"} · ${p.ow} × ${p.oh} px`),
      h("div", { class: "list", style: { marginTop: "14px" } },
        row("🪄", p.pending ? "Finish this page" : "Crop & enhance", go(sheet, () => onEditPage?.(docId, pageId))),
        i > 0 ? row("⬆️", "Move earlier", go(sheet, () => move(-1))) : null,
        i < d.pages.length - 1 ? row("⬇️", "Move later", go(sheet, () => move(1))) : null,
        !p.pending ? row("🖼️", "Share this page as an image", async () => {
          const b = await store.getBlob("out_" + p.id); if (!b) return;
          await shareFiles([new File([b], `${d.name.replace(/[\\/:*?"<>|]+/g, "-")}-p${i + 1}.jpg`, { type: "image/jpeg" })], d.name);
        }) : null,
        row("🗑️", "Delete page", go(sheet, async () => {
          if (await confirmSheet({ title: `Delete page ${i + 1}?`, text: d.pages.length === 1 ? "It's the only page, so the document goes too." : "This can't be undone." })) {
            forgetUrl(p.id); const gone = await store.deletePage(d, p.id); toast(gone ? "Document deleted" : "Page deleted"); if (gone) onDeleted?.();
          }
        }), true)));
  });
}

function row(emoji, text, onclick, danger = false) {
  return h("button", { class: "row" + (danger ? " danger" : ""), onclick }, h("span", { style: { fontSize: "20px", width: "26px", textAlign: "center" } }, emoji), h("span", { class: "grow t" }, text), h("span", { class: "chev" }, "›"));
}
