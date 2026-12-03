// Offline cache for PocketScan Studio. Bump VERSION on every release and list every shipped file.
const VERSION = "studio-3.0.0";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./styles/base.css",
  "./styles/editor.css",
  "./styles/glass.css",
  "./styles/grid.css",
  "./styles/home.css",
  "./styles/main.css",
  "./styles/sheet.css",
  "./styles/tokens.css",
  "./src/core/bus.js",
  "./src/core/compose.js",
  "./src/core/docx.js",
  "./src/core/gestures.js",
  "./src/core/imaging.js",
  "./src/core/ocr.js",
  "./src/core/pdf.js",
  "./src/core/pipeline.js",
  "./src/core/prefs.js",
  "./src/core/spring.js",
  "./src/core/store.js",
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
  "./assets/icon-180.png",
  "./assets/icon-512.png",
];
// Text recognition + PDF import engines (~14 MB): cached at install so they work offline; a failure here never blocks the app.
const ENGINES = [
  "./vendor/pdfjs/pdf.min.mjs",
  "./vendor/pdfjs/pdf.worker.min.mjs",
  "./vendor/tesseract/core/tesseract-core-lstm.wasm.js",
  "./vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js",
  "./vendor/tesseract/lang/deu.traineddata.gz",
  "./vendor/tesseract/lang/eng.traineddata.gz",
  "./vendor/tesseract/tesseract.min.js",
  "./vendor/tesseract/worker.min.js",
];
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSION).then((c) => Promise.all([c.addAll(SHELL), c.addAll(ENGINES).catch(() => {})])).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate") {   // network-first for the page so updates land; cached copy offline
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(VERSION).then((cc) => cc.put("./index.html", c)); return r; })
      .catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then((cc) => cc.put(e.request, c)); }
    return r;
  })));
});
