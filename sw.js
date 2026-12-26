// Offline cache for PocketScan Studio. Bump VERSION on every release and list every shipped file.
const VERSION = "studio-3.4.0";
// Engines live in their own cache that survives app updates, so the ~55 MB of models download only once.
const ENGINE_CACHE = "pocketscan-engines-1";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./src/core/ai.js",
  "./src/core/bus.js",
  "./src/core/compose.js",
  "./src/core/docintel.js",
  "./src/core/docx.js",
  "./src/core/gestures.js",
  "./src/core/imaging.js",
  "./src/core/md.js",
  "./src/core/mt.js",
  "./src/core/ocr.js",
  "./src/core/pdf.js",
  "./src/core/pagefind.js",
  "./src/core/pipeline.js",
  "./src/core/prefs.js",
  "./src/core/spring.js",
  "./src/core/store.js",
  "./src/core/textpdf.js",
  "./src/core/util.js",
  "./src/core/zip.js",
  "./src/gl/backdrop.js",
  "./src/gl/fx.js",
  "./src/gl/gl.js",
  "./src/gl/lens.js",
  "./src/main.js",
  "./src/ui/actionbar.js",
  "./src/ui/addmenu.js",
  "./src/ui/camera.js",
  "./src/ui/charts.js",
  "./src/ui/confirm.js",
  "./src/ui/convert.js",
  "./src/ui/docsheet.js",
  "./src/ui/dom.js",
  "./src/ui/editor.js",
  "./src/ui/exportsheet.js",
  "./src/ui/grid.js",
  "./src/ui/header.js",
  "./src/ui/home.js",
  "./src/ui/labels.js",
  "./src/ui/me.js",
  "./src/ui/pager.js",
  "./src/ui/settings.js",
  "./src/ui/sheet.js",
  "./src/ui/stats.js",
  "./src/ui/status.js",
  "./src/ui/tabbar.js",
  "./src/ui/tile.js",
  "./src/ui/tools.js",
  "./src/ui/transition.js",
  "./src/ui/translate.js",
  "./src/ui/viewer.js",
  "./styles/base.css",
  "./styles/editor.css",
  "./styles/glass.css",
  "./styles/grid.css",
  "./styles/home.css",
  "./styles/main.css",
  "./styles/sheet.css",
  "./styles/tokens.css",
  "./styles/translate.css",
  "./assets/icon-180.png",
  "./assets/icon-512.png",
];
// Page finder, text recognition + PDF import engines (~28 MB): cached at install so they work offline; a failure here never blocks the app.
const ENGINES = [
  "./vendor/pagefind/pagefind.wasm",
  "./vendor/pagefind/pagefind.bin",
  "./vendor/pagefind/corners.onnx",
  "./vendor/pagefind/ort.wasm-core.min.js",
  "./vendor/pagefind/ort-wasm-simd.wasm",
  "./vendor/pdfjs/pdf.min.mjs",
  "./vendor/pdfjs/pdf.worker.min.mjs",
  "./vendor/tesseract/core/tesseract-core-lstm.wasm.js",
  "./vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js",
  "./vendor/tesseract/lang/deu.traineddata.gz",
  "./vendor/tesseract/lang/eng.traineddata.gz",
  "./vendor/tesseract/tesseract.min.js",
  "./vendor/tesseract/worker.min.js",
];
// The German→English model (~41 MB) is fetched on first translation and kept in ENGINE_CACHE from then on.
const cacheEngines = () => caches.open(ENGINE_CACHE).then((c) => Promise.all(ENGINES.map((u) => c.match(u).then((hit) => hit || c.add(u)).catch(() => {}))));
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => { cacheEngines(); }).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== ENGINE_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {   // network-first for the page so updates land; cached copy offline
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(VERSION).then((cc) => cc.put("./index.html", c)); return r; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(url.pathname.includes("/vendor/") ? ENGINE_CACHE : VERSION).then((cc) => cc.put(e.request, c)); }
    return r;
  })));
});
