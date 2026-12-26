# Progress

## v3.4.0 — New page finder (2026-12-26)
- **Auto-crop rebuilt** (`src/core/pagefind.js`). The old detector took the largest bright blob, so light desks, glare and shadows pulled the outline off the page. Now two small on-device networks propose corners, every side is snapped to the real paper edge at higher resolution, and the best outline wins. Used for import, camera shots, the live outline, Auto detect and ID cards. The old detector remains as the fallback.
- **True A4 proportions**: `warp` works out the real shape from the perspective and gives A4 pages exactly 1 : √2.
- **Live outline** is steadier and disappears when no page is in view.
- Offline: about 5 MB extra download (compressed), cached once with the other engines.
- Measured on labelled phone photos (crop overlaps the true page by ≥ 90 %): A4 on a clear desk 369 / 369 (old: 13); close-ups with pens and a cable across the page 48 % (old: 0 %); mixed web photos of receipts, books and papers 86 % (old: 31 %).
- Tested in Chromium at 393×852: import, crop, Auto detect, live camera, offline reload. Not tested in Safari.

## v3.3.0 — All of FuelTrack's AI services (2026-12-05)
- AI review now uses the same services as FuelTrack, tried top to bottom with fail-over: Gemini Flash-Lite, Groq, Mistral, Gemini Flash, OpenRouter, Claude. Groq and Mistral go through the FuelTrack relay (URL + password).
- Settings → **AI services**: status dot, ↑ to reorder, on/off, tap to set key and model; **Relay** fields. Same field names as FuelTrack, so FuelTrack's settings fill gaps when visible.
- Keys file import/export covers every FuelTrack line (all keys, models, relay, `order`, plus FuelTrack's dish-photo keys, which are kept and exported). 3.1/3.2 keys move over automatically.
- Groq's model (qwen/qwen3.6-27b, FuelTrack's default) reads images but takes at most 3 pages; longer scans skip to the next service.
- Tested: Gemini 429 → Groq via relay answered (relay password and key sent, `<think>` text removed); export round-trips.

## v3.2.1 — Keys file, same as FuelTrack (2026-12-05)
- Settings → **Keys file**: paste, Load file, Apply pasted — the same `fueltrack-keys.txt` format and rules as FuelTrack (`key = value` lines or JSON, `#` comments, placeholders ignored, "Updated: …" toast).
- New **Export keys file**: writes `fueltrack-keys.txt` with PocketScan's keys plus FuelTrack's other lines (from an imported file, or FuelTrack's settings when visible on the same origin), so one file loads into either app.
- Note: on iPhone each home-screen app has its own storage, so the file is the reliable way to share keys between FuelTrack and PocketScan.

## v3.2.0 — AI review + document viewer (2026-12-05)
- **AI review** alongside the on-device translation. The preview has a switch at the top, **✨ AI review | 🌐 Translation**; each result is stored on the document (`doc.aiReview`, `doc.translation`) and the missing one can be made from the switch. AI review is the default (Settings → Scan & Translate). If AI can't run (no key, free quota used up, offline), the on-device translation is shown and the reason appears on the AI tab.
- **Viewer**: tapping a finished page now opens a read-only, PDF-style viewer (`src/ui/viewer.js`): all pages stacked, pinch or double-tap to zoom up to 600 %, pan by scrolling, page counter, Share and Translate. **Edit** is an extra button there (and still in the page ⋯ menu). Pages that aren't finished yet still open the editor.
- Tested with Playwright (mocked Gemini success and a 429 quota error), light and dark, zero page errors.

## v3.1.0 — Scan & Translate, fully offline (2026-12-05)
- **Scan & Translate** (home banner, Tools → Convert, ＋ menu, card at the top of a document): the letter is stored as a normal scan, then read in German (OCR), translated to English on the phone and summarised.
- **On-device by default** — no account, no usage limits: Firefox Translations' German→English model run by Bergamot (`vendor/bergamot`, ~41 MB, MPL-2.0; downloaded on first use and kept in a cache that survives app updates). A rule-based analyser (`src/core/docintel.js`) finds the document type, sender, date, total, references, IBAN, paid status and the to-dos with due dates (`bis zum …`, `innerhalb von 4 Wochen`, `eines Monats` …, counted from the letter date).
- **AI is optional** (Settings → Scan & Translate → AI): Gemini, with FuelTrack's key on the same site reused if present; any failure falls back to on-device.
- Preview sheet: Summary (to-dos with due chips — overdue / soon — tick off), Translation (rendered pages), Original. Outputs: English PDF, English Word, calendar `.ics` with a 2-day reminder, copy/share summary. Auto-named scans get the letter's title.
- Engines (OCR, PDF, translation) now live in a separate `pocketscan-engines-1` cache, so updates no longer re-download them.
- Tested with Playwright on a real Bürgeramt receipt (→ "already paid, nothing to do") and a Finanzamt reminder (3 to-dos: pay by 10 Dec, documents by 18 Dec, objection by 20 Dec). Zero page errors, light and dark.

## v3.0.0 — CamScanner-style home + all its tools (2026-12-03)
- **Home**: search (names, notes and recognised text), a 4×2 tool grid (Smart Scan, PDF Tools, Import Images, Import Files, ID Cards, Extract Text, ID Photo Maker, All) and Recents — newest expanded with Share / To Word / View, select circles on every row.
- **Tab bar**: Home · Files (month grid) · raised Scan button · Tools (every tool, grouped) · Me (library stats, Settings, Stats, Tips). Selecting documents turns it into Merge · Share · Delete · Done.
- **Extract Text**: offline OCR (Tesseract.js, English + German, vendored in `vendor/tesseract`), copy or share .txt; text is stored per page and makes documents searchable.
- **Searchable PDF**: exported PDFs carry an invisible text layer over every recognised word.
- **To Word**: real .docx (own zip + OOXML writer), text only or text + page images.
- **Import Files**: PDFs (pdf.js, vendored in `vendor/pdfjs`) and images from the Files app.
- **ID Cards**: front + back placed at real size (85.6 × 54 mm) on one A4 page.
- **ID Photo Maker**: frame the face (drag, pinch), 35×45 mm / 2×2 in / 51×51 mm, plus a 10×15 cm print sheet.
- **PDF tools**: merge, split, compress, export.
- Document view now opens from Home/Files with the flock transition and has a Back button.
- Tested end-to-end in Playwright (light + dark): zero page errors.

## v2.3.0 — Whole-page dewarp (2026-12-03)
- Replaced the tile-based straightening (2.2.0 could wobble) with a global page model: every text line and table rule is traced, one smooth bend model D(x,y) (cubic across, quadratic down) is fitted by robust least squares, and the page is resampled so all lines run level. Trusted only inside the text area; rejected when it wouldn't clearly help.
- Real receipt: line wobble 5.5 → 3.8 px, slope 1.5° → 0.8° (the slanted name and totals now level). Synthetic bent page: slope 0.41° → 0.08°.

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
