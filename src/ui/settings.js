// Settings: default enhancement, export defaults, memory-saver mode, storage, last error, about.
import { h, toast } from "./dom.js";
import { openSheet } from "./sheet.js";
import { prefs, VERSION } from "../core/prefs.js";
import { MODES_LIST } from "./labels.js";
import { bytes } from "../core/util.js";
import * as store from "../core/store.js";
import { engine } from "./translate.js";
import { PROVIDERS, chain, setChain, status, settings as aiSettings, setSettings as setAi, setSettings, loadFuelTrack, fromFuelTrack, applyKeysText, exportKeysText } from "../core/ai.js";
import { shareFiles } from "../core/pdf.js";

export function openSettings() {
  openSheet((body) => {
    const seg = (key, opts) => {
      const el = h("div", { class: "seg" }, ...opts.map(([v, t]) => h("button", { class: prefs[key] === v ? "on" : "", onclick: (e) => {
        prefs[key] = v; [...el.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); toast("Saved"); } }, t)));
      return el;
    };
    const modes = h("div", { class: "seg", style: { flexWrap: "wrap" } }, ...MODES_LIST.map(([v, t]) => h("button", { class: prefs.filter === v ? "on" : "", style: { flex: "1 0 30%" }, onclick: (e) => {
      prefs.filter = v; [...modes.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); toast("New scans use " + t.replace(" ✨", "")); } }, t)));
    const sw = h("button", { class: "switch" + (prefs.lowMem ? " on" : ""), role: "switch", "aria-checked": String(prefs.lowMem), "aria-label": "Memory saver", onclick: () => {
      prefs.lowMem = !prefs.lowMem; sw.classList.toggle("on", prefs.lowMem); sw.setAttribute("aria-checked", String(prefs.lowMem));
      toast(prefs.lowMem ? "Memory saver on · 2,600 px scans" : "Full quality · 3,264 px scans"); } });
    const storage = h("div", { class: "v num" }, "…");
    (navigator.storage?.estimate?.() || Promise.resolve(null)).then((e) => { if (e) { const u = bytes(e.usage || 0); storage.textContent = `${u.v} ${u.u}`; } else storage.textContent = "—"; });
    const err = prefs.lastError;
    const errRow = err ? h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "Last problem"), h("div", { class: "d", style: { whiteSpace: "normal" } }, err)),
      h("button", { class: "mini", onclick: (e) => { prefs.lastError = null; e.currentTarget.closest(".group").remove(); toast("Cleared"); } }, "Clear")) : null;
    // AI services — same list, order, keys, models and relay as FuelTrack (tried top to bottom)
    const swb = (on, onToggle) => { const b = h("button", { class: "switch" + (on ? " on" : ""), role: "switch", "aria-checked": String(on) }); b.onclick = (e) => { e.stopPropagation(); b.classList.toggle("on"); b.setAttribute("aria-checked", String(b.classList.contains("on"))); onToggle(b.classList.contains("on")); }; return b; };
    const aiList = h("div", { class: "list" });
    const drawAI = () => {
      const c = chain();
      aiList.replaceChildren(...c.map((x, i) => {
        const p = PROVIDERS[x.id], st = status(x.id);
        return h("div", { class: "row" },
          h("span", { class: "dotst " + (st.ok ? "ok" : st.cool ? "warn" : "") }),
          h("button", { class: "grow", style: { textAlign: "left", minWidth: "0" }, onclick: () => editProvider(x.id, drawAI) }, h("div", { class: "t" }, `${i + 1}. ${p.name}`), h("div", { class: "d" }, `${st.txt} · ${aiSettings()[p.modelField] || p.def}`)),
          h("button", { class: "mini", disabled: i === 0, "aria-label": "Move up", onclick: () => { const cc = chain(); [cc[i - 1], cc[i]] = [cc[i], cc[i - 1]]; setChain(cc); drawAI(); } }, "↑"),
          swb(x.on, (on) => { const cc = chain(); cc[i].on = on; setChain(cc); drawAI(); }));
      }));
    };
    drawAI(); loadFuelTrack().then(drawAI);
    const field = (label, key, type = "text", ph = "") => h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "d" }, label),
      h("input", { type, class: "field", value: aiSettings()[key] || "", placeholder: ph, autocomplete: "off", autocapitalize: "off", spellcheck: "false", onchange: (e) => { setAi({ [key]: e.target.value.trim() }); drawAI(); } })));
    const aiGroup = h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "AI services"), h("span", { class: "muted", style: { fontSize: "12px" } }, "tried top to bottom")), aiList,
      h("div", { class: "muted", style: { fontSize: "12.5px", margin: "8px 2px" } }, "For the AI review. If one is busy or out of free quota, the next one answers; with none available you get the on-device translation. Tap a service to set its key and model."));
    const relayGroup = h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Relay"), h("span", { class: "muted", style: { fontSize: "12px" } }, "for Groq and Mistral")),
      h("div", { class: "list" }, field("Relay URL", "relayUrl", "url", "https://fueltrack-relay….workers.dev"), field("Relay password", "relayKey", "password")));
    const showKeyState = () => drawAI();
    // Keys file — same principle and format as FuelTrack (fueltrack-keys.txt): load, paste, and export to move keys between apps/phones
    const keysBox = h("textarea", { class: "keys", placeholder: "Paste your fueltrack-keys.txt here\n\ngemini_key = AIza…\ngroq_key = gsk_…\nopenrouter_key = sk-or-v1-…\nrelay_url = https://…", autocomplete: "off", spellcheck: "false" });
    const applyKeys = (txt) => { const d = applyKeysText(txt); keysBox.value = ""; showKeyState(); toast(d.length ? "Updated: " + d.join(", ") : "No keys found (placeholders are ignored)"); };
    const keyFile = h("input", { type: "file", accept: ".txt,.json,.env,text/plain,application/json", class: "hidden" });
    keyFile.addEventListener("change", async () => { const f = keyFile.files[0]; keyFile.value = ""; if (f) applyKeys(await f.text()); });
    const exportKeys = async () => { const { text, n } = await exportKeysText(); if (!n) return toast("No keys saved yet");
      shareFiles([new File([text], "fueltrack-keys.txt", { type: "text/plain" })], "fueltrack-keys.txt"); };
    const keysGroup = h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Keys file"), h("span", { class: "muted", style: { fontSize: "12px" } }, "same file as FuelTrack")), keysBox,
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => keyFile.click() }, "Load file"), h("button", { class: "btn primary", onclick: () => applyKeys(keysBox.value) }, "Apply pasted")),
      h("div", { class: "actions" }, h("button", { class: "btn wide", onclick: exportKeys }, "Export keys file")),
      h("div", { class: "muted", style: { fontSize: "12.5px", margin: "8px 2px" } }, "Keep fueltrack-keys.txt in Files / iCloud Drive, never on GitHub. Load it here and in FuelTrack; Export writes every key, model, relay and the order, so one file works in both apps."), keyFile);
