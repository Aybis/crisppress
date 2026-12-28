import React, { useState } from 'react';
import {
  Download,
  Archive,
  FileText,
  Sparkles,
  Minimize2,
  Focus,
  Target,
  SlidersHorizontal,
  ShieldCheck,
  Maximize2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Check,
} from 'lucide-react';
import {
  CompressionOptions,
  CompressionPreset,
  FORMAT_INFO,
  OutputFormat,
  ResizeMode,
  getPresetPatch,
} from '../../shared/types';
import type { QueueItem } from '../types';
import { formatBytes } from '../utils/format';
import { isTauriRuntime } from '../utils/tauri';

import { PhotoSizePanel } from './PhotoSizePanel';

interface ControlPanelProps {
  item: QueueItem;
  totalItems: number;
  readyCount: number;
  applyToAll: boolean;
  onToggleApplyToAll: (v: boolean) => void;
  onChangeOptions: (patch: Partial<CompressionOptions>) => void;
  onChangePdfDpi?: (dpi: number) => void;
  onDownloadSelected: () => void;
  onDownloadZip: () => void;
  onDownloadCombinedPdf: () => void;
  exportingBatch: boolean;
}

const WEB_FORMATS: OutputFormat[] = ['png', 'jpeg', 'jpg', 'webp', 'avif', 'tiff', 'pdf'];
const DESKTOP_FORMATS: OutputFormat[] = [
  'png',
  'jpeg',
  'jpg',
  'webp',
  'avif',
  'tiff',
  'bmp',
  'gif',
  'ico',
  'pdf',
];

const PRESETS: Array<{
  id: CompressionPreset;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'balanced', label: 'Best Balance', hint: 'Sharp & small', icon: Sparkles },
  { id: 'tiny', label: 'Tiny Size', hint: 'Max savings', icon: Minimize2 },
  { id: 'crisp', label: 'Ultra Crisp', hint: 'Text & UI', icon: Focus },
  { id: 'target', label: 'Target Size', hint: 'Max KB / MB', icon: Target },
];

