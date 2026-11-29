// Export: PDF (A4 / Letter / fit, three qualities) or one JPG per page, then the iOS share sheet.
import { h, icon } from "./dom.js";
import { openSheet } from "./sheet.js";
import * as store from "../core/store.js";
import { prefs } from "../core/prefs.js";
import { makePdf, pageJpeg, shareFiles } from "../core/pdf.js";
import { safeName, plural } from "../core/util.js";
import { busy, idle, nextFrame, showError } from "./status.js";

export function openExport(docId, { onDone } = {}) {
  const d = store.doc(docId); if (!d) return;
  openSheet((body, sheet) => {
    const st = { files: null };
    const seg = (key, opts) => {
      const el = h("div", { class: "seg" }, ...opts.map(([v, t]) => h("button", { class: prefs[key] === v ? "on" : "", onclick: (e) => {
        prefs[key] = v; [...el.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); reset(); } }, t)));
      return el;
    };
    const status = h("div", { class: "muted center num", style: { minHeight: "20px", marginTop: "10px" } });
    const share = h("button", { class: "btn primary wide hidden", onclick: () => st.files && shareFiles(st.files, d.name) }, icon("share"), "Share or Save to Files");
    const reset = () => { st.files = null; share.classList.add("hidden"); status.textContent = ""; };
    const ready = d.pages.filter((p) => !p.pending);
    const name = safeName(d.name);
    async function pdf(e) {
      const at = e.currentTarget.getBoundingClientRect();
      try {
        busy("Building PDF"); await nextFrame();
        const blob = await makePdf(d, prefs.pageSize, prefs.quality);
        st.files = [new File([blob], name + ".pdf", { type: "application/pdf" })];
        idle("PDF ready");
        status.textContent = `PDF ready · ${plural(ready.length, "page")} · ${(blob.size / 1048576).toFixed(1)} MB`;
        share.classList.remove("hidden");
        onDone?.(at.left + at.width / 2, at.top);
      } catch (err) { showError("Couldn't build the PDF", err); }
    }
    async function jpgs(e) {
      const at = e.currentTarget.getBoundingClientRect();
      try {
        busy("Preparing images"); await nextFrame();
        const files = [];
        for (let i = 0; i < ready.length; i++) { const { blob } = await pageJpeg(ready[i], prefs.quality); files.push(new File([blob], `${name}-${String(i + 1).padStart(2, "0")}.jpg`, { type: "image/jpeg" })); }
        st.files = files; idle("Images ready");
        status.textContent = `${plural(files.length, "image")} ready`;
        share.classList.remove("hidden");
        onDone?.(at.left + at.width / 2, at.top);
      } catch (err) { showError("Couldn't prepare the images", err); }
    }
    body.append(h("h2", {}, "Export"), h("div", { class: "muted" }, `${d.name} · ${plural(ready.length, "finished page")}`),
      h("div", { class: "label", style: { marginTop: "16px" } }, "Page size"), seg("pageSize", [["a4", "A4"], ["letter", "Letter"], ["auto", "Fit image"]]),
      h("div", { class: "label", style: { marginTop: "8px" } }, "Quality"), seg("quality", [["high", "High"], ["medium", "Medium"], ["small", "Small"]]),
      h("div", { class: "actions" },
        h("button", { class: "btn primary", disabled: !ready.length, onclick: pdf }, icon("doc"), "Create PDF"),
        h("button", { class: "btn", disabled: !ready.length, onclick: jpgs }, icon("photo"), "JPG images"),
        share),
      status,
      !ready.length ? h("div", { class: "empty" }, "Finish at least one page to export it.") : null);
  });
}
