import sharp, { type Sharp } from 'sharp';
import { PDFDocument } from 'pdf-lib';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { cropRect, photoPixels } from '../shared/photo';
import {
  CompressionMeta,
  CompressionOptions,
  DEFAULT_OPTIONS,
  FORMAT_INFO,
  OutputFormat,
} from '../shared/types.js';

const execFileAsync = promisify(execFile);

export interface CompressResult {
  buffer: Buffer;
  meta: CompressionMeta;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return { r: 255, g: 255, b: 255 };
}

/**
 * Fallback decoder using macOS `sips` for formats like HEIC, HEIF, BMP, ICNS, PSD, TGA
 * when libvips/sharp cannot decode them directly.
 */
async function convertViaSipsToPng(inputBuffer: Buffer, originalName: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'crisppress-'));
  try {
    const ext = extname(originalName || '').toLowerCase() || '.img';
    const inPath = join(dir, `input${ext}`);
    const outPath = join(dir, 'output.png');
    await writeFile(inPath, inputBuffer);
    await execFileAsync('/usr/bin/sips', ['-s', 'format', 'png', inPath, '--out', outPath]);
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function normalizeInputBuffer(
  inputBuffer: Buffer,
  originalName: string
): Promise<{ buffer: Buffer; isSvg: boolean }> {
  const ext = extname(originalName || '').toLowerCase();
  const isSvg = ext === '.svg';

  try {
    const probe = sharp(inputBuffer, isSvg ? { density: 288 } : { failOn: 'none' });
    await probe.metadata();
    return { buffer: inputBuffer, isSvg };
  } catch (err) {
    // Try macOS sips conversion for HEIC/BMP/PSD/etc.
    if (process.platform === 'darwin') {
      try {
        const converted = await convertViaSipsToPng(inputBuffer, originalName);
        return { buffer: converted, isSvg: false };
      } catch {
        throw err;
      }
    }
    throw err;
  }
}

function buildPipeline(
  baseBuffer: Buffer,
  isSvg: boolean,
  origWidth: number,
  origHeight: number,
  options: CompressionOptions,
  extraScalePercent?: number
): { pipeline: Sharp; didResize: boolean } {
  const pipeline = sharp(baseBuffer, isSvg ? { density: 288 } : { failOn: 'none' }).rotate();

  let targetW: number | undefined;
  let targetH: number | undefined;
  let didResize = false;

  if (options.resizeMode === 'photo') {
    // origWidth/origHeight must already be EXIF-oriented, like the rotated pixels.
    const target = photoPixels(options);
    const r = cropRect(
      { width: origWidth, height: origHeight },
      target,
      options.cropZoom,
      options.cropX,
      options.cropY
    );
    pipeline
      .extract({ left: r.x, top: r.y, width: r.width, height: r.height })
      .resize({ ...target, fit: 'fill', kernel: sharp.kernel.lanczos3 })
      .withMetadata({ density: options.dpi });
    if (options.sharpenOnResize) pipeline.sharpen({ sigma: 0.55, m1: 0.4, m2: 1.4 });
    return { pipeline, didResize: true };
  }

  if (options.resizeMode === 'percentage') {
    const pct = clamp(options.scalePercent, 10, 100);
    if (pct < 100) {
      targetW = Math.max(1, Math.round((origWidth * pct) / 100));
      targetH = Math.max(1, Math.round((origHeight * pct) / 100));
      didResize = true;
    }
  } else if (options.resizeMode === 'maxDimensions') {
    const maxW = options.maxWidth ? clamp(options.maxWidth, 16, 16000) : undefined;
    const maxH = options.maxHeight ? clamp(options.maxHeight, 16, 16000) : undefined;
    if ((maxW && origWidth > maxW) || (maxH && origHeight > maxH)) {
      targetW = maxW;
      targetH = maxH;
      didResize = true;
    }
  }

  if (extraScalePercent && extraScalePercent < 100) {
    const baseW = targetW ? Math.min(targetW, origWidth) : origWidth;
    const baseH = targetH ? Math.min(targetH, origHeight) : origHeight;
    targetW = Math.max(16, Math.round((baseW * extraScalePercent) / 100));
    targetH = Math.max(16, Math.round((baseH * extraScalePercent) / 100));
    didResize = true;
  }

  if (didResize) {
    pipeline.resize({
      width: targetW,
      height: targetH,
      fit: 'inside',
      withoutEnlargement: true,
      kernel: sharp.kernel.lanczos3,
    });
    if (options.sharpenOnResize) {
      // Subtle unsharp mask preserves UI & text crispness after downscaling
      pipeline.sharpen({ sigma: 0.55, m1: 0.4, m2: 1.4 });
    }
  }

  if (!options.stripMetadata) {
    pipeline.keepMetadata();
  }

  return { pipeline, didResize };
}

async function encodeSingle(
  baseBuffer: Buffer,
  isSvg: boolean,
  origWidth: number,
  origHeight: number,
  hasAlpha: boolean,
  options: CompressionOptions,
  qualityOverride?: number,
  extraScalePercent?: number,
  pngColorsOverride?: number
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const quality = clamp(Math.round(qualityOverride ?? options.quality), 1, 100);
  const { pipeline } = buildPipeline(
    baseBuffer,
    isSvg,
    origWidth,
    origHeight,
    options,
    extraScalePercent
  );

  const fmt: OutputFormat = options.format;
  const bg = parseHexColor(options.backgroundColor);

  if (fmt === 'jpeg' || fmt === 'jpg') {
    if (hasAlpha) {
      pipeline.flatten({ background: bg });
    }
    pipeline.jpeg({
      quality,
      mozjpeg: options.useMozjpeg,
      progressive: options.progressive,
      chromaSubsampling: options.chromaSubsampling === '4:4:4' ? '4:4:4' : '4:2:0',
      trellisQuantisation: options.useMozjpeg,
      overshootDeringing: options.useMozjpeg,
      optimizeScans: options.useMozjpeg && options.progressive,
    });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  }

  if (fmt === 'png') {
    const usePalette = options.pngPalette;
    const colours = clamp(Math.round(pngColorsOverride ?? options.pngColors), 16, 256);
    const effort = clamp(Math.round(options.pngEffort), 1, 10);

    pipeline.png({
      palette: usePalette,
      quality: usePalette ? quality : 100,
      colours: usePalette ? colours : undefined,
      dither: usePalette ? 0.65 : undefined,
      compressionLevel: 9,
      effort,
      adaptiveFiltering: !usePalette,
    });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  }

  if (fmt === 'webp') {
    pipeline.webp({
      quality,
      lossless: options.webpLossless,
      smartSubsample: true,
      effort: clamp(Math.round(options.webpEffort), 0, 6),
    });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  }

  if (fmt === 'avif') {
    pipeline.avif({
      quality,
      effort: clamp(Math.round(options.avifEffort), 2, 6),
      chromaSubsampling: options.chromaSubsampling === '4:4:4' ? '4:4:4' : '4:2:0',
    });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  }

  if (fmt === 'tiff') {
    const lossless = quality >= 98;
    pipeline.tiff({
      quality,
      compression: lossless ? 'deflate' : 'jpeg',
    });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    return { buffer: data, width: info.width, height: info.height };
  }

  if (fmt === 'pdf') {
    if (hasAlpha) {
      pipeline.flatten({ background: bg });
    }
    pipeline.jpeg({
      quality,
      mozjpeg: true,
      progressive: false,
      chromaSubsampling: options.chromaSubsampling === '4:4:4' ? '4:4:4' : '4:2:0',
    });
    const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
    const pdfBytes = await wrapImagesInPdf([{ buffer: data, mime: 'image/jpeg' }]);
    return { buffer: pdfBytes, width: info.width, height: info.height };
  }

  throw new Error(`Unsupported output format: ${fmt}`);
}

export async function wrapImagesInPdf(
  images: Array<{ buffer: Buffer; mime: string }>
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();

  for (const img of images) {
    let embedded;
    let imgW = 0;
    let imgH = 0;

    if (img.mime === 'image/jpeg' || img.mime === 'image/jpg') {
      embedded = await pdfDoc.embedJpg(img.buffer);
      imgW = embedded.width;
      imgH = embedded.height;
    } else if (img.mime === 'image/png') {
      embedded = await pdfDoc.embedPng(img.buffer);
      imgW = embedded.width;
      imgH = embedded.height;
    } else {
      // Convert WebP/AVIF/TIFF into crisp JPEG/PNG first for PDF embedding
      const meta = await sharp(img.buffer).metadata();
      if (meta.hasAlpha) {
        const pngBuf = await sharp(img.buffer).png({ compressionLevel: 9 }).toBuffer();
        embedded = await pdfDoc.embedPng(pngBuf);
      } else {
        const jpgBuf = await sharp(img.buffer).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
        embedded = await pdfDoc.embedJpg(jpgBuf);
      }
      imgW = embedded.width;
      imgH = embedded.height;
    }

    // Scale page dimensions sensibly to standard PDF point scale (max 842pt if huge) while preserving full embedded pixel resolution
    const maxPt = 842;
    const scale = Math.min(1, maxPt / Math.max(imgW, imgH));
    const pageW = Math.max(72, imgW * scale);
    const pageH = Math.max(72, imgH * scale);

    const page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });
  }

  const saved = await pdfDoc.save({ useObjectStreams: true });
  return Buffer.from(saved);
}