export const ControlPanel: React.FC<ControlPanelProps> = ({
  item,
  totalItems,
  readyCount,
  applyToAll,
  onToggleApplyToAll,
  onChangeOptions,
  onChangePdfDpi,
  onDownloadSelected,
  onDownloadZip,
  onDownloadCombinedPdf,
  exportingBatch,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [targetUnit, setTargetUnit] = useState<'KB' | 'MB'>('KB');

  const opts = item.options;
  const meta = item.meta;
  const fmtInfo = FORMAT_INFO[opts.format];

  const targetDisplayValue =
    targetUnit === 'MB'
      ? Number(((opts.targetSizeKB ?? 250) / 1024).toFixed(2))
      : Math.round(opts.targetSizeKB ?? 250);

  const handleTargetInput = (raw: string) => {
    const num = parseFloat(raw);
    if (!Number.isFinite(num) || num <= 0) return;
    const kb = targetUnit === 'MB' ? Math.round(num * 1024) : Math.round(num);
    onChangeOptions({ targetSizeKB: Math.max(5, kb) });
  };

  return (
    <aside className="w-full md:w-76 xl:w-[340px] shrink-0 bg-white border-t md:border-t-0 md:border-l border-zinc-200/80 flex flex-col min-h-0 max-h-[45vh] md:max-h-none">
      {/* Scrollable settings body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Apply Scope Toggle */}
        {totalItems > 1 && (
          <div className="flex items-center justify-between p-2 rounded-xl bg-zinc-50 border border-zinc-200/80">
            <span className="text-xs font-medium text-zinc-600 pl-1">Apply settings to</span>
            <div className="inline-flex rounded-lg bg-zinc-200/70 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onToggleApplyToAll(true)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  applyToAll ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                }`}
              >
                All ({totalItems})
              </button>
              <button
                type="button"
                onClick={() => onToggleApplyToAll(false)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  !applyToAll ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                }`}
              >
                This File
              </button>
            </div>
          </div>
        )}

        {/* 1. Export Format */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Export Format
            </label>
            <span className="text-[11px] text-zinc-500">{fmtInfo.desc}</span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(isTauriRuntime() ? DESKTOP_FORMATS : WEB_FORMATS).map((fmt) => {
              const active = opts.format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => onChangeOptions({ format: fmt })}
                  className={`py-2 px-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#111318] text-white border-[#111318] shadow-xs'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400 hover:bg-zinc-50'
                  }`}
                >
                  {FORMAT_INFO[fmt].label}
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Smart Preset */}
        <section>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">
            Compression Mode
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {PRESETS.map((p) => {
              const Icon = p.icon;
              const active = opts.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onChangeOptions(getPresetPatch(p.id))}
                  className={`flex items-start gap-2 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-50/80 border-blue-500/60 text-blue-950 shadow-2xs'
                      : 'bg-white border-zinc-200/90 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50/70'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      active ? 'text-blue-600' : 'text-zinc-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-tight">{p.label}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">{p.hint}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Quality OR Target File Size */}
        <section className="rounded-xl bg-zinc-50/90 border border-zinc-200/80 p-3.5 space-y-3">
          {opts.preset === 'target' ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-900">Maximum File Size</span>
                {meta?.targetMet !== undefined && (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      meta.targetMet
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {meta.targetMet ? (
                      <>
                        <Check className="w-3 h-3" /> Q{meta.resolvedQuality}
                        {meta.autoScaledPercent ? ` · ${meta.autoScaledPercent}%` : ''}
                      </>
                    ) : (
                      'Min possible'
                    )}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="number"
                  min={targetUnit === 'MB' ? 0.05 : 10}
                  step={targetUnit === 'MB' ? 0.1 : 25}
                  value={targetDisplayValue}
                  onChange={(e) => handleTargetInput(e.target.value)}
                  className="flex-1 min-w-0 w-full px-3 py-2 rounded-lg bg-white border border-zinc-300 text-sm font-mono-num font-semibold text-zinc-900 focus:outline-none focus:border-blue-500"
                />
                <div className="inline-flex shrink-0 rounded-lg bg-zinc-200/80 p-0.5 text-xs font-semibold">
                  {(['KB', 'MB'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setTargetUnit(u)}
                      className={`px-2.5 py-1.5 rounded-md cursor-pointer ${
                        targetUnit === u ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick target presets */}
              <div className="flex flex-wrap gap-1.5">
                {[100, 250, 500, 1024, 2048].map((kb) => (
                  <button
                    key={kb}
                    type="button"
                    onClick={() => onChangeOptions({ targetSizeKB: kb })}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono-num border transition-colors cursor-pointer ${
                      opts.targetSizeKB === kb
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    {kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB`}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="text-xs text-zinc-600">Auto-scale resolution if needed</span>
                <input
                  type="checkbox"
                  checked={opts.allowAutoScaleForTarget}
                  onChange={(e) => onChangeOptions({ allowAutoScaleForTarget: e.target.checked })}
                  className="accent-blue-600 w-4 h-4 rounded"
                />
              </label>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-900">
                  {opts.format === 'png' && !opts.pngPalette
                    ? 'Lossless PNG (100% Exact)'
                    : opts.format === 'webp' && opts.webpLossless
                      ? 'Lossless WebP'
                      : 'Visual Quality'}
                </span>
                <span className="text-xs font-mono-num font-bold text-zinc-900 bg-white px-2 py-0.5 rounded-md border border-zinc-200">
                  {opts.quality}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={opts.quality}
                disabled={
                  (opts.format === 'png' && !opts.pngPalette) ||
                  (opts.format === 'webp' && opts.webpLossless)
                }
                onChange={(e) => onChangeOptions({ quality: Number(e.target.value) })}
                className="w-full studio-slider disabled:opacity-40"
              />
              <div className="flex justify-between text-[10px] text-zinc-400 font-medium">
                <span>Smallest file</span>
                <span>Balanced (80–85)</span>
                <span>Max fidelity</span>
              </div>
            </>
          )}
        </section>

        {/* PDF Source Resolution selector (only shown for PDF pages) */}
        {item.sourceKind === 'pdf-page' && onChangePdfDpi && (
          <section className="rounded-xl bg-red-50/50 border border-red-200/70 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-red-600" />
                PDF Render Resolution
              </span>
              <span className="text-[11px] font-mono-num text-zinc-600">
                Page {item.pdfPageNumber}/{item.pdfTotalPages}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[150, 200, 300].map((dpi) => (
                <button
                  key={dpi}
                  type="button"
                  onClick={() => onChangePdfDpi(dpi)}
                  className={`py-1.5 rounded-lg text-xs font-mono-num font-medium border cursor-pointer transition-colors ${
                    (item.pdfDpi ?? 200) === dpi
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-red-300'
                  }`}
                >
                  {dpi} DPI
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 4. Resolution & Resize */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Maximize2 className="w-3.5 h-3.5 text-zinc-400" />
            <label className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Resolution
            </label>
          </div>

          <div className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-100 p-1 text-xs">
            {(
              [
                { id: 'original', label: 'Original' },
                { id: 'percentage', label: 'Scale %' },
                { id: 'maxDimensions', label: 'Max W×H' },
                { id: 'photo', label: 'Pas Foto' },
              ] as Array<{ id: ResizeMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeOptions({ resizeMode: m.id })}
                className={`py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  opts.resizeMode === m.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {opts.resizeMode === 'percentage' && (
            <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-zinc-600">Scale Factor</span>
                <span className="font-mono-num font-semibold text-zinc-900">
                  {opts.scalePercent}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={opts.scalePercent}
                onChange={(e) => onChangeOptions({ scalePercent: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>
          )}

          {opts.resizeMode === 'maxDimensions' && (
            <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-500 mb-1">Max Width (px)</label>
                  <input
                    type="number"
                    min={64}
                    max={12000}
                    value={opts.maxWidth ?? 2560}
                    onChange={(e) =>
                      onChangeOptions({ maxWidth: Math.max(64, Number(e.target.value) || 1920) })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-zinc-300 text-xs font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-500 mb-1">Max Height (px)</label>
                  <input
                    type="number"
                    min={64}
                    max={12000}
                    value={opts.maxHeight ?? 2560}
                    onChange={(e) =>
                      onChangeOptions({ maxHeight: Math.max(64, Number(e.target.value) || 1920) })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-zinc-300 text-xs font-mono-num"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  { label: '4K', w: 3840, h: 2160 },
                  { label: '2K', w: 2560, h: 1440 },
                  { label: '1080p', w: 1920, h: 1080 },
                  { label: '1200px', w: 1200, h: 1200 },
                ].map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => onChangeOptions({ maxWidth: r.w, maxHeight: r.h })}
                    className="px-2 py-0.5 rounded bg-white border border-zinc-200 hover:border-zinc-400 text-[11px] font-mono-num text-zinc-600 cursor-pointer"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {opts.resizeMode === 'photo' && (
            <PhotoSizePanel options={opts} onChange={onChangeOptions} />
          )}

          {opts.resizeMode !== 'original' && (
            <label className="flex items-center justify-between text-xs text-zinc-600 cursor-pointer px-0.5">
              <span>Sharpen edges &amp; text after resize</span>
              <input
                type="checkbox"
                checked={opts.sharpenOnResize}
                onChange={(e) => onChangeOptions({ sharpenOnResize: e.target.checked })}
                className="accent-blue-600 w-4 h-4 rounded"
              />
            </label>
          )}
        </section>

        {/* 5. Format-specific Advanced Tuning */}
        <section className="border-t border-zinc-200/80 pt-4">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-800 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {fmtInfo.label} Engine Tuning
            </span>
            {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3 text-xs">
              {opts.format === 'png' && (
                <>
                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-medium text-zinc-800">Smart Palette (TinyPNG mode)</div>
                      <div className="text-[11px] text-zinc-500">
                        Up to 80% smaller with crisp edges
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={opts.pngPalette}
                      onChange={(e) => onChangeOptions({ pngPalette: e.target.checked })}
                      className="accent-blue-600 w-4 h-4 rounded"
                    />
                  </label>

                  {opts.pngPalette && (
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-600">Max Palette Colors</span>
                      <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 font-mono-num">
                        {[64, 128, 256].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => onChangeOptions({ pngColors: c })}
                            className={`px-2 py-0.5 rounded-md cursor-pointer ${
                              opts.pngColors === c
                                ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                                : 'text-zinc-600'
                            }`}
                          >
                            {c}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex justify-between text-zinc-600">
                      <span>Compression Effort</span>
                      <span className="font-mono-num font-semibold text-zinc-900">
                        {opts.pngEffort}/10
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={opts.pngEffort}
                      onChange={(e) => onChangeOptions({ pngEffort: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </div>
                </>
              )}

              {(opts.format === 'jpeg' || opts.format === 'jpg') && (
                <>
                  <label className="flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="font-medium text-zinc-800">MozJPEG Encoder</div>
                      <div className="text-[11px] text-zinc-500">
                        Trellis quantization &amp; deringing
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={opts.useMozjpeg}
                      onChange={(e) => onChangeOptions({ useMozjpeg: e.target.checked })}
                      className="accent-blue-600 w-4 h-4 rounded"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-zinc-700">Progressive scan</span>
                    <input
                      type="checkbox"
                      checked={opts.progressive}
                      onChange={(e) => onChangeOptions({ progressive: e.target.checked })}
                      className="accent-blue-600 w-4 h-4 rounded"
                    />
                  </label>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-zinc-700 font-medium">Chroma</div>
                      <div className="text-[11px] text-zinc-400">4:4:4 for sharp text</div>
                    </div>
                    <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 font-mono-num">
                      {(['4:2:0', '4:4:4'] as const).map((cs) => (
                        <button
                          key={cs}
                          type="button"
                          onClick={() => onChangeOptions({ chromaSubsampling: cs })}
                          className={`px-2 py-1 rounded-md cursor-pointer ${
                            opts.chromaSubsampling === cs
                              ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                              : 'text-zinc-600'
                          }`}
                        >
                          {cs}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {opts.format === 'webp' && (
                <>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-zinc-700 font-medium">Lossless WebP</span>
                    <input
                      type="checkbox"
                      checked={opts.webpLossless}
                      onChange={(e) => onChangeOptions({ webpLossless: e.target.checked })}
                      className="accent-blue-600 w-4 h-4 rounded"
                    />
                  </label>
                  <div className="space-y-1">
                    <div className="flex justify-between text-zinc-600">
                      <span>Encoder Effort</span>
                      <span className="font-mono-num font-semibold text-zinc-900">
                        {opts.webpEffort}/6
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={6}
                      value={opts.webpEffort}
                      onChange={(e) => onChangeOptions({ webpEffort: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </div>
                </>
              )}

              {opts.format === 'avif' && (
                <div className="space-y-1">
                  <div className="flex justify-between text-zinc-600">
                    <span>AVIF Effort (slower = smaller)</span>
                    <span className="font-mono-num font-semibold text-zinc-900">
                      {opts.avifEffort}/6
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={6}
                    value={opts.avifEffort}
                    onChange={(e) => onChangeOptions({ avifEffort: Number(e.target.value) })}
                    className="w-full studio-slider"
                  />
                </div>
              )}

              {!fmtInfo.supportsAlpha && (
                <div className="flex items-center justify-between">
                  <span className="text-zinc-700">Transparency Fill Color</span>
                  <div className="flex items-center gap-1.5">
                    {['#FFFFFF', '#000000'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onChangeOptions({ backgroundColor: hex })}
                        className={`w-5 h-5 rounded-full border cursor-pointer ${
                          opts.backgroundColor.toUpperCase() === hex
                            ? 'ring-2 ring-blue-500 ring-offset-1'
                            : 'border-zinc-300'
                        }`}
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                    <input
                      type="color"
                      value={opts.backgroundColor}
                      onChange={(e) => onChangeOptions({ backgroundColor: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                    />
                  </div>
                </div>
              )}

              {/* Metadata privacy */}
              <label className="flex items-center justify-between pt-2 border-t border-zinc-100 cursor-pointer">
                <span className="inline-flex items-center gap-1.5 text-zinc-700">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Strip EXIF &amp; metadata
                </span>
                <input
                  type="checkbox"
                  checked={opts.stripMetadata}
                  onChange={(e) => onChangeOptions({ stripMetadata: e.target.checked })}
                  className="accent-blue-600 w-4 h-4 rounded"
                />
              </label>
            </div>
          )}
        </section>
      </div>

      {/* Sticky Export Footer */}
      <div className="p-4 bg-zinc-50/90 border-t border-zinc-200/80 space-y-2">
        <button
          type="button"
          disabled={item.status !== 'done' || !item.compressedBlob}
          onClick={onDownloadSelected}
          className="w-full py-2.5 px-4 rounded-xl bg-[#111318] hover:bg-zinc-800 disabled:bg-zinc-300 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {item.status === 'compressing' ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Compressing…
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              Export .{opts.format}
              {meta ? ` (${formatBytes(meta.compressedSize)})` : ''}
            </>
          )}
        </button>

        {totalItems > 1 && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={readyCount === 0 || exportingBatch}
              onClick={onDownloadZip}
              className="py-2 px-3 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-900 border border-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              All ZIP ({readyCount})
            </button>
            <button
              type="button"
              disabled={readyCount === 0 || exportingBatch}
              onClick={onDownloadCombinedPdf}
              className="py-2 px-3 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-50 text-zinc-900 border border-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-red-600" />
              Merge PDF
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
