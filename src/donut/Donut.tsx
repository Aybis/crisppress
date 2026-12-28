import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { formatBytes } from '../utils/format';
import { INNER_RATIO, sliceAt } from './hit';
import { createQueue, FileResult, isSuccess, Tally } from './queue';
import { SLICES, SliceId } from './slices';

export const SIZE = 320;
const R = SIZE / 2;

const hide = () => void invoke('donut_hide');

/** A circle that draws itself, then the tick. */
function SuccessCheck() {
  return (
    <svg className="check" width={76} height={76} viewBox="0 0 52 52" role="img" aria-label="Success">
      <circle cx={26} cy={26} r={24} pathLength={1} />
      <path d="M15 27 l8 8 l15 -16" pathLength={1} />
    </svg>
  );
}

function point(angle: number, radius: number): [number, number] {
  const rad = (angle * Math.PI) / 180;
  return [R + radius * Math.sin(rad), R - radius * Math.cos(rad)];
}

function sector(index: number): string {
  const step = 360 / SLICES.length;
  const from = index * step - step / 2;
  const to = from + step;
  const outer = R - 2;
  const inner = R * INNER_RATIO;
  return [
    `M ${point(from, outer)}`,
    `A ${outer} ${outer} 0 0 1 ${point(to, outer)}`,
    `L ${point(to, inner)}`,
    `A ${inner} ${inner} 0 0 0 ${point(from, inner)}`,
    'Z',
  ].join(' ');
}

const FADE_MS = 300;
const RESULT_MS = 2500;

export default function Donut() {
  const [hover, setHover] = useState<SliceId | null>(null);
  const [count, setCount] = useState(0);
  const [status, setStatus] = useState<{ tally: Tally; busy: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fading, setFading] = useState(false);
  const dropped = useRef(false);
  const queue = useRef<ReturnType<typeof createQueue>>(null);

  queue.current ??= createQueue(
    (path, job) => invoke<FileResult>('donut_process_file', { path, ...job }),
    (tally, busy) => setStatus({ tally, busy })
  );

  const dismiss = () => {
    hide();
    queue.current!.reset();
    setStatus(null);
    setFading(false);
  };

  // A finished result fades away by itself unless something failed.
  useEffect(() => {
    setFading(false);
    if (!status || status.busy || dragging || status.tally.failed.length > 0) return;
    const fade = window.setTimeout(() => setFading(true), RESULT_MS);
    const gone = window.setTimeout(dismiss, RESULT_MS + FADE_MS);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(gone);
    };
  }, [status, dragging]);

  // Listeners subscribe once, so they read the latest status through a ref.
  const statusRef = useRef(status);
  statusRef.current = status;

  useEffect(() => {
    let timer = 0;
    const endDrag = () => {
      setDragging(false);
      // With nothing to report the panel goes; otherwise it shows the progress again.
      if (!statusRef.current) hide();
    };

    const unlisten = [
      listen('donut:drag-started', () => {
        window.clearTimeout(timer);
        dropped.current = false;
        setHover(null);
        setCount(0);
        setDragging(true);
      }),
      listen('donut:drag-ended', () => {
        // The mouse-up is seen before the drop arrives, so wait before closing.
        timer = window.setTimeout(() => !dropped.current && endDrag(), 300);
      }),
      getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (payload.type === 'leave') {
          setHover(null);
          return;
        }
        // Positions are already logical points on macOS, despite the type name.
        const slice = sliceAt(payload.position.x, payload.position.y, SIZE);
        if (payload.type === 'enter') setCount(payload.paths.length);
        if (payload.type !== 'drop') {
          setHover(slice);
          return;
        }
        dropped.current = true;
        setHover(null);
        if (!slice) return endDrag();
        setDragging(false);
        queue.current!.add(slice, payload.paths);
      }),
    ];
    return () => {
      window.clearTimeout(timer);
      unlisten.forEach((p) => void p.then((off) => off()));
    };
  }, []);

  if (status && !dragging) {
    const { tally, busy } = status;
    const names = (list: string[]) => list.slice(0, 2).join(', ') + (list.length > 2 ? ` +${list.length - 2}` : '');
    return (
      <div
        className="result"
        style={{ width: SIZE - 40, height: SIZE - 40, opacity: fading ? 0 : 1, transition: `opacity ${FADE_MS}ms` }}
        onClick={() => !busy && dismiss()}
      >
        {busy ? (
          <strong>{tally.done + 1}/{tally.total}</strong>
        ) : (
          <>
            {isSuccess(tally) && <SuccessCheck />}
            <strong>{tally.saved} saved</strong>
            {tally.savedBytes > 0 && <span>{formatBytes(tally.savedBytes)} smaller</span>}
            {tally.small > 0 && <span>{tally.small} already small</span>}
            {tally.failed.length > 0 && <span className="failed">Failed: {names(tally.failed)}</span>}
            {tally.skipped.length > 0 && <span>Skipped: {names(tally.skipped)}</span>}
            {tally.failed.length > 0 && <span>Click to close</span>}
          </>
        )}
      </div>
    );
  }

  return (
    <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
      {SLICES.map((slice, i) => {
        const active = hover === slice.id;
        const [x, y] = point((i * 360) / SLICES.length, R * 0.68);
        return (
          <g key={slice.id}>
            <path d={sector(i)} fill={active ? '#2f5bea' : '#ffffff'} stroke="#d9d9e0" strokeWidth={2} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={15} fontWeight={600} fill={active ? '#ffffff' : '#111318'}>
              {slice.label}
            </text>
          </g>
        );
      })}
      <circle cx={R} cy={R} r={R * INNER_RATIO - 4} fill="#ffffff" stroke="#d9d9e0" strokeWidth={2} />
      <text x={R} y={R} textAnchor="middle" dominantBaseline="central" fontSize={14} fill="#111318">
        {count > 0 ? `${count} file${count > 1 ? 's' : ''}` : '×'}
      </text>
    </svg>
  );
}
