// On-device "Scan & Translate": OCR (German) → offline German→English translation → rule-based reading of
// the letter: document type, sender, date, amounts, reference numbers, payment status and deadlines
// ("bis zum 09.12.2026", "innerhalb von 14 Tagen", "Termin am …") turned into English to-dos with real dates.
// No AI service and no usage limits. Produces the same shape as the optional AI path (doc.translation).
import * as store from "./store.js";
import { ocrDoc } from "./ocr.js";
import { translateDeEn } from "./mt.js";

// ---------- German → English glossary for official-letter terms the general model gets wrong ----------
const FIX = [
  [/\bbusiness signs?\b/gi, "reference number"], [/\bbusiness number\b/gi, "reference number"], [/\bfile sign\b/gi, "file number"],
  [/\bcash register (sign|number)\b/gi, "payment reference"], [/\bcitizens'? office\b/gi, "Citizens' Office (Bürgeramt)"],
  [/\bdistrict office\b/gi, "District Office (Bezirksamt)"], [/\btax office\b/gi, "Tax Office (Finanzamt)"],
  [/\bamount from (€ ?[\d.,]+|[\d.,]+ ?€) to (\d{1,2}\.\d{1,2}\.\d{2,4})/gi, "amount of $1 by $2"], [/\badvertising costs\b/gi, "work-related expenses (Werbungskosten)"],
  [/\b(casse|cash) number\b/gi, "payment reference (Kassenzeichen)"], [/\bcontradiction\b/gi, "objection (Widerspruch)"], [/\bnotice of assessment\b/gi, "tax assessment notice"],
];
const fixEn = (s) => FIX.reduce((t, [a, b]) => t.replace(a, b), s);

const MONTHS = { januar: 1, jan: 1, februar: 2, feb: 2, "märz": 3, maerz: 3, mär: 3, april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12 };
const NUM = { ein: 1, eine: 1, eines: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, vierzehn: 14, einundzwanzig: 21, dreißig: 30, dreissig: 30 };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function mkDate(d, m, y) { y = +y; if (y < 100) y += 2000; const dt = new Date(y, m - 1, +d, 12); return dt.getMonth() === m - 1 && y > 1990 && y < 2100 ? dt : null; }
const DATE_RE = /\b(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{2,4})\b|\b(\d{1,2})\.\s?(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|mär|apr|jun|jul|aug|sep|sept|okt|nov|dez)\.?\s+(\d{4})\b/gi;
function datesIn(s) {
  const out = []; let m; DATE_RE.lastIndex = 0;
  while ((m = DATE_RE.exec(s))) { const d = m[1] ? mkDate(m[1], +m[2], m[3]) : mkDate(m[4], MONTHS[m[5].toLowerCase()], m[6]); if (d) out.push({ date: d, index: m.index, text: m[0] }); }
  return out;
}
const AMOUNT_RE = /(?:€|EUR)\s?(\d{1,3}(?:\.\d{3})*,\d{2})|(\d{1,3}(?:\.\d{3})*,\d{2})\s?(?:€|EUR|Euro)/gi;
const amountsIn = (s) => { const o = []; let m; AMOUNT_RE.lastIndex = 0; while ((m = AMOUNT_RE.exec(s))) { const v = m[1] || m[2]; o.push({ text: v + " €", value: +v.replace(/\./g, "").replace(",", "."), index: m.index }); } return o; };
const fmtDate = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const TYPES = [
  [/steuerbescheid|einkommensteuerbescheid/i, "Tax assessment"], [/mahnung|zahlungserinnerung|letzte erinnerung/i, "Payment reminder"],
  [/rechnung(?!snummer)|rechnungsbetrag/i, "Invoice"], [/kündigung/i, "Termination notice"], [/bescheid/i, "Official notice"],
  [/lohnabrechnung|gehaltsabrechnung|entgeltabrechnung/i, "Payslip"], [/kontoauszug/i, "Bank statement"],
  [/quittung|beleg|kassenbon|zahlungsbeleg/i, "Receipt"], [/einladung|terminbestätigung|ihr termin/i, "Appointment letter"],
  [/vertrag/i, "Contract"], [/anhörung/i, "Hearing letter"], [/versicherung/i, "Insurance letter"], [/mietvertrag|nebenkostenabrechnung|betriebskosten/i, "Rent / utilities statement"],
];
const ORG_RE = /\b(gmbh|ag|e\.\s?v\.|amt|bezirksamt|finanzamt|jobcenter|bürgeramt|krankenkasse|aok|tk|barmer|bank|sparkasse|versicherung|stadt|landesamt|bundesamt|ausländerbehörde|landesamt für einwanderung|rundfunk|beitragsservice|deutsche post|telekom|vodafone|o2|stadtwerke|vattenfall|gasag|bvg|schule|kita|universität|praxis|klinik)\b/i;
const REF_RE = /\b(Aktenzeichen|Az\.|Geschäftszeichen|GeschZ\.?|Kassenzeichen|Kundennummer|Kundennr\.?|Kunden-Nr\.?|Rechnungsnummer|Rechnungsnr\.?|Rechnungs-Nr\.?|Vertragsnummer|Vertragsnr\.?|Steuernummer|Steuer-Nr\.?|Beleg\s*Nr\.?|Mitgliedsnummer|Versichertennummer|Beitragsnummer|Vorgangsnummer)\s*[:.]?\s*(?:\([^)]*\)\s*)?([A-Z0-9][A-Z0-9ÄÖÜ ./\-]{2,40})/i;
const REF_EN = { aktenzeichen: "File no.", "az.": "File no.", "geschäftszeichen": "Reference", geschz: "Reference", "geschz.": "Reference", kassenzeichen: "Payment reference", kundennummer: "Customer no.", rechnungsnummer: "Invoice no.", vertragsnummer: "Contract no.", steuernummer: "Tax no.", "beleg nr": "Receipt no.", mitgliedsnummer: "Member no.", versichertennummer: "Insurance no.", beitragsnummer: "Contribution no.", vorgangsnummer: "Case no." };