export async function compressImage(
  rawBuffer: Buffer,
  originalName: string,
  partialOptions: Partial<CompressionOptions>
): Promise<CompressResult> {
  const startTime = performance.now();
  const options: CompressionOptions = { ...DEFAULT_OPTIONS, ...partialOptions };
  const originalSize = rawBuffer.length;

  const { buffer: baseBuffer, isSvg } = await normalizeInputBuffer(rawBuffer, originalName);

  // Get true post-EXIF-rotation dimensions
  const rotatedProbe = await sharp(baseBuffer, isSvg ? { density: 288 } : { failOn: 'none' })
    .rotate()
    .metadata();

  // Sharp metadata() reports raw dimensions before .rotate() applies orientation 5-8
  const orientation = rotatedProbe.orientation ?? 1;
  const swapped = orientation >= 5 && orientation <= 8;
  const origWidth = (swapped ? rotatedProbe.height : rotatedProbe.width) ?? 1;
  const origHeight = (swapped ? rotatedProbe.width : rotatedProbe.height) ?? 1;
  const hasAlpha = Boolean(rotatedProbe.hasAlpha);

  let finalBuffer: Buffer = Buffer.alloc(0);
  let finalWidth = origWidth;
  let finalHeight = origHeight;
  let resolvedQuality = clamp(Math.round(options.quality), 1, 100);
  let autoScaledPercent: number | undefined;
  let targetMet: boolean | undefined;

  if (options.preset === 'target' && options.targetSizeKB && options.targetSizeKB > 0) {
    const targetBytes = Math.max(4 * 1024, Math.round(options.targetSizeKB * 1024));
    const effectiveOptions: CompressionOptions = {
      ...options,
      pngPalette: options.format === 'png' ? true : options.pngPalette,
      webpLossless: options.format === 'webp' ? false : options.webpLossless,
    };

    const searchAtScale = async (scalePct?: number) => {
      let low = 12;
      let high = 96;
      let bestMatch: { buffer: Buffer; width: number; height: number; q: number } | null = null;
      let smallestAttempt: { buffer: Buffer; width: number; height: number; q: number } | null =
        null;

      for (let i = 0; i < 7; i++) {
        const mid = Math.round((low + high) / 2);
        const pngCols = effectiveOptions.format === 'png' ? (mid < 45 ? 64 : mid < 70 ? 128 : 256) : undefined;
        const attempt = await encodeSingle(
          baseBuffer,
          isSvg,
          origWidth,
          origHeight,
          hasAlpha,
          effectiveOptions,
          mid,
          scalePct,
          pngCols
        );

        if (!smallestAttempt || attempt.buffer.length < smallestAttempt.buffer.length) {
          smallestAttempt = { ...attempt, q: mid };
        }

        if (attempt.buffer.length <= targetBytes) {
          bestMatch = { ...attempt, q: mid };
          low = mid + 1;
        } else {
          high = mid - 1;
        }
        if (low > high) break;
      }

      return { bestMatch, smallestAttempt };
    };

    // First try keeping 100% of requested resolution
    const fullRes = await searchAtScale(undefined);
    if (fullRes.bestMatch) {
      finalBuffer = fullRes.bestMatch.buffer;
      finalWidth = fullRes.bestMatch.width;
      finalHeight = fullRes.bestMatch.height;
      resolvedQuality = fullRes.bestMatch.q;
      targetMet = true;
    } else if (options.allowAutoScaleForTarget && options.resizeMode !== 'photo') {
      // Gently step down scale while searching for best quality
      let found = false;
      let lastSmallest = fullRes.smallestAttempt!;
      for (const pct of [85, 72, 60, 48, 36, 25]) {
        const res = await searchAtScale(pct);
        if (res.smallestAttempt) lastSmallest = res.smallestAttempt;
        if (res.bestMatch) {
          finalBuffer = res.bestMatch.buffer;
          finalWidth = res.bestMatch.width;
          finalHeight = res.bestMatch.height;
          resolvedQuality = res.bestMatch.q;
          autoScaledPercent = pct;
          targetMet = true;
          found = true;
          break;
        }
      }
      if (!found) {
        finalBuffer = lastSmallest.buffer;
        finalWidth = lastSmallest.width;
        finalHeight = lastSmallest.height;
        resolvedQuality = lastSmallest.q;
        autoScaledPercent = 25;
        targetMet = finalBuffer.length <= targetBytes;
      }
    } else {
      const fallback = fullRes.smallestAttempt!;
      finalBuffer = fallback.buffer;
      finalWidth = fallback.width;
      finalHeight = fallback.height;
      resolvedQuality = fallback.q;
      targetMet = finalBuffer.length <= targetBytes;
    }
  } else {
    const out = await encodeSingle(
      baseBuffer,
      isSvg,
      origWidth,
      origHeight,
      hasAlpha,
      options
    );
    finalBuffer = out.buffer;
    finalWidth = out.width;
    finalHeight = out.height;
  }

  const compressedSize = finalBuffer.length;
  const savedBytes = originalSize - compressedSize;
  const savedPercent = originalSize > 0 ? Number(((savedBytes / originalSize) * 100).toFixed(1)) : 0;
  const fmtInfo = FORMAT_INFO[options.format];

  return {
    buffer: finalBuffer,
    meta: {
      originalSize,
      compressedSize,
      savedBytes,
      savedPercent,
      originalWidth: origWidth,
      originalHeight: origHeight,
      width: finalWidth,
      height: finalHeight,
      format: options.format,
      extension: fmtInfo.ext,
      mimeType: fmtInfo.mime,
      resolvedQuality,
      autoScaledPercent,
      targetMet,
      durationMs: Math.round(performance.now() - startTime),
    },
  };
}
