export type OutputFormat =
  | 'png'
  | 'jpeg'
  | 'jpg'
  | 'webp'
  | 'avif'
  | 'tiff'
  | 'bmp'
  | 'gif'
  | 'ico'
  | 'pdf';

export type CompressionPreset = 'balanced' | 'tiny' | 'crisp' | 'target';

export type ResizeMode = 'original' | 'percentage' | 'maxDimensions' | 'photo';

export type ChromaSubsampling = '4:2:0' | '4:4:4';

export interface CompressionOptions {
  format: OutputFormat;
  preset: CompressionPreset;
  quality: number; // 1 - 100
  // Target size mode
  targetSizeKB?: number;
  allowAutoScaleForTarget: boolean;
  // Resolution & Resize
  resizeMode: ResizeMode;
  scalePercent: number; // 10 - 100
  maxWidth?: number;
  maxHeight?: number;
  sharpenOnResize: boolean;
  // Pas foto mode: exact print size plus the crop frame
  photoWidth: number;
  photoHeight: number;
  photoUnit: 'cm' | 'px';
  dpi: number;
  cropZoom: number; // 1 - 8
  cropX: number; // frame centre, 0 - 1
  cropY: number;
  // Format-specific options
  pngPalette: boolean; // TinyPNG-style palette quantization
  pngColors: number; // 16 - 256
  pngEffort: number; // 1 - 10
  useMozjpeg: boolean;
  progressive: boolean;
  chromaSubsampling: ChromaSubsampling;
  webpLossless: boolean;
  webpEffort: number; // 0 - 6
  avifEffort: number; // 2 - 6
  backgroundColor: string; // Hex color for flattening alpha -> JPEG/PDF
  // Metadata
  stripMetadata: boolean;
}

export interface CompressionMeta {
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  originalWidth: number;
  originalHeight: number;
  width: number;
  height: number;
  format: OutputFormat;
  extension: string;
  mimeType: string;
  resolvedQuality: number;
  autoScaledPercent?: number;
  targetMet?: boolean;
  durationMs: number;
}

export const DEFAULT_OPTIONS: CompressionOptions = {
  format: 'webp',
  preset: 'balanced',
  quality: 82,
  targetSizeKB: 250,
  allowAutoScaleForTarget: true,
  resizeMode: 'original',
  scalePercent: 100,
  maxWidth: 2560,
  maxHeight: 2560,
  sharpenOnResize: true,
  photoWidth: 3,
  photoHeight: 4,
  photoUnit: 'cm',
  dpi: 300,
  cropZoom: 1,
  cropX: 0.5,
  cropY: 0.5,
  pngPalette: true,
  pngColors: 256,
  pngEffort: 8,
  useMozjpeg: true,
  progressive: true,
  chromaSubsampling: '4:2:0',
  webpLossless: false,
  webpEffort: 5,
  avifEffort: 4,
  backgroundColor: '#FFFFFF',
  stripMetadata: true,
};

export const FORMAT_INFO: Record<
  OutputFormat,
  { label: string; ext: string; mime: string; desc: string; supportsAlpha: boolean }
> = {
  png: {
    label: 'PNG',
    ext: 'png',
    mime: 'image/png',
    desc: 'Crisp UI, screenshots & transparency',
    supportsAlpha: true,
  },
  jpeg: {
    label: 'JPEG',
    ext: 'jpeg',
    mime: 'image/jpeg',
    desc: 'Universal photos with MozJPEG',
    supportsAlpha: false,
  },
  jpg: {
    label: 'JPG',
    ext: 'jpg',
    mime: 'image/jpeg',
    desc: 'Universal photos (.jpg extension)',
    supportsAlpha: false,
  },
  webp: {
    label: 'WebP',
    ext: 'webp',
    mime: 'image/webp',
    desc: 'Best web size & sharp quality',
    supportsAlpha: true,
  },
  avif: {
    label: 'AVIF',
    ext: 'avif',
    mime: 'image/avif',
    desc: 'Smallest next-gen file size',
    supportsAlpha: true,
  },
  tiff: {
    label: 'TIFF',
    ext: 'tiff',
    mime: 'image/tiff',
    desc: 'Print & archival, lossless Deflate',
    supportsAlpha: true,
  },
  bmp: {
    label: 'BMP',
    ext: 'bmp',
    mime: 'image/bmp',
    desc: 'Uncompressed bitmap; shrink via resize',
    supportsAlpha: false,
  },
  gif: {
    label: 'GIF',
    ext: 'gif',
    mime: 'image/gif',
    desc: '256-color palette, widely compatible',
    supportsAlpha: true,
  },
  ico: {
    label: 'ICO',
    ext: 'ico',
    mime: 'image/x-icon',
    desc: 'Icon file, auto-fit to 256px, lossless',
    supportsAlpha: true,
  },
  pdf: {
    label: 'PDF',
    ext: 'pdf',
    mime: 'application/pdf',
    desc: 'Compact single or multi-page PDF',
    supportsAlpha: false,
  },
};

export function getPresetPatch(preset: CompressionPreset): Partial<CompressionOptions> {
  switch (preset) {
    case 'balanced':
      return {
        preset: 'balanced',
        quality: 82,
        pngPalette: true,
        pngColors: 256,
        pngEffort: 8,
        useMozjpeg: true,
        progressive: true,
        chromaSubsampling: '4:2:0',
        webpLossless: false,
        webpEffort: 5,
        avifEffort: 4,
        stripMetadata: true,
      };
    case 'tiny':
      return {
        preset: 'tiny',
        quality: 65,
        pngPalette: true,
        pngColors: 128,
        pngEffort: 9,
        useMozjpeg: true,
        progressive: true,
        chromaSubsampling: '4:2:0',
        webpLossless: false,
        webpEffort: 6,
        avifEffort: 5,
        stripMetadata: true,
      };
    case 'crisp':
      return {
        preset: 'crisp',
        quality: 92,
        pngPalette: false,
        pngColors: 256,
        pngEffort: 9,
        useMozjpeg: true,
        progressive: true,
        chromaSubsampling: '4:4:4',
        webpLossless: false,
        webpEffort: 5,
        avifEffort: 4,
        stripMetadata: true,
      };
    case 'target':
      return {
        preset: 'target',
        useMozjpeg: true,
        progressive: true,
        pngPalette: true,
        pngColors: 256,
        stripMetadata: true,
      };
  }
}
