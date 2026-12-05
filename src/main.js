// PocketScan Studio — boot + view orchestration.
// Tabs: Home (CamScanner-style tools + Recents) · Files (month grid) · Tools · Me, plus the document view
// (pager of page cards) that flies in from whichever tab you opened it from.
import * as store from "./core/store.js";
import { on } from "./core/bus.js";
import { prefs } from "./core/prefs.js";
import { clamp, reduced, plural, safeName } from "./core/util.js";
import { addRaw, autoProcess, previewSource } from "./core/pipeline.js";
import { importPdf, composeIdCard } from "./core/compose.js";
import { makePdf } from "./core/pdf.js";
import { h, toast, liveGlass, icon } from "./ui/dom.js";
import { createBackdrop } from "./gl/backdrop.js";
import { createLens } from "./gl/lens.js";
import { createHeader } from "./ui/header.js";
import { createPager } from "./ui/pager.js";
import { createGrid } from "./ui/grid.js";
import { createActionBar } from "./ui/actionbar.js";
import { createHome } from "./ui/home.js";
import { createTabBar } from "./ui/tabbar.js";
import { createToolsPage } from "./ui/tools.js";
import { createMe } from "./ui/me.js";
import { flock } from "./ui/transition.js";
import { openEditor } from "./ui/editor.js";
import { openCamera, cameraOpen, takeShots } from "./ui/camera.js";
import { openAddMenu } from "./ui/addmenu.js";
import { openDocSheet, openPageMenu, rename } from "./ui/docsheet.js";
import { openExport } from "./ui/exportsheet.js";
import { openSettings } from "./ui/settings.js";
import { runTranslate, openTranslation, translationCard, latest } from "./ui/translate.js";
import { openViewer } from "./ui/viewer.js";
import { openStats } from "./ui/stats.js";
import { openExtractText, openToWord, openPdfTools, pickDocs, mergeFlow, openTips, openIdPhoto } from "./ui/convert.js";
import { busy, idle, nextFrame, showError } from "./ui/status.js";
import { confirmSheet } from "./ui/confirm.js";
import { openSheet, sheetOpen } from "./ui/sheet.js";
import { spring, SPRINGS } from "./core/spring.js";
import { shareFiles } from "./core/pdf.js";

addEventListener("error", (e) => showError("Something went wrong", e.error || e.message));
addEventListener("unhandledrejection", (e) => showError("Something went wrong", e.reason));

