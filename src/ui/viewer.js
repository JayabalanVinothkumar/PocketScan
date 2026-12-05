// Read-only document viewer, like a PDF viewer: pages stacked, pinch or double-tap to zoom, pan by scrolling.
// Editing is an extra action (the Edit button), so opening a scan no longer drops you into the editor.
import { h, icon } from "./dom.js";
import * as store from "../core/store.js";
import { pressable } from "../core/spring.js";

const MIN = 1, MAX = 6;

export function openViewer(docId, startPageId, { onEdit, onShare, onTranslate } = {}) {
  const d = store.doc(docId); if (!d) return;
  const pages = d.pages.filter((p) => !p.pending);
  if (!pages.length) return;
  const urls = [];
  let scale = 1, cur = Math.max(0, pages.findIndex((p) => p.id === startPageId));

  const counter = h("span", { class: "vcount num" });
  const closeBtn = h("button", { class: "glass glass-btn", "aria-label": "Close", onclick: () => close() }, icon("back"));
  const editBtn = h("button", { class: "glass glass-btn vedit", onclick: () => { const id = pages[cur].id; close(); setTimeout(() => onEdit?.(docId, id), 180); } }, icon("edit"), "Edit");
  const shareBtn = h("button", { class: "glass glass-btn", "aria-label": "Share", onclick: () => onShare?.(docId) }, icon("share"));
  const trBtn = onTranslate ? h("button", { class: "glass glass-btn", "aria-label": "Translate", onclick: () => { close(); setTimeout(() => onTranslate(docId), 180); } }, h("span", { style: { fontSize: "18px" } }, "🌐")) : null;
  [closeBtn, editBtn, shareBtn, trBtn].forEach((b) => b && pressable(b, { scale: 0.9 }));
  const zoomTag = h("div", { class: "vzoom num" });

  const inner = h("div", { class: "vinner" });
  const imgs = pages.map((p, i) => {
    const img = h("img", { class: "vpage", alt: `Page ${i + 1}`, draggable: "false", src: p.thumb || "" });
    if (p.ow && p.oh) img.style.aspectRatio = `${p.ow} / ${p.oh}`;
    inner.append(img); return img;
  });
  const scroller = h("div", { class: "vscroll" }, inner);
  const root = h("div", { class: "viewer", role: "dialog", "aria-label": d.name },
    scroller,
    h("div", { class: "vbar" }, closeBtn, h("div", { class: "vtitle" }, h("b", {}, d.name), counter), trBtn, shareBtn, editBtn),
    zoomTag);
  document.body.append(root);
  requestAnimationFrame(() => root.classList.add("in"));

  // full-resolution pages, loaded one after another
  (async () => {
    for (let i = 0; i < pages.length; i++) {
      const b = await store.getBlob("out_" + pages[i].id); if (!root.isConnected) return;
      if (b) { const u = URL.createObjectURL(b); urls.push(u); imgs[i].src = u; }
    }
  })();

  // ---------- zoom ----------
  function setScale(s, fx, fy) {
    s = Math.min(MAX, Math.max(MIN, s));
    const cx = (scroller.scrollLeft + fx) / scale, cy = (scroller.scrollTop + fy) / scale;
    scale = s;
    inner.style.width = `${s * 100}%`;
    scroller.scrollLeft = cx * s - fx; scroller.scrollTop = cy * s - fy;
    root.classList.toggle("zoomed", s > 1.01);
    zoomTag.textContent = `${Math.round(s * 100)} %`;
    zoomTag.classList.add("show"); clearTimeout(zoomTag.t); zoomTag.t = setTimeout(() => zoomTag.classList.remove("show"), 700);
  }
  function animateTo(target, fx, fy) {
    const from = scale, t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 220), e = 1 - Math.pow(1 - k, 3); setScale(from + (target - from) * e, fx, fy); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  const rel = (x, y) => { const r = scroller.getBoundingClientRect(); return [x - r.left, y - r.top]; };

  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  scroller.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2) { pinch = { d: dist(e.touches), s: scale, m: mid(e.touches) }; e.preventDefault(); }
  }, { passive: false });
  scroller.addEventListener("touchmove", (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const m = mid(e.touches), [fx, fy] = rel(...m);
    // follow the fingers: pan by the midpoint's movement, zoom around it
    scroller.scrollLeft -= m[0] - pinch.m[0]; scroller.scrollTop -= m[1] - pinch.m[1]; pinch.m = m;
    setScale(pinch.s * (dist(e.touches) / pinch.d), fx, fy);
  }, { passive: false });
  scroller.addEventListener("touchend", (e) => { if (e.touches.length < 2) pinch = null; });
  // stop Safari's own page zoom
  const noGesture = (e) => e.preventDefault();
  ["gesturestart", "gesturechange"].forEach((t) => root.addEventListener(t, noGesture));
  // double-tap: zoom in to 2.5× at the tap, or back to fit
  let lastTap = 0;
  scroller.addEventListener("click", (e) => {
    const now = Date.now();
    if (now - lastTap < 320) { const [fx, fy] = rel(e.clientX, e.clientY); animateTo(scale > 1.2 ? 1 : 2.5, fx, fy); lastTap = 0; }
    else lastTap = now;
  });
  scroller.addEventListener("dblclick", (e) => e.preventDefault());
  // trackpad / ctrl+wheel zoom on desktop
  scroller.addEventListener("wheel", (e) => { if (!e.ctrlKey) return; e.preventDefault(); const [fx, fy] = rel(e.clientX, e.clientY); setScale(scale * Math.exp(-e.deltaY / 200), fx, fy); }, { passive: false });

  // ---------- page counter ----------
  function updateCounter() {
    const mid = scroller.scrollTop + scroller.clientHeight / 2;
    let k = 0; for (let i = 0; i < imgs.length; i++) if (imgs[i].offsetTop <= mid) k = i;
    cur = k; counter.textContent = pages.length > 1 ? `Page ${k + 1} of ${pages.length}` : "1 page";
  }
  scroller.addEventListener("scroll", updateCounter, { passive: true });
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);

  requestAnimationFrame(() => {
    const el = imgs[cur]; if (el && cur > 0) scroller.scrollTop = el.offsetTop - 8;
    updateCounter();
  });

  function close() {
    document.removeEventListener("keydown", onKey);
    root.classList.remove("in"); root.classList.add("out");
    setTimeout(() => { root.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); }, 260);
  }
  return { close };
}
