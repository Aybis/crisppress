import React, { useRef } from 'react';
import {
  Plus,
  ClipboardPaste,
  Trash2,
  Download,
  Loader2,
  AlertCircle,
  FileText,
  Monitor,
  X,
} from 'lucide-react';
import type { QueueItem } from '../types';
import { formatBytes } from '../utils/format';

interface QueueSidebarProps {
  items: QueueItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddFiles: (files: File[]) => void;
  onPasteClick: () => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onDownloadOne: (item: QueueItem) => void;
}

export const QueueSidebar: React.FC<QueueSidebarProps> = ({
  items,
  selectedId,
  onSelect,
  onAddFiles,
  onPasteClick,
  onRemove,
  onClearAll,
  onDownloadOne,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <aside className="w-full lg:w-60 xl:w-68 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-zinc-200/80 flex flex-col min-h-0">
      {/* Top action bar */}
      <div className="p-2.5 lg:p-3 border-b border-zinc-200/70 flex lg:flex-col items-center lg:items-stretch justify-between gap-2">
        <div className="flex items-center gap-1.5 lg:w-full">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="lg:flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 lg:py-2 rounded-lg bg-[#111318] hover:bg-zinc-800 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Files
          </button>
          <button
            type="button"
            onClick={onPasteClick}
            title="Paste screenshot (⌘V)"
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 lg:py-2 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 text-xs font-medium border border-zinc-200/80 transition-colors cursor-pointer"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span className="font-mono-num text-[11px]">⌘V</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.heic,.heif,.avif,.webp,.tif,.tiff,.bmp,.svg,.psd"
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length) onAddFiles(files);
            e.target.value = '';
          }}
        />

        <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-500 px-0.5">
          <span className="whitespace-nowrap">
            {items.length} {items.length === 1 ? 'item' : 'items'} in queue
          </span>
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-zinc-400 hover:text-red-600 transition-colors inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Scrollable queue list: horizontal filmstrip on compact screens, vertical rail on lg+ */}
      <div className="flex lg:flex-col overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto p-2 gap-1.5 lg:flex-1">
        {items.map((item) => {
          const isSelected = item.id === selectedId;
          const meta = item.meta;
          const savedPct = meta?.savedPercent ?? 0;

          return (
            <div
              key={item.id}
              onClick={() => onSelect(item.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelect(item.id);
              }}
              className={`group relative flex items-center gap-2.5 p-2 rounded-xl border transition-all cursor-pointer shrink-0 w-56 lg:w-full ${
                isSelected
                  ? 'bg-zinc-900/[0.04] border-zinc-900/25 shadow-xs'
                  : 'bg-white border-zinc-200/60 lg:border-transparent hover:bg-zinc-50 hover:border-zinc-200/80'
              }`}
            >
              {/* Thumbnail */}
              <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-checkerboard border border-zinc-200/80 shrink-0 flex items-center justify-center">
                <img
                  src={item.originalUrl}
                  alt={item.name}
                  className="w-full h-full object-cover"
                />
                {item.sourceKind === 'pdf-page' && (
                  <span className="absolute bottom-0.5 right-0.5 px-1 py-px rounded bg-red-600 text-white text-[9px] font-bold leading-tight">
                    p{item.pdfPageNumber}
                  </span>
                )}
              </div>

              {/* Info */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  {item.sourceKind === 'screenshot' && (
                    <Monitor className="w-3 h-3 text-blue-500 shrink-0" />
                  )}
                  {item.sourceKind === 'pdf-page' && (
                    <FileText className="w-3 h-3 text-red-500 shrink-0" />
                  )}
                  <p className="text-xs font-medium text-zinc-900 truncate">{item.name}</p>
                </div>

                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono-num">
                  {item.status === 'compressing' || item.status === 'pending' ? (
                    <span className="inline-flex items-center gap-1 text-blue-600">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Compressing…
                    </span>
                  ) : item.status === 'error' ? (
                    <span className="inline-flex items-center gap-1 text-red-600 truncate">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      Error
                    </span>
                  ) : meta ? (
                    <>
                      <span className="text-zinc-500">{formatBytes(meta.compressedSize)}</span>
                      <span
                        className={`px-1.5 py-px rounded font-semibold text-[10px] ${
                          savedPct >= 0
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {savedPct >= 0 ? `-${savedPct}%` : `+${Math.abs(savedPct)}%`}
                      </span>
                      <span className="uppercase text-[10px] text-zinc-400 font-semibold">
                        {meta.format}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>

              {/* Hover actions */}
              <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                {item.status === 'done' && item.compressedBlob && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDownloadOne(item);
                    }}
                    title="Download compressed file"
                    className="p-1 rounded-md text-zinc-500 hover:text-zinc-950 hover:bg-zinc-200/70 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(item.id);
                  }}
                  title="Remove"
                  className="p-1 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
