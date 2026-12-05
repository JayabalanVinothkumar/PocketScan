// The ＋ menu: every manual action as one glanceable 3-column grid of tiles.
import { h } from "./dom.js";
import { openSheet } from "./sheet.js";
import { pressable } from "../core/spring.js";
import * as store from "../core/store.js";
import { plural } from "../core/util.js";

export function openAddMenu(docId, a) {
  const d = docId ? store.doc(docId) : null;
  openSheet((body, sheet) => {
    const go = (fn) => () => { sheet.close(); setTimeout(fn, 240); };
    const now = (fn) => () => { fn(); sheet.close(); };           // file pickers must open inside the tap
    const t = (emoji, title, hint, fn, off = false) => { const b = h("button", { class: "atile", disabled: off, onclick: fn }, h("span", { class: "ae" }, emoji), h("b", {}, title), h("span", {}, hint)); pressable(b, { scale: 0.95 }); return b; };
    body.append(h("h2", {}, "Actions"),
      h("div", { class: "agrid" },
        t("📷", "Scan", "New document", go(() => a.camera(null))),
        t("📱", "iPhone Camera", "Full-res photo", now(() => a.nativeCamera(null))),
        t("🖼️", "From Photos", "New document", now(() => a.photos(null))),
        t("➕", "Add page", d ? "Scan into this doc" : "Open a doc first", go(() => a.camera(docId)), !d),
        t("🗂️", "Add photos", d ? "Into this doc" : "Open a doc first", now(() => a.photos(docId)), !d),
        t("📄", "Export", d ? "PDF or JPG" : "Nothing yet", go(() => a.exportDoc(docId)), !d),
        t("🔤", "Extract text", d ? "Copy the words" : "Nothing yet", go(() => a.text(docId)), !d),
        t("🌐", "Translate", d ? (d.translation ? "English summary" : "German → English") : "Scan a letter", go(() => (d ? a.translate(docId) : a.scanTranslate()))),
        t("📝", "To Word", d ? "Editable .docx" : "Nothing yet", go(() => a.word(docId)), !d),
        t("📕", "PDF tools", "Merge · split", go(() => a.pdfTools(docId))),
        t("✏️", "Rename", d ? "This document" : "Nothing yet", go(() => a.rename(docId)), !d),
        t("🗒️", "Details", d ? plural(d.pages.length, "page") + " · notes" : "Nothing yet", go(() => a.details(docId)), !d),
        t("🗑️", "Delete", d ? "This document" : "Nothing yet", go(() => a.deleteDoc(docId)), !d),
        t("🗃️", "All scans", plural(store.docs().length, "document"), go(() => a.grid())),
        t("🏠", "Home", "Recents & tools", go(() => a.home())),
        t("📊", "Stats", plural(store.pageCount(), "page"), go(() => a.stats())),
        t("⚙️", "Settings", "Defaults & memory", go(() => a.settings()))));
  });
}
