# PocketScan

Offline document scanner for iPhone (PWA) — turns photos into crisp, high-quality PDFs, in the **Studio** design language shared with FuelTrack Studio. Inspired by CamScanner. No server, no uploads: everything runs and is stored on the phone.

**Live app:** https://jayabalanvinothkumar.github.io/PocketScan/

## Install on iPhone
1. Open the live link above in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open PocketScan from the home-screen icon once while online — after that it works fully offline.

## Features
- **Scan & Translate**: German letters → English translation, short summary and to-dos with due dates (calendar export). AI review by default, with a switch to the on-device translation that works offline.
- **Viewer**: open any scan like a PDF, pinch or double-tap to zoom; Edit is a separate button.
- Camera scan with automatic page-edge detection and perspective correction
- Manual corner/edge adjustment with magnifier
- Batch import from Photos (auto-cropped)
- Filters: Original, Magic Color, No Shadow, Grayscale, B&W, Lighten
- Brightness, contrast, sharpness, rotate, re-crop, apply to all pages
- Multi-page documents: reorder, delete, add, rename
- Export PDF (A4 / Letter / fit image; High / Medium / Small) or JPGs, via the iOS share sheet

## Features
Smart Scan (live edges, batch, flash) · fold & shadow removal · page straightening · 7 enhancement modes · Extract Text (offline OCR, English + German) · searchable PDF · To Word (.docx) · Import images and PDFs · ID Cards (front + back on A4) · ID Photo Maker · merge / split / compress · search inside scans.

## Code
No-build ES modules: `src/core` (data, imaging, PDF, springs, gestures), `src/ui` (one file per view or sheet), `src/gl` (WebGL effects), `styles/`. See `docs/DESIGN.md` and `docs/PROGRESS.md`.

Scans live only on the device; deleting the home-screen app deletes them, so export anything important.
