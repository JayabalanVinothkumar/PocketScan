// "Scan & Translate": the scanned pages go to Google Gemini (your own key) and come back as a structured
// translation (German → English by default), a plain-English summary and the key actions with due dates.
// Keys: PocketScan's own setting, else the Gemini/Claude key already saved in FuelTrack (same website origin,
// read-only), else a FuelTrack-style keys file. Keys stay on the phone; nothing is ever committed to the repo.
import * as store from "./store.js";
import { loadCanvas, toBlob, free } from "./imaging.js";

const LS = { gemini: "ps_gemini_key", claude: "ps_claude_key", src: "ps_tr_src", tgt: "ps_tr_tgt" };
const get = (k, d = "") => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const set = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { } };

export const LANGS = ["English", "German", "Tamil", "French", "Spanish", "Italian", "Turkish", "Arabic", "Ukrainian", "Polish"];
export const trPrefs = {
  get source() { return get(LS.src, "German"); }, set source(v) { set(LS.src, v); },
  get target() { return get(LS.tgt, "English"); }, set target(v) { set(LS.tgt, v); },
};
export const keys = {
  get gemini() { return get(LS.gemini); }, set gemini(v) { set(LS.gemini, (v || "").trim()); },
  get claude() { return get(LS.claude); }, set claude(v) { set(LS.claude, (v || "").trim()); },
};

// Same keys file as FuelTrack (fueltrack-keys.txt): "key = value" lines (# comments) or JSON. Placeholders are ignored.
// One file works in both apps: PocketScan uses gemini_key / claude_key and keeps the other lines when it exports.
const FT_FIELDS = {
  name: "name", gemini_key: "geminiKey", gemini_model: "geminiModel", gemini_lite_model: "geminiLiteModel", gemini_image_model: "geminiImageModel",
  claude_key: "apiKey", claude_model: "model", openrouter_key: "openrouterKey", openrouter_model: "openrouterModel",
  groq_key: "groqKey", groq_model: "groqModel", mistral_key: "mistralKey", mistral_model: "mistralModel",
  openai_key: "openaiKey", openai_image_model: "openaiImageModel", cloudflare_image_model: "cfImageModel", relay_url: "relayUrl", relay_key: "relayKey",
};
const LS_EXTRA = "ps_keys_extra";   // other FuelTrack lines from an imported file, kept so an export gives the whole file back

async function fuelTrackSettings() {
  try {
    if (!indexedDB.databases) return null;
    const list = await indexedDB.databases(); if (!list.some((d) => d.name === "fueltrack-studio")) return null;
    const db = await new Promise((res, rej) => { const r = indexedDB.open("fueltrack-studio"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onupgradeneeded = () => { r.transaction.abort(); }; });
    if (!db.objectStoreNames.contains("kv")) { db.close(); return null; }
    const s = await new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get("settings"); q.onsuccess = () => res(q.result || {}); q.onerror = () => res({}); });
    db.close(); return s;
  } catch { return null; }
}
/** Keys saved in FuelTrack on this same website (read-only). Note: on iPhone each home-screen app has its own storage,
 *  so this only finds them when both run in the same container (e.g. Safari) — the keys file is the reliable bridge. */
