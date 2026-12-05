// The translated document as a real text PDF (A4, Helvetica, selectable and searchable):
// page 1 = summary, key points and actions with due dates; then the full translation, page by page.
import { parse, plain } from "./md.js";

// Helvetica / Helvetica-Bold advance widths (1/1000 em) for WinAnsi 32–126; others approximated.
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const WB = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const width = (s, size, bold) => { const t = bold ? WB : W; let w = 0; for (const ch of s) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? t[c - 32] : c >= 192 ? 600 : 556; } return (w * size) / 1000; };
const latin = (s) => { let o = ""; for (const ch of s) { const c = ch.codePointAt(0); o += c < 256 ? ch : ({ 8211: "-", 8212: "-", 8216: "'", 8217: "'", 8220: '"', 8221: '"', 8222: '"', 8226: "·", 8364: "EUR", 8230: "...", 8594: "->" })[c] || "?"; } return o; };
const pstr = (t) => "(" + latin(t).replace(/[\\()]/g, (m) => "\\" + m) + ")";
function wrap(text, size, maxW, bold) {
  const words = latin(text).split(/\s+/).filter(Boolean), lines = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (width(t, size, bold) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export function translatedPdf(doc, tr) {
  const PW = 595.28, PH = 841.89, M = 56, CW = PW - 2 * M;
  const pages = []; let ops = [], y = PH - M;
  const newPage = () => { if (ops.length) pages.push(ops); ops = []; y = PH - M; };
  const need = (hgt) => { if (y - hgt < M) newPage(); };
  const text = (s, x, size, bold, color = "0 0 0") => ops.push(`BT ${color} rg /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm ${pstr(s)} Tj ET`);
  const para = (s, { size = 10.5, bold = false, indent = 0, gap = 5, color, lead = 1.38 } = {}) => {
    for (const part of plain(s).split("\n")) for (const ln of wrap(part, size, CW - indent, bold)) { need(size * lead); y -= size * lead; text(ln, M + indent, size, bold, color); }
    y -= gap;
  };
  const rule = () => { need(10); y -= 6; ops.push(`0.85 0.85 0.85 RG 0.6 w ${M} ${y.toFixed(2)} m ${PW - M} ${y.toFixed(2)} l S`); y -= 8; };

  // ---- page 1: summary ----
  para(tr.title || doc.name, { size: 18, bold: true, gap: 2 });
  para([tr.docType, tr.sender, tr.docDate].filter(Boolean).join(" · ") + `  —  ${tr.sourceLanguage || tr.source} → ${tr.target}`, { size: 9.5, color: "0.42 0.42 0.45", gap: 8 });
  rule();
  para("Summary", { size: 12.5, bold: true, gap: 3 }); para(tr.summary, { gap: 10 });
  if (tr.actions.length) {
    para("To do", { size: 12.5, bold: true, gap: 3 });
    for (const a of tr.actions) {
      const due = a.due ? new Date(a.due + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : (a.dueText || "no deadline");
      para(`[ ]  ${a.task}`, { bold: true, gap: 0 });
      para(`Due: ${due}${a.dueText && a.due ? ` (${a.dueText})` : ""}${a.amount ? "  ·  " + a.amount : ""}${a.reference ? "  ·  Ref. " + a.reference : ""}`, { size: 9.5, indent: 18, color: "0.35 0.35 0.38", gap: 6 });
    }
    y -= 4;
  }
  if (tr.keyPoints.length) { para("Key points", { size: 12.5, bold: true, gap: 3 }); for (const k of tr.keyPoints) para("·  " + k, { indent: 6, gap: 2 }); }
  y -= 6; para(`Translated by ${tr.model} on ${new Date(tr.created).toLocaleDateString("en-GB")} · PocketScan. Check important details against the original.`, { size: 8, color: "0.5 0.5 0.5" });

  // ---- translation ----
  tr.pages.forEach((md, i) => {
    newPage();
    para(`Translation — page ${i + 1} of ${tr.pages.length}`, { size: 8.5, color: "0.5 0.5 0.5", gap: 8 });
    for (const b of parse(md)) {
      if (b.t === "h") para(b.text, { size: b.level <= 1 ? 15 : b.level === 2 ? 13 : 11.5, bold: true, gap: 4 });
      else if (b.t === "p") para(b.text, { gap: 6 });
      else if (b.t === "li") para(`${b.ordered ? b.mark : "·"}  ${b.text}`, { indent: 10, gap: 2 });
      else if (b.t === "hr") rule();
      else if (b.t === "table") {
        const cols = Math.max(...b.rows.map((r) => r.length)), cw = CW / cols, size = 9;
        b.rows.forEach((r, ri) => {
          const cells = r.map((c) => wrap(plain(c), size, cw - 6, ri === 0)), hgt = Math.max(...cells.map((c) => c.length)) * size * 1.3 + 6;
          need(hgt); const top = y;
          if (ri === 0) ops.push(`0.94 0.94 0.95 rg ${M} ${(top - hgt).toFixed(2)} ${CW} ${hgt.toFixed(2)} re f`);
          cells.forEach((lines, ci) => { lines.forEach((ln, li) => { y = top - 3 - (li + 1) * size * 1.3; text(ln, M + ci * cw + 3, size, ri === 0); }); });
          y = top - hgt; ops.push(`0.82 0.82 0.84 RG 0.4 w ${M} ${y.toFixed(2)} m ${PW - M} ${y.toFixed(2)} l S`);
        });
        y -= 8;
      }
    }
  });
  newPage();

  // ---- assemble ----
  const enc = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  const chunks = [], offs = []; let len = 0;
  const push = (s) => { const b = typeof s === "string" ? enc(s) : s; chunks.push(b); len += b.length; };
  const n = pages.length, F1 = 3 + 2 * n, F2 = F1 + 1, total = F2;
  push("%PDF-1.4\n%âãÏÓ\n");
  const obj = (num, body) => { offs[num] = len; push(num + " 0 obj\n" + body + "\nendobj\n"); };
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => 3 + 2 * i + " 0 R").join(" ")}] /Count ${n} >>`);
  pages.forEach((p, i) => {
    const po = 3 + 2 * i, co = po + 1, cs = p.join("\n");
    obj(po, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${F1} 0 R /F2 ${F2} 0 R >> >> /Contents ${co} 0 R >>`);
    obj(co, `<< /Length ${enc(cs).length} >>\nstream\n${cs}\nendstream`);
  });
  obj(F1, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  obj(F2, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const xo = len;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let k = 1; k <= total; k++) x += String(offs[k]).padStart(10, "0") + " 00000 n \n";
  push(x + `trailer\n<< /Size ${total + 1} /Root 1 0 R /Info << /Title ${pstr(tr.title || doc.name)} /Producer (PocketScan) >> >>\nstartxref\n${xo}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

/** Calendar file with one all-day event per action that has a due date. */
export function actionsIcs(doc, tr) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const esc = (s) => String(s).replace(/[\\;,]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  const ev = tr.actions.filter((a) => a.due).map((a, i) => {
    const d = a.due.replace(/-/g, ""), next = new Date(a.due + "T12:00"); next.setDate(next.getDate() + 1);
    return ["BEGIN:VEVENT", `UID:${doc.id}-${i}@pocketscan`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
      `SUMMARY:${esc(a.task)}`, `DESCRIPTION:${esc([tr.title, a.amount && "Amount: " + a.amount, a.reference && "Ref: " + a.reference, a.dueText && "Deadline: " + a.dueText].filter(Boolean).join("\n"))}`,
      "BEGIN:VALARM", "TRIGGER:-P2D", "ACTION:DISPLAY", `DESCRIPTION:${esc(a.task)}`, "END:VALARM", "END:VEVENT"].join("\r\n");
  });
  return new Blob([["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PocketScan//EN", ...ev, "END:VCALENDAR"].join("\r\n")], { type: "text/calendar" });
}

/** Summary + actions as plain text (to copy or share). */
export function summaryText(tr) {
  const fmt = (a) => (a.due ? new Date(a.due + "T12:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : a.dueText || "no deadline");
  return [tr.title, "", tr.summary, "", tr.actions.length ? "To do:" : "", ...tr.actions.map((a) => `• ${a.task} — due ${fmt(a)}${a.amount ? " · " + a.amount : ""}${a.reference ? " · Ref. " + a.reference : ""}`),
    tr.keyPoints.length ? "\nKey points:" : "", ...tr.keyPoints.map((k) => "• " + k)].filter((l, i, arr) => l !== "" || arr[i - 1] !== "").join("\n").trim();
}
