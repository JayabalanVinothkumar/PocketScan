// Conversion sheets: Extract Text (OCR → copy / share .txt), To Word (.docx), PDF tools, a document picker,
// tips, and the ID photo maker.
import { h, icon, toast } from "./dom.js";
import { openSheet } from "./sheet.js";
import { tile } from "./tile.js";
import * as store from "../core/store.js";
import { ocrDoc } from "../core/ocr.js";
import { makeDocx } from "../core/docx.js";
import { shareFiles } from "../core/pdf.js";
import { busy, idle, nextFrame, showError } from "./status.js";
import { plural, safeName, fmtDay, clamp } from "../core/util.js";
import { pressable } from "../core/spring.js";
import { composeIdPhoto, PHOTO_SIZES, mergeDocs, splitDoc } from "../core/compose.js";
import { loadCanvas, mkCanvas, free } from "../core/imaging.js";

const LANGS = [["eng+deu", "Both"], ["eng", "English"], ["deu", "Deutsch"]];
let lang = (() => { try { return localStorage.getItem("ps_ocrlang") || "eng+deu"; } catch { return "eng+deu"; } })();
const setLang = (v) => { lang = v; try { localStorage.setItem("ps_ocrlang", v); } catch { } };
const langSeg = (onChange) => { const el = h("div", { class: "seg" }, ...LANGS.map(([v, t]) => h("button", { class: lang === v ? "on" : "", onclick: (e) => { setLang(v); [...el.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); onChange?.(); } }, t))); return el; };

async function runOcr(d) {
  const t0 = performance.now();
  busy("Loading text recognition"); await nextFrame();
  let lastPage = -1;
  await ocrDoc(d, lang, (i, n, pct, status) => {
    if (i !== lastPage) { lastPage = i; busy(n > 1 ? `Reading page ${i + 1} of ${n}` : "Reading the page"); }
    const chip = document.querySelector(".status .chip:last-child");
    if (chip && pct >= 0) chip.lastChild.textContent = `${n > 1 ? `Reading page ${i + 1} of ${n}` : "Reading the page"} · ${pct}%`;
  });
  idle(`Text ready · ${Math.round((performance.now() - t0) / 1000)} s`);
}

/** Pick one document (or several with multi) from a sheet. Resolves ids, or null. */
export function pickDocs({ title, multi = false, min = 1 }) {
  return new Promise((done) => {
    let res = null; const chosen = new Set();
    openSheet((body, sheet) => {
      const docs = store.docs();
      const go = h("button", { class: "btn primary wide", disabled: true, onclick: () => { res = [...chosen]; sheet.close(); } }, multi ? "Continue" : "Open");
      const rows = docs.map((d) => {
        const first = d.pages.find((p) => p.thumb) || d.pages[0];
        const r = h("button", { class: "row", onclick: () => {
          if (!multi) { res = [d.id]; return sheet.close(); }
          chosen.has(d.id) ? chosen.delete(d.id) : chosen.add(d.id); r.querySelector(".check").classList.toggle("on", chosen.has(d.id));
          go.disabled = chosen.size < min; go.textContent = chosen.size ? `Continue with ${chosen.size}` : "Continue"; } },
          tile({ src: first?.thumb || "", size: 42 }), h("div", { class: "grow" }, h("div", { class: "t" }, d.name), h("div", { class: "d" }, `${plural(d.pages.length, "page")} · ${fmtDay(d.created)}`)),
          multi ? h("span", { class: "check" }, icon("check")) : h("span", { class: "chev" }, "›"));
        return r;
      });
      body.append(h("h2", {}, title), docs.length ? h("div", { class: "list", style: { marginTop: "12px" } }, ...rows) : h("div", { class: "empty" }, "Scan something first — then it shows up here."),
        multi ? h("div", { class: "actions" }, go) : null);
    }, { tall: docs().length > 5, onClose: () => setTimeout(() => done(res), 0) });
  });
}
const docs = () => store.docs();

