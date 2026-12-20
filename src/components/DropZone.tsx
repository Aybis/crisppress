import React, { useRef, useState } from 'react';
import {
  Upload,
  ClipboardPaste,
  FileText,
  Image as ImageIcon,
  Monitor,
  Sparkles,
  Sliders,
  Layers,
} from 'lucide-react';

interface DropZoneProps {
  onFilesSelected: (files: File[], sourceHint?: 'image' | 'screenshot') => void;
  onPasteClick: () => void;
}

export const DropZone: React.FC<DropZoneProps> = ({ onFilesSelected, onPasteClick }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) onFilesSelected(files);
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 bg-studio-dots">
      <div className="w-full max-w-2xl">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
          }}
          className={`group relative rounded-2xl border-2 border-dashed bg-white/95 backdrop-blur-sm p-10 sm:p-14 text-center cursor-pointer transition-all duration-200 shadow-sm ${
            dragging
              ? 'border-blue-600 bg-blue-50/70 scale-[1.01] shadow-lg shadow-blue-500/10'
              : 'border-zinc-300 hover:border-zinc-500 hover:shadow-md'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.heic,.heif,.avif,.webp,.tif,.tiff,.bmp,.svg,.psd"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) onFilesSelected(files);
              e.target.value = '';
            }}
          />

          <div className="mx-auto mb-5 w-14 h-14 rounded-2xl bg-[#111318] text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
            <Upload className="w-6 h-6" />
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-950">
            Drop images, screenshots, or PDFs
          </h1>
          <p className="mt-2.5 text-sm sm:text-[15px] text-zinc-600 max-w-lg mx-auto leading-relaxed">
            Compress to the smallest size while keeping razor-sharp resolution. Export as{' '}
            <span className="font-medium text-zinc-900">PNG, JPEG, JPG, WebP, AVIF, TIFF</span> or{' '}
            <span className="font-medium text-zinc-900">PDF</span>.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#111318] hover:bg-zinc-800 text-white text-sm font-medium shadow-sm transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Choose Files
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPasteClick();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-zinc-900 text-sm font-medium border border-zinc-200/80 transition-colors cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4 text-zinc-700" />
              Paste Screenshot
              <kbd className="ml-0.5 px-1.5 py-0.5 text-[11px] font-mono-num bg-white rounded border border-zinc-300 text-zinc-600">
                ⌘V
              </kbd>
            </button>
          </div>

          {/* Supported inputs row */}
          <div className="mt-8 pt-6 border-t border-zinc-100 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
              PNG, JPG, WebP, AVIF, HEIC, SVG, TIFF, BMP
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-zinc-400" />
              Clipboard Screenshots
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-zinc-400" />
              Multi-page PDFs (up to 300 DPI)
            </span>
          </div>
        </div>

        {/* Highlights strip */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white border border-zinc-200/80 px-4 py-3.5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              Studio Compression
            </div>
            <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
              Native MozJPEG, TinyPNG-style palette PNG, WebP &amp; AVIF keep full resolution crisp.
            </p>
          </div>
          <div className="rounded-xl bg-white border border-zinc-200/80 px-4 py-3.5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
              <Sliders className="w-3.5 h-3.5 text-emerald-600" />
              Exact Target Size
            </div>
            <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
              Set a max KB/MB budget and auto-solve the highest visual quality that fits.
            </p>
          </div>
          <div className="rounded-xl bg-white border border-zinc-200/80 px-4 py-3.5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
              <Layers className="w-3.5 h-3.5 text-violet-600" />
              Batch &amp; Multi-Page PDF
            </div>
            <p className="mt-1 text-xs text-zinc-500 leading-relaxed">
              Inspect every pixel side-by-side, then export individually, as ZIP, or combined PDF.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
