import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { INNER_RATIO, sliceAt } from './hit';
import { SLICES, SliceId } from './slices';

export const SIZE = 320;
const R = SIZE / 2;

const hide = () => void invoke('donut_hide');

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

export default function Donut() {
  const [hover, setHover] = useState<SliceId | null>(null);
  const [count, setCount] = useState(0);
  const dropped = useRef(false);

  useEffect(() => {
    let timer = 0;
    const reset = () => {
      window.clearTimeout(timer);
      dropped.current = false;
      setHover(null);
      setCount(0);
    };

    const unlisten = [
      listen('donut:drag-started', reset),
      listen('donut:drag-ended', () => {
        // The mouse-up is seen before the drop arrives, so wait before hiding.
        timer = window.setTimeout(() => !dropped.current && hide(), 300);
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
        hide();
      }),
    ];
    return () => {
      window.clearTimeout(timer);
      unlisten.forEach((p) => void p.then((off) => off()));
    };
  }, []);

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