export function openExtractText(docId) {
  const d = store.doc(docId); if (!d) return;
  openSheet((body, sheet) => {
    const ta = h("textarea", { class: "notes ocrtext", readonly: true, placeholder: "Recognised text appears here." });
    const status = h("div", { class: "muted", style: { marginTop: "6px" } });
    const fill = () => { const t = d.pages.filter((p) => p.ocr?.text).map((p, i) => (d.pages.length > 1 ? `— Page ${i + 1} —\n` : "") + p.ocr.text).join("\n\n"); ta.value = t; status.textContent = t ? `${t.split(/\s+/).filter(Boolean).length.toLocaleString()} words · also searchable and selectable in exported PDFs` : ""; copy.disabled = share.disabled = !t; };
    const read = h("button", { class: "btn primary wide", onclick: async () => { try { await runOcr(d); fill(); } catch (e) { showError("Couldn't read the text", e); } } }, "🔤", "Read text");
    const copy = h("button", { class: "btn", onclick: async () => { try { await navigator.clipboard.writeText(ta.value); toast("Copied"); } catch { ta.removeAttribute("readonly"); ta.select(); toast("Text selected — tap Copy"); } } }, icon("copy"), "Copy");
    const share = h("button", { class: "btn", onclick: () => shareFiles([new File([ta.value], safeName(d.name) + ".txt", { type: "text/plain" })], d.name) }, icon("share"), "Share .txt");
    body.append(h("h2", {}, "Extract text"), h("div", { class: "muted" }, `${d.name} · ${plural(d.pages.filter((p) => !p.pending).length, "page")}`),
      h("div", { class: "label", style: { marginTop: "14px" } }, "Language"), langSeg(), read, ta, status, h("div", { class: "actions" }, copy, share));
    fill();
    if (!ta.value) setTimeout(() => read.click(), 350);
  }, { tall: true });
}

export function openToWord(docId) {
  const d = store.doc(docId); if (!d) return;
  openSheet((body) => {
    let images = false;
    const seg = h("div", { class: "seg" }, h("button", { class: "on", onclick: (e) => pick(e, false) }, "Text only"), h("button", { onclick: (e) => pick(e, true) }, "Text + page images"));
    function pick(e, v) { images = v; [...seg.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); reset(); }
    const status = h("div", { class: "muted center", style: { minHeight: "20px", marginTop: "10px" } });
    let file = null;
    const share = h("button", { class: "btn primary wide hidden", onclick: () => file && shareFiles([file], d.name) }, icon("share"), "Share or Save to Files");
    const reset = () => { file = null; share.classList.add("hidden"); status.textContent = ""; };
    const make = h("button", { class: "btn primary wide", onclick: async () => {
      try { await runOcr(d); busy("Writing Word file"); await nextFrame();
        const blob = await makeDocx(d, { images }); file = new File([blob], safeName(d.name) + ".docx", { type: blob.type });
        idle("Word file ready"); status.textContent = `${safeName(d.name)}.docx · ${(blob.size / 1024).toFixed(0)} KB`; share.classList.remove("hidden"); make.classList.add("hidden");
      } catch (e) { showError("Couldn't make the Word file", e); } } }, icon("word"), "Create Word file");
    body.append(h("h2", {}, "To Word"), h("div", { class: "muted" }, "Recognises the text on every page and puts it in an editable .docx — offline."),
      h("div", { class: "label", style: { marginTop: "14px" } }, "Language"), langSeg(reset), h("div", { class: "label", style: { marginTop: "8px" } }, "Contents"), seg,
      h("div", { class: "actions" }, make, share), status);
  });
}

export function openPdfTools({ docId, onMerged, onSplit, onCompress, onExport }) {
  openSheet((body, sheet) => {
    const go = (fn) => () => { sheet.close(); setTimeout(fn, 240); };
    const t = (e, title, hint, fn) => { const b = h("button", { class: "atile", onclick: fn }, h("span", { class: "ae" }, e), h("b", {}, title), h("span", {}, hint)); pressable(b, { scale: 0.95 }); return b; };
    body.append(h("h2", {}, "PDF tools"), h("div", { class: "agrid" },
      t("🧩", "Merge", "Join documents", go(async () => { const ids = await pickDocs({ title: "Merge which documents?", multi: true, min: 2 }); if (ids) mergeFlow(ids, onMerged); })),
      t("✂️", "Split", "One doc per page", go(async () => { const id = docId || (await pickDocs({ title: "Split which document?" }))?.[0]; if (id) splitFlow(id, onSplit); })),
      t("🗜️", "Compress", "Small PDF", go(async () => { const id = docId || (await pickDocs({ title: "Compress which document?" }))?.[0]; if (id) onCompress(id); })),
      t("📄", "To PDF", "Searchable PDF", go(async () => { const id = docId || (await pickDocs({ title: "Export which document?" }))?.[0]; if (id) onExport(id); }))));
  });
}
export async function mergeFlow(ids, onMerged) {
  try { busy(`Merging ${ids.length} documents`); await nextFrame(); const d = await mergeDocs(ids.map((i) => store.doc(i)).filter(Boolean)); idle("Merged"); onMerged?.(d.id); }
  catch (e) { showError("Couldn't merge", e); }
}
async function splitFlow(id, onSplit) {
  const d = store.doc(id); if (!d) return;
  if (d.pages.length < 2) return toast("That document has only one page");
  try { busy(`Splitting into ${d.pages.length} documents`); await nextFrame(); await splitDoc(d); idle("Split done"); onSplit?.(); toast(`${d.pages.length} new documents in Recents`); }
  catch (e) { showError("Couldn't split", e); }
}

