import { invoke } from '@tauri-apps/api/core';
import type { CompressionMeta, CompressionOptions } from '../../shared/types';
import { renderPdfBlobPreview } from './pdf';
import { base64ToUint8Array, blobToBase64, isTauriRuntime } from './tauri';

export interface ApiCompressResponse {
  blob: Blob;
  url: string;
  previewUrl?: string;
  meta: CompressionMeta;
}

interface TauriCompressResult {
  dataBase64: string;
  meta: CompressionMeta;
}

export async function compressFileApi(
  file: File,
  options: CompressionOptions,
  originalSizeOverride?: number,
  signal?: AbortSignal
): Promise<ApiCompressResponse> {
  if (isTauriRuntime()) {
    const dataBase64 = await blobToBase64(file);
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const res = await invoke<TauriCompressResult>('compress_image', {
      dataBase64,
      filename: file.name || 'image.png',
      options,
      originalSizeOverride:
        originalSizeOverride && originalSizeOverride > 0 ? originalSizeOverride : null,
    });

    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const bytes = base64ToUint8Array(res.dataBase64);
    const blob = new Blob([bytes], { type: res.meta.mimeType });
    const url = URL.createObjectURL(blob);

    let previewUrl: string | undefined = url;
    if (res.meta.format === 'pdf') {
      previewUrl = await renderPdfBlobPreview(blob);
    } else if (res.meta.format === 'tiff') {
      previewUrl = undefined;
    }

    return { blob, url, previewUrl, meta: res.meta };
  }

  const form = new FormData();
  form.append('file', file, file.name);
  form.append('options', JSON.stringify(options));
  if (originalSizeOverride && originalSizeOverride > 0) {
    form.append('originalSize', String(originalSizeOverride));
  }

  const res = await fetch('/api/compress', {
    method: 'POST',
    body: form,
    signal,
  });

  if (!res.ok) {
    let msg = `Compression failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) msg = json.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const metaHeader = res.headers.get('X-Compression-Meta');
  if (!metaHeader) {
    throw new Error('Missing compression metadata from server.');
  }

  const meta = JSON.parse(metaHeader) as CompressionMeta;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);

  let previewUrl: string | undefined = url;
  if (meta.format === 'pdf') {
    previewUrl = await renderPdfBlobPreview(blob);
  } else if (meta.format === 'tiff') {
    previewUrl = undefined;
  }

  return { blob, url, previewUrl, meta };
}
