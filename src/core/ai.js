// AI review for "Scan & Translate": the scanned pages go to an AI service and come back as a structured English
// translation, a plain-English summary and the to-dos with due dates.
// Services, keys, models, relay and order work exactly like FuelTrack (same field names, same fueltrack-keys.txt):
// Gemini Flash-Lite, Groq, Mistral, Gemini Flash, OpenRouter, Claude — tried top to bottom; if one is busy or out of
// free quota the next one answers. Keys stay on this phone (localStorage); nothing is ever committed to the repo.
import * as store from "./store.js";
import { loadCanvas, toBlob, free } from "./imaging.js";

const LS_AI = "ps_ai", LS_SRC = "ps_tr_src", LS_TGT = "ps_tr_tgt";
const lsGet = (k, d = "") => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { } };

export const LANGS = ["English", "German", "Tamil", "French", "Spanish", "Italian", "Turkish", "Arabic", "Ukrainian", "Polish"];
export const trPrefs = {
  get source() { return lsGet(LS_SRC, "German"); }, set source(v) { lsSet(LS_SRC, v); },
  get target() { return lsGet(LS_TGT, "English"); }, set target(v) { lsSet(LS_TGT, v); },
};

// ---------- settings (FuelTrack field names) ----------
export const PROVIDERS = {
  geminiLite: { name: "Gemini Flash-Lite", kind: "gemini", keyField: "geminiKey", modelField: "geminiLiteModel", def: "gemini-flash-lite-latest", hint: "AIza…", get: "aistudio.google.com → Get API key (free)" },
  groq:       { name: "Groq", kind: "openai", keyField: "groqKey", modelField: "groqModel", def: "qwen/qwen3.6-27b", relay: "groq", maxImgs: 3, hint: "gsk_…", get: "console.groq.com → API Keys (free) · needs relay" },
  mistral:    { name: "Mistral", kind: "openai", keyField: "mistralKey", modelField: "mistralModel", def: "mistral-small-latest", relay: "mistral", strImg: true, hint: "", get: "console.mistral.ai → API keys (free) · needs relay" },
  gemini:     { name: "Gemini Flash", kind: "gemini", keyField: "geminiKey", modelField: "geminiModel", def: "gemini-flash-latest", hint: "AIza…", get: "same key as Flash-Lite" },
  openrouter: { name: "OpenRouter", kind: "openai", keyField: "openrouterKey", modelField: "openrouterModel", def: "openrouter/free", base: "https://openrouter.ai/api/v1", hint: "sk-or-v1-…", get: "openrouter.ai → Keys" },
  claude:     { name: "Claude", kind: "claude", keyField: "apiKey", modelField: "model", def: "claude-sonnet-5-5", hint: "sk-ant-…", get: "platform.claude.com → API keys (paid)" },
};
export const DEFAULT_CHAIN = ["geminiLite", "groq", "mistral", "gemini", "openrouter", "claude"];
// FuelTrack's keys-file names → settings fields
const FIELDS = {
  name: "name", gemini_key: "geminiKey", gemini_model: "geminiModel", gemini_lite_model: "geminiLiteModel", gemini_image_model: "geminiImageModel",
  claude_key: "apiKey", anthropic_key: "apiKey", claude_model: "model", openrouter_key: "openrouterKey", openrouter_model: "openrouterModel",
  groq_key: "groqKey", groq_model: "groqModel", mistral_key: "mistralKey", mistral_model: "mistralModel",
  openai_key: "openaiKey", openai_image_model: "openaiImageModel", cloudflare_image_model: "cfImageModel",
  relay_url: "relayUrl", relay_key: "relayKey", relay_password: "relayKey",
};
const ORDER = { groq: "groq", mistral: "mistral", gemini_lite: "geminiLite", geminilite: "geminiLite", gemini: "gemini", gemini_flash: "gemini", openrouter: "openrouter", claude: "claude", anthropic: "claude" };

function load() {
  let s = {};
  try { s = JSON.parse(lsGet(LS_AI, "") || "{}") || {}; } catch { }
  // one-time move from 3.1/3.2 storage
  const og = lsGet("ps_gemini_key"), oc = lsGet("ps_claude_key"), ox = lsGet("ps_keys_extra");
  if (og || oc || ox) {
    if (og && !s.geminiKey) s.geminiKey = og; if (oc && !s.apiKey) s.apiKey = oc;
    try { const x = JSON.parse(ox || "{}"); for (const [k, v] of Object.entries(x)) { const f = FIELDS[k]; if (f && !s[f]) s[f] = v; } } catch { }
    ["ps_gemini_key", "ps_claude_key", "ps_keys_extra"].forEach((k) => lsSet(k, ""));
    lsSet(LS_AI, JSON.stringify(s));
  }
  return s;
}
let S = load();
export const settings = () => S;
export function setSettings(patch) { S = { ...S, ...patch }; for (const k in S) if (S[k] === "" || S[k] == null) delete S[k]; lsSet(LS_AI, JSON.stringify(S)); }

