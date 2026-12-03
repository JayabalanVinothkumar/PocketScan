# Progress

## v2.2.0 — Text-line straightening (2026-12-03)
- **Straighten** (`lineField` + `straighten` in `src/core/imaging.js`): measures the slope of the text lines in a grid of tiles, builds a smooth slope field and shifts columns so lines run level. Fixes overall tilt and gentle waves from bent paper; level pages and pages without text are left untouched.
- On by default for every mode; toggle per page with the new **Straighten** button in the editor's Enhance tools.
- Real crumpled receipt: middle and lower text went from −0.8° to −0.1°.
- **Edge clean-up fixed**: only solid, deep-black slivers touching the border are whitened; a text line cut by the page edge is no longer erased (it was in 2.1.0).

## v2.1.0 — CamScanner-grade cleanup (2026-12-03)
- **Fold & crease removal** (`unfold` in `src/core/imaging.js`): a fine paper-shading map divides out narrow, mild shadows from folds and crumples; big dark objects (boxes, photos, redaction bars) are protected.
- **Edge clean-up** (`cleanEdges`): dark background still visible along curled page edges is flood-filled from the border and painted white.
- **Soft white point** in Auto, Magic Color, No Shadow and Grayscale: near-paper greys become clean white; colours are protected; the knee follows the Brightness slider.
- Checked on a real crumpled Bürgeramt receipt and a synthetic 9-crease page: folds gone, text unchanged; about 40 % more processing time per page.

## v2.0.0 — Studio redesign (2026-11-29)
- Rebuilt as no-build ES modules (core / ui / gl / styles); single 900-line `index.html` retired.
- Same IndexedDB database and record shapes as v1, so existing scans carry over; new optional `notes` per document.
- New: document pager, overview grid with flock transition and pinch, page editor sheet (Crop + Enhance in one place),
  document dashboard with notes, ＋ action grid, stats with weekly chart, settings for export defaults and memory saver.
- Kept: in-app camera (live outline, batch, torch, iPhone Camera / Photos hand-off), auto edge detection, corner + edge
  handles with magnifier, 7 enhancement modes, brightness/contrast/sharpness, rotate, apply-to-all, A4/Letter/Fit PDF in
  three qualities, JPG export, save-first crash recovery, memory-saver mode, offline service worker.
- Tested with Playwright (Chromium, 393×852, DPR 2–3, touch, `--sat` 59 px) in light and dark: import, crop, enhance,
  batch, swipe paging, rubber-band, grid button, pinch both ways, tile → document, peek, every sheet, drag-to-dismiss,
  rename, page menu, delete with confirm, camera batch, PDF export, offline reload. Zero page errors.

## Ideas not done yet
- Text recognition (OCR) / searchable PDF.
- Reordering pages by drag (today: ⋯ → Move earlier / later).
