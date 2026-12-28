# CrispPress

A desktop app that converts and compresses images and PDFs in one step. Pick an output format, set a quality or a target file size, compare the result with the original, then export. Everything runs locally.

Built with Tauri 2, Rust (compression engine) and React.

## Features

- Output formats: PNG, JPEG, WebP, AVIF, TIFF, GIF, BMP, ICO and PDF
- Quality slider, or a target file size (searches quality, and can scale down in steps)
- Resize by percentage or maximum dimensions
- Split, side-by-side and result-only comparison
- Batch queue with shared or per-file options
- PDF pages to images (150, 200 or 300 DPI) and images to a combined PDF
- Opens PNG, JPEG, WebP, AVIF, TIFF, BMP, SVG. HEIC and PSD open through macOS (`sips`), so they work on a Mac only

| Format | How it gets smaller |
| --- | --- |
| PNG | Optional palette reduction (imagequant), then oxipng |
| JPEG | Adjustable quality, progressive, optional 4:4:4 chroma |
| WebP | Lossy or lossless |
| AVIF | Lossy, effort setting |
| TIFF | Lossless Deflate with a horizontal predictor |
| GIF | 256-color palette |
| BMP | Not compressed; resize to shrink |
| ICO | Lossless RGBA PNG frame, scaled to fit 256 px |
| PDF | Image embedded as a JPEG page |

## Option+drag donut (macOS)

Hold **Option** while dragging images in Finder, then drop them on a slice: JPG, PNG, WebP, PDF, Kompres or Pas 3x4. Results are saved next to the originals as `name-crisp.ext`; originals are never changed.

CrispPress must be running. Closing its window keeps it in the menu bar, where the donut can also be switched off. Cmd+Q quits.

## Develop

Requirements: Node.js, a Rust toolchain, and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/) for your OS.

```bash
npm install
npm run tauri:dev      # desktop app
npm run dev            # browser version with the Node/sharp server (no BMP, GIF or ICO)
npm run typecheck
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm run tauri:build    # installers for your current OS
```

The compression engine lives in `src-tauri/src/compressor.rs`. `server/compressor.ts` is the web-mode counterpart and does not cover every format.

## Release

1. Bump the version in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.
2. Commit, then tag and push:

   ```bash
   git tag v1.0.1
   git push origin v1.0.1
   ```

3. The **Release** workflow builds macOS (Apple silicon and Intel), Windows and Linux installers and attaches them to a GitHub Release.

Builds are not code-signed yet. On macOS, right-click the app and choose Open the first time. On Windows, choose More info, then Run anyway.

## Landing page

`landing/` is a static site with no build step. It reads the latest GitHub Release and links each platform's installer.

It is deployed by the **Landing page** workflow to GitHub Pages, at `https://aybis.github.io/crisppress/`. One-time setup: in the repository, open Settings, then Pages, and set Source to GitHub Actions. The repository must be public for the download links to load for visitors.

To preview locally:

```bash
npx serve landing
```
