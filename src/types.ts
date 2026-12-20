import type { CompressionMeta, CompressionOptions } from '../shared/types';

export type ItemStatus = 'pending' | 'compressing' | 'done' | 'error';

export type SourceKind = 'image' | 'screenshot' | 'pdf-page';

export interface QueueItem {
  id: string;
  name: string;
  sourceKind: SourceKind;
  file: File;
  originalSize: number;
  originalUrl: string;
  // For PDF pages so user can adjust DPI later
  pdfSourceFile?: File;
  pdfPageNumber?: number;
  pdfTotalPages?: number;
  pdfDpi?: number;
  // Compression state
  options: CompressionOptions;
  status: ItemStatus;
  error?: string;
  compressedBlob?: Blob;
  compressedUrl?: string;
  previewUrl?: string; // Renderable preview URL (especially for PDF outputs)
  meta?: CompressionMeta;
}

export interface PendingPdfImport {
  file: File;
  numPages: number;
}
