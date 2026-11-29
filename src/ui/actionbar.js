// Pinned glass action bar: ＋ (every action), the big Scan button, and import from Photos.
// Kept above the keyboard with visualViewport.
import { h, icon } from "./dom.js";
import { pressable } from "../core/spring.js";

export function createActionBar(root, { onPlus, onScan, onPhotos }) {
  const plus = h("button", { class: "cbtn", "aria-label": "All actions", onclick: () => onPlus() }, icon("plus"));
  const scan = h("button", { class: "scan", "aria-label": "Scan a new document", onclick: () => onScan() }, icon("camera"), "Scan");
  const photos = h("button", { class: "cbtn", "aria-label": "Import from Photos", onclick: () => onPhotos() }, icon("photo"));
  const bar = h("div", { class: "actionbar glass" }, plus, scan, photos);
  const wrap = h("div", { class: "actionbar-wrap" }, bar);
  root.append(wrap);
  pressable(plus, { scale: 0.86 }); pressable(photos, { scale: 0.86 }); pressable(scan, { scale: 0.96 });
  if (window.visualViewport) {
    const vv = visualViewport;
    const place = () => { const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop); wrap.style.transform = `translateY(${-kb}px)`; };
    vv.addEventListener("resize", place); vv.addEventListener("scroll", place);
  }
  return { el: wrap, scanBtn: scan };
}
