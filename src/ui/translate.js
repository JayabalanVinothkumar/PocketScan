// Scan & Translate: run the translation (on-device by default, Gemini only if chosen in Settings) and preview it —
// Summary (with to-dos and due dates) · Translation (rendered pages) · Original — plus English PDF, Word, calendar.
import { h, icon, toast } from "./dom.js";
import { openSheet } from "./sheet.js";
import * as store from "../core/store.js";
import { parse, toHTML } from "../core/md.js";
import { translatedPdf, actionsIcs, summaryText } from "../core/textpdf.js";
import { makeTranslatedDocx } from "../core/docx.js";
import { shareFiles } from "../core/pdf.js";
import { busy, idle, nextFrame, showError } from "./status.js";
import { safeName } from "../core/util.js";
import { pressable } from "../core/spring.js";

const ENGINE_KEY = "ps_tr_engine";
export const engine = { get() { try { return localStorage.getItem(ENGINE_KEY) || "offline"; } catch { return "offline"; } }, set(v) { try { localStorage.setItem(ENGINE_KEY, v); } catch { } } };

/** Translate + summarise a document, then open the preview. */
export async function runTranslate(docId, { open = true } = {}) {
  const d = store.doc(docId); if (!d) return;
  if (d.pages.some((p) => p.pending)) return toast("Finish the pages first, then translate");
  const t0 = performance.now();
  let used = engine.get();
  try {
    busy("Starting translation"); await nextFrame();
    let chip = null;
    const step = (s) => { const c = document.querySelector(".status .chip:last-child"); if (chip === s.split(" ·")[0] && c) c.lastChild.textContent = s; else { chip = s.split(" ·")[0]; busy(s); } };
    if (used === "ai") {
      try { const { translateDoc } = await import("../core/ai.js"); await translateDoc(d, { onStep: step }); }
      catch (e) { if (e.name === "AbortError") throw e; used = "offline"; toast(e.code === "nokey" ? "No AI key — used on-device translation" : "AI unavailable — used on-device translation instead", 3200); }
    }
    if (used === "offline") { const { translateOffline } = await import("../core/docintel.js"); await translateOffline(d, { onStep: step }); }
    const fresh = store.doc(docId);                       // give auto-named scans a real name, e.g. "Payment reminder – Finanzamt Steglitz"
    if (fresh?.translation?.title && /^Scan \d{4}-\d\d-\d\d/.test(fresh.name)) { fresh.name = fresh.translation.title; await store.saveDoc(fresh); }
    idle(`Translated in ${Math.round((performance.now() - t0) / 1000)} s`);
    if (open) openTranslation(docId);
  } catch (e) { showError("Couldn't translate this document", e); }
}

