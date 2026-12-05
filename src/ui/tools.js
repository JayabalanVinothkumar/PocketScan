// Tools: the shared tool list (used by the home grid, the Tools tab and the ＋ menu) and the Tools tab page.
import { h, icon } from "./dom.js";
import { pressable } from "../core/spring.js";

/** Home shows the first eight, CamScanner-style; the Tools tab shows them all, grouped. */
export const TOOLS = [
  { id: "scan", e: "📷", t: "Smart Scan", hint: "Camera · auto edges", group: "Scan" },
  { id: "pdf", e: "📕", t: "PDF Tools", hint: "Merge · split · compress", group: "PDF" },
  { id: "images", e: "🖼️", t: "Import Images", hint: "From Photos", group: "Import" },
  { id: "files", e: "📂", t: "Import Files", hint: "PDFs or images", group: "Import" },
  { id: "idcard", e: "🪪", t: "ID Cards", hint: "Front + back, real size", group: "Scan" },
  { id: "text", e: "🔤", t: "Extract Text", hint: "Copy text (OCR)", group: "Convert" },
  { id: "idphoto", e: "🧑", t: "ID Photo Maker", hint: "35×45 mm & more", group: "Scan" },
  { id: "all", e: "🧰", t: "All", hint: "Every tool", group: null },
  { id: "translate", e: "🌐", t: "Scan & Translate", hint: "German → English · to-dos", group: "Convert" },
  { id: "word", e: "📝", t: "To Word", hint: "Editable .docx", group: "Convert" },
  { id: "topdf", e: "📄", t: "To PDF", hint: "Searchable PDF", group: "Convert" },
  { id: "tojpg", e: "🌄", t: "To Images", hint: "JPG per page", group: "Convert" },
  { id: "merge", e: "🧩", t: "Merge", hint: "Join documents", group: "PDF" },
  { id: "split", e: "✂️", t: "Split", hint: "One doc per page", group: "PDF" },
  { id: "compress", e: "🗜️", t: "Compress", hint: "Small PDF", group: "PDF" },
  { id: "camera", e: "📱", t: "iPhone Camera", hint: "Full-res photo", group: "Scan" },
  { id: "stats", e: "📊", t: "Stats", hint: "Pages per week", group: "More" },
  { id: "settings", e: "⚙️", t: "Settings", hint: "Defaults & memory", group: "More" },
];

export function toolButton(tool, onTool, cls = "ttool") {
  const b = h("button", { class: cls, "data-tool": tool.id, onclick: () => onTool(tool.id) },
    h("span", { class: "tic" }, tool.e), h("span", { class: "tl" }, tool.t));
  pressable(b, { scale: 0.92 });
  return b;
}

export function createToolsPage(root, { onTool }) {
  const groups = ["Scan", "Import", "Convert", "PDF", "More"];
  const scroller = h("div", { class: "tabscroll scroll" },
    h("div", { class: "tabhead" }, h("h1", {}, "Tools"), h("p", {}, "Everything PocketScan can do — all offline.")),
    ...groups.map((g) => h("section", { class: "tsec" }, h("div", { class: "label" }, g),
      h("div", { class: "agrid" }, ...TOOLS.filter((t) => t.group === g).map((t) => {
        const b = h("button", { class: "atile", "data-tool": t.id, onclick: () => onTool(t.id) }, h("span", { class: "ae" }, t.e), h("b", {}, t.t), h("span", {}, t.hint));
        pressable(b, { scale: 0.95 }); return b;
      })))));
  const el = h("div", { class: "tabpage" }, scroller);
  root.append(el);
  return { el };
}