export async function fuelTrackKeys() {
  const s = await fuelTrackSettings(); if (!s) return null;
  const out = { gemini: s.geminiKey || "", claude: s.apiKey || "", geminiModel: s.geminiModel, claudeModel: s.model };
  return out.gemini || out.claude ? out : null;
}
function parsePairs(txt) {
  const pairs = {};
  try { const j = JSON.parse(txt); const flat = (o, p = "") => Object.entries(o).forEach(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? flat(v, p + k + "_") : (pairs[(p + k).toLowerCase()] = String(v)))); flat(j); }
  catch { for (let l of String(txt).split(/\r?\n/)) { l = l.trim(); if (!l || l.startsWith("#")) continue; const m = l.match(/^([A-Za-z_]+)\s*[=:]\s*(.*)$/); if (m) pairs[m[1].toLowerCase()] = m[2].trim().replace(/^["']|["']$/g, ""); } }
  return pairs;
}
const real = (v) => v != null && String(v).trim() && !/^paste|^your|placeholder|^x+$|^</i.test(String(v).trim());
/** Import a FuelTrack-style keys file. Returns the names that were taken (like FuelTrack's "Updated: …" toast). */
export function applyKeysText(txt) {
  const pairs = parsePairs(txt), done = [];
  const g = pairs.gemini_key, c = pairs.claude_key || pairs.anthropic_key;
  if (real(g)) { keys.gemini = g.replace(/\s+/g, ""); done.push("gemini_key"); }
  if (real(c)) { keys.claude = c.replace(/\s+/g, ""); done.push("claude_key"); }
  const extra = {};
  for (const [k, v] of Object.entries(pairs)) if (k !== "gemini_key" && k !== "claude_key" && k !== "anthropic_key" && real(v)) extra[k] = v.trim();
  if (Object.keys(extra).length) { try { localStorage.setItem(LS_EXTRA, JSON.stringify({ ...JSON.parse(localStorage.getItem(LS_EXTRA) || "{}"), ...extra })); } catch { } }
  return done;
}
/** Export the keys as fueltrack-keys.txt — loads straight into FuelTrack or PocketScan on another phone or after a reset. */
export async function exportKeysText() {
  const out = {};
  try { Object.assign(out, JSON.parse(localStorage.getItem(LS_EXTRA) || "{}")); } catch { }
  const ft = await fuelTrackSettings();
  if (ft) for (const [k, f] of Object.entries(FT_FIELDS)) if (real(ft[f]) && typeof ft[f] !== "object") out[k] = String(ft[f]);
  if (keys.gemini) out.gemini_key = keys.gemini;
  if (keys.claude) out.claude_key = keys.claude;
  const n = Object.keys(out).filter((k) => /_key$/.test(k)).length;
  const order = ["name", "gemini_key", "gemini_model", "gemini_lite_model", "claude_key", "claude_model"];
  const ks = [...order.filter((k) => k in out), ...Object.keys(out).filter((k) => !order.includes(k)).sort()];
  const text = ["# fueltrack-keys.txt — works in FuelTrack and PocketScan (Settings → Keys file → Load file).",
    "# Keep it in Files / iCloud Drive, never on GitHub.", `# Exported ${new Date().toISOString().slice(0, 10)}`, "",
    ...ks.map((k) => `${k} = ${out[k]}`), ""].join("\n");
  return { text, n };
}
export async function resolveKeys() {
  let g = keys.gemini, c = keys.claude, from = "PocketScan";
  if (!g && !c) { const ft = await fuelTrackKeys(); if (ft) { g = ft.gemini; c = ft.claude; from = "FuelTrack"; } }
  return { gemini: g, claude: c, from, any: !!(g || c) };
}

// ---------- the request ----------
const SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING", description: "Short descriptive title in the target language, e.g. 'Fee receipt – Bürgeramt Steglitz'" },
    docType: { type: "STRING", description: "Kind of document in the target language: letter, invoice, receipt, contract, reminder, notice …" },
    sender: { type: "STRING" },
    docDate: { type: "STRING", description: "Date of the document as YYYY-MM-DD, or empty" },
    sourceLanguage: { type: "STRING" },
    summary: { type: "STRING", description: "3–6 plain sentences: what this is, what it means for the reader, any money involved" },
    keyPoints: { type: "ARRAY", items: { type: "STRING" } },
    actions: { type: "ARRAY", description: "Things the reader must do. Empty if nothing is required.", items: { type: "OBJECT", properties: {
      task: { type: "STRING", description: "Imperative, specific, in the target language" },
      due: { type: "STRING", description: "Deadline as YYYY-MM-DD if one is stated or can be computed from the document (e.g. 'within 14 days of the letter date'), else empty" },
      dueText: { type: "STRING", description: "The deadline as written, translated, e.g. 'within 2 weeks'" },
      amount: { type: "STRING", description: "Money involved, e.g. '39.50 €', else empty" },
      reference: { type: "STRING", description: "Reference/file number to quote, else empty" },
      priority: { type: "STRING", enum: ["high", "normal", "low"] } }, required: ["task", "due", "priority"] } },
    pages: { type: "ARRAY", description: "Full translation, one entry per page, in Markdown", items: { type: "OBJECT", properties: { markdown: { type: "STRING" } }, required: ["markdown"] } },
  },
  required: ["title", "docType", "summary", "keyPoints", "actions", "pages"],
};
const prompt = (src, tgt, n, today) => `You are a careful document translator and assistant for someone living in Germany.
The ${n} attached image(s) are the pages of ONE scanned document, in order. The document is usually in ${src}; if it is in another language, translate from that.
Today's date is ${today}.

Return JSON matching the schema:
1. pages: a complete, faithful ${tgt} translation of every page, one entry per page. Keep the structure in Markdown: headings (#, ##), paragraphs, bullet lists, and tables as GitHub Markdown tables. Keep names, addresses, amounts, IBANs, dates and reference numbers exactly as written. Do not summarise inside the translation. Skip pure scanning noise.
2. summary: plain ${tgt}, 3–6 sentences — what the document is, who sent it, what it means for the reader, and any amounts.
3. keyPoints: up to 6 short facts worth remembering (amounts, reference numbers, appointments).
4. actions: everything the reader must do, each with a due date. Compute dates from relative deadlines using the document date (e.g. "innerhalb von 14 Tagen" from a letter dated 2026-11-25 → 2026-12-09). If nothing needs doing, return an empty list.
Write all fields except names/addresses/numbers in ${tgt}.`;

async function pageImages(d, onStep) {
  const out = [], list = d.pages.filter((p) => !p.pending);
  for (let i = 0; i < list.length; i++) {
    onStep?.(`Preparing page ${i + 1} of ${list.length}`);
    const c = await loadCanvas(await store.getBlob("out_" + list[i].id), 1800);
    const b = await toBlob(c, "image/jpeg", 0.82); free(c);
    out.push(await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(b); }));
  }
  return out;
}

