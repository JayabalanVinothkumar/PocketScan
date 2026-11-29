// The page tile: a scanned page standing on the shared studio stage (floor light + contact shadow).
// The same visual is used on page cards, in the grid, in sheets and as a flyer during transitions.
// While a page is still being scanned it "develops" with a shimmer; the finished scan dissolves in.
import { h } from "./dom.js";
import * as fx from "../gl/fx.js";

const PALETTE = ["#C9D3FF", "#F6DFC0"];

export function tile({ src = "", docId = "", pageId = "", pending = false, size, emoji } = {}) {
  const img = h("img", { class: "cut", alt: "", draggable: "false", decoding: "async" });
  const el = h("div", { class: "tile", "data-doc": docId, "data-page": pageId }, img);
  if (emoji) el.append(h("span", { class: "emo" }, emoji));
  if (size) Object.assign(el.style, { width: size + "px", height: size + "px" });
  el._tile = { img, src: "" };
  if (src) { img.src = src; img.classList.add("on"); el._tile.src = src; }
  else if (pending) requestAnimationFrame(() => developing(el, true));
  return el;
}

function fxCanvas(el) {
  let c = el.querySelector("canvas.fx");
  if (!c) {
    c = h("canvas", { class: "fx" });
    const r = Math.max(64, Math.round((el.getBoundingClientRect().width || 76) * Math.min(2, devicePixelRatio || 1)));
    c.width = c.height = Math.min(384, r);
    el.append(c);
  }
  return c;
}

/** Shimmer while the page develops. */
export function developing(el, on) {
  if (!el.isConnected) return;
  if (on) fx.shimmer(fxCanvas(el), PALETTE);
  else { const c = el.querySelector("canvas.fx"); if (c) { fx.stop(c); c.remove(); } }
}

/** Swap in a (new) image; animate=true plays the dissolve reveal. */
export async function setTileSrc(el, src, animate = true) {
  const t = el._tile; if (!src || t.src === src) return;
  t.src = src; t.img.src = src;
  if (animate && el.isConnected) {
    await t.img.decode().catch(() => {});
    const c = fxCanvas(el); fx.stop(c);
    t.img.classList.remove("on");
    await fx.reveal(c, t.img, PALETTE, 1.0);
    t.img.classList.add("on");
    requestAnimationFrame(() => c.remove());
  } else { developing(el, false); t.img.classList.add("on"); }
}

/** Clone a tile for the flyer layer (same image, no listeners). */
export function cloneTile(src) {
  const c = tile({ src: src._tile?.src || "" });
  const e = src.querySelector(".emo"); if (e) c.append(e.cloneNode(true));
  return c;
}