// FuelTrack's own settings on this website, used to fill gaps (read-only). On iPhone each home-screen app has its own
// storage, so this usually only helps in Safari — the keys file is the reliable bridge between the two apps.
let FT = null;
export async function loadFuelTrack() {
  try {
    if (!indexedDB.databases) return (FT = null);
    const list = await indexedDB.databases(); if (!list.some((d) => d.name === "fueltrack-studio")) return (FT = null);
    const db = await new Promise((res, rej) => { const r = indexedDB.open("fueltrack-studio"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onupgradeneeded = () => { r.transaction.abort(); }; });
    if (!db.objectStoreNames.contains("kv")) { db.close(); return (FT = null); }
    FT = await new Promise((res) => { const q = db.transaction("kv").objectStore("kv").get("settings"); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
    db.close(); return FT;
  } catch { return (FT = null); }
}
const val = (f) => S[f] || (FT && typeof FT[f] === "string" ? FT[f] : "") || "";
export const fromFuelTrack = (f) => !S[f] && !!(FT && FT[f]);
const keyOf = (id) => val(PROVIDERS[id].keyField).replace(/\s+/g, "");
const modelOf = (id) => val(PROVIDERS[id].modelField) || PROVIDERS[id].def;
const relay = () => val("relayUrl").trim().replace(/\/+$/, "");
const relayHdr = () => (val("relayKey") ? { "x-relay-key": val("relayKey") } : {});

export function chain() {
  const src = Array.isArray(S.chain) && S.chain.length ? S.chain : (FT && Array.isArray(FT.chain) && FT.chain.length ? FT.chain : null);
  const c = src ? src.filter((x) => PROVIDERS[x.id]).map((x) => ({ id: x.id, on: x.on !== false })) : DEFAULT_CHAIN.map((id) => ({ id, on: true }));
  for (const id of DEFAULT_CHAIN) if (!c.some((x) => x.id === id)) c.push({ id, on: true });
  return c;
}
export const setChain = (c) => setSettings({ chain: c });

const COOL = {};
export function status(id) {
  const p = PROVIDERS[id];
  if (!keyOf(id)) return { ok: false, txt: "no key" };
  if (p.relay && !relay()) return { ok: false, txt: "needs relay" };
  const c = COOL[id]; if (c && c.until > Date.now()) return { ok: false, cool: true, txt: c.why };
  return { ok: true, txt: fromFuelTrack(p.keyField) ? "ready · FuelTrack key" : "ready" };
}
export const anyReady = () => chain().some((c) => c.on && status(c.id).ok);
function cool(id, e) {
  const st = e.status;
  const [sec, why] = st === 429 ? [90, "busy (limit)"] : st === 401 || st === 403 ? [600, "key rejected"] : st === 404 ? [600, "model not found"] : [30, "unavailable"];
  COOL[id] = { until: Date.now() + sec * 1000, why };
}

// ---------- keys file (fueltrack-keys.txt) ----------
const real = (v) => v != null && String(v).trim() && !/^paste|^your|placeholder|^x+$|^</i.test(String(v).trim());
/** Same parser and rules as FuelTrack's keys.js. Returns the names that were taken. */
export function applyKeysText(txt) {
  const pairs = {};
  try { const j = JSON.parse(txt); const flat = (o, pre = "") => Object.entries(o).forEach(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? flat(v, pre + k + "_") : (pairs[(pre + k).toLowerCase()] = String(v)))); flat(j); }
  catch { for (let l of String(txt).split(/\r?\n/)) { l = l.trim(); if (!l || l.startsWith("#")) continue; const m = l.match(/^([A-Za-z_]+)\s*[=:]\s*(.*)$/); if (m) pairs[m[1].toLowerCase()] = m[2].trim().replace(/^["']|["']$/g, ""); } }
  const patch = {}, done = [];
  for (const [k, f] of Object.entries(FIELDS)) {
    let v = pairs[k]; if (!real(v)) continue; v = v.trim();
    if (/Key$/.test(f)) v = v.replace(/\s+/g, "");
    patch[f] = v; done.push(k);
  }
  if (pairs.order) {
    const ids = [...new Set(pairs.order.split(/[,>\s]+/).map((x) => ORDER[x.toLowerCase().replace(/-/g, "_")]).filter(Boolean))];
    if (ids.length) { patch.chain = [...ids.map((id) => ({ id, on: true })), ...DEFAULT_CHAIN.filter((id) => !ids.includes(id)).map((id) => ({ id, on: false }))]; done.push("order"); }
  }
  if (Object.keys(patch).length) setSettings(patch);
  return done;
}
/** Export everything as fueltrack-keys.txt — loads straight into FuelTrack or PocketScan. */
export async function exportKeysText() {
  await loadFuelTrack();
  const out = {}, seen = new Set();
  for (const [k, f] of Object.entries(FIELDS)) { if (seen.has(f)) continue; seen.add(f); const v = val(f); if (real(v)) out[k] = v; }
  const c = chain().filter((x) => x.on).map((x) => ({ geminiLite: "gemini_lite", groq: "groq", mistral: "mistral", gemini: "gemini", openrouter: "openrouter", claude: "claude" })[x.id]);
  const n = Object.keys(out).filter((k) => /_key$/.test(k)).length;
  const lines = ["# fueltrack-keys.txt — works in FuelTrack and PocketScan (Settings → Keys file → Load file).", "# Keep it in Files / iCloud Drive, never on GitHub.", `# Exported ${new Date().toISOString().slice(0, 10)}`, ""];
  if (out.name) lines.push(`name = ${out.name}`, "");
  const groups = [["# Gemini (free)", ["gemini_key", "gemini_model", "gemini_lite_model", "gemini_image_model"]], ["# Groq / Mistral (free, need the relay)", ["groq_key", "groq_model", "mistral_key", "mistral_model"]],
    ["# OpenRouter", ["openrouter_key", "openrouter_model"]], ["# Claude (paid)", ["claude_key", "claude_model"]], ["# Dish photos (FuelTrack)", ["openai_key", "openai_image_model", "cloudflare_image_model"]], ["# Relay", ["relay_url", "relay_key"]]];
  for (const [title, ks] of groups) { const have = ks.filter((k) => k in out); if (have.length) lines.push(title, ...have.map((k) => `${k} = ${out[k]}`), ""); }
  lines.push("# AI order, first tried first", `order = ${c.join(" > ")}`, "");
  return { text: lines.join("\n"), n };
}
/** Back-compat helpers. */
export const keys = { get gemini() { return keyOf("gemini"); }, set gemini(v) { setSettings({ geminiKey: (v || "").trim() }); }, get claude() { return keyOf("claude"); }, set claude(v) { setSettings({ apiKey: (v || "").trim() }); } };
export async function fuelTrackKeys() { const f = await loadFuelTrack(); return f && (f.geminiKey || f.apiKey || f.groqKey || f.mistralKey || f.openrouterKey) ? f : null; }
export async function resolveKeys() { await loadFuelTrack(); return { any: chain().some((c) => c.on && status(c.id).ok) }; }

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

// ---------- one call per service kind ----------
function httpErr(status, msg) { const e = new Error(msg); e.status = status; return e; }
async function errText(res) { const t = await res.text().catch(() => ""); try { const j = JSON.parse(t); return (j.error?.message || j.message || t).slice(0, 200); } catch { return t.slice(0, 200); } }

async function callGemini(id, text, imgs, signal) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelOf(id))}:generateContent`, {
    method: "POST", signal, headers: { "content-type": "application/json", "x-goog-api-key": keyOf(id) },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text }, ...imgs.map((data) => ({ inline_data: { mime_type: "image/jpeg", data } }))] }],
      generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
  });
  if (!res.ok) throw httpErr(res.status, await errText(res));
  const j = await res.json();
  const out = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  if (!out) throw httpErr(0, "no text" + (j.candidates?.[0]?.finishReason ? ` (${j.candidates[0].finishReason})` : ""));
  return out;
}
async function callOpenAI(id, text, imgs, signal) {
  const p = PROVIDERS[id];
  const url = p.relay ? `${relay()}/v1/${p.relay}/chat/completions` : `${p.base}/chat/completions`;
  const content = [{ type: "text", text: text + "\n\nReply with ONLY the JSON object (no code fences) matching this JSON schema:\n" + JSON.stringify(SCHEMA) },
    ...imgs.map((b) => { const u = "data:image/jpeg;base64," + b; return { type: "image_url", image_url: p.strImg ? u : { url: u } }; })];
  const body = { model: modelOf(id), temperature: 0.2, max_tokens: 8000, messages: [{ role: "user", content }], response_format: { type: "json_object" }, ...(id === "groq" ? { reasoning_format: "hidden" } : {}) };
  const headers = { "content-type": "application/json", authorization: "Bearer " + keyOf(id), ...(p.relay ? relayHdr() : {}), ...(id === "openrouter" ? { "HTTP-Referer": location.origin, "X-Title": "PocketScan" } : {}) };
  let res = await fetch(url, { method: "POST", signal, headers, body: JSON.stringify(body) });
  if (res.status === 400) { delete body.response_format; delete body.reasoning_format; res = await fetch(url, { method: "POST", signal, headers, body: JSON.stringify(body) }); }   // some models don't take JSON mode
  if (!res.ok) throw httpErr(res.status, await errText(res));
  const j = await res.json();
  const out = j.choices?.[0]?.message?.content;
  if (!out) throw httpErr(0, "no text");
  return Array.isArray(out) ? out.map((x) => x.text || "").join("") : out;
}
async function callClaude(id, text, imgs, signal) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal,
    headers: { "content-type": "application/json", "x-api-key": keyOf(id), "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
    body: JSON.stringify({ model: modelOf(id), max_tokens: 16000, messages: [{ role: "user", content: [
      ...imgs.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } })),
      { type: "text", text: text + "\n\nReply with ONLY the JSON object, no code fences. JSON schema:\n" + JSON.stringify(SCHEMA) }] }] }),
  });
  if (!res.ok) throw httpErr(res.status, await errText(res));
  const j = await res.json();
  return (j.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
}
const CALL = { gemini: callGemini, openai: callOpenAI, claude: callClaude };
function friendly(name, e) {
  if (e.status === 429) return `${name}: free limit used up for now`;
  if (e.status === 401 || e.status === 403) return `${name}: key rejected`;
  if (e.status === 404) return `${name}: model not found`;
  return `${name}: ${e.message || "failed"}`;
}

function parseJson(s) {
  s = String(s).replace(/<think>[\s\S]*?<\/think>/g, "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return JSON.parse(a >= 0 ? s.slice(a, b + 1) : s);
}

/** Translate + summarise a document. Stores the result on the document (doc.translation) and returns it. */
/** Translate + summarise a document with the first AI service that answers. Stores the result on the document and returns it. */
export async function translateDoc(d, { source = trPrefs.source, target = trPrefs.target, onStep, signal, field = "translation" } = {}) {
  await loadFuelTrack();
  const ready = chain().filter((c) => c.on && status(c.id).ok);
  if (!ready.length) { const e = new Error(chain().some((c) => c.on && keyOf(c.id)) ? "Every AI service is busy or out of free quota right now" : "No AI key yet"); e.code = anyKey() ? "busy" : "nokey"; throw e; }
  const imgs = await pageImages(d, onStep);
  if (!imgs.length) throw new Error("Finish at least one page first");
  const today = new Date().toISOString().slice(0, 10), text = prompt(source, target, imgs.length, today);
  let r = null, used = "", fails = [];
  for (const { id } of ready) {
    const name = PROVIDERS[id].name;
    if (PROVIDERS[id].maxImgs && imgs.length > PROVIDERS[id].maxImgs) { fails.push(`${name}: takes at most ${PROVIDERS[id].maxImgs} pages`); continue; }
    onStep?.(`AI review with ${name}`);
    try { const raw = await CALL[PROVIDERS[id].kind](id, text, imgs, signal); r = parseJson(raw); if (!r || !Array.isArray(r.pages) && !r.summary) throw httpErr(0, "unreadable answer"); used = `${name} (${modelOf(id)})`; break; }
    catch (e) { if (e.name === "AbortError") throw e; cool(id, e); fails.push(friendly(name, e)); r = null; }
  }
  if (!r) throw new Error(fails.join(" · ") || "AI review failed");
  const result = {
    source, target, model: used, engine: "ai", created: Date.now(),
    title: r.title || d.name, docType: r.docType || "", sender: r.sender || "", docDate: /^\d{4}-\d{2}-\d{2}$/.test(r.docDate || "") ? r.docDate : "", sourceLanguage: r.sourceLanguage || source,
    summary: r.summary || "", keyPoints: Array.isArray(r.keyPoints) ? r.keyPoints.map(String) : [],
    actions: (Array.isArray(r.actions) ? r.actions : []).map((a) => ({ task: a.task || "", due: /^\d{4}-\d{2}-\d{2}$/.test(a.due || "") ? a.due : "", dueText: a.dueText || "", amount: a.amount || "", reference: a.reference || "", priority: a.priority || "normal", done: false })),
    pages: (Array.isArray(r.pages) ? r.pages : []).map((p) => (typeof p === "string" ? p : p.markdown || "")),
  };
  const fresh = store.doc(d.id) || d;
  fresh[field] = result; fresh.wantTranslate = false;
  await store.saveDoc(fresh);
  return result;
}
const anyKey = () => DEFAULT_CHAIN.some((id) => keyOf(id));
