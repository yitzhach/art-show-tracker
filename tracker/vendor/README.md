# Vendored libraries

Copied unchanged from npm so the app needs no other site to work, and nothing
an artist photographs has to leave their phone. Never edit these files; replace
a folder with the same files from a newer release instead.

| Folder | Package | What it does | Loaded |
|---|---|---|---|
| `leaflet/` | leaflet 1.9.4 (BSD-2) | the maps | with the ledger and the map page |
| `tesseract/` | tesseract.js 5.1.1, tesseract.js-core 5.1.1, tesseract.js-data-eng 1.0.0 `4.0.0_best_int` (Apache-2.0) | reads the words in a screenshot or photo | the first time a picture is added |
| `pdfjs/` | pdfjs-dist 3.11.174 `legacy/build` (Apache-2.0) | reads the words in a PDF | the first time a PDF is added |

`tracker/reader.js` is the only caller of the last two. pdf.js must always be
opened with `isEvalSupported: false` (CVE-2024-4367 in releases before 4.2).
