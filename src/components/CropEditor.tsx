import React, { useEffect, useRef, useState } from 'react';
import type { CompressionOptions } from '../../shared/types';
import { cropRect, MAX_CROP_ZOOM, photoPixels } from '../../shared/photo';
import type { QueueItem } from '../types';

interface CropEditorProps {
  item: QueueItem;
  onChange: (patch: Partial<CompressionOptions>) => void;
}

/** The source photo with a draggable, zoomable frame locked to the print ratio. */
export const CropEditor: React.FC<CropEditorProps> = ({ item, onChange }) => {
  const { cropX, cropY, cropZoom } = item.options;
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  // Held locally while dragging so the photo is only re-encoded on release.
  const [draft, setDraft] = useState({ x: cropX, y: cropY, zoom: cropZoom });
  const dragRef = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => setDraft({ x: cropX, y: cropY, zoom: cropZoom }), [item.id, cropX, cropY, cropZoom]);

  const target = photoPixels(item.options);
  const rect = natural ? cropRect(natural, target, draft.zoom, draft.x, draft.y) : null;

  /** Keeps the stored centre where the frame actually is, so drags never feel stuck at an edge. */
  const place = (x: number, y: number, zoom: number) => {
    if (!natural) return;
    const r = cropRect(natural, target, zoom, x, y);
    const next = {
      x: (r.x + r.width / 2) / natural.width,
      y: (r.y + r.height / 2) / natural.height,
      zoom: Math.min(MAX_CROP_ZOOM, Math.max(1, zoom)),
    };
    setDraft(next);
    return next;
  };

  const commit = (next = draft) => onChange({ cropX: next.x, cropY: next.y, cropZoom: next.zoom });

  const zoomTo = (zoom: number) => {
    const next = place(draft.x, draft.y, zoom);
    if (next) commit(next);
  };

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <div className="flex flex-col items-center gap-3 w-full h-full min-h-0">
      <div
        ref={stageRef}
        className="relative select-none overflow-hidden rounded-xl shadow-lg cursor-move shrink min-h-0"
        style={{ touchAction: 'none' }}
        onPointerDown={(e) => {
          dragRef.current = { px: e.clientX, py: e.clientY, x: draft.x, y: draft.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = dragRef.current;
          const box = stageRef.current?.getBoundingClientRect();
          if (!start || !box) return;
          place(
            start.x + (e.clientX - start.px) / box.width,
            start.y + (e.clientY - start.py) / box.height,
            draft.zoom
          );
        }}
        onPointerUp={() => {
          if (!dragRef.current) return;
          dragRef.current = null;
          commit();
        }}
        onPointerCancel={() => (dragRef.current = null)}
        onWheel={(e) => zoomTo(draft.zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06))}
      >
        <img
          src={item.originalUrl}
          alt={item.name}
          draggable={false}
          onLoad={(e) =>
            setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })
          }
          className="block max-w-full max-h-[calc(100vh-280px)] pointer-events-none"
        />
        {rect && natural && (
          <div
            className="absolute border-2 border-white pointer-events-none shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
            style={{
              left: pct(rect.x, natural.width),
              top: pct(rect.y, natural.height),
              width: pct(rect.width, natural.width),
              height: pct(rect.height, natural.height),
            }}
          >
            <div className="absolute inset-x-0 top-1/3 h-1/3 border-y border-white/40" />
            <div className="absolute inset-y-0 left-1/3 w-1/3 border-x border-white/40" />
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 text-xs text-zinc-600 w-full max-w-sm">
        <span>Zoom</span>
        <input
          type="range"
          min={1}
          max={MAX_CROP_ZOOM}
          step={0.05}
          value={draft.zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
          className="flex-1 studio-slider"
        />
        <button
          type="button"
          onClick={() => onChange({ cropX: 0.5, cropY: 0.5, cropZoom: 1 })}
          className="px-2 py-1 rounded-md bg-white border border-zinc-200 hover:border-zinc-400 cursor-pointer"
        >
          Reset
        </button>
      </div>
      <p className="text-[11px] text-zinc-500 font-mono-num">
        {target.width}×{target.height} px
        {rect && rect.width < target.width && ' · diperbesar, bisa kurang tajam'}
      </p>
    </div>
  );
};