const ACTIONS = [
  { re: /(?<!\p{L})(überweisen|zu überweisen|zahlen sie|bezahlen|begleichen|zu zahlen|zahlbar|fällig|einzahlen|nachzahlung|zahlungsfrist|zahlungsziel)/iu, task: (c) => `Pay ${c.amount || "the amount due"}`, pay: true },
  { re: /(?<!\p{L})(einreichen|einzureichen|vorlegen|vorzulegen|nachreichen|nachzureichen|zusenden|zuzusenden|übersenden|schicken sie|unterlagen|nachweise?|fehlenden belege|belege? (bitte|vorlegen)|ausgefüllt zurück)/iu, task: () => "Send the requested documents" },
  { re: /(?<!\p{L})(widerspruch|einspruch|rechtsbehelf)/iu, task: () => "Objection deadline (only if you disagree)", priority: "normal" },
  { re: /(?<!\p{L})(termin|vorsprechen|erscheinen|persönlich vorbei)/iu, task: () => "Attend the appointment" },
  { re: /(?<!\p{L})(unterschreiben|unterschrift|unterzeichnen)/iu, task: () => "Sign and return the form" },
  { re: /(?<!\p{L})(anmelden|ummelden|abmelden)/iu, task: () => "Register / deregister as requested" },
  { re: /(?<!\p{L})(kündigen|kündigungsfrist)/iu, task: () => "Cancellation deadline" },
  { re: /(?<!\p{L})(mitteilen|rückmeldung|antworten|melden sie sich|setzen sie sich .* in verbindung)/iu, task: () => "Reply to the sender" },
];
const PAID_RE = /\b(kartenzahlung|bar bezahlt|barzahlung|ec-karte|girocard|bereits bezahlt|zahlung erhalten|beglichen|lastschrift(einzug)? erfolgt|wird abgebucht|per lastschrift)\b/i;

/** Split OCR text into translation units, keeping short lines (addresses, table rows) as lines. */
function units(text) {
  const out = [];
  for (const para of text.split(/\n\s*\n/)) {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    let buf = [];
    const flush = () => { if (buf.length) { out.push({ text: buf.join(" "), kind: "p" }); buf = []; } };
    for (const l of lines) {
      const tableish = /\s{3,}|\|/.test(l) || (l.match(/\d/g) || []).length > l.length * 0.35;
      if (l.length < 38 || tableish) { flush(); out.push({ text: l, kind: "line" }); }
      else { buf.push(l); if (/[.!?:]$/.test(l)) flush(); }
    }
    flush(); out.push({ kind: "break" });
  }
  return out;
}
const sentences = (t) => t.replace(/\n+/g, " ").split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ0-9])/).map((s) => s.trim()).filter((s) => s.length > 3);