async function boot() {
  try { await store.init(); } catch (e) { showError("Storage isn't available", e); }
  const app = document.getElementById("app");
  const backdrop = createBackdrop(document.getElementById("backdrop"));
  const lensFx = createLens(document.getElementById("lens"));
  const lens = { pulse: (x, y) => { if (!reduced()) lensFx.pulse(x, y); } };
  liveGlass();

  const layer = (id, hidden = true) => h("div", { id, class: "layer", style: { position: "absolute", inset: "0", transformOrigin: "50% 45%", visibility: hidden ? "hidden" : "" } });
  const L = { home: layer("homeLayer", false), files: layer("gridLayer"), tools: layer("toolsLayer"), me: layer("meLayer"), doc: layer("docLayer") };
  app.append(L.home, L.files, L.tools, L.me, L.doc);

  // ---------- hidden pickers ----------
  const camIn = h("input", { type: "file", accept: "image/*", capture: "environment", class: "hidden" });
  const selfieIn = h("input", { type: "file", accept: "image/*", capture: "user", class: "hidden" });
  const picIn = h("input", { type: "file", accept: "image/*", multiple: true, class: "hidden" });
  const fileIn = h("input", { type: "file", accept: "image/*,application/pdf,.pdf", multiple: true, class: "hidden" });
  document.body.append(camIn, selfieIn, picIn, fileIn);
  let pick = { mode: "doc", docId: null };
  const onFiles = async (e) => {
    const f = [...e.target.files]; e.target.value = ""; if (!f.length) return;
    const extra = cameraOpen() ? takeShots() : [];
    const all = [...extra, ...f];
    if (pick.mode === "idcard") return idCardFrom(all);
    if (pick.mode === "idphoto") return openIdPhoto(all[0], { onDone: (id) => enterDoc(id) });
    if (pick.mode === "translate") return ingest(all.filter((x) => x.type !== "application/pdf"), null, { translate: true }).then(() => { for (const p of all.filter((x) => x.type === "application/pdf")) importPdfFile(p, true); });
    const pdfs = all.filter((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name || "")), imgs = all.filter((x) => !pdfs.includes(x));
    for (const p of pdfs) await importPdfFile(p);
    if (imgs.length) ingest(imgs, pick.docId);
  };
  [camIn, selfieIn, picIn, fileIn].forEach((i) => i.addEventListener("change", onFiles));

  let view = "home", lastTab = "home", fl = null;
  const cur = () => pager.current();

  // ---------- actions ----------
  const A = {
    camera: (docId) => openCamera({ onDone: (blobs) => ingest(blobs, docId), onNative: () => A.nativeCamera(docId), onPhotos: () => A.photos(docId) }),
    nativeCamera: (docId) => { pick = { mode: "doc", docId }; camIn.click(); },
    photos: (docId) => { pick = { mode: "doc", docId }; picIn.click(); },
    files: () => { pick = { mode: "doc", docId: null }; fileIn.click(); },
    idcard: () => openCamera({ hint: "Front of the card, then the back", onDone: (blobs) => idCardFrom(blobs), onNative: () => { pick = { mode: "idcard" }; camIn.click(); }, onPhotos: () => { pick = { mode: "idcard" }; picIn.click(); } }),
    idphoto: () => openSheet((body, s) => {
      const b = (ic, t, fn) => h("button", { class: "btn wide", onclick: () => { fn(); s.close(); } }, icon(ic), t);
      body.append(h("h2", {}, "ID photo"), h("div", { class: "muted" }, "Stand in front of a plain, light wall with even light. You'll frame the face next."),
        h("div", { class: "actions" }, b("camera", "Take a selfie", () => { pick = { mode: "idphoto" }; selfieIn.click(); }), b("photo", "Choose from Photos", () => { pick = { mode: "idphoto" }; picIn.click(); })));
    }),
    exportDoc: (docId) => openExport(docId, { onDone: (x, y) => { lens.pulse(x, y); backdrop.ripple(x, y); } }),
    compress: (docId) => { prefs.quality = "small"; toast("Small quality selected"); A.exportDoc(docId); },
    rename: (docId) => rename(docId),
    details: (docId) => openDocSheet(docId, { onEditPage: openPage, onExport: A.exportDoc, onStats: openStats, onSettings: openSettings, onDeleted: afterDelete }),
    deleteDoc: async (docId) => {
      const d = store.doc(docId); if (!d) return;
      if (await confirmSheet({ title: "Delete this document?", text: `“${d.name}” and its ${plural(d.pages.length, "page")} will be removed from this phone.` })) { await store.deleteDoc(d); toast("Document deleted"); afterDelete(); }
    },
    text: (docId) => openExtractText(docId),
    word: (docId) => openToWord(docId),
    pdfTools: (docId) => openPdfTools({ docId, onMerged: (id) => enterDoc(id), onSplit: () => {}, onCompress: A.compress, onExport: A.exportDoc }),
    grid: () => (view === "doc" ? toGrid() : switchTab("files")),
    home: () => (view === "doc" ? leaveDoc("home") : switchTab("home")),
    stats: openStats,
    settings: openSettings,
    translate: (docId) => { const d = store.doc(docId); if (!d) return; latest(d) ? openTranslation(docId) : runTranslate(docId); },
    scanTranslate: () => openCamera({ hint: "German letter → English summary", onDone: (blobs) => ingest(blobs, null, { translate: true }),
      onNative: () => { pick = { mode: "translate" }; camIn.click(); }, onPhotos: () => { pick = { mode: "translate" }; fileIn.click(); } }),
    translateMenu: () => openSheet((body, s) => {
      const b = (ic, t, fn, now = false) => { const x = h("button", { class: "btn wide", onclick: () => { if (now) { fn(); s.close(); } else { s.close(); setTimeout(fn, 240); } } }, icon(ic), t); return x; };
      body.append(h("h2", {}, "Scan & Translate"),
        h("div", { class: "muted" }, "Scan a German letter: it's kept as a normal scan, plus an English translation, a short summary and the to-dos with their due dates. AI review by default; switch to the on-device translation (works offline, nothing uploaded) any time."),
        h("div", { class: "actions" },
          b("camera", "Scan a letter", () => A.scanTranslate()),
          b("photo", "From Photos or Files", () => { pick = { mode: "translate" }; fileIn.click(); }, true),
          store.docs().length ? b("doc", "Translate an existing scan", async () => { const v = view === "doc" && cur() ? [cur().id] : await pickDocs({ title: "Translate which document?" }); if (v?.[0]) { if (view !== "doc") await enterDoc(v[0]); A.translate(v[0]); } }) : null));
    }),
  };
  const withDoc = (title, fn) => async () => {
    if (view === "doc" && cur()) return fn(cur().id);
    if (!store.docs().length) return toast("Scan something first");
    const ids = await pickDocs({ title }); if (ids?.[0]) fn(ids[0]);
  };
  const onTool = (id) => ({
    scan: () => A.camera(null), camera: () => A.nativeCamera(null), images: () => A.photos(null), files: A.files,
    idcard: A.idcard, idphoto: A.idphoto, all: () => switchTab("tools"),
    text: withDoc("Extract text from…", A.text), word: withDoc("Convert to Word…", A.word),
    topdf: withDoc("Export which document?", A.exportDoc), tojpg: withDoc("Export which document?", A.exportDoc), compress: withDoc("Compress which document?", A.compress),
    pdf: () => A.pdfTools(view === "doc" ? cur()?.id : null),
    merge: async () => { if (store.docs().length < 2) return toast("You need at least two documents"); const ids = await pickDocs({ title: "Merge which documents?", multi: true, min: 2 }); if (ids) mergeFlow(ids, (nid) => enterDoc(nid)); },
    split: () => A.pdfTools(view === "doc" ? cur()?.id : null),
    translate: A.translateMenu,
    stats: openStats, settings: openSettings,
  })[id]?.();
  const maybeTranslate = (docId) => { const d = store.doc(docId); if (d?.wantTranslate && !latest(d) && d.pages.length && !d.pages.some((p) => p.pending)) setTimeout(() => runTranslate(docId), 350); };
  function afterDelete() { header.set(cur(), 0); if (view === "doc" && !store.docs().length) leaveDoc(); }

  async function ingest(blobs, docId, { translate = false } = {}) {
    if (!blobs.length) return;
    try {
      busy(blobs.length === 1 ? "Saving photo" : `Saving ${blobs.length} photos`); await nextFrame();
      const { doc, pages } = await addRaw(blobs, docId && store.doc(docId) ? docId : null);
      if (translate) { doc.wantTranslate = true; await store.saveDoc(doc); }
      await enterDoc(doc.id);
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
      if (store.doc(doc.id)?.wantTranslate) maybeTranslate(doc.id); else toast("Tap any page to fine-tune it");
    } catch (e) { showError("Couldn't process the photo", e); }
  }
  async function importPdfFile(file, translate = false) {
    try { busy("Opening PDF"); await nextFrame();
      const d = await importPdf(file, (i, n) => busy(`Importing page ${i} of ${n}`));
      idle(`${plural(d.pages.length, "page")} imported`); await enterDoc(d.id);
      if (translate) { d.wantTranslate = true; await store.saveDoc(d); maybeTranslate(d.id); }
    } catch (e) { showError("Couldn't open that PDF", e); }
  }
  async function idCardFrom(blobs) {
    if (!blobs.length) return;
    try { busy(blobs.length > 1 ? "Placing front and back" : "Placing the card"); await nextFrame();
      const d = await composeIdCard(blobs, (i) => busy(i ? "Back of the card" : "Front of the card"));
      idle("ID card ready"); await enterDoc(d.id); lens.pulse(innerWidth / 2, innerHeight / 2);
    } catch (e) { showError("Couldn't make the ID card page", e); }
  }

  // tapping a finished page opens the read-only viewer (zoom like a PDF); editing is the viewer's Edit button / page ⋯ menu
  function viewPage(docId, pageId, shot = null) {
    const p = store.doc(docId)?.pages.find((x) => x.id === pageId); if (!p) return;
    if (p.pending) return openPage(docId, pageId, shot);
    openViewer(docId, pageId, { onEdit: (a, b) => openPage(a, b, pager.shotFor(b)), onShare: (id) => A.exportDoc(id), onTranslate: (id) => A.translate(id) });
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
      onSaved: (pg, x, y) => { lens.pulse(x, y); backdrop.ripple(x, y); const d = store.doc(docId); if (d?.wantTranslate && !latest(d)) maybeTranslate(docId); else if (isNew) toast("Page added · tap Scan for the next one"); setTimeout(() => pager.scrollToPage(pg.id), 60); },
      onDiscard: async () => { const d = store.doc(docId); if (d) await store.deletePage(d, pageId); toast("Photo discarded"); afterDelete(); } });
  }

  // ---------- views ----------
  const home = createHome(L.home, {
    onTranslate: () => A.translateMenu(), onTool, onOpen: (id, t) => enterDoc(id, t), onShare: (id) => A.exportDoc(id), onWord: (id) => A.word(id),
    onViewAll: () => switchTab("files"), onSettings: openSettings, onScan: () => A.camera(null),
    onSelection: (ids) => { selection = ids; tabbar.selection(ids.length); },
  });
  let selection = [];
  createToolsPage(L.tools, { onTool });
  const me = createMe(L.me, { onSettings: openSettings, onStats: openStats, onHelp: openTips });
  const header = createHeader(L.doc, {
    onGrid: () => leaveDoc(),
    onTitle: () => (cur() ? rename(cur().id) : A.camera(null)),
    onGauge: () => (cur() ? A.details(cur().id) : openStats()),
  });
  let pinch0 = null;
  const docPinch = {
    pinchStart: (c) => { if (view !== "doc" || fl || !store.docs().length) return; pinch0 = c; fl = beginToGrid(c); },
    pinchMove: ({ scale }) => { if (fl && view === "doc") fl.set(clamp((1 - scale) / 0.45, 0, 1.15)); },
    pinchEnd: () => { if (!fl || view !== "doc") return; if (fl.progress > 0.3) toGrid(pinch0, 2); else fl.finish(0).then(() => { fl = null; grid.hide(); L.files.style.visibility = "hidden"; }); },
  };
  const gridPinch = {
    pinchStart: (c) => { if (view !== "files" || fl || !cur()) return; pinch0 = c; fl = beginToDoc(null, c); },
    pinchMove: ({ scale }) => { if (fl && view === "files") fl.set(clamp(1 - (scale - 1) / 0.6, -0.15, 1)); },
    pinchEnd: () => { if (!fl || view !== "files") return; if (fl.progress < 0.7) toDoc(null, pinch0, -2); else fl.finish(1).then(() => (fl = null)); },
  };
  const pager = createPager(L.doc, {
    onChange: (d, dir) => { header.set(d, dir); if (d) prefs.lastDoc = d.id; backdrop.setWarmth(d ? Math.min(1, d.pages.length / 8) : 0); },
    onOpenPage: (docId, pageId, shot) => viewPage(docId, pageId, shot),
    onPageMenu: (docId, pageId) => openPageMenu(docId, pageId, { onEditPage: (a, b) => openPage(a, b, pager.shotFor(b)), onDeleted: afterDelete }),
    onAddPage: (docId) => A.camera(docId),
    topCard: (d) => translationCard(d, openTranslation, runTranslate),
    onScan: () => A.camera(null),
    pinch: docPinch,
  });
  createActionBar(L.doc, { onPlus: () => openAddMenu(cur()?.id, A), onScan: () => A.camera(null), onPhotos: () => A.photos(null) });
  const grid = createGrid(L.files, { onOpen: (id, t) => enterDoc(id, t, centre(t)), onBack: null, onSettings: openSettings, onScan: () => A.camera(null), pinch: gridPinch });
  const tabbar = createTabBar(document.body, {
    onTab: (t) => switchTab(t),
    onScan: () => A.camera(null),
    onBatch: async (k) => {
      const ids = selection.slice();
      if (k === "done") return home.clearSelection();
      if (k === "merge") return mergeFlow(ids, (nid) => { home.clearSelection(); enterDoc(nid); });
      if (k === "delete") {
        if (!(await confirmSheet({ title: `Delete ${plural(ids.length, "document")}?`, text: "They'll be removed from this phone." }))) return;
        for (const id of ids) { const d = store.doc(id); if (d) await store.deleteDoc(d); }
        home.clearSelection(); toast(`${plural(ids.length, "document")} deleted`); return;
      }
      if (k === "share") {
        try {
          const files = [];
          for (let i = 0; i < ids.length; i++) { const d = store.doc(ids[i]); if (!d) continue; busy(`Building PDF ${i + 1} of ${ids.length}`); await nextFrame(); files.push(new File([await makePdf(d, prefs.pageSize, prefs.quality)], safeName(d.name) + ".pdf", { type: "application/pdf" })); }
          idle(`${plural(files.length, "PDF")} ready`);
          openSheet((body, s) => body.append(h("h2", {}, `${plural(files.length, "PDF")} ready`), h("div", { class: "actions" }, h("button", { class: "btn primary wide", onclick: () => { shareFiles(files, "Scans"); s.close(); } }, icon("share"), "Share or Save to Files"))));
        } catch (e) { showError("Couldn't build the PDFs", e); }
      }
    },
  });
  tabbar.active("home");
  const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  function switchTab(to) {
    if (view === "doc") return leaveDoc(to);
    if (to === view) { const sc = L[to].querySelector(".scroll"); if (sc) sc.scrollTo({ top: 0, behavior: "smooth" }); return; }
    const from = L[view], target = L[to];
    if (to === "files") grid.prepare(cur()?.id);
    if (to === "me") me.render();
    if (view === "home" && selection.length) home.clearSelection();
    target.style.visibility = ""; target.style.opacity = "0";
    spring({ from: { k: 0 }, to: { k: 1 }, config: SPRINGS.snappy, onUpdate: ({ k }) => {
      target.style.opacity = String(Math.min(1, k)); target.style.transform = `scale(${0.985 + 0.015 * k})`;
      from.style.opacity = String(Math.max(0, 1 - k * 1.4)); } }).promise.then(() => {
      from.style.visibility = "hidden"; from.style.opacity = ""; target.style.opacity = ""; target.style.transform = "";
      if (to !== "files") grid.hide();
    });
    view = lastTab = to; tabbar.active(to);
  }
  function tileIn(tab, id) { return id ? (tab === "home" ? home.tileFor(id) : tab === "files" ? grid.tileFor(id) : null) : null; }
  async function enterDoc(id, fromTile = null, origin = null) {
    if (view === "doc") { pager.show(id); return; }
    const fromLayer = L[view]; lastTab = view;
    pager.show(id);
    L.doc.style.visibility = "";
    const a = pager.coverShot(), b = fromTile || tileIn(view, id);
    const f = flock({ pairs: a && b ? [{ a, b }] : [], threadLayer: L.doc, gridLayer: fromLayer, origin: origin || (b ? centre(b) : null) });
    f.set(1);
    view = "doc"; tabbar.show(false); if (selection.length) home.clearSelection();
    await f.finish(0);
    if (lastTab === "files") grid.hide();
  }
  async function leaveDoc(to = lastTab || "home") {
    if (view !== "doc") return switchTab(to);
    const toLayer = L[to];
    if (to === "files") grid.prepare(cur()?.id);
    if (to === "home") home.render();
    if (to === "me") me.render();
    toLayer.style.visibility = "";
    const a = pager.coverShot(), b = tileIn(to, cur()?.id);
    const f = flock({ pairs: a && b ? [{ a, b }] : [], threadLayer: L.doc, gridLayer: toLayer, origin: b ? centre(b) : { x: 40, y: 80 } });
    view = lastTab = to; tabbar.show(true); tabbar.active(to);
    await f.finish(1);
  }
  // pinch in the document → Files grid (scrubbable), pinch out in Files → back into the document
  function beginToGrid(origin) {
    grid.prepare(cur()?.id); L.files.style.visibility = "";
    const a = pager.coverShot(), b = cur() && grid.tileFor(cur().id);
    return flock({ pairs: a && b ? [{ a, b }] : [], threadLayer: L.doc, gridLayer: L.files, cascade: grid.visibleTiles().filter((t) => t !== b), origin });
  }
  async function toGrid(origin, velocity = 0) {
    if (view !== "doc") return switchTab("files");
    fl = fl || beginToGrid(origin);
    view = lastTab = "files"; tabbar.show(true); tabbar.active("files");
    lens.pulse(origin?.x ?? 40, origin?.y ?? 80); backdrop.ripple(origin?.x ?? 40, origin?.y ?? 80);
    await fl.finish(1, velocity); fl = null;
  }
  function beginToDoc(docId, origin) {
    if (docId && docId !== cur()?.id) pager.show(docId);
    L.doc.style.visibility = "";
    const a = pager.coverShot(), b = cur() && grid.tileFor(cur().id);
    const f = flock({ pairs: a && b ? [{ a, b }] : [], threadLayer: L.doc, gridLayer: L.files, cascade: grid.visibleTiles().filter((t) => t !== b), origin });
    f.set(1); return f;
  }
  async function toDoc(docId, origin, velocity = 0) {
    if (view !== "files") return;
    fl = fl || beginToDoc(docId, origin);
    view = "doc"; lastTab = "files"; tabbar.show(false);
    lens.pulse(origin?.x ?? 40, origin?.y ?? 80);
    await fl.finish(0, velocity); fl = null;
    grid.hide();
  }

  on("docs", ({ id }) => { if (id === cur()?.id) { header.refresh(cur()); backdrop.setWarmth(Math.min(1, cur().pages.length / 8)); } });
  app.addEventListener("pointerdown", (e) => { if (!e.target.closest("button,.scard,.tile,input,textarea,.glass,a,.rrow")) backdrop.ripple(e.clientX, e.clientY); }, { passive: true });

  const last = prefs.lastDoc && store.doc(prefs.lastDoc);
  if (last) pager.show(last.id); else header.set(cur(), 0);
  backdrop.setWarmth(Math.min(1, store.pageCount() / 30));

  if (prefs.busy) {
    prefs.busy = false;
    if (!prefs.lowMem) prefs.lowMem = true;
    showError("PocketScan restarted while scanning", "Your iPhone ran short of memory, so memory-saver mode is now on (Settings). Your photo was kept — open the document and tap the page that says “Tap to finish”.");
  }
  try { navigator.storage?.persist?.(); } catch { }
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => { });
  window.__ps = { viewPage, runTranslate, openTranslation, store, pager, grid, home, enterDoc, leaveDoc, switchTab, openPage, A, onTool, sheetOpen, get view() { return view; } };   // test hook
}
boot();