const eng = h("div", { class: "seg" }, ...[["ai", "✨ AI review"], ["offline", "🌐 Translation"]].map(([v, t]) => h("button", { class: engine.get() === v ? "on" : "", onclick: (e) => {
      engine.set(v); [...eng.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget));
      toast(v === "ai" ? "AI review first · on-device translation if AI is unavailable" : "On-device translation · German → English, no limits"); } }, t)));
    body.append(h("h2", {}, "Settings"),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "New scans use")), modes),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "PDF page size")), seg("pageSize", [["a4", "A4"], ["letter", "Letter"], ["auto", "Fit image"]])),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Export quality")), seg("quality", [["high", "High"], ["medium", "Medium"], ["small", "Small"]])),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Scan & Translate")), eng,
        h("div", { class: "muted", style: { fontSize: "12.5px", margin: "8px 2px" } }, "Which result opens first. You can always switch between AI review and the on-device translation in the preview. On-device uses Firefox's offline model (German → English, ~40 MB, downloaded once) — no account, no limits.")),
      aiGroup, relayGroup,
      keysGroup,
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Phone")),
        h("div", { class: "list" },
          h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "Memory saver"), h("div", { class: "d" }, "Smaller scans if the app ever restarts while scanning")), sw),
          h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "Storage used"), h("div", { class: "d" }, `${store.docs().length} documents, kept only on this phone`)), storage))),
      errRow ? h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Troubleshooting")), h("div", { class: "list" }, errRow)) : null,
      h("div", { class: "group" }, h("div", { class: "list" },
        h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "PocketScan Studio"), h("div", { class: "d" }, "Works offline · nothing leaves your phone unless you choose AI translation")), h("div", { class: "v num" }, "v" + VERSION)))));
  }, { tall: true });
}

function editProvider(id, redraw) {
  const p = PROVIDERS[id], s = aiSettings();
  openSheet((body, sheet) => {
    const k = h("input", { type: "password", class: "field", value: s[p.keyField] || "", placeholder: fromFuelTrack(p.keyField) ? "using FuelTrack's key" : p.hint, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
    const m = h("input", { type: "text", class: "field", value: s[p.modelField] || p.def, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
    body.append(h("h2", {}, p.name), h("p", { class: "muted" }, p.get + (p.kind === "gemini" ? " · one Gemini key serves Flash and Flash-Lite" : "")),
      h("div", { class: "list" }, h("div", { class: "row col" }, h("div", { class: "d" }, "API key"), k), h("div", { class: "row col" }, h("div", { class: "d" }, `Model (default ${p.def})`), m)),
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => sheet.close() }, "Cancel"),
        h("button", { class: "btn primary", onclick: () => { setSettings({ [p.keyField]: k.value.replace(/\s+/g, ""), [p.modelField]: m.value.trim() === p.def ? "" : m.value.trim() }); sheet.close(); redraw(); toast("Saved on this phone"); } }, "Save")));
  }, { stacked: true });
}
