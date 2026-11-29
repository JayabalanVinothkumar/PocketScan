// PocketScan Studio — boot + view orchestration.
import * as store from "./core/store.js";
import { on } from "./core/bus.js";
import { prefs } from "./core/prefs.js";
import { clamp, reduced, plural } from "./core/util.js";
import { addRaw, autoProcess, previewSource } from "./core/pipeline.js";
import { h, toast, liveGlass } from "./ui/dom.js";
import { createBackdrop } from "./gl/backdrop.js";
import { createLens } from "./gl/lens.js";
import { createHeader } from "./ui/header.js";
import { createPager } from "./ui/pager.js";
import { createGrid } from "./ui/grid.js";
import { createActionBar } from "./ui/actionbar.js";
import { flock } from "./ui/transition.js";
import { openEditor } from "./ui/editor.js";
import { openCamera, cameraOpen, takeShots } from "./ui/camera.js";
import { openAddMenu } from "./ui/addmenu.js";
import { openDocSheet, openPageMenu, openDocMenu, rename } from "./ui/docsheet.js";
import { openExport } from "./ui/exportsheet.js";
import { openSettings } from "./ui/settings.js";
import { openStats } from "./ui/stats.js";
import { busy, idle, nextFrame, showError } from "./ui/status.js";
import { confirmSheet } from "./ui/confirm.js";
import { sheetOpen } from "./ui/sheet.js";

addEventListener("error", (e) => showError("Something went wrong", e.error || e.message));
addEventListener("unhandledrejection", (e) => showError("Something went wrong", e.reason));

