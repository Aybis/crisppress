import type { CompressionOptions } from './types';

export const PHOTO_PRESETS = [
  { label: '2×3', width: 2, height: 3 },
  { label: '3×4', width: 3, height: 4 },
  { label: '4×6', width: 4, height: 6 },
];

/** Options that describe one particular photo, never shared across the batch. */
export const CROP_KEYS = ['cropZoom', 'cropX', 'cropY'] as const;

export const MAX_CROP_ZOOM = 8;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Output size in pixels. Mirrors `photo_px` in compressor.rs. */
export function photoPixels(o: CompressionOptions): { width: number; height: number } {
  const dpi = clamp(o.dpi, 72, 1200);
  const px = (v: number) =>
    clamp(Math.round(o.photoUnit === 'px' ? v : (v / 2.54) * dpi), 16, 12000);
  return { width: px(o.photoWidth), height: px(o.photoHeight) };
}

/**
 * Largest rectangle with the target's aspect ratio inside the source, shrunk by
 * `zoom`, centred on (cx, cy) and kept inside it. Mirrors `crop_rect` in photo.rs.
 */
export function cropRect(
  src: { width: number; height: number },
  target: { width: number; height: number },
  zoom: number,
  cx: number,
  cy: number
): { x: number; y: number; width: number; height: number } {
  const ratio = target.width / target.height;
  const z = Number.isFinite(zoom) ? clamp(zoom, 1, MAX_CROP_ZOOM) : 1;
  const width = clamp(Math.round(Math.min(src.width, src.height * ratio) / z), 1, src.width);
  const height = clamp(Math.round(Math.min(src.height, src.width / ratio) / z), 1, src.height);
  const x = clamp(Math.round(cx * src.width - width / 2), 0, src.width - width);
  const y = clamp(Math.round(cy * src.height - height / 2), 0, src.height - height);
  return { x, y, width, height };
}
