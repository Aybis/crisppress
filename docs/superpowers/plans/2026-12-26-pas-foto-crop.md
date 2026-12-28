# Pas Foto Crop Implementation Plan

**Goal:** crop and resize a photo to 2x3, 3x4, 4x6 cm or a custom size with a draggable, zoomable frame.

**Spec:** ../specs/2026-12-26-pas-foto-crop-design.md

**Shared contract** (TS `CompressionOptions`, Rust camelCase): `resizeMode: 'photo'`, `photoWidth`, `photoHeight`, `photoUnit: 'cm'|'px'`, `dpi`, `cropZoom` (1..8), `cropX`, `cropY` (frame centre, fraction 0..1).

**Crop rule** (same in TS and Rust): largest rect of target ratio inside the image, divided by zoom, centred on (cropX, cropY), clamped inside the image; then resized exactly to the target pixels.

## Tasks
1. Rust: `photo.rs` (`target_px`, `crop_rect`, `set_png_dpi`) with tests; wire into `apply_resize`, JPEG density, PDF page size; no auto-scale in target-size mode. Verify: `cargo test`.
2. TS: `shared/photo.ts` with the same rule and a test (`npx tsx --test`); server parity; panel controls; `CropEditor`; crop position applies to the selected image only. Verify: typecheck, browser check.
3. Build the desktop app and check it.

## Review Focus
- Source smaller than target: upscaled to exact size.
- Crop dragged past the edge: clamped, never padded.
- Zero/blank custom size: clamped to a minimum.
- EXIF-rotated photo: frame matches output.
- Target-size mode: dimensions stay exact.
