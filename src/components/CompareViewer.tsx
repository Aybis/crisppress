import React, { useRef, useState } from 'react';
import {
  Columns2,
  SplitSquareHorizontal,
  Eye,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Grid,
  Sun,
  Moon,
  FileCheck2,
} from 'lucide-react';
import type { QueueItem } from '../types';
import { formatBytes } from '../utils/format';
import type { CompressionOptions } from '../../shared/types';
import { CropEditor } from './CropEditor';

interface CompareViewerProps {
  item: QueueItem;
  onChangeOptions: (patch: Partial<CompressionOptions>) => void;
}

type ViewMode = 'split' | 'side' | 'output';
type ZoomMode = 'fit' | '50' | '100' | '200';
type BackdropMode = 'checker' | 'light' | 'dark';

export const CompareViewer: React.FC<CompareViewerProps> = ({ item, onChangeOptions }) => {
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [backdrop, setBackdrop] = useState<BackdropMode>('checker');
  const [splitPct, setSplitPct] = useState(50);
  const [showResult, setShowResult] = useState(false);
  // A cropped output no longer lines up with the original, so pas foto mode
  // swaps the comparison views for the crop frame and the finished photo.
  const isPhoto = item.options.resizeMode === 'photo';

  const stageRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const updateSplitFromClientX = (clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(1, Math.min(99, pct)));
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    draggingRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const backdropClass =
    backdrop === 'checker'
      ? 'bg-checkerboard'
      : backdrop === 'dark'
        ? 'bg-[#16181d]'
        : 'bg-white';

  const meta = item.meta;
  const outputSrc = item.previewUrl;
  const canRenderOutput = Boolean(outputSrc);
  const savedPositive = (meta?.savedPercent ?? 0) >= 0;

  const imgZoomStyle: React.CSSProperties =
    zoom === 'fit'
      ? { maxWidth: '100%', maxHeight: '100%', width: 'auto', height: 'auto' }
      : {
          width: meta ? `${Math.round((meta.originalWidth * Number(zoom)) / 100)}px` : undefined,
          maxWidth: 'none',
          maxHeight: 'none',
        };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-studio-dots relative overflow-hidden">
      {/* Top Floating Metrics & View Controls Bar */}
      <div className="px-4 py-2.5 bg-white/90 backdrop-blur-md border-b border-zinc-200/80 flex flex-wrap items-center justify-between gap-2 z-10">
        {/* Left: Stats summary */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-mono-num">
            <span className="px-2 py-1 rounded-md bg-zinc-100 text-zinc-700 font-medium">
              {formatBytes(meta?.originalSize ?? item.originalSize)}
            </span>
            <span className="text-zinc-400">→</span>
            {item.status === 'compressing' ? (
              <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-blue-50 text-blue-700 font-medium">
                <Loader2 className="w-3 h-3 animate-spin" />
                Optimizing…
              </span>
            ) : meta ? (
              <>
                <span className="px-2 py-1 rounded-md bg-zinc-900 text-white font-semibold">
                  {formatBytes(meta.compressedSize)}
                </span>
                <span
                  className={`px-2 py-1 rounded-md font-semibold ${
                    savedPositive
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                      : 'bg-amber-50 text-amber-700 border border-amber-200/70'
                  }`}
                >
                  {savedPositive ? `-${meta.savedPercent}%` : `+${Math.abs(meta.savedPercent)}%`}
                </span>
              </>
            ) : null}
          </div>

          {meta && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-zinc-500 font-mono-num pl-1 border-l border-zinc-200">
              <span>
                {meta.width}×{meta.height}
              </span>
              {meta.width !== meta.originalWidth && (
                <span className="text-zinc-400">
                  (from {meta.originalWidth}×{meta.originalHeight})
                </span>
              )}
              <span className="text-zinc-300">·</span>
              <span>{meta.durationMs}ms</span>
            </span>
          )}
        </div>

        {/* Right: View controls */}
        <div className="flex items-center gap-2">
          {isPhoto && (
            <div className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 border border-zinc-200/70">
              {[false, true].map((result) => (
                <button
                  key={String(result)}
                  type="button"
                  onClick={() => setShowResult(result)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    showResult === result ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                  }`}
                >
                  {result ? 'Hasil' : 'Atur Crop'}
                </button>
              ))}
            </div>
          )}

          {/* View mode */}
          <div hidden={isPhoto} className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 border border-zinc-200/70">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              title="Split comparison slider"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'split'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Split</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('side')}
              title="Side-by-side comparison"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'side'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Side</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('output')}
              title="Output only"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'output'
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Output</span>
            </button>
          </div>

          {/* Zoom controls */}
          <div className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 border border-zinc-200/70 text-xs font-mono-num">
            {(['fit', '50', '100', '200'] as ZoomMode[]).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  zoom === z
                    ? 'bg-white text-zinc-950 shadow-xs font-semibold'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {z === 'fit' ? 'Fit' : `${z}%`}
              </button>
            ))}
          </div>

          {/* Backdrop toggle */}
          <div className="hidden sm:inline-flex items-center rounded-lg bg-zinc-100 p-0.5 border border-zinc-200/70">
            <button
              type="button"
              onClick={() => setBackdrop('checker')}
              title="Transparency checkerboard"
              className={`p-1.5 rounded-md cursor-pointer ${
                backdrop === 'checker' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBackdrop('light')}
              title="Light canvas"
              className={`p-1.5 rounded-md cursor-pointer ${
                backdrop === 'light' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setBackdrop('dark')}
              title="Dark canvas"
              className={`p-1.5 rounded-md cursor-pointer ${
                backdrop === 'dark' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-500'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Canvas Stage */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-5 sm:p-8 relative">
        {item.status === 'error' ? (
          <div className="max-w-md rounded-2xl bg-white border border-red-200 p-6 text-center shadow-sm">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-zinc-900">Compression failed</h3>
            <p className="mt-1 text-xs text-zinc-600">{item.error || 'Unknown error occurred.'}</p>
          </div>
        ) : isPhoto && !showResult ? (
          <CropEditor key={item.id} item={item} onChange={onChangeOptions} />
        ) : isPhoto && outputSrc ? (
          <img
            src={outputSrc}
            alt="Hasil pas foto"
            className="max-w-full max-h-full object-contain shadow-lg"
            style={zoom === 'fit' ? undefined : imgZoomStyle}
          />
        ) : meta && meta.format === 'tiff' && !canRenderOutput ? (
          <div className="max-w-lg w-full rounded-2xl bg-white border border-zinc-200 p-6 shadow-sm text-center">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <FileCheck2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-zinc-950">
              TIFF Ready ({formatBytes(meta.compressedSize)})
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              Browsers do not natively render TIFF previews, but your file is compressed and ready to
              download at {meta.width}×{meta.height}.
            </p>
            <div className="mt-4 rounded-xl overflow-hidden border border-zinc-200 bg-checkerboard max-h-72 flex items-center justify-center">
              <img
                src={item.originalUrl}
                alt={item.name}
                className="max-h-72 object-contain"
              />
            </div>
          </div>
        ) : viewMode === 'split' ? (
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative select-none rounded-xl overflow-hidden shadow-lg border border-zinc-300/80 cursor-ew-resize ${backdropClass} ${
              zoom === 'fit' ? 'max-w-full max-h-full flex items-center justify-center' : ''
            }`}
            style={{ touchAction: 'none' }}
          >
            {/* Base layer: Compressed output (or original while first compressing) */}
            <img
              src={outputSrc || item.originalUrl}
              alt="Compressed preview"
              draggable={false}
              style={imgZoomStyle}
              className="block object-contain pointer-events-none"
            />

            {/* Top clipped layer: Original */}
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            >
              <img
                src={item.originalUrl}
                alt="Original"
                draggable={false}
                className="w-full h-full object-contain block"
              />
            </div>

            {/* Split divider handle */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.45)] pointer-events-none"
              style={{ left: `${splitPct}%` }}
            >
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white text-zinc-900 shadow-md border border-zinc-300 flex items-center justify-center">
                <SplitSquareHorizontal className="w-4 h-4" />
              </div>
            </div>

            {/* Corner Labels */}
            <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-zinc-950/75 backdrop-blur-md text-white text-[10px] font-semibold tracking-wide pointer-events-none whitespace-nowrap">
              BEFORE
            </div>
            <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-zinc-950/75 backdrop-blur-md text-white text-[10px] font-semibold tracking-wide pointer-events-none flex items-center gap-1 whitespace-nowrap">
              {item.status === 'compressing' ? (
                <>
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  UPDATING
                </>
              ) : meta ? (
                <span className="uppercase">{meta.format}</span>
              ) : (
                'AFTER'
              )}
            </div>
          </div>
        ) : viewMode === 'side' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full h-full items-center">
            <div className="flex flex-col items-center gap-2 max-h-full">
              <span className="text-xs font-medium text-zinc-600 font-mono-num">
                Original · {formatBytes(meta?.originalSize ?? item.originalSize)}
              </span>
              <div
                className={`rounded-xl overflow-hidden border border-zinc-300/80 shadow-sm ${backdropClass} max-h-[calc(100vh-220px)] flex items-center justify-center`}
              >
                <img
                  src={item.originalUrl}
                  alt="Original"
                  style={imgZoomStyle}
                  className="block object-contain"
                />
              </div>
            </div>
            <div className="flex flex-col items-center gap-2 max-h-full">
              <span className="text-xs font-medium text-zinc-900 font-mono-num">
                {meta ? `${meta.format.toUpperCase()} · ${formatBytes(meta.compressedSize)}` : 'Compressed'}
              </span>
              <div
                className={`rounded-xl overflow-hidden border border-zinc-300/80 shadow-sm ${backdropClass} max-h-[calc(100vh-220px)] flex items-center justify-center`}
              >
                <img
                  src={outputSrc || item.originalUrl}
                  alt="Compressed"
                  style={imgZoomStyle}
                  className="block object-contain"
                />
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`relative rounded-xl overflow-hidden shadow-lg border border-zinc-300/80 ${backdropClass} ${
              zoom === 'fit' ? 'max-w-full max-h-full flex items-center justify-center' : ''
            }`}
          >
            <img
              src={outputSrc || item.originalUrl}
              alt="Compressed output"
              style={imgZoomStyle}
              className="block object-contain"
            />
            {meta && (
              <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-zinc-950/75 backdrop-blur-md text-white text-[11px] font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                {meta.format.toUpperCase()} · {meta.width}×{meta.height} ·{' '}
                {formatBytes(meta.compressedSize)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtle footer tip */}
      {!isPhoto && viewMode === 'split' && canRenderOutput && item.status !== 'error' && (
        <div className="px-4 py-1.5 bg-white/80 border-t border-zinc-200/70 text-[11px] text-zinc-500 flex items-center justify-between gap-3">
          <span className="truncate">Drag across image to compare original vs compressed</span>
          <span className="font-mono-num whitespace-nowrap shrink-0">
            {item.pdfSourceFile
              ? `PDF p.${item.pdfPageNumber}/${item.pdfTotalPages} · ${item.pdfDpi ?? 200} DPI`
              : item.name}
          </span>
        </div>
      )}
    </div>
  );
};