function analyse(de, docDateHint) {
  const all = de.join("\n\n"), first = de[0] || "";
  // document date: "Datum: …", "Berlin, den …", else the first date in the top third of page 1
  let docDate = null;
  const dm = all.match(/(?:datum|den|vom)\s*:?\s*(\d{1,2}\.\s?\d{1,2}\.\s?\d{2,4})/i);
  if (dm) docDate = datesIn(dm[1])[0]?.date || null;
  if (!docDate) docDate = datesIn(first.slice(0, Math.max(400, first.length / 3)))[0]?.date || docDateHint || null;
  const type = (TYPES.find(([re]) => re.test(all)) || [null, "Letter"])[1];
  const firstLines = first.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 8);
  const sender = (firstLines.find((l) => ORG_RE.test(l) && l.length < 80) || firstLines[0] || "").split(/\s+[·•|–-]\s+/)[0].trim();
  // amounts: prefer a labelled total
  const amounts = amountsIn(all);
  let total = null;
  const tm = all.match(/(gesamtsumme|gesamtbetrag|endbetrag|rechnungsbetrag|zu zahlender betrag|zahlbetrag|summe|betrag|offener betrag|forderung)[^\n€\d]{0,30}((?:€|EUR)?\s?\d{1,3}(?:\.\d{3})*,\d{2}\s?(?:€|EUR)?)/i);
  if (tm) total = amountsIn(tm[2].includes("€") || /eur/i.test(tm[2]) ? tm[2] : tm[2] + " €")[0] || null;
  if (!total && amounts.length) total = amounts.reduce((a, b) => (b.value > a.value ? b : a));
  const paid = PAID_RE.test(all) ? (all.match(PAID_RE)[0]) : null;
  const refs = []; const seen = new Set();
  for (const line of all.split("\n")) { const m = line.match(REF_RE); if (m) { const k = m[1].toLowerCase().replace(/\s+/g, " ").replace(/\.$/, ""); const label = REF_EN[k] || REF_EN[k.replace(/[.\-]/g, "")] || "Reference"; const v = m[2].trim().replace(/\s{2,}.*/, ""); if (!seen.has(label + v)) { seen.add(label + v); refs.push({ label, value: v }); } } }
  const iban = (all.match(/\bDE\d{2}(?:\s?\d{4}){4}\s?\d{2}\b/) || [])[0] || "";
  return { docDate, type, sender, total, paid, refs, iban, amounts };
}

function findActions(deSentences, enOf, info) {
  const out = [];
  for (const s of deSentences) {
    const kind = ACTIONS.find((a) => a.re.test(s)); if (!kind) continue;
    let due = null, dueText = "";
    const ds = datesIn(s), rel = s.match(/innerhalb\s+(?:von\s+)?(\d+|[a-zäöüß]+)\s+(tag|tagen|woche|wochen|monat|monaten)/i);
    const bis = s.match(/(bis\s+(zum|spätestens)?|spätestens(\s+(am|bis))?|fällig\s+(am)?|frist\s+(bis|zum)?)/i);
    if (ds.length) { due = ds[ds.length - 1].date; dueText = bis ? "by " + ds[ds.length - 1].text : ds[ds.length - 1].text; }
    else if (rel) {
      const n = /^\d+$/.test(rel[1]) ? +rel[1] : NUM[rel[1].toLowerCase()] || 0, unit = rel[2].toLowerCase();
      if (n && info.docDate) { due = new Date(info.docDate); if (unit.startsWith("tag")) due.setDate(due.getDate() + n); else if (unit.startsWith("woche")) due.setDate(due.getDate() + 7 * n); else due.setMonth(due.getMonth() + n); }
      dueText = `within ${n || rel[1]} ${(unit.startsWith("tag") ? "day" : unit.startsWith("woche") ? "week" : "month") + (n === 1 ? "" : "s")}${info.docDate ? " of " + fmtDate(info.docDate) : ""}`;
    }
    if (kind.pay && info.paid) continue;                           // receipts paid by card need no action
    if (!due && !kind.pay && !/termin/i.test(s)) continue;          // keep undated items only for payments/appointments
    const amt = amountsIn(s)[0]?.text || (kind.pay && info.total ? info.total.text : "");
    const task = kind.task({ amount: amt });
    if (out.some((a) => a.task === task && (a.due || "") === (due ? iso(due) : ""))) continue;
    out.push({ task, due: due ? iso(due) : "", dueText, amount: amt, reference: info.refs[0]?.value || "", priority: kind.priority || (due && due - Date.now() < 7 * 864e5 ? "high" : "normal"), detail: enOf(s), done: false });
  }
  // an unpaid invoice/reminder with no explicit payment sentence still gets a "Pay" task
  if (!info.paid && /invoice|reminder/i.test(info.type) && info.total && !out.some((a) => a.task.startsWith("Pay")))
    out.unshift({ task: `Pay ${info.total.text}`, due: "", dueText: "check the payment terms", amount: info.total.text, reference: info.refs[0]?.value || "", priority: "high", detail: "", done: false });
  return out.sort((a, b) => (a.due || "9") < (b.due || "9") ? -1 : 1);
}

