# PocketScan Studio — design notes

PocketScan uses the **Studio** design language from FuelTrack Studio: paper and ink, liquid glass for floating controls only,
pictures and big rounded numbers first, every interaction on springs.

## Tokens (`styles/tokens.css`)
- Light: paper `#F4F1EC`, ink `#16171B`, ink-2 62 %, ink-3 38 %, hairline 8 %. Dark: paper `#0E0F12`, ink `#F2F0EC`, hairline white 8 %. Follows `prefers-color-scheme`.
- Semantic: good `#3FB27F` (finished pages), over/danger `#E5654B` (delete, invalid crop).
- Category accents mapped to scanning: blue `#6E8BFF` = pages/charts, amber `#F2B544` = processing, pink `#E7739A` = storage.
- Radii 30 / 22 / 16 / 12, pills fully round. System font; numbers in `ui-rounded`, tabular, −0.03 em.

## Navigation (v3)
Home (CamScanner layout in Studio dress) · Files · raised Scan · Tools · Me in a glass tab bar. Documents open from Home or Files with the flock transition; Back returns to where you came from. Batch selection on Home replaces the tab bar with Merge · Share · Delete · Done.

## Layout (document view)
| Place | What it does |
|---|---|
| Top bar (3 glass pills on a solid paper band + 14 px fade) | **Grid** button → overview · **Title pill** (split-flap on document change; tap = rename) · **Page gauge** (ring = share of pages finished, number = page count; tap = document dashboard) |
| Main surface | One document at a time; its pages as big picture cards. Swipe left/right between documents (spring paging, rubber-band ends, velocity hand-off). |
| Overview grid | Pinch in or tap the grid button. 3 columns (4 when wide), square 22 px tiles, sticky month headers. Flock transition with arcs, stagger and overshoot; pinch scrubs it live. Long-press = peek. |
| Action bar | ＋ (action grid) · **Scan** (new document) · Photos (import as new document). Above the keyboard via `visualViewport`. |
| Sheets | Every secondary screen; spring in, drag down to dismiss with rubber-banding, scrim. Confirmations are stacked sheets. |

## Signature effects
- **Ambient backdrop** (`src/gl/backdrop.js`): mesh gradient + paper grain at ⅓ resolution, ~30 fps idle, paused when hidden; warmth follows how full the open document is; taps on empty paper ripple it.
- **Lens shockwave** (`src/gl/lens.js`) on commits: saving a page, finishing a batch, exporting, view switches.
- **Develop shimmer → dissolve reveal** (`src/gl/fx.js`) on tiles and cards while a page is still being scanned.
- Status steps as small glass pills ("Saving photo ✓ · Finding the page").
- `prefers-reduced-motion`: no lens or ripples, backdrop renders a still frame.

## Scan & Translate (v3.1)
Glass banner under the home tool grid and a glass card at the top of a translated document (summary, open to-dos, next due date). The preview is a full sheet with a three-way segment (Summary · Translation · Original). Due chips: neutral, amber when ≤3 days, coral when overdue. Translated pages render as white paper cards. On-device engine first; AI only when chosen.

## Code map
- `src/core/mt.js` (Bergamot German→English), `src/core/docintel.js` (offline summary + to-dos), `src/core/ai.js` (optional Gemini/Claude), `src/core/md.js`, `src/core/textpdf.js` (English PDF + .ics), `src/ui/translate.js` (run + preview), `styles/translate.css`.
- `vendor/` — Tesseract.js (OCR, eng+deu) and pdf.js, loaded lazily and cached by the service worker.
- `src/core/pagefind.js` — page finder: networks (`vendor/pagefind`) → edge snapping → choice. Scoring weights are in `T`; tuned and checked against SmartDoc 2015 frames and the DocCornerDataset `test_reviewed` split (photos are not in the repo).
- `src/core` — `ocr`, `docx` + `zip`, `compose` (PDF import, ID card, ID photo, merge/split), `store` (IndexedDB, same DB as v1), `imaging` (detect, warp, enhancement modes), `pdf`, `pipeline` (save-first capture), `prefs`, `spring`, `gestures`, `bus`, `util`.
- `src/ui` — one file per view or sheet: `home`, `tabbar`, `tools`, `me`, `convert` (Extract Text, To Word, PDF tools, ID photo, pickers), `header`, `pager`, `grid`, `transition`, `tile`, `actionbar`, `addmenu`, `editor`, `camera`, `docsheet`, `exportsheet`, `settings`, `stats`, `confirm`, `status`, `charts`, `sheet`, `dom`, `labels`.
- `src/gl` — `gl`, `backdrop`, `lens`, `fx`.
- `styles` — `tokens`, `base`, `glass`, `main`, `grid`, `sheet`, `editor`.
