// Small confirmation and text-entry sheets (no browser dialogs).
import { h } from "./dom.js";
import { openSheet } from "./sheet.js";

/** Destructive confirm: resolves true when the red action is chosen. */
export function confirmSheet({ title, text = "", action = "Delete" }) {
  return new Promise((done) => {
    let res = false;
    openSheet((body, s) => {
      body.append(h("h2", {}, title), text ? h("p", { class: "muted", style: { margin: "4px 0 0", fontSize: "14.5px" } }, text) : null,
        h("div", { class: "actions" },
          h("button", { class: "btn", onclick: () => s.close() }, "Cancel"),
          h("button", { class: "btn danger solid", onclick: () => { res = true; s.close(); } }, action)));
    }, { stacked: true, onClose: () => setTimeout(() => done(res), 0) });
  });
}

/** Single-line text entry. Resolves the new value, or null when cancelled. */
export function promptSheet({ title, value = "", placeholder = "", action = "Save" }) {
  return new Promise((done) => {
    let res = null;
    openSheet((body, s) => {
      const inp = h("input", { class: "name-in", type: "text", value, placeholder, enterkeyhint: "done", "aria-label": title });
      const save = () => { const v = inp.value.trim(); if (v) { res = v; s.close(); } };
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      body.append(h("h2", {}, title), inp,
        h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => s.close() }, "Cancel"), h("button", { class: "btn primary", onclick: save }, action)));
      setTimeout(() => { inp.focus(); inp.select(); }, 350);
    }, { stacked: true, onClose: () => setTimeout(() => done(res), 0) });
  });
}
