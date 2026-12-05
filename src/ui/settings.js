// Settings: default enhancement, export defaults, memory-saver mode, storage, last error, about.
import { h, toast } from "./dom.js";
import { openSheet } from "./sheet.js";
import { prefs, VERSION } from "../core/prefs.js";
import { MODES_LIST } from "./labels.js";
import { bytes } from "../core/util.js";
import * as store from "../core/store.js";
import { engine } from "./translate.js";
import { keys, fuelTrackKeys, applyKeysText } from "../core/ai.js";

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
    // Translation: on-device by default (no account, no limits); AI only if chosen and a key exists.
    const keyIn = h("input", { type: "password", class: "field", placeholder: keys.gemini ? "Gemini key saved ✓" : "Gemini API key (optional)", autocomplete: "off", "aria-label": "Gemini API key" });
    keyIn.addEventListener("change", () => { keys.gemini = keyIn.value; keyIn.value = ""; keyIn.placeholder = keys.gemini ? "Gemini key saved ✓" : "Gemini API key (optional)"; toast(keys.gemini ? "Key saved on this phone" : "Key removed"); });
    const keyFile = h("input", { type: "file", accept: ".txt,.json,.env,text/plain,application/json", class: "hidden" });
    keyFile.addEventListener("change", async () => { const f = keyFile.files[0]; keyFile.value = ""; if (!f) return; const n = applyKeysText(await f.text()); toast(n ? `${n} key${n > 1 ? "s" : ""} imported` : "No keys found in that file"); if (n) keyIn.placeholder = "Gemini key saved ✓"; });
    const ftNote = h("div", { class: "d wrap" }, "Used for the AI review. If the free AI tier runs out, the app shows the on-device translation instead.");
    fuelTrackKeys().then((k) => { if (k?.gemini || k?.claude) ftNote.textContent = "FuelTrack's key on this phone will be used if you don't add one here. " + ftNote.textContent; });
    const aiBox = h("div", { class: "list" + (engine.get() === "ai" ? "" : " hidden") },
      h("div", { class: "row col" }, keyIn, ftNote, h("button", { class: "mini", onclick: () => keyFile.click() }, "Import keys file"), keyFile));
    const eng = h("div", { class: "seg" }, ...[["ai", "✨ AI review"], ["offline", "🌐 Translation"]].map(([v, t]) => h("button", { class: engine.get() === v ? "on" : "", onclick: (e) => {
      engine.set(v); [...eng.children].forEach((b) => b.classList.toggle("on", b === e.currentTarget)); aiBox.classList.toggle("hidden", v !== "ai");
      toast(v === "ai" ? "AI review first · on-device translation if AI is unavailable" : "On-device translation · German → English, no limits"); } }, t)));
    body.append(h("h2", {}, "Settings"),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "New scans use")), modes),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "PDF page size")), seg("pageSize", [["a4", "A4"], ["letter", "Letter"], ["auto", "Fit image"]])),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Export quality")), seg("quality", [["high", "High"], ["medium", "Medium"], ["small", "Small"]])),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Scan & Translate")), eng,
        h("div", { class: "muted", style: { fontSize: "12.5px", margin: "8px 2px" } }, "Which result opens first. You can always switch between AI review and the on-device translation in the preview. On-device uses Firefox's offline model (German → English, ~40 MB, downloaded once) — no account, no limits."), aiBox),
      h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Phone")),
        h("div", { class: "list" },
          h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "Memory saver"), h("div", { class: "d" }, "Smaller scans if the app ever restarts while scanning")), sw),
          h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "Storage used"), h("div", { class: "d" }, `${store.docs().length} documents, kept only on this phone`)), storage))),
      errRow ? h("div", { class: "group" }, h("div", { class: "gh" }, h("span", { class: "label" }, "Troubleshooting")), h("div", { class: "list" }, errRow)) : null,
      h("div", { class: "group" }, h("div", { class: "list" },
        h("div", { class: "row" }, h("div", { class: "grow" }, h("div", { class: "t" }, "PocketScan Studio"), h("div", { class: "d" }, "Works offline · nothing leaves your phone unless you choose AI translation")), h("div", { class: "v num" }, "v" + VERSION)))));
  }, { tall: true });
}
