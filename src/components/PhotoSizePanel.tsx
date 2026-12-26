import React from 'react';
import type { CompressionOptions } from '../../shared/types';
import { PHOTO_PRESETS, photoPixels } from '../../shared/photo';

interface PhotoSizePanelProps {
  options: CompressionOptions;
  onChange: (patch: Partial<CompressionOptions>) => void;
}

const inputClass = 'w-full px-2.5 py-1.5 rounded-lg bg-white border border-zinc-300 text-xs font-mono-num';

export const PhotoSizePanel: React.FC<PhotoSizePanelProps> = ({ options, onChange }) => {
  const { photoWidth: w, photoHeight: h, photoUnit, dpi } = options;
  const px = photoPixels(options);

  const field = (label: string, value: number, apply: (v: number) => void, step = 0.1) => (
    <div>
      <label className="block text-[11px] text-zinc-500 mb-1">{label}</label>
      <input
        type="number"
        min={0}
        step={step}
        value={value || ''}
        onChange={(e) => apply(Math.max(0, Number(e.target.value) || 0))}
        className={inputClass}
      />
    </div>
  );

  return (
    <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2.5">
      <div className="flex flex-wrap gap-1">
        {PHOTO_PRESETS.map((p) => {
          const active =
            photoUnit === 'cm' && Math.min(w, h) === p.width && Math.max(w, h) === p.height;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() =>
                onChange({ photoUnit: 'cm', photoWidth: p.width, photoHeight: p.height })
              }
              className={`px-3 py-1 rounded-md border text-xs font-mono-num cursor-pointer ${
                active
                  ? 'bg-[#111318] text-white border-[#111318]'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400'
              }`}
            >
              {p.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChange({ photoWidth: h, photoHeight: w })}
          className="px-2 py-1 rounded-md bg-white border border-zinc-200 hover:border-zinc-400 text-[11px] text-zinc-600 cursor-pointer"
        >
          Potret ⇄ Lanskap
        </button>
      </div>

      <p className="text-[11px] text-zinc-500">Custom</p>
      <div className="grid grid-cols-3 gap-2">
        {field('Lebar', w, (v) => onChange({ photoWidth: v }))}
        {field('Tinggi', h, (v) => onChange({ photoHeight: v }))}
        <div>
          <label className="block text-[11px] text-zinc-500 mb-1">Satuan</label>
          <select
            value={photoUnit}
            onChange={(e) => {
              const unit = e.target.value as 'cm' | 'px';
              const convert = (v: number) =>
                unit === 'px' ? Math.round((v / 2.54) * dpi) : Number(((v / dpi) * 2.54).toFixed(2));
              onChange({ photoUnit: unit, photoWidth: convert(w), photoHeight: convert(h) });
            }}
            className={inputClass}
          >
            <option value="cm">cm</option>
            <option value="px">px</option>
          </select>
        </div>
      </div>
      {field('DPI cetak', dpi, (v) => onChange({ dpi: Math.round(v) }), 1)}
      <p className="text-[11px] text-zinc-500 font-mono-num">
        Hasil: {px.width}×{px.height} px
      </p>
    </div>
  );
};
