import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Layers,
  Upload,
  ClipboardPaste,
  Archive,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { CompressionOptions, DEFAULT_OPTIONS, OutputFormat } from '../shared/types';
import type { PendingPdfImport, QueueItem, SourceKind } from './types';
import { DropZone } from './components/DropZone';
import { QueueSidebar } from './components/QueueSidebar';
import { CompareViewer } from './components/CompareViewer';
import { ControlPanel } from './components/ControlPanel';
import { PdfImportModal } from './components/PdfImportModal';
import { compressFileApi } from './utils/api';
import { CROP_KEYS } from '../shared/photo';
import {
  buildOutputFilename,
  exportItemsAsCombinedPdf,
  exportItemsAsZip,
  formatBytes,
  triggerDownload,
} from './utils/format';
import { inspectPdf, rasterizePdfPages } from './utils/pdf';
import { isTauriRuntime } from './utils/tauri';

let idCounter = 1;
function nextId(): string {
  return `item-${Date.now()}-${idCounter++}`;
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function pickInitialFormat(file: File, sourceKind: SourceKind): OutputFormat {
  if (sourceKind === 'screenshot' || sourceKind === 'pdf-page') return 'png';
  const ext = file.name.toLowerCase().split('.').pop() || '';
  if (ext === 'jpg') return 'jpg';
  if (ext === 'jpeg' || ext === 'heic' || ext === 'heif') return 'jpeg';
  if (ext === 'webp') return 'webp';
  if (ext === 'avif') return 'avif';
  return 'png';
}

export default function App() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [globalOptions, setGlobalOptions] = useState<CompressionOptions>({
    ...DEFAULT_OPTIONS,
    format: 'png',
  });
  const [userCustomizedFormat, setUserCustomizedFormat] = useState(false);
  const [applyToAll, setApplyToAll] = useState(true);
  const [windowDragging, setWindowDragging] = useState(false);
  const [pdfProgress, setPdfProgress] = useState<string | null>(null);
  const [pendingPdf, setPendingPdf] = useState<PendingPdfImport | null>(null);
  const [exportingBatch, setExportingBatch] = useState(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const abortMapRef = useRef<Map<string, AbortController>>(new Map());
  const debounceMapRef = useRef<Map<string, number>>(new Map());
  const itemsRef = useRef<QueueItem[]>(items);
  itemsRef.current = items;

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const runCompressionForItem = useCallback(
    (itemId: string, file: File, options: CompressionOptions, originalSize: number, delayMs = 0) => {
      const prevTimer = debounceMapRef.current.get(itemId);
      if (prevTimer) window.clearTimeout(prevTimer);

      const execute = async () => {
        const prevAbort = abortMapRef.current.get(itemId);
        if (prevAbort) prevAbort.abort();

        const controller = new AbortController();
        abortMapRef.current.set(itemId, controller);

        setItems((prev) =>
          prev.map((it) =>
            it.id === itemId ? { ...it, status: 'compressing', error: undefined } : it
          )
        );

        try {
          const result = await compressFileApi(file, options, originalSize, controller.signal);

          setItems((prev) =>
            prev.map((it) => {
              if (it.id !== itemId) return it;
              if (it.compressedUrl) URL.revokeObjectURL(it.compressedUrl);
              if (it.previewUrl && it.previewUrl !== it.compressedUrl) {
                URL.revokeObjectURL(it.previewUrl);
              }
              return {
                ...it,
                status: 'done',
                compressedBlob: result.blob,
                compressedUrl: result.url,
                previewUrl: result.previewUrl,
                meta: result.meta,
                error: undefined,
              };
            })
          );
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
          const message = err instanceof Error ? err.message : 'Compression failed';
          setItems((prev) =>
            prev.map((it) => (it.id === itemId ? { ...it, status: 'error', error: message } : it))
          );
        }
      };

      if (delayMs > 0) {
        const timer = window.setTimeout(execute, delayMs);
        debounceMapRef.current.set(itemId, timer);
      } else {
        execute();
      }
    },
    []
  );

  const enqueueRasterItems = useCallback(
    (newEntries: QueueItem[]) => {
      if (!newEntries.length) return;
      setItems((prev) => [...prev, ...newEntries]);
      setSelectedId((prev) => prev ?? newEntries[0].id);

      for (const entry of newEntries) {
        runCompressionForItem(entry.id, entry.file, entry.options, entry.originalSize, 0);
      }
    },
    [runCompressionForItem]
  );

  const importPdfWithSettings = useCallback(
    async (file: File, dpi: number, pageNumbers?: number[]) => {
      try {
        setPdfProgress(`Rendering ${file.name} at ${dpi} DPI…`);
        const pages = await rasterizePdfPages(file, dpi, pageNumbers, (cur, total) => {
          setPdfProgress(`Rendering ${file.name} — page ${cur}/${total} (${dpi} DPI)…`);
        });

        const newItems: QueueItem[] = pages.map((p) => {
          const opts: CompressionOptions = userCustomizedFormat
            ? { ...globalOptions }
            : { ...globalOptions, format: pickInitialFormat(p.file, 'pdf-page') };
          return {
            id: nextId(),
            name: p.file.name,
            sourceKind: 'pdf-page',
            file: p.file,
            originalSize: p.file.size,
            originalUrl: p.previewUrl,
            pdfSourceFile: file,
            pdfPageNumber: p.pageNumber,
            pdfTotalPages: p.totalPages,
            pdfDpi: dpi,
            options: opts,
            status: 'pending',
          };
        });

        enqueueRasterItems(newItems);
        showToast(
          `Imported ${pages.length} PDF ${pages.length === 1 ? 'page' : 'pages'} at ${dpi} DPI`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to read PDF file', 'error');
      } finally {
        setPdfProgress(null);
      }
    },
    [enqueueRasterItems, globalOptions, showToast, userCustomizedFormat]
  );

  const handleFilesSelected = useCallback(
    async (incomingFiles: File[], sourceHint?: 'image' | 'screenshot') => {
      const rasterQueue: QueueItem[] = [];
      const pdfQueue: File[] = [];

      for (const file of incomingFiles) {
        if (isPdfFile(file)) {
          pdfQueue.push(file);
        } else {
          const kind: SourceKind = sourceHint ?? 'image';
          const opts: CompressionOptions = userCustomizedFormat
            ? { ...globalOptions }
            : { ...globalOptions, format: pickInitialFormat(file, kind) };

          rasterQueue.push({
            id: nextId(),
            name: file.name || `image-${Date.now()}.png`,
            sourceKind: kind,
            file,
            originalSize: file.size,
            originalUrl: URL.createObjectURL(file),
            options: opts,
            status: 'pending',
          });
        }
      }

      if (rasterQueue.length) {
        enqueueRasterItems(rasterQueue);
      }

      for (const pdfFile of pdfQueue) {
        try {
          const { numPages } = await inspectPdf(pdfFile);
          if (numPages > 8) {
            setPendingPdf({ file: pdfFile, numPages });
          } else {
            await importPdfWithSettings(pdfFile, 200);
          }
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Could not open PDF', 'error');
        }
      }
    },
    [enqueueRasterItems, globalOptions, importPdfWithSettings, showToast, userCustomizedFormat]
  );

  // Global Cmd+V / Ctrl+V screenshot paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const clipItems = e.clipboardData?.items;
      if (!clipItems) return;

      const files: File[] = [];
      for (let i = 0; i < clipItems.length; i++) {
        const ci = clipItems[i];
        if (ci.kind === 'file') {
          const f = ci.getAsFile();
          if (f) {
            const stamp = new Date()
              .toISOString()
              .replace(/[:.]/g, '-')
              .slice(0, 19);
            const ext = f.type.split('/')[1] || 'png';
            const named = new File(
              [f],
              f.name && f.name !== 'image.png' ? f.name : `screenshot-${stamp}.${ext}`,
              { type: f.type }
            );
            files.push(named);
          }
        }
      }

      if (files.length) {
        e.preventDefault();
        handleFilesSelected(files, 'screenshot');
        showToast(
          `Pasted ${files.length === 1 ? 'screenshot' : `${files.length} items`} from clipboard`
        );
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFilesSelected, showToast]);

  // Global drag-and-drop overlay anywhere in app
  useEffect(() => {
    let dragDepth = 0;
    const onDragEnter = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        dragDepth++;
        setWindowDragging(true);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault();
      }
    };
    const onDragLeave = () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setWindowDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepth = 0;
      setWindowDragging(false);
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length && itemsRef.current.length > 0) {
        handleFilesSelected(files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [handleFilesSelected]);

  const handlePasteButton = useCallback(async () => {
    if (!navigator.clipboard || !navigator.clipboard.read) {
      showToast('Press ⌘V (or Ctrl+V) anywhere to paste a screenshot.');
      return;
    }
    try {
      const clipboardItems = await navigator.clipboard.read();
      const files: File[] = [];
      for (const ci of clipboardItems) {
        const imageType = ci.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await ci.getType(imageType);
          const ext = imageType.split('/')[1] || 'png';
          const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          files.push(new File([blob], `screenshot-${stamp}.${ext}`, { type: imageType }));
        }
      }
      if (files.length) {
        handleFilesSelected(files, 'screenshot');
        showToast('Pasted screenshot from clipboard');
      } else {
        showToast('No image found in clipboard — copy a screenshot first, then press ⌘V.');
      }
    } catch {
      showToast('Press ⌘V (or Ctrl+V) anywhere to paste a screenshot.');
    }
  }, [handleFilesSelected, showToast]);

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedId) ?? items[0] ?? null,
    [items, selectedId]
  );

  const handleChangeOptions = useCallback(
    (patch: Partial<CompressionOptions>) => {
      if (patch.format) setUserCustomizedFormat(true);
      // A crop position belongs to one photo, whatever "apply to all" says.
      const isCrop = CROP_KEYS.some((key) => key in patch);
      if (!isCrop) setGlobalOptions((prev) => ({ ...prev, ...patch }));

      const targetIds = applyToAll && !isCrop
        ? itemsRef.current.map((it) => it.id)
        : selectedItem
          ? [selectedItem.id]
          : [];

      setItems((prev) =>
        prev.map((it) => {
          if (!targetIds.includes(it.id)) return it;
          const nextOpts = { ...it.options, ...patch };
          runCompressionForItem(it.id, it.file, nextOpts, it.originalSize, 180);
          return { ...it, options: nextOpts };
        })
      );
    },
    [applyToAll, runCompressionForItem, selectedItem]
  );

  const handleChangePdfDpi = useCallback(
    async (dpi: number) => {
      if (!selectedItem?.pdfSourceFile || !selectedItem.pdfPageNumber) return;
      const targetId = selectedItem.id;
      const sourceFile = selectedItem.pdfSourceFile;
      const pageNum = selectedItem.pdfPageNumber;

      try {
        setPdfProgress(`Re-rendering page ${pageNum} at ${dpi} DPI…`);
        const [rendered] = await rasterizePdfPages(sourceFile, dpi, [pageNum]);
        if (!rendered) return;

        setItems((prev) =>
          prev.map((it) => {
            if (it.id !== targetId) return it;
            URL.revokeObjectURL(it.originalUrl);
            runCompressionForItem(it.id, rendered.file, it.options, rendered.file.size, 0);
            return {
              ...it,
              file: rendered.file,
              originalSize: rendered.file.size,
              originalUrl: rendered.previewUrl,
              pdfDpi: dpi,
              status: 'compressing',
            };
          })
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to change PDF DPI', 'error');
      } finally {
        setPdfProgress(null);
      }
    },
    [runCompressionForItem, selectedItem, showToast]
  );

  const handleRemove = useCallback((id: string) => {
    abortMapRef.current.get(id)?.abort();
    abortMapRef.current.delete(id);
    const t = debounceMapRef.current.get(id);
    if (t) window.clearTimeout(t);
    debounceMapRef.current.delete(id);

    setItems((prev) => {
      const victim = prev.find((it) => it.id === id);
      if (victim) {
        URL.revokeObjectURL(victim.originalUrl);
        if (victim.compressedUrl) URL.revokeObjectURL(victim.compressedUrl);
        if (victim.previewUrl && victim.previewUrl !== victim.compressedUrl) {
          URL.revokeObjectURL(victim.previewUrl);
        }
      }
      const next = prev.filter((it) => it.id !== id);
      setSelectedId((cur) => (cur === id ? next[0]?.id ?? null : cur));
      return next;
    });
  }, []);

  const handleClearAll = useCallback(() => {
    for (const ctrl of abortMapRef.current.values()) ctrl.abort();
    abortMapRef.current.clear();
    for (const t of debounceMapRef.current.values()) window.clearTimeout(t);
    debounceMapRef.current.clear();

    for (const it of itemsRef.current) {
      URL.revokeObjectURL(it.originalUrl);
      if (it.compressedUrl) URL.revokeObjectURL(it.compressedUrl);
      if (it.previewUrl && it.previewUrl !== it.compressedUrl) {
        URL.revokeObjectURL(it.previewUrl);
      }
    }
    setItems([]);
    setSelectedId(null);
  }, []);

  const handleDownloadOne = useCallback(
    async (item: QueueItem) => {
      if (!item.compressedBlob) return;
      try {
        const filename = buildOutputFilename(item);
        const saved = await triggerDownload(item.compressedBlob, filename);
        if (saved && isTauriRuntime()) {
          showToast(`Saved ${filename}`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Save failed', 'error');
      }
    },
    [showToast]
  );

  const handleDownloadZip = useCallback(async () => {
    try {
      setExportingBatch(true);
      const saved = await exportItemsAsZip(itemsRef.current);
      if (saved) showToast('Exported all compressed files as ZIP');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'ZIP export failed', 'error');
    } finally {
      setExportingBatch(false);
    }
  }, [showToast]);

  const handleDownloadCombinedPdf = useCallback(async () => {
    try {
      setExportingBatch(true);
      const saved = await exportItemsAsCombinedPdf(itemsRef.current);
      if (saved) showToast('Exported combined compressed PDF');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF merge failed', 'error');
    } finally {
      setExportingBatch(false);
    }
  }, [showToast]);

  // Global aggregate stats
  const totals = useMemo(() => {
    let orig = 0;
    let comp = 0;
    let ready = 0;
    for (const it of items) {
      orig += it.meta?.originalSize ?? it.originalSize;
      if (it.status === 'done' && it.meta) {
        comp += it.meta.compressedSize;
        ready++;
      }
    }
    const savedPct = orig > 0 && ready > 0 ? Number((((orig - comp) / orig) * 100).toFixed(1)) : 0;
    return { orig, comp, ready, savedPct };
  }, [items]);

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F6F6F3] text-[#111318]">
      {/* Top Studio Header */}
      <header className="h-14 shrink-0 px-4 sm:px-5 bg-white border-b border-zinc-200/80 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#111318] text-white flex items-center justify-center shadow-xs">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-zinc-950">CrispPress</span>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-zinc-100 text-[10px] font-mono-num font-semibold text-zinc-600 uppercase">
                {isTauriRuntime() ? 'Rust Native' : 'Studio'}
              </span>
            </div>
            <p className="hidden md:block text-[11px] text-zinc-500 leading-none mt-0.5">
              High-resolution image, screenshot &amp; PDF compression
            </p>
          </div>
        </div>

        {/* Center/Right summary pill when queue is active */}
        <div className="flex items-center gap-2.5">
          {items.length > 0 && totals.ready > 0 && (
            <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-100/90 border border-zinc-200/80 text-xs font-mono-num">
              <span className="text-zinc-500">
                {totals.ready}/{items.length} ready
              </span>
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-600">{formatBytes(totals.orig)}</span>
              <span className="text-zinc-400">→</span>
              <span className="font-semibold text-zinc-950">{formatBytes(totals.comp)}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  totals.savedPct >= 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {totals.savedPct >= 0 ? `-${totals.savedPct}%` : `+${Math.abs(totals.savedPct)}%`}
              </span>
            </div>
          )}

          {items.length === 0 ? (
            <button
              type="button"
              onClick={handlePasteButton}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 text-xs font-medium text-zinc-800 border border-zinc-200/80 transition-colors cursor-pointer"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Paste ⌘V
            </button>
          ) : (
            <button
              type="button"
              disabled={totals.ready === 0 || exportingBatch}
              onClick={() =>
                items.length === 1 && selectedItem
                  ? handleDownloadOne(selectedItem)
                  : handleDownloadZip()
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#111318] hover:bg-zinc-800 disabled:bg-zinc-300 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
            >
              {exportingBatch ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Archive className="w-3.5 h-3.5" />
              )}
              {items.length === 1 ? 'Export File' : `Export All (${totals.ready})`}
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      {items.length === 0 ? (
        <DropZone onFilesSelected={handleFilesSelected} onPasteClick={handlePasteButton} />
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          <QueueSidebar
            items={items}
            selectedId={selectedItem?.id ?? null}
            onSelect={setSelectedId}
            onAddFiles={(files) => handleFilesSelected(files)}
            onPasteClick={handlePasteButton}
            onRemove={handleRemove}
            onClearAll={handleClearAll}
            onDownloadOne={handleDownloadOne}
          />

          <div className="flex-1 flex flex-col md:flex-row min-h-0 min-w-0 overflow-hidden">
            {selectedItem && <CompareViewer item={selectedItem} onChangeOptions={handleChangeOptions} />}

            {selectedItem && (
              <ControlPanel
                item={selectedItem}
                totalItems={items.length}
                readyCount={totals.ready}
                applyToAll={applyToAll}
                onToggleApplyToAll={setApplyToAll}
                onChangeOptions={handleChangeOptions}
                onChangePdfDpi={
                  selectedItem.sourceKind === 'pdf-page' ? handleChangePdfDpi : undefined
                }
                onDownloadSelected={() => handleDownloadOne(selectedItem)}
                onDownloadZip={handleDownloadZip}
                onDownloadCombinedPdf={handleDownloadCombinedPdf}
                exportingBatch={exportingBatch}
              />
            )}
          </div>
        </div>
      )}

      {/* Global Drag Overlay (when workspace already has items) */}
      {windowDragging && items.length > 0 && (
        <div className="fixed inset-0 z-40 bg-blue-600/10 backdrop-blur-[2px] border-4 border-dashed border-blue-600 m-3 rounded-2xl flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-2xl bg-white shadow-xl border border-blue-200 flex items-center gap-3">
            <Upload className="w-5 h-5 text-blue-600" />
            <span className="text-sm font-semibold text-zinc-900">
              Drop files or PDFs to add to queue
            </span>
          </div>
        </div>
      )}

      {/* PDF Progress Banner */}
      {pdfProgress && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-zinc-950 text-white text-xs font-medium shadow-xl flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
          {pdfProgress}
        </div>
      )}

      {/* Toast Notification */}
      {toast && !pdfProgress && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full text-xs font-medium shadow-xl flex items-center gap-2 ${
            toast.kind === 'error' ? 'bg-red-600 text-white' : 'bg-zinc-950 text-white'
          }`}
        >
          {toast.kind === 'error' ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          {toast.text}
        </div>
      )}

      {/* Large Multi-Page PDF Import Modal */}
      {pendingPdf && (
        <PdfImportModal
          pending={pendingPdf}
          onCancel={() => setPendingPdf(null)}
          onConfirm={(file, dpi, pages) => {
            setPendingPdf(null);
            importPdfWithSettings(file, dpi, pages);
          }}
        />
      )}
    </div>
  );
}