async function boot() {
  try { await store.init(); } catch (e) { showError("Storage isn't available", e); }
  const app = document.getElementById("app");
  const backdrop = createBackdrop(document.getElementById("backdrop"));
  const lensFx = createLens(document.getElementById("lens"));
  const lens = { pulse: (x, y) => { if (!reduced()) lensFx.pulse(x, y); } };
  liveGlass();

  const docLayer = h("div", { id: "docLayer", style: { position: "absolute", inset: "0", transformOrigin: "50% 45%" } });
  const gridLayer = h("div", { id: "gridLayer", style: { position: "absolute", inset: "0", visibility: "hidden", transformOrigin: "50% 40%" } });
  app.append(gridLayer, docLayer);

  // hidden pickers: the iPhone camera (full resolution) and Photos
  const camIn = h("input", { type: "file", accept: "image/*", capture: "environment", class: "hidden" });
  const picIn = h("input", { type: "file", accept: "image/*", multiple: true, class: "hidden" });
  document.body.append(camIn, picIn);
  let pickTarget = null;
  const onFiles = (e) => { const f = [...e.target.files]; e.target.value = ""; if (!f.length) return; const extra = cameraOpen() ? takeShots() : []; ingest([...extra, ...f], pickTarget); };
  camIn.addEventListener("change", onFiles); picIn.addEventListener("change", onFiles);

  let view = "doc", fl = null;
  const cur = () => pager.current();

  // ---------- actions ----------
  const A = {
    camera: (docId) => openCamera({ onDone: (blobs) => ingest(blobs, docId), onNative: () => A.nativeCamera(docId), onPhotos: () => A.photos(docId) }),
    nativeCamera: (docId) => { pickTarget = docId; camIn.click(); },
    photos: (docId) => { pickTarget = docId; picIn.click(); },
    exportDoc: (docId) => openExport(docId, { onDone: (x, y) => { lens.pulse(x, y); backdrop.ripple(x, y); } }),
    rename: (docId) => rename(docId),
    details: (docId) => openDocSheet(docId, { onEditPage: openPage, onExport: A.exportDoc, onStats: openStats, onSettings: openSettings, onDeleted: afterDelete }),
    deleteDoc: async (docId) => {
      const d = store.doc(docId); if (!d) return;
      if (await confirmSheet({ title: "Delete this document?", text: `“${d.name}” and its ${plural(d.pages.length, "page")} will be removed from this phone.` })) { await store.deleteDoc(d); toast("Document deleted"); afterDelete(); }
    },
    grid: () => toGrid(),
    stats: openStats,
    settings: openSettings,
  };
  function afterDelete() { header.set(cur(), 0); }

  async function ingest(blobs, docId) {
    if (!blobs.length) return;
    if (view === "grid") await toDoc(null);
    try {
      busy(blobs.length === 1 ? "Saving photo" : `Saving ${blobs.length} photos`); await nextFrame();
      const { doc, pages } = await addRaw(blobs, docId && store.doc(docId) ? docId : null);
      pager.show(doc.id);
      if (pages.length === 1) {
        busy("Finding the page"); await nextFrame();
        const prev = await previewSource(doc, pages[0]);
        idle();
        editPage(doc.id, pages[0].id, { prev, isNew: true, mode: "crop" });
        return;
      }
      for (let i = 0; i < pages.length; i++) { busy(`Scanning page ${i + 1} of ${pages.length}`); await nextFrame(); await autoProcess(store.doc(doc.id), pages[i]); }
      idle(`${pages.length} pages scanned`);
      lens.pulse(innerWidth / 2, innerHeight * 0.6); backdrop.ripple(innerWidth / 2, innerHeight * 0.6);
      toast("Tap any page to fine-tune it");
    } catch (e) { showError("Couldn't process the photo", e); }
  }

  async function openPage(docId, pageId, heroFrom = null) {
    const d = store.doc(docId), p = d?.pages.find((x) => x.id === pageId); if (!p) return;
    try {
      busy(p.pending === "raw" ? "Finding the page" : "Opening page"); await nextFrame();
      const prev = await previewSource(d, p);
      idle();
      editPage(docId, pageId, { prev, heroFrom, mode: p.pending === "raw" ? "crop" : "enhance" });
    } catch (e) { showError("Couldn't open the page", e); }
  }
  function editPage(docId, pageId, { prev, heroFrom = null, isNew = false, mode = "enhance" }) {
    const page = store.doc(docId).pages.find((x) => x.id === pageId);
    openEditor({ docId, page, prev, isNew, mode, heroFrom,
      onSaved: (pg, x, y) => { lens.pulse(x, y); backdrop.ripple(x, y); if (isNew) toast("Page added · tap Scan for the next one"); setTimeout(() => pager.scrollToPage(pg.id), 60); },
      onDiscard: async () => { const d = store.doc(docId); if (d) await store.deletePage(d, pageId); toast("Photo discarded"); afterDelete(); } });
  }

  // ---------- views ----------
  const header = createHeader(docLayer, {
    onGrid: (e) => toGrid(),
    onTitle: () => (cur() ? rename(cur().id) : A.camera(null)),
    onGauge: () => (cur() ? A.details(cur().id) : openStats()),
  });
  const docPinch = {
    pinchStart: (c) => { if (view !== "doc" || fl || !store.docs().length) return; pinch0 = c; fl = beginToGrid(c); },
    pinchMove: ({ scale }) => { if (fl && view === "doc") fl.set(clamp((1 - scale) / 0.45, 0, 1.15)); },
    pinchEnd: () => { if (!fl || view !== "doc") return; if (fl.progress > 0.3) toGrid(pinch0, 2); else fl.finish(0).then(() => { fl = null; grid.hide(); }); },
  };
  const gridPinch = {
    pinchStart: (c) => { if (view !== "grid" || fl) return; pinch0 = c; fl = beginToDoc(null, c); },
    pinchMove: ({ scale }) => { if (fl && view === "grid") fl.set(clamp(1 - (scale - 1) / 0.6, -0.15, 1)); },
    pinchEnd: () => { if (!fl || view !== "grid") return; if (fl.progress < 0.7) toDoc(null, pinch0, -2); else fl.finish(1).then(() => (fl = null)); },
  };
  let pinch0 = null;
  const pager = createPager(docLayer, {
    onChange: (d, dir) => { header.set(d, dir); if (d) prefs.lastDoc = d.id; backdrop.setWarmth(d ? Math.min(1, d.pages.length / 8) : 0); },
    onOpenPage: (docId, pageId, shot) => openPage(docId, pageId, shot),
    onPageMenu: (docId, pageId) => openPageMenu(docId, pageId, { onEditPage: (a, b) => openPage(a, b, pager.shotFor(b)), onDeleted: afterDelete }),
    onAddPage: (docId) => A.camera(docId),
    onScan: () => A.camera(null),
    pinch: docPinch,
  });
  createActionBar(docLayer, { onPlus: () => openAddMenu(cur()?.id, A), onScan: () => A.camera(null), onPhotos: () => A.photos(null) });
  const grid = createGrid(gridLayer, { onOpen: (id, t) => toDoc(id, centre(t)), onBack: () => toDoc(null), onSettings: openSettings, onScan: () => toDoc(null).then(() => A.camera(null)), pinch: gridPinch });
  const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  function pairsFor(d) {
    const a = d && pager.coverShot(), b = d && grid.tileFor(d.id);
    const pairs = a && b ? [{ a, b }] : [];
    return { pairs, cascade: grid.visibleTiles().filter((t) => t !== b) };
  }
  function beginToGrid(origin) {
    grid.prepare(cur()?.id);
    gridLayer.style.visibility = "";
    return flock({ ...pairsFor(cur()), threadLayer: docLayer, gridLayer, origin });
  }
  async function toGrid(origin, velocity = 0) {
    if (view !== "doc") return;
    if (!store.docs().length) return toast("Scan something first — it will show up here");
    view = "grid";
    fl = fl || beginToGrid(origin);
    lens.pulse(origin?.x ?? 40, origin?.y ?? 80); backdrop.ripple(origin?.x ?? 40, origin?.y ?? 80);
    await fl.finish(1, velocity); fl = null;
  }
  function beginToDoc(docId, origin) {
    if (docId && docId !== cur()?.id) pager.show(docId);
    docLayer.style.visibility = "";
    const f = flock({ ...pairsFor(cur()), threadLayer: docLayer, gridLayer, origin });
    f.set(1);
    return f;
  }
  async function toDoc(docId, origin, velocity = 0) {
    if (view !== "grid") return;
    view = "doc";
    fl = fl || beginToDoc(docId, origin);
    lens.pulse(origin?.x ?? 40, origin?.y ?? 80); backdrop.ripple(origin?.x ?? innerWidth / 2, origin?.y ?? innerHeight / 2);
    await fl.finish(0, velocity); fl = null;
    grid.hide();
  }

  // keep the header in step with edits to the open document
  on("docs", ({ id }) => { if (id === cur()?.id) { header.refresh(cur()); backdrop.setWarmth(Math.min(1, cur().pages.length / 8)); } });
  // a tap on empty paper sends a soft ripple through the backdrop
  app.addEventListener("pointerdown", (e) => { if (!e.target.closest("button,.scard,.tile,input,textarea,.glass,a")) backdrop.ripple(e.clientX, e.clientY); }, { passive: true });

  // start on the document you had open last
  const last = prefs.lastDoc && store.doc(prefs.lastDoc);
  if (last) pager.show(last.id); else header.set(cur(), 0);
  backdrop.setWarmth(cur() ? Math.min(1, cur().pages.length / 8) : 0);

  // crash recovery: iOS restarted the app mid-scan → memory saver on, the photo is safe
  if (prefs.busy) {
    prefs.busy = false;
    if (!prefs.lowMem) prefs.lowMem = true;
    showError("PocketScan restarted while scanning", "Your iPhone ran short of memory, so memory-saver mode is now on (Settings). Your photo was kept — tap the page that says “Tap to finish”.");
  }
  try { navigator.storage?.persist?.(); } catch { }
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => { });
  window.__ps = { store, pager, grid, toGrid, toDoc, openPage, A, sheetOpen };   // test hook
}
boot();