async function callGemini(key, model, text, imgs, signal) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", signal, headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text }, ...imgs.map((data) => ({ inline_data: { mime_type: "image/jpeg", data } }))] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
  });
  if (!res.ok) { const t = await res.text().catch(() => ""); const e = new Error(geminiError(res.status, t)); e.status = res.status; throw e; }
  const j = await res.json();
  const out = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  if (!out) throw new Error("Gemini returned no text" + (j.candidates?.[0]?.finishReason ? ` (${j.candidates[0].finishReason})` : ""));
  return out;
}
function geminiError(status, t) {
  let msg = ""; try { msg = JSON.parse(t).error?.message || ""; } catch { }
  if (status === 400 && /API key/i.test(msg)) return "The Gemini key isn't valid — check it in Settings → Scan & Translate.";
  if (status === 403) return "This Gemini key isn't allowed to use the model (" + (msg || "403") + ").";
  if (status === 429) return "Gemini's free limit is used up for now — try again later, or add a Claude key as backup.";
  return `Gemini error ${status}${msg ? ": " + msg : ""}`;
}
async function callClaude(key, model, text, imgs, signal) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal,
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
    body: JSON.stringify({ model, max_tokens: 16000, messages: [{ role: "user", content: [
      ...imgs.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
      { type: "text", text: text + "\n\nReply with ONLY the JSON object, no code fences. JSON schema:\n" + JSON.stringify(SCHEMA) }] }] }),
  });
  if (!res.ok) { const t = await res.text().catch(() => ""); let m = ""; try { m = JSON.parse(t).error?.message || ""; } catch { } throw new Error(`Claude error ${res.status}${m ? ": " + m : ""}`); }
  const j = await res.json();
  return (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
}
function parseJson(s) {
  s = String(s).trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return JSON.parse(a >= 0 ? s.slice(a, b + 1) : s);
}

/** Translate + summarise a document. Stores the result on the document (doc.translation) and returns it. */
export async function translateDoc(d, { source = trPrefs.source, target = trPrefs.target, onStep, signal, field = "translation" } = {}) {
  const k = await resolveKeys();
  if (!k.any) { const e = new Error("No AI key yet"); e.code = "nokey"; throw e; }
  const imgs = await pageImages(d, onStep);
  if (!imgs.length) throw new Error("Finish at least one page first");
  const today = new Date().toISOString().slice(0, 10), text = prompt(source, target, imgs.length, today);
  const tries = [];
  if (k.gemini) tries.push(["Gemini Flash", () => callGemini(k.gemini, "gemini-flash-latest", text, imgs, signal)], ["Gemini Flash-Lite", () => callGemini(k.gemini, "gemini-flash-lite-latest", text, imgs, signal)]);
  if (k.claude) tries.push(["Claude", () => callClaude(k.claude, "claude-sonnet-5-5", text, imgs, signal)]);
  let raw = null, used = "", lastErr = null;
  for (const [name, fn] of tries) {
    onStep?.(`Translating with ${name}`);
    try { raw = await fn(); used = name; break; }
    catch (e) { lastErr = e; if (e.name === "AbortError") throw e; if (e.status === 400 || e.status === 403) break; }
  }
  if (!raw) throw lastErr || new Error("Translation failed");
  const r = parseJson(raw);
  const result = {
    source, target, model: used, engine: "ai", created: Date.now(), keyFrom: k.from,
    title: r.title || d.name, docType: r.docType || "", sender: r.sender || "", docDate: r.docDate || "", sourceLanguage: r.sourceLanguage || source,
    summary: r.summary || "", keyPoints: Array.isArray(r.keyPoints) ? r.keyPoints : [],
    actions: (Array.isArray(r.actions) ? r.actions : []).map((a) => ({ task: a.task || "", due: /^\d{4}-\d{2}-\d{2}$/.test(a.due || "") ? a.due : "", dueText: a.dueText || "", amount: a.amount || "", reference: a.reference || "", priority: a.priority || "normal", done: false })),
    pages: (Array.isArray(r.pages) ? r.pages : []).map((p) => (typeof p === "string" ? p : p.markdown || "")),
  };
  const fresh = store.doc(d.id) || d;
  fresh[field] = result; fresh.wantTranslate = false;
  await store.saveDoc(fresh);
  return result;
}