export function openTips() {
  openSheet((body) => {
    const tip = (e, t, d) => h("div", { class: "row" }, h("span", { style: { fontSize: "22px", width: "28px" } }, e), h("div", { class: "grow" }, h("div", { class: "t", style: { whiteSpace: "normal" } }, t), h("div", { class: "d", style: { whiteSpace: "normal" } }, d)));
    body.append(h("h2", {}, "Tips for great scans"), h("div", { class: "list", style: { marginTop: "12px" } },
      tip("🌓", "Dark background", "A page on a dark table gets the cleanest automatic edges."),
      tip("📐", "Flatten the paper", "Folds and bends are smoothed out, but a flat sheet gives the straightest lines."),
      tip("💡", "Even light", "Avoid your own shadow; Auto removes the rest."),
      tip("🔤", "Extract Text once", "After that, the words are searchable on Home and selectable in exported PDFs."),
      tip("🪪", "ID cards", "Scan front and back — they're placed at real size on one A4 page.")));
  });
}

/* ---------- ID photo maker: frame the face, pick a size, get one photo + a 10×15 cm print sheet ---------- */
export function openIdPhoto(blob, { onDone }) {
  openSheet(async (body, sheet) => {
    let size = "eu";
    const stage = h("div", { class: "pstage nodrag" }), cv = h("canvas", { class: "pcanvas" });
    const guide = h("div", { class: "pguide" }, h("div", { class: "oval" }));
    stage.append(cv, guide);
    const seg = h("div", { class: "seg" }, ...Object.entries(PHOTO_SIZES).map(([k, v]) => h("button", { class: k === size ? "on" : "", onclick: (e) => { size = k; [...seg.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); layout(); } }, v.label)));
    const zoom = h("input", { type: "range", min: 100, max: 300, value: 120, "aria-label": "Zoom" });
    const make = h("button", { class: "btn primary wide", onclick: () => done() }, "Create ID photo");
    body.append(h("h2", {}, "ID photo"), h("div", { class: "muted" }, "Drag and zoom so the face fills the oval. Plain light background works best."), seg, stage,
      h("div", { class: "adjust" }, h("label", {}, h("span", {}, "Zoom"), zoom)), make);
    const img = await loadCanvas(blob, 2400);
    let ox = 0, oy = 0, sc = 1, fw = 0, fh = 0;
    function layout() {
      const S = PHOTO_SIZES[size], r = stage.getBoundingClientRect();
      fh = Math.min(r.height - 20, (r.width - 40) * S.h / S.w); fw = fh * S.w / S.h;
      Object.assign(guide.style, { width: fw + "px", height: fh + "px" });
      const dpr = devicePixelRatio || 1; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      draw();
    }
    function base() { return Math.max(fw / img.width, fh / img.height) * (zoom.value / 100); }
    function draw() {
      const r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1, x = cv.getContext("2d"), k = base();
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, r.width, r.height);
      x.drawImage(img, r.width / 2 - (img.width / 2 - ox) * k, r.height / 2 - (img.height / 2 - oy) * k, img.width * k, img.height * k);
    }
    zoom.addEventListener("input", draw);
    // drag with one finger to move, two fingers to zoom
    const pts = new Map(); let start = null;
    stage.style.touchAction = "none";
    const snap = () => { const a = [...pts.values()]; start = { ox, oy, z: +zoom.value, x: a[0].x, y: a[0].y, d: a[1] ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0 }; };
    stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); snap(); });
    stage.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const a = [...pts.values()];
      if (a.length >= 2 && start.d) { zoom.value = clamp(start.z * Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) / start.d, 100, 300); draw(); return; }
      const k = base(); ox = start.ox + (a[0].x - start.x) / k; oy = start.oy + (a[0].y - start.y) / k; draw();
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size) snap(); };
    stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
    requestAnimationFrame(layout);
    async function done() {
      const S = PHOTO_SIZES[size], k = base(), r = stage.getBoundingClientRect();
      const outW = Math.round(S.w / 25.4 * 600), outH = Math.round(S.h / 25.4 * 600), c = mkCanvas(outW, outH), x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, outW, outH);
      const s = outW / fw;                     // frame (screen px) → output px
      const left = r.width / 2 - (img.width / 2 - ox) * k - (r.width - fw) / 2, top = r.height / 2 - (img.height / 2 - oy) * k - (r.height - fh) / 2;
      x.imageSmoothingQuality = "high"; x.drawImage(img, left * s, top * s, img.width * k * s, img.height * k * s);
      try { busy("Making ID photo"); await nextFrame(); const d = await composeIdPhoto(c, size); free(c); free(img); idle("ID photo ready"); sheet.close(); onDone?.(d.id); }
      catch (e) { showError("Couldn't make the ID photo", e); }
    }
  }, { full: true });
}
