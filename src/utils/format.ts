import JSZip from 'jszip';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import type { QueueItem } from '../types';
import { base64ToUint8Array, blobToBase64, isTauriRuntime } from './tauri';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0) return filename;
  return filename.slice(0, idx);
}

export function buildOutputFilename(item: QueueItem): string {
  const base = stripExtension(item.name);
  const ext = item.meta?.extension || item.options.format;
  return `${base}.${ext}`;
}

export async function triggerDownload(blob: Blob, filename: string): Promise<boolean> {
  if (isTauriRuntime()) {
    const ext = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() : undefined;
    const path = await save({
      defaultPath: filename,
      filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined,
    });
    if (!path) return false;
    const dataBase64 = await blobToBase64(blob);
    await invoke('save_file_bytes', { path, dataBase64 });
    return true;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export async function exportItemsAsZip(items: QueueItem[]): Promise<boolean> {
  const ready = items.filter((it) => it.status === 'done' && it.compressedBlob);
  if (!ready.length) return false;

  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const item of ready) {
    let filename = buildOutputFilename(item);
    const count = usedNames.get(filename) ?? 0;
    if (count > 0) {
      const dot = filename.lastIndexOf('.');
      const stem = dot > 0 ? filename.slice(0, dot) : filename;
      const ext = dot > 0 ? filename.slice(dot) : '';
      filename = `${stem}-${count + 1}${ext}`;
    }
    usedNames.set(buildOutputFilename(item), count + 1);
    zip.file(filename, item.compressedBlob!);
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });
  return triggerDownload(zipBlob, `crisppress-export-${ready.length}-files.zip`);
}

export async function exportItemsAsCombinedPdf(items: QueueItem[]): Promise<boolean> {
  const ready = items.filter((it) => it.status === 'done' && it.compressedBlob);
  if (!ready.length) return false;

  if (isTauriRuntime()) {
    const imagesBase64: string[] = [];
    for (const item of ready) {
      const blobToSend = item.meta?.format === 'pdf' ? item.file : item.compressedBlob!;
      imagesBase64.push(await blobToBase64(blobToSend));
    }
    const pdfBase64 = await invoke<string>('export_combined_pdf', { imagesBase64 });
    const pdfBlob = new Blob([base64ToUint8Array(pdfBase64)], { type: 'application/pdf' });
    return triggerDownload(pdfBlob, `crisppress-combined-${ready.length}-pages.pdf`);
  }

  const form = new FormData();
  for (const item of ready) {
    const blobToSend = item.meta?.format === 'pdf' ? item.file : item.compressedBlob!;
    const name = buildOutputFilename(item);
    form.append('files', blobToSend, name);
  }

  const res = await fetch('/api/export-pdf', {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'PDF export failed' }));
    throw new Error(err.error || 'PDF export failed');
  }

  const pdfBlob = await res.blob();
  return triggerDownload(pdfBlob, `crisppress-combined-${ready.length}-pages.pdf`);
}
