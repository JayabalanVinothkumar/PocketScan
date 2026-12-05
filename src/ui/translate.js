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

// Two results can sit side by side on a document: the AI review (doc.aiReview, default) and the
// on-device translation (doc.translation). The preview switches between them.
const VIEW_KEY = "ps_tr_view";
export const engine = { get() { try { return localStorage.getItem(VIEW_KEY) || "ai"; } catch { return "ai"; } }, set(v) { try { localStorage.setItem(VIEW_KEY, v); } catch { } } };
const FIELD = { ai: "aiReview", offline: "translation" };
export const latest = (d) => d?.aiReview || d?.translation || null;

/** Produce one kind of result ("ai" review or "offline" translation), then open the preview.
 *  If the AI review can't run (no key, quota used up, offline) the on-device translation is made instead. */
export async function runTranslate(docId, { open = true, kind = engine.get() } = {}) {
  const d = store.doc(docId); if (!d) return;
  if (d.pages.some((p) => p.pending)) return toast("Finish the pages first, then translate");
  const t0 = performance.now();
  let shown = kind;
  try {
    busy(kind === "ai" ? "Starting AI review" : "Starting translation"); await nextFrame();
    let chip = null;
    const step = (s) => { const c = document.querySelector(".status .chip:last-child"); if (chip === s.split(" ·")[0] && c) c.lastChild.textContent = s; else { chip = s.split(" ·")[0]; busy(s); } };
    if (kind === "ai") {
      try { const { translateDoc } = await import("../core/ai.js"); await translateDoc(d, { onStep: step, field: "aiReview" }); d.aiError = ""; }
      catch (e) {
        if (e.name === "AbortError") throw e;
        const fresh = store.doc(docId); if (fresh) { fresh.aiError = e.code === "nokey" ? "No AI key yet — add one in Settings → AI services, or load your fueltrack-keys.txt (Settings → Keys file)." : (e.message || "AI review failed"); await store.saveDoc(fresh, { quiet: true }); }
        toast(e.code === "nokey" ? "No AI key — showing the on-device translation" : "AI review unavailable — showing the on-device translation", 3400);
        shown = "offline";
        if (!store.doc(docId)?.translation) { const { translateOffline } = await import("../core/docintel.js"); await translateOffline(store.doc(docId), { onStep: step }); }
      }
    } else { const { translateOffline } = await import("../core/docintel.js"); await translateOffline(d, { onStep: step }); }
    const fresh = store.doc(docId), tr = fresh && fresh[FIELD[shown]];   // give auto-named scans a real name, e.g. "Payment reminder – Finanzamt Steglitz"
    if (tr?.title && /^Scan \d{4}-\d\d-\d\d/.test(fresh.name)) { fresh.name = tr.title; await store.saveDoc(fresh); }
    idle(`${shown === "ai" ? "Reviewed" : "Translated"} in ${Math.round((performance.now() - t0) / 1000)} s`);
    if (open) openTranslation(docId, shown);
  } catch (e) { showError("Couldn't translate this document", e); }
}

const dayDiff = (iso) => Math.round((new Date(iso + "T12:00") - new Date(new Date().toDateString() + " 12:00")) / 864e5);
function dueChip(a) {
  if (!a.due) return h("span", { class: "due none" }, a.dueText || "No deadline");
  const n = dayDiff(a.due), date = new Date(a.due + "T12:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const rel = n < 0 ? `${-n} day${n === -1 ? "" : "s"} overdue` : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
  return h("span", { class: "due " + (a.done ? "done" : n < 0 ? "late" : n <= 3 ? "soon" : "") }, `${date} · ${rel}`);
}

export function openTranslation(docId, want) {
  const d0 = store.doc(docId); if (!d0 || !latest(d0)) return;
  let kind = want || engine.get();
  if (!d0[FIELD[kind]]) kind = d0.aiReview ? "ai" : "offline";
  openSheet((outer, sheet) => {
    const d = store.doc(docId);
    const modes = h("div", { class: "seg modeseg" }, ...[["ai", "✨ AI review"], ["offline", "🌐 Translation"]].map(([k, t]) =>
      h("button", { class: k === kind ? "on" : "", onclick: (e) => { kind = k; [...modes.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); build(); } }, t)));
    const holder = h("div", {});
    outer.append(modes, holder);
    function build() {
      holder.replaceChildren();
      const tr = d[FIELD[kind]];
      if (!tr) return holder.append(missing(kind));
      buildResult(holder, tr);
    }
    function missing(k) {
      const run = h("button", { class: "btn wide primary", onclick: () => { sheet.close(); setTimeout(() => runTranslate(docId, { kind: k }), 260); } },
        k === "ai" ? "✨ Run AI review" : "🌐 Translate on this iPhone");
      return h("div", { class: "trmissing" },
        h("h2", {}, k === "ai" ? "AI review" : "On-device translation"),
        h("div", { class: "muted" }, k === "ai"
          ? "An AI service reads the scan and writes a natural English translation, a summary and the to-dos with due dates. Uses your AI services in order — Gemini, Groq, Mistral, OpenRouter, Claude — like FuelTrack. Needs internet and at least one key."
          : "Translated on this iPhone with Firefox's offline model — no account, no limits, nothing uploaded."),
        k === "ai" && d.aiError ? h("div", { class: "trerr" }, d.aiError) : null,
        h("div", { class: "actions" }, run));
    }
    function buildResult(body, tr) {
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
        h("button", { class: "btn", onclick: () => { sheet.close(); setTimeout(() => runTranslate(docId, { kind }), 260); } }, kind === "ai" ? "↻ Review again" : "↻ Translate again")));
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
        h("div", { class: "muted", style: { fontSize: "12px", marginTop: "14px" } }, tr.engine === "offline" ? "Translated and summarised on this iPhone — nothing was uploaded. Check important details against the original." : `AI review by ${tr.model}. Check important details against the original.`));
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
    }
    build();
  }, { full: true, cls: "trsheet" });
}

/** The card shown at the top of a translated (or to-be-translated) document. */
export function translationCard(d, onOpen, onRun) {
  const tr = latest(d);
  if (!tr) {
    if (!d.wantTranslate) return null;
    const b = h("button", { class: "trcard glass card", onclick: () => onRun(d.id) }, h("span", { class: "tre" }, "🌐"), h("div", { class: "grow" }, h("b", {}, "Translate & summarise"), h("span", {}, "German → English · to-dos with due dates")), h("span", { class: "chev" }, "›"));
    pressable(b, { scale: 0.98 }); return b;
  }
  const open = tr.actions.filter((a) => !a.done), next = open.filter((a) => a.due).sort((a, b) => (a.due < b.due ? -1 : 1))[0];
  const b = h("button", { class: "trcard glass card", onclick: () => onOpen(d.id) }, h("span", { class: "tre" }, "🌐"),
    h("div", { class: "grow" }, h("b", {}, d.aiReview ? "English summary · AI review" : "English summary"), h("span", { class: "trs" }, tr.summary),
      h("span", { class: "trmeta" }, open.length ? `${open.length} to-do${open.length > 1 ? "s" : ""}${next ? " · next " + new Date(next.due + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""}` : "Nothing to do")),
    h("span", { class: "chev" }, "›"));
  pressable(b, { scale: 0.98 });
  return b;
}
