// The page editor: one full-height sheet with two modes.
//   Crop    — drag corners or edge midpoints (with a magnifier), auto-detect, whole image.
//   Enhance — live preview, mode chips with thumbnails, brightness/contrast/sharpness, rotate, apply to all pages.
// The page image flies from its card into the editor (shared element).
import { h, icon, toast } from "./dom.js";
import { openSheet } from "./sheet.js";
import { spring, SPRINGS, pressable } from "../core/spring.js";
import { MODES_LIST } from "./labels.js";
import { warp, straighten, applyFilter, imageDataToCanvas, rotateCanvas, scaleCanvas, ctx2, free, clamp, isDefaultQuad } from "../core/imaging.js";
import { detectPage } from "../core/pagefind.js";
import { prefs, PREVOUT } from "../core/prefs.js";
import { finishPage } from "../core/pipeline.js";
import * as store from "../core/store.js";
import { busy, idle, nextFrame, showError } from "./status.js";
import { confirmSheet } from "./confirm.js";

export function openEditor({ docId, page: original, prev, isNew = false, mode = "enhance", heroFrom = null, onSaved, onDiscard }) {
  const page = JSON.parse(JSON.stringify(original));
  let onResize = () => {};
  let warped = null, applyAll = false, quad = page.quad.map((p) => p.slice()), current = mode, saving = false;

  openSheet((body, sheet) => {
    const cancel = h("button", { class: "btn", onclick: () => doCancel() }, "Cancel");
    const done = h("button", { class: "btn primary", onclick: () => doDone() }, "Done");
    const seg = h("div", { class: "seg" }, h("button", { "data-m": "crop", onclick: () => setMode("crop") }, "Crop"), h("button", { "data-m": "enhance", onclick: () => setMode("enhance") }, "Enhance"));
    const stage = h("div", { class: "stage nodrag" });
    const cropCv = h("canvas", { class: "crop" }), loupe = h("canvas", { class: "loupe", width: 232, height: 232 });
    const prevCv = h("canvas", { class: "prev" });
    const chips = h("div", { class: "chips-row" });
    const adj = h("div", { class: "adjust hidden" });
    const tools = h("div", { class: "etools" });
    body.append(h("div", { class: "ebar" }, cancel, seg, done), stage, chips, adj, tools);
    [cancel, done].forEach((b) => pressable(b));

    // ---------- crop ----------
    let geom = null, active = -1, last = null;
    function layoutCrop() {
      const r = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      cropCv.width = Math.round(r.width * dpr); cropCv.height = Math.round(r.height * dpr);
      const pad = 26, s = Math.min((r.width - 2 * pad) / prev.width, (r.height - 2 * pad) / prev.height);
      const dw = prev.width * s, dh = prev.height * s;
      geom = { ox: (r.width - dw) / 2, oy: (r.height - dh) / 2, dw, dh, dpr, bw: r.width };
      drawCrop();
    }
    const handles = () => { const { ox, oy, dw, dh } = geom, P = quad.map((p) => [ox + p[0] * dw, oy + p[1] * dh]); for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; P.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); } return P; };
    const convex = (P) => { let s = 0; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], c = P[(i + 2) % 4], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), g = Math.sign(cr); if (!g) return false; if (!s) s = g; else if (g !== s) return false; } return true; };
    function drawCrop() {
      if (!geom) return;
      const x = cropCv.getContext("2d"), { ox, oy, dw, dh, dpr } = geom;
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, cropCv.width, cropCv.height);
      x.save(); x.shadowColor = "rgba(40,28,18,.35)"; x.shadowBlur = 24; x.shadowOffsetY = 10; x.drawImage(prev, ox, oy, dw, dh); x.restore();
      const H = handles(), P = H.slice(0, 4), ok = convex(P);
      x.beginPath(); x.rect(ox, oy, dw, dh); x.moveTo(...P[0]); for (let i = 1; i < 4; i++) x.lineTo(...P[i]); x.closePath();
      x.fillStyle = "rgba(14,15,18,.45)"; x.fill("evenodd");
      x.beginPath(); x.moveTo(...P[0]); for (let i = 1; i < 4; i++) x.lineTo(...P[i]); x.closePath();
      x.strokeStyle = ok ? "#3FB27F" : "#E5654B"; x.lineWidth = 2.5; x.lineJoin = "round"; x.stroke();
      H.forEach((p, i) => { x.beginPath(); x.arc(p[0], p[1], i < 4 ? 12 : 7, 0, Math.PI * 2); x.fillStyle = active === i ? "rgba(63,178,127,.65)" : "rgba(255,255,255,.55)"; x.fill(); x.strokeStyle = ok ? "#3FB27F" : "#E5654B"; x.lineWidth = 2.5; x.stroke(); });
      done.disabled = !ok;
    }
    function drawLoupe(px, q) {
      const s = geom.dw / prev.width, Z = 2.6, span = 116 / (s * Z), x = loupe.getContext("2d");
      loupe.style.display = "block"; loupe.style.left = px < geom.bw / 2 ? "" : "12px"; loupe.style.right = px < geom.bw / 2 ? "12px" : "";
      x.fillStyle = "#000"; x.fillRect(0, 0, 232, 232);
      x.drawImage(prev, q[0] * prev.width - span / 2, q[1] * prev.height - span / 2, span, span, 0, 0, 232, 232);
      x.strokeStyle = "#3FB27F"; x.lineWidth = 3; x.beginPath(); x.moveTo(116, 86); x.lineTo(116, 146); x.moveTo(86, 116); x.lineTo(146, 116); x.stroke();
    }
    const pos = (e) => { const r = cropCv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const ptOf = (i) => i < 4 ? quad[i] : [(quad[i - 4][0] + quad[(i - 3) % 4][0]) / 2, (quad[i - 4][1] + quad[(i - 3) % 4][1]) / 2];
    cropCv.addEventListener("pointerdown", (e) => {
      const [px, py] = pos(e), H = handles(); let bi = -1, bd = 46;
      H.forEach((p, i) => { const d = Math.hypot(p[0] - px, p[1] - py) + (i >= 4 ? 10 : 0); if (d < bd) { bd = d; bi = i; } });
      if (bi < 0) return; active = bi; last = [px, py]; cropCv.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation();
      drawLoupe(px, ptOf(bi)); drawCrop();
    });
    cropCv.addEventListener("pointermove", (e) => {
      if (active < 0) return; e.preventDefault();
      const [px, py] = pos(e), dx = (px - last[0]) / geom.dw, dy = (py - last[1]) / geom.dh; last = [px, py];
      for (const i of active < 4 ? [active] : [active - 4, (active - 3) % 4]) { quad[i][0] = clamp(quad[i][0] + dx, 0, 1); quad[i][1] = clamp(quad[i][1] + dy, 0, 1); }
      drawLoupe(px, ptOf(active)); drawCrop();
    });
    const up = () => { if (active < 0) return; active = -1; loupe.style.display = "none"; drawCrop(); warped = null; };
    cropCv.addEventListener("pointerup", up); cropCv.addEventListener("pointercancel", up);

    // ---------- enhance ----------
    function ensureWarp() { if (!warped) { warped = warp(prev, quad, PREVOUT); if (page.straight !== false) straighten(warped); } return warped; }
    let pending = false;
    const schedule = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; renderPreview(); }); };
    function renderPreview() {
      const w = ensureWarp(), id = applyFilter(new ImageData(new Uint8ClampedArray(w.data), w.width, w.height), page.filter, page.adj);
      const rot = ((page.rot % 4) + 4) % 4;
      if (!rot) { prevCv.width = id.width; prevCv.height = id.height; prevCv.getContext("2d").putImageData(id, 0, 0); }
      else { const c = imageDataToCanvas(id), r = rotateCanvas(c, rot); prevCv.width = r.width; prevCv.height = r.height; prevCv.getContext("2d").drawImage(r, 0, 0); free(c); free(r); }
      fitPreview();
    }
    function fitPreview() {
      const r = stage.getBoundingClientRect(), pad = 18, s = Math.min((r.width - 2 * pad) / prevCv.width, (r.height - 2 * pad) / prevCv.height);
      const w = prevCv.width * s, hh = prevCv.height * s;
      Object.assign(prevCv.style, { width: w + "px", height: hh + "px", left: (r.width - w) / 2 + "px", top: (r.height - hh) / 2 + "px" });
    }
    function buildChips() {
      const base = imageDataToCanvas(ensureWarp()), small = scaleCanvas(base, 150), sid = ctx2(small).getImageData(0, 0, small.width, small.height);
      if (small !== base) free(base);
      chips.replaceChildren(...MODES_LIST.map(([k, label]) => {
        const c = imageDataToCanvas(applyFilter(new ImageData(new Uint8ClampedArray(sid.data), sid.width, sid.height), k, {}));
        const b = h("button", { class: "fchip" + (page.filter === k ? " on" : ""), "data-f": k, onclick: () => {
          page.filter = k; prefs.filter = k; [...chips.children].forEach((x) => x.classList.toggle("on", x === b)); schedule();
          b.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); } }, c, h("span", {}, label));
        pressable(b, { scale: 0.92 });
        return b;
      }));
      free(small);
    }
    const slider = (label, key, min, max) => {
      const out = h("output", { class: "num" }, String(page.adj[key] ?? 0));
      const inp = h("input", { type: "range", min, max, value: page.adj[key] ?? 0, "aria-label": label });
      inp.addEventListener("input", () => { page.adj[key] = +inp.value; out.textContent = inp.value; schedule(); });
      return h("label", {}, h("span", {}, label), inp, out);
    };
    adj.append(slider("Brightness", "b", -100, 100), slider("Contrast", "c", -100, 100), slider("Sharpness", "s", 0, 100));

    // ---------- tools ----------
    const tb = (ic, label, fn, on = false) => { const b = h("button", { class: "tb" + (on ? " on" : ""), onclick: fn }, icon(ic), label); pressable(b, { scale: 0.92 }); return b; };
    function setMode(m) {
      current = m;
      [...seg.children].forEach((b) => b.classList.toggle("on", b.dataset.m === m));
      stage.replaceChildren(...(m === "crop" ? [cropCv, loupe] : [prevCv]));
      chips.classList.toggle("hidden", m === "crop");
      if (m === "crop") {
        adj.classList.add("hidden");
        tools.replaceChildren(tb("wand", "Auto detect", async () => { const q = await detectPage(prev); if (!prev.width || current !== "crop") return; quad = q; warped = null; drawCrop(); toast(isDefaultQuad(q) ? "No page edges found" : "Edges detected"); }),
          tb("full", "Whole image", () => { quad = [[0, 0], [1, 0], [1, 1], [0, 1]]; warped = null; drawCrop(); }),
          tb("check", "Use crop", () => setMode("enhance")));
        requestAnimationFrame(layoutCrop);
      } else {
        const adjBtn = tb("sliders", "Adjust", () => { adj.classList.toggle("hidden"); adjBtn.classList.toggle("on", !adj.classList.contains("hidden")); requestAnimationFrame(fitPreview); }, !adj.classList.contains("hidden"));
        const allBtn = tb("layers", "All pages", () => { applyAll = !applyAll; allBtn.classList.toggle("on", applyAll); toast(applyAll ? "Mode and adjustments will apply to every page" : "Only this page"); }, applyAll);
        const strBtn = tb("level", "Straighten", () => { page.straight = page.straight === false; strBtn.classList.toggle("on", page.straight !== false); warped = null; renderPreview(); toast(page.straight !== false ? "Text lines straightened" : "Straightening off"); }, page.straight !== false);
        tools.replaceChildren(tb("rotl", "Left", () => { page.rot = (page.rot + 3) % 4; renderPreview(); }), tb("rotr", "Right", () => { page.rot = (page.rot + 1) % 4; renderPreview(); }), strBtn, adjBtn, allBtn);
        if (!chips.children.length || chips._q !== JSON.stringify(quad)) { buildChips(); chips._q = JSON.stringify(quad); }
        requestAnimationFrame(renderPreview);
      }
    }
    setMode(current);
    onResize = () => { if (current === "crop") layoutCrop(); else fitPreview(); };
    addEventListener("resize", onResize);

    // shared element: the page flies from its card into the stage
    if (heroFrom) {
      const from = heroFrom.getBoundingClientRect(), src = heroFrom.querySelector("img")?.src;
      if (src) {
        const fl = h("img", { class: "flyimg", src, alt: "" });
        const ir = heroFrom.querySelector("img").getBoundingClientRect();
        Object.assign(fl.style, { width: ir.width + "px", height: ir.height + "px", borderRadius: "6px" });
        document.getElementById("flyers").append(fl);
        stage.style.opacity = "0";
        setTimeout(() => { stage.style.opacity = ""; fl.remove(); }, 1600);   // never leave the stage hidden
        setTimeout(() => {
          const target = (current === "crop" ? cropCv : prevCv).getBoundingClientRect();
          const tr = current === "crop" && geom ? { left: target.left + geom.ox, top: target.top + geom.oy, width: geom.dw } : target;
          if (!tr.width) { fl.remove(); stage.style.opacity = ""; return; }
          spring({ from: { x: ir.left, y: ir.top, s: 1 }, to: { x: tr.left, y: tr.top, s: tr.width / ir.width }, config: { stiffness: 240, damping: 24 },
            onUpdate: ({ x, y, s }) => (fl.style.transform = `translate(${x}px, ${y}px) scale(${s})`) }).promise.then(() => { stage.style.transition = "opacity .18s"; stage.style.opacity = ""; setTimeout(() => fl.remove(), 120); });
        }, 260);
        void from;
      }
    }

    async function doCancel() {
      if (isNew) {
        if (!(await confirmSheet({ title: "Discard this photo?", text: "The page hasn't been saved yet.", action: "Discard" }))) return;
        sheet.close(); onDiscard?.();
      } else sheet.close();
    }
    async function doDone() {
      if (saving) return; saving = true;
      const at = done.getBoundingClientRect();
      page.quad = quad.map((p) => p.slice());
      try {
        busy("Enhancing at full resolution"); await nextFrame();
        const d = store.doc(docId); if (!d) throw new Error("This document no longer exists");
        await finishPage(d, page);
        if (applyAll) {
          const others = d.pages.filter((p) => p.id !== page.id && p.pending !== "raw");
          for (let i = 0; i < others.length; i++) {
            busy(`Applying to page ${i + 2} of ${others.length + 1}`); await nextFrame();
            const p = others[i]; p.filter = page.filter; p.adj = { ...page.adj }; await finishPage(d, p);
          }
        }
        idle(applyAll ? "All pages updated" : "Page saved");
        sheet.close(); onSaved?.(page, at.left + at.width / 2, at.top + at.height / 2);
      } catch (e) { saving = false; showError("Couldn't enhance the page", e); }
    }
  }, { full: true, cls: "editor", onClose: () => { removeEventListener("resize", onResize); setTimeout(() => free(prev), 600); } });
}
