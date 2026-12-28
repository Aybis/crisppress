import { CompressionOptions, DEFAULT_OPTIONS, OutputFormat } from '../../shared/types';

export type SliceId = 'jpg' | 'png' | 'webp' | 'pdf' | 'compress' | 'photo';

/** Clockwise from the top. Data, so per-file-type profiles can come later. */
export const SLICES: { id: SliceId; label: string }[] = [
  { id: 'jpg', label: 'JPG' },
  { id: 'png', label: 'PNG' },
  { id: 'webp', label: 'WebP' },
  { id: 'pdf', label: 'PDF' },
  { id: 'compress', label: 'Kompres' },
  { id: 'photo', label: 'Pas 3x4' },
];

/** Accepted source extension -> output format of the "Kompres" slice. */
const SAME_FORMAT: Record<string, OutputFormat> = {
  jpg: 'jpg',
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  tif: 'tiff',
  tiff: 'tiff',
  bmp: 'bmp',
  gif: 'gif',
  ico: 'ico',
  heic: 'jpg',
  heif: 'jpg',
  psd: 'png',
  svg: 'png',
};

export interface Job {
  options: CompressionOptions;
  skipIfNotSmaller: boolean;
}

/** `null` when the file is not something the donut handles (PDF, folder, other). */
export function jobFor(slice: SliceId, path: string): Job | null {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  if (!Object.hasOwn(SAME_FORMAT, ext)) return null;

  const options = (patch: Partial<CompressionOptions>) => ({ ...DEFAULT_OPTIONS, ...patch });
  switch (slice) {
    case 'compress':
      return { options: options({ format: SAME_FORMAT[ext] }), skipIfNotSmaller: true };
    case 'photo':
      return {
        options: options({
          format: 'jpg',
          resizeMode: 'photo',
          photoWidth: 3,
          photoHeight: 4,
          photoUnit: 'cm',
          dpi: 300,
          cropZoom: 1,
          cropX: 0.5,
          cropY: 0.5,
        }),
        skipIfNotSmaller: false,
      };
    default:
      return { options: options({ format: slice }), skipIfNotSmaller: false };
  }
}
