import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { stripExtension } from './format';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RasterizedPdfPage {
  pageNumber: number;
  totalPages: number;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

export async function inspectPdf(file: File): Promise<{ numPages: number }> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;
  const numPages = doc.numPages;
  await loadingTask.destroy();
  return { numPages };
}

export function parsePageRange(input: string, maxPages: number): number[] {
  const trimmed = input.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return Array.from({ length: maxPages }, (_, i) => i + 1);
  }
  const set = new Set<number>();
  for (const part of trimmed.split(',')) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes('-')) {
      const [startStr, endStr] = seg.split('-');
      const start = Math.max(1, Math.min(maxPages, parseInt(startStr, 10) || 1));
      const end = Math.max(1, Math.min(maxPages, parseInt(endStr, 10) || maxPages));
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p++) set.add(p);
    } else {
      const p = parseInt(seg, 10);
      if (Number.isFinite(p) && p >= 1 && p <= maxPages) {
        set.add(p);
      }
    }
  }
  const sorted = Array.from(set).sort((a, b) => a - b);
  return sorted.length ? sorted : [1];
}

export async function rasterizePdfPages(
  file: File,
  dpi = 200,
  pageNumbers?: number[],
  onProgress?: (current: number, total: number) => void
): Promise<RasterizedPdfPage[]> {
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const doc = await loadingTask.promise;

  const totalPages = doc.numPages;
  const targets =
    pageNumbers && pageNumbers.length
      ? pageNumbers.filter((p) => p >= 1 && p <= totalPages)
      : Array.from({ length: totalPages }, (_, i) => i + 1);

  const scale = dpi / 72;
  const stem = stripExtension(file.name);
  const results: RasterizedPdfPage[] = [];

  try {
    for (let i = 0; i < targets.length; i++) {
      const pageNum = targets[i];
      onProgress?.(i + 1, targets.length);

      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      // Cap extreme canvas dimensions so browser never crashes on huge architectural sheets
      const maxDim = 4800;
      const clampRatio = Math.min(1, maxDim / Math.max(viewport.width, viewport.height));
      const finalViewport = clampRatio < 1 ? page.getViewport({ scale: scale * clampRatio }) : viewport;

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(finalViewport.width));
      canvas.height = Math.max(1, Math.round(finalViewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Could not initialize 2D canvas for PDF rendering.');

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport: finalViewport,
      }).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode rendered PDF page.'))),
          'image/png'
        );
      });

      const suffix = totalPages > 1 ? `-page-${String(pageNum).padStart(2, '0')}` : '';
      const pageFile = new File([blob], `${stem}${suffix}.png`, { type: 'image/png' });
      const previewUrl = URL.createObjectURL(blob);

      results.push({
        pageNumber: pageNum,
        totalPages,
        file: pageFile,
        previewUrl,
        width: canvas.width,
        height: canvas.height,
      });

      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  return results;
}

/**
 * Renders page 1 of a compressed PDF output blob to an image object URL
 * so the Before/After split slider still works seamlessly for PDF export!
 */
export async function renderPdfBlobPreview(pdfBlob: Blob): Promise<string | undefined> {
  try {
    const data = new Uint8Array(await pdfBlob.arrayBuffer());
    const loadingTask = pdfjsLib.getDocument({ data });
    const doc = await loadingTask.promise;
    try {
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return undefined;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const imgBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      page.cleanup();
      return imgBlob ? URL.createObjectURL(imgBlob) : undefined;
    } finally {
      await loadingTask.destroy();
    }
  } catch {
    return undefined;
  }
}