const dayDiff = (iso) => Math.round((new Date(iso + "T12:00") - new Date(new Date().toDateString() + " 12:00")) / 864e5);
function dueChip(a) {
  if (!a.due) return h("span", { class: "due none" }, a.dueText || "No deadline");
  const n = dayDiff(a.due), date = new Date(a.due + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const rel = n < 0 ? `${-n} day${n === -1 ? "" : "s"} overdue` : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
  return h("span", { class: "due " + (a.done ? "done" : n < 0 ? "late" : n <= 3 ? "soon" : "") }, `${date} · ${rel}`);
}

export function openTranslation(docId) {
  const d = store.doc(docId), tr = d?.translation; if (!tr) return;
  openSheet((body, sheet) => {
    const meta = [tr.docType, tr.sender, tr.docDate && new Date(tr.docDate + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · ");
    const seg = h("div", { class: "seg" }, ...["Summary", "Translation", "Original"].map((t, i) => h("button", { class: i ? "" : "on", onclick: (e) => show(i, e.currentTarget) }, t)));
    const pane = h("div", { class: "trpane nodrag" });
    const share = (make, name, label) => { const b = h("button", { class: "btn", onclick: () => { try { shareFiles([new File([make()], name)], tr.title || d.name); } catch (e) { showError("Couldn't export", e); } } }, label); pressable(b, { scale: 0.95 }); return b; };
    const base = safeName((tr.title || d.name) + " (EN)");
    const hasDue = tr.actions.some((a) => a.due);
    body.append(
      h("div", { class: "label" }, `${tr.sourceLanguage || "German"} → ${tr.target || "English"} · ${tr.engine === "offline" ? "on this iPhone" : "AI"}`),
      h("h2", {}, tr.title || d.name), meta ? h("div", { class: "muted" }, meta) : null, seg, pane,
      h("div", { class: "actions three" },
        share(() => translatedPdf(d, tr), base + ".pdf", h("span", {}, "📄 PDF")),
        share(() => makeTranslatedDocx(d, tr), base + ".docx", h("span", {}, "📝 Word")),
        hasDue ? share(() => actionsIcs(d, tr), safeName(tr.title || d.name) + " – deadlines.ics", h("span", {}, "📅 Calendar"))
          : h("button", { class: "btn", onclick: () => copy(summaryText(tr)) }, "📋 Copy")),
      h("div", { class: "actions" },
        hasDue ? h("button", { class: "btn", onclick: () => copy(summaryText(tr)) }, icon("copy"), "Copy summary") : h("button", { class: "btn", onclick: () => shareFiles([new File([summaryText(tr)], base + ".txt", { type: "text/plain" })], tr.title) }, icon("share"), "Share text"),
        h("button", { class: "btn", onclick: () => { sheet.close(); setTimeout(() => runTranslate(docId), 260); } }, "↻ Translate again")));
    async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Summary copied"); } catch { shareFiles([new File([t], base + ".txt", { type: "text/plain" })], tr.title); } }

    function summary() {
      const todo = tr.actions.length ? h("div", { class: "list todo" }, ...tr.actions.map((a, i) => {
        const box = h("button", { class: "check" + (a.done ? " on" : ""), "aria-label": "Done", onclick: async () => { a.done = !a.done; box.classList.toggle("on", a.done); row.classList.toggle("isdone", a.done); await store.saveDoc(d, { quiet: true }); } }, icon("check"));
        const row = h("div", { class: "row trow" + (a.done ? " isdone" : "") }, box,
          h("div", { class: "grow" }, h("div", { class: "t" }, a.task), dueChip(a),
            a.detail ? h("div", { class: "d wrap" }, `“${a.detail}”`) : null,
            a.amount || a.reference ? h("div", { class: "d" }, [a.amount, a.reference && "Ref. " + a.reference].filter(Boolean).join(" · ")) : null));
        return row;
      })) : h("div", { class: "empty" }, "Nothing to do — no deadlines found.");
      return h("div", {},
        h("p", { class: "trsum" }, tr.summary),
        h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, `To do${tr.actions.length ? " · " + tr.actions.length : ""}`)), todo),
        tr.keyPoints.length ? h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Key points")), h("ul", { class: "kp" }, ...tr.keyPoints.map((k) => h("li", {}, k)))) : null,
        h("div", { class: "muted", style: { fontSize: "12px", marginTop: "14px" } }, tr.engine === "offline" ? "Translated and summarised on this iPhone — nothing was uploaded. Check important details against the original." : "Translated by AI. Check important details against the original."));
    }
    function translation() { return h("div", {}, ...tr.pages.map((md, i) => h("div", { class: "mdpage", html: `<div class="pgno">Page ${i + 1} of ${tr.pages.length}</div>` + toHTML(parse(md)) }))); }
    function original() {
      const wrap = h("div", {});
      d.pages.filter((p) => !p.pending).forEach(async (p, i) => {
        const img = h("img", { class: "origimg", alt: `Original page ${i + 1}`, src: p.thumb }); wrap.append(img);
        const b = await store.getBlob("out_" + p.id); if (b) img.src = URL.createObjectURL(b);
      });
      return wrap;
    }
    function show(i, btn) { if (btn) [...seg.children].forEach((b) => b.classList.toggle("on", b === btn)); pane.replaceChildren([summary, translation, original][i]()); pane.scrollTop = 0; }
    show(0);
  }, { full: true, cls: "trsheet" });
}

/** The card shown at the top of a translated (or to-be-translated) document. */
export function translationCard(d, onOpen, onRun) {
  const tr = d.translation;
  if (!tr) {
    if (!d.wantTranslate) return null;
    const b = h("button", { class: "trcard glass card", onclick: () => onRun(d.id) }, h("span", { class: "tre" }, "🌐"), h("div", { class: "grow" }, h("b", {}, "Translate & summarise"), h("span", {}, "German → English · to-dos with due dates")), h("span", { class: "chev" }, "›"));
    pressable(b, { scale: 0.98 }); return b;
  }
  const open = tr.actions.filter((a) => !a.done), next = open.filter((a) => a.due).sort((a, b) => (a.due < b.due ? -1 : 1))[0];
  const b = h("button", { class: "trcard glass card", onclick: () => onOpen(d.id) }, h("span", { class: "tre" }, "🌐"),
    h("div", { class: "grow" }, h("b", {}, "English summary"), h("span", { class: "trs" }, tr.summary),
      h("span", { class: "trmeta" }, open.length ? `${open.length} to-do${open.length > 1 ? "s" : ""}${next ? " · next " + new Date(next.due + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}` : "Nothing to do")),
    h("span", { class: "chev" }, "›"));
  pressable(b, { scale: 0.98 });
  return b;
}