/** Full offline run. onStep(text) reports progress. */
export async function translateOffline(d, { onStep } = {}) {
  onStep?.("Reading the German text");
  await ocrDoc(d, "deu", (i, n, pct) => onStep?.(pct >= 0 ? `Reading page ${i + 1} of ${n} · ${pct}%` : `Reading page ${i + 1} of ${n}`));
  const list = d.pages.filter((p) => !p.pending), de = list.map((p) => p.ocr?.text || "");
  if (!de.join("").trim()) throw new Error("No text was found on these pages");
  // translate every unit of every page in one batch
  const pageUnits = de.map(units), flat = pageUnits.flat().filter((u) => u.kind !== "break");
  const deSent = sentences(de.join("\n\n"));
  onStep?.("Translating German → English (on this phone)");
  const en = await translateDeEn([...flat.map((u) => u.text), ...deSent], (k, n) => onStep?.(`Translating · ${Math.round((k / n) * 100)}%`));
  const enUnits = en.slice(0, flat.length).map(fixEn), enSent = en.slice(flat.length).map(fixEn);
  let k = 0;
  const pages = pageUnits.map((us) => {
    const md = []; let lines = [];
    const flushLines = () => { if (lines.length) { md.push(lines.join("  \n")); lines = []; } };
    for (const u of us) {
      if (u.kind === "break") { flushLines(); continue; }
      const t = enUnits[k++];
      if (u.kind === "line") lines.push(t); else { flushLines(); md.push(t); }
    }
    flushLines();
    return md.join("\n\n");
  });
  const enOf = (s) => { const i = deSent.indexOf(s); return i >= 0 ? enSent[i] : ""; };
  const info = analyse(de, null);
  const actions = findActions(deSent, enOf, info);
  // summary: template facts + the most informative translated sentences
  const facts = [];
  facts.push(`${info.type} from ${info.sender || "the sender"}${info.docDate ? `, dated ${fmtDate(info.docDate)}` : ""}.`);
  if (info.total) facts.push(info.paid ? `Total ${info.total.text} — already paid (${/karte|card|girocard|ec/i.test(info.paid) ? "by card" : info.paid}).` : `Amount: ${info.total.text}.`);
  facts.push(actions.length ? `You have ${actions.length} thing${actions.length > 1 ? "s" : ""} to do${actions[0].due ? `, the first by ${fmtDate(new Date(actions[0].due + "T12:00"))}` : ""}.` : "No action is needed from you.");
  const score = (s, i) => (/(bitte|müssen|muss|frist|bis zum|spätestens|innerhalb|betrag|zahlen|termin|bescheid|antrag|genehmigt|abgelehnt|erstattet)/i.test(s) ? 3 : 0) + (amountsIn(s).length ? 2 : 0) + (datesIn(s).length ? 1 : 0) - (s.length > 260 ? 2 : 0) - (/sprechzeiten|fahrverbindung|bankverbindung|internet:|e-mail|telefon|telefax/i.test(s) ? 5 : 0) + (i < 25 ? 0.5 : 0);
  // only real prose makes it into the summary — OCR'd table rows, totals lines and footers stay out
  const prose = (s) => { const t = s.trim(), words = t.split(/\s+/).filter((w) => /[a-zäöüß]{2,}/i.test(w)); const letters = (t.match(/[a-zäöüß]/gi) || []).length;
    return t.length >= 30 && t.length <= 260 && words.length >= 6 && letters / t.length > 0.68 && !/[|_]{1}|\s-\s.*\s-\s/.test(t) && (t.match(/\d+/g) || []).length <= 4 && /[.!?:)]$/.test(t); };
  const best = info.paid && !actions.length ? [] : deSent.map((s, i) => ({ s, i, sc: score(s, i) })).filter((x) => x.sc >= 3 && prose(x.s) && prose(enSent[x.i] || "")).sort((a, b) => b.sc - a.sc).slice(0, 2).sort((a, b) => a.i - b.i).map((x) => enSent[x.i]).filter(Boolean);
  const keyPoints = [];
  if (info.total) keyPoints.push(`Amount: ${info.total.text}${info.paid ? " (paid)" : ""}`);
  info.refs.slice(0, 3).forEach((r) => keyPoints.push(`${r.label}: ${r.value}`));
  if (info.iban && !info.paid) keyPoints.push(`Pay to IBAN ${info.iban}`);
  if (info.docDate) keyPoints.push(`Document date: ${fmtDate(info.docDate)}`);
  const result = {
    source: "German", target: "English", sourceLanguage: "German", model: "On-device (Firefox Translations)", created: Date.now(), engine: "offline",
    title: `${info.type}${info.sender ? " – " + fixEn(info.sender) : ""}`.slice(0, 90), docType: info.type, sender: info.sender, docDate: info.docDate ? iso(info.docDate) : "",
    summary: [...facts, ...best].join(" "), keyPoints, actions, pages,
  };
  const fresh = store.doc(d.id) || d;
  fresh.translation = result; fresh.wantTranslate = false;
  await store.saveDoc(fresh);
  return result;
}
