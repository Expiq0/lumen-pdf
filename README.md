# Lumen PDF

A dark-first desktop PDF reader and annotator built with Tauri 2, Rust, React, TypeScript, and Tailwind CSS. The layout keeps the document central, places thumbnails and outline beside it, and opens a translation panel. Users can choose Arabic, English, French, Spanish, or Turkish for the interface in Settings; the choice persists on this device. Arabic uses a right-to-left interface and text entry.

## Download for Windows

- [Setup installer](https://github.com/Expiq0/lumen-pdf/releases/download/v0.1.1/Lumen-PDF-v0.1.1-x64-setup.exe) — standard Windows installation.
- [Portable executable](https://github.com/Expiq0/lumen-pdf/releases/download/v0.1.1/Lumen-PDF-v0.1.1-x64-portable.exe) — run directly without installing.
- [All releases](https://github.com/Expiq0/lumen-pdf/releases) — release notes and earlier versions.

Windows needs the WebView2 runtime. The source build requirements are listed below.

## Features

- PDF navigation with thumbnails, outline, page jump, zoom, and fit controls.
- Separate light/dark interface and PDF page reading modes.
- Translate selected text with MyMemory, LibreTranslate, or DeepL Free; insert a translation into a text box.
- Ten-color highlighter and pen, eraser, movable text boxes and cards, RTL/LTR editing, and Save / Save As.

## Project layout

```text
.
├── app-icon.svg                  App icon source
├── src/
│   ├── App.tsx                   Reader shell, navigation, shortcuts, save flow
│   ├── PdfCanvas.tsx             PDF page and interactive annotation overlay
│   ├── Thumbnail.tsx             Lazy thumbnail rendering
│   ├── TranslateSidebar.tsx      Translation controls and states
│   ├── exportOverlay.ts          Raster output for PDF embedding
│   ├── types.ts                  Shared frontend models and color palette
│   ├── styles.css                Themes, surfaces, animations, responsive layout
│   └── main.tsx                  React entry
├── src-tauri/
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── tauri.conf.json
│   ├── capabilities/default.json
│   ├── icons/
│   └── src/
│       ├── error.rs              Structured application errors
│       ├── lib.rs                Async Tauri commands
│       ├── main.rs
│       ├── pdf.rs                PDF open, annotation embed, atomic save
│       └── translation.rs        MyMemory, LibreTranslate, DeepL Free
├── tools/
│   ├── cargo_registry_proxy.py   Optional Cargo TLS workaround
│   └── make_smoke_pdf.py         Minimal PDF for startup checks
├── package.json
├── tailwind.config.js
├── tsconfig.app.json
└── vite.config.ts
```

## Requirements

- Node.js 20.19+ or 22.12+ and npm
- Stable Rust toolchain and Cargo
- Tauri 2 [system prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS. On Windows, install the MSVC C++ Build Tools and WebView2 runtime. On macOS, install Xcode command line tools. On Linux, install the WebKitGTK development packages listed by Tauri.

## Run

```powershell
npm ci --cache .npm-cache
npm run tauri dev
```

To open a PDF passed on the command line, launch the built executable with a `.pdf` path. You can also use **Open PDF** or drop a PDF onto the Tauri window.

To build the frontend alone:

```powershell
npm run build
```

On Windows, verify the native code and build the executable and NSIS installer:

If PowerShell blocks `npm.ps1`, use `npm.cmd` as shown below.

```powershell
cd src-tauri
cargo check --locked
cargo test --locked
cd ..
npm.cmd run tauri build
```

The standalone executable is `src-tauri/target/release/lumen_pdf.exe`. The installer is `src-tauri/target/release/bundle/nsis/Lumen PDF_0.1.1_x64-setup.exe`. The Windows bundle target is explicitly NSIS, so WiX and Windows VBScript are not required. Run the same build command on other operating systems after selecting their desired bundle targets in `src-tauri/tauri.conf.json`.

If Cargo fails to contact crates.io with a Windows Schannel TLS error, `tools/cargo_registry_proxy.py` provides a localhost bridge using Python's TLS stack. In one terminal, run `python tools/cargo_registry_proxy.py`. In another, create `.cargo-local/config.toml` with the content below, set `CARGO_HOME` to that folder, and run the Cargo commands above. This is a local build workaround; the committed `Cargo.lock` still uses the standard crates.io source.

```powershell
New-Item -ItemType Directory -Force .cargo-local | Out-Null
```

```toml
[source.crates-io]
replace-with = "local-proxy"

[source.local-proxy]
registry = "sparse+http://127.0.0.1:8765/index/"
```

```powershell
$env:CARGO_HOME = (Resolve-Path .cargo-local).Path
cd src-tauri
cargo check --locked
cargo test --locked
cd ..
npm run tauri build
```

For restricted test sessions that cannot write WebView2 data under the user profile, set `LUMEN_WEBVIEW_DATA_DIR` to an absolute writable folder before launching `lumen_pdf.exe`. Normal installation uses the system's default application data location.

## Manual desktop acceptance

On a normal Windows desktop, launch the executable or installer and check these flows with a PDF that has selectable text:

1. Open via picker, drag and drop, and `lumen_pdf.exe C:\path\to\document.pdf`; navigate using thumbnails, outline, page input, and zoom controls.
2. Toggle the interface and page dark modes independently. Select text, translate with MyMemory, swap languages, and test copy actions. Configure a reachable LibreTranslate endpoint or a DeepL Free key to verify those providers.
3. Draw and erase highlights and pen strokes in several colors. Add an RTL text box and note card, move and edit them, then use Save As. Reopen the result in Lumen and another PDF reader to check editable metadata and visible flattened annotations.
4. Use Save to overwrite the reopened file, then reopen once more. Test Ctrl/Cmd+S, Ctrl/Cmd+Shift+S, Ctrl/Cmd+Z, and Esc.

## Reader controls

| Action | Control |
| --- | --- |
| Open PDF | Open PDF button, window drop, or executable CLI path |
| Navigate | Previous/next buttons, page input, thumbnails, outline, PageUp/PageDown |
| Zoom | Plus/minus, Fit width, Fit page |
| Translate selection | Select text in the PDF text layer, then choose Translate in the floating pill. Use **Insert into Text Box** below the result to place the translation on the visible page. |
| Highlight selection | Select text, then choose Highlight in the floating pill |
| Draw / highlight stroke | Choose Pen or Highlight, pick one of 10 colors, adjust thickness, drag on page |
| Erase | Choose Eraser, then click or drag over an added annotation |
| Text box / note card | Choose tool, then click the page. Select a text box to edit its font, size, alignment, direction, or background; drag its handle to move it or any of eight handles to resize it. Click outside to deselect. Cairo and Tajawal use installed fonts when available and fall back to system Arabic fonts. |
| Save / Save As | Ctrl/Cmd+S / Ctrl/Cmd+Shift+S |
| Undo | Ctrl/Cmd+Z |
| Close panel | Esc |

The interface theme and PDF page dark mode are separate switches. Document dark mode affects the original page canvas only, leaving the annotation layer readable.

## Translation setup

MyMemory works without a key. Set LibreTranslate's base URL in Settings for a self-hosted or custom HTTPS instance; an HTTP endpoint is allowed for localhost. DeepL Free requires a key. API keys stay in memory for the current app session; other settings are kept in browser local storage. Translation sends only the selected text to the chosen provider. MyMemory requires a source language, so its Auto option uses an Arabic-script check and otherwise assumes English. LibreTranslate and DeepL support provider-side detection.

## PDF save format

Rust reads and parses PDFs with `lopdf`. PDF.js renders pages and selectable text in the frontend. On save, each annotated page is painted into a transparent 2× PNG, then embedded into the PDF as an image XObject with a soft mask. This makes highlights, strokes, Arabic/English text boxes, and note cards visible in standard PDF readers. The original PDF bytes and annotation JSON are embedded in two catalog streams so Lumen can reopen annotations for editing and save repeatedly without stacking old overlays. Save writes to a temporary file beside the destination and replaces the destination only after the PDF is fully written.

The transparent image layer is rasterized: in other PDF readers, these annotations are visible but cannot be edited individually. Lumen can edit them after reopening. This format increases PDF size, especially for documents with many annotated pages. Changes made to a saved PDF by another editor are not merged into Lumen's embedded source when Lumen saves it again. Password-protected PDFs are not currently supported. PDFs with unusual page crop boxes need further testing for annotation positioning.

## Current verification

On Windows x64, `npm run build`, `cargo check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` (3 passing tests), and `npm run tauri build` passed. The build produced the standalone executable and NSIS installer at the paths above. The frontend empty state was visually checked in a browser preview. The final native executable opened a responsive Tauri window with a sample PDF CLI argument when its WebView2 data directory was pointed at a writable folder in the restricted test environment. Interactive native checks of the file picker, text selection, live translation providers, and annotation UI still need a normal desktop session; the Rust tests cover PDF save/reopen and LibreTranslate request/endpoint handling. The installer was built but was not installed in this restricted test session.
