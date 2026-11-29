// Processing status as small glass pills ("Saving photo ✓", "Finding the page…").
// While busy, an invisible shield stops stray taps; errors open a small sheet instead of a dialog.
import { h } from "./dom.js";
import { prefs } from "../core/prefs.js";
import { openSheet } from "./sheet.js";

let box = null, shield = null, last = null;

export function busy(text) {
  if (!box) { box = h("div", { class: "status", role: "status", "aria-live": "polite" }); shield = h("div", { class: "status-shield" }); document.body.append(shield, box); }
  if (last) last.classList.add("done");
  last = h("div", { class: "chip glass" }, h("span", { class: "dot" }), text);
  box.append(last);
  while (box.children.length > 3) box.firstChild.remove();
}
export function idle(finalText) {
  if (!box) return;
  if (finalText) busy(finalText);
  if (last) last.classList.add("done");
  const b = box, s = shield; box = shield = last = null;
  s.remove();
  setTimeout(() => { [...b.children].forEach((c) => c.classList.add("gone")); setTimeout(() => b.remove(), 380); }, finalText ? 900 : 350);
}
export const nextFrame = () => new Promise((r) => setTimeout(r, 40));

export function showError(title, e) {
  const msg = String((e && (e.message || e.reason)) || e || "Unknown error");
  prefs.lastError = new Date().toISOString() + " " + title + ": " + msg;
  prefs.busy = false;
  idle();
  openSheet((body, s) => {
    body.append(h("h2", {}, title), h("p", { class: "muted", style: { margin: "6px 0 0", fontSize: "15px", lineHeight: "1.45" } }, msg),
      h("div", { class: "actions" }, h("button", { class: "btn primary wide", onclick: () => s.close() }, "OK")));
  });
}
