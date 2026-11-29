# Progress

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
