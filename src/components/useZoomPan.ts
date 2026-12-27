import { useCallback, useEffect, useRef, useState } from 'react';
import { clampView, FIT, Size, View, zoomAt } from '../utils/zoom';

/**
 * Zoom and pan shared by every pane marked `data-zoom-pane`, so before and after
 * move together. Pinch or ⌘/Ctrl + scroll zooms, scroll or drag pans.
 */
export function useZoomPan(resetKey: string) {
  const [view, setView] = useState<View>(FIT);
  const [pane, setPane] = useState<Size>({ width: 0, height: 0 });
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const dragRef = useRef<{ px: number; py: number; view: View } | null>(null);
  // A ref, not an effect local: the listeners are re-attached mid-pinch.
  const pinchStartRef = useRef(1);

  useEffect(() => setView(FIT), [resetKey]);

  /** The pane under the pointer, or the first one for the toolbar buttons. */
  const paneAt = useCallback(
    (target?: EventTarget | null) => {
      const hit = target instanceof Element ? target.closest('[data-zoom-pane]') : null;
      return (hit ?? root?.querySelector('[data-zoom-pane]')) as HTMLElement | null;
    },
    [root]
  );

  const zoom = useCallback(
    (scale: (current: number) => number, at?: { clientX: number; clientY: number; target: EventTarget | null }) => {
      const el = paneAt(at?.target);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const px = at ? at.clientX - r.left - r.width / 2 : 0;
      const py = at ? at.clientY - r.top - r.height / 2 : 0;
      setView((v) => zoomAt(v, scale(v.scale), px, py, r));
    },
    [paneAt]
  );

  useEffect(() => {
    if (!root) return;
    const first = paneAt();
    if (!first) return;
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) =>
      // Keep the same object for the same size, or re-observing would loop.
      setPane((p) => (p.width === width && p.height === height ? p : { width, height }))
    );
    observer.observe(first);

    const onWheel = (e: WheelEvent) => {
      const el = paneAt(e.target);
      if (!el || !(e.target instanceof Element && e.target.closest('[data-zoom-pane]'))) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoom((s) => s * Math.exp(-e.deltaY * 0.01), e);
      } else {
        const r = el.getBoundingClientRect();
        setView((v) => clampView({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }, r));
      }
    };
    // WebKit (the macOS app) reports trackpad pinch as gesture events, not ctrl+wheel.
    const onGesture = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      if (!(g.target instanceof Element && g.target.closest('[data-zoom-pane]'))) return;
      if (e.type === 'gesturestart') pinchStartRef.current = viewRef.current.scale;
      else zoom(() => pinchStartRef.current * g.scale, g);
    };

    root.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('gesturestart', onGesture);
    root.addEventListener('gesturechange', onGesture);
    return () => {
      observer.disconnect();
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('gesturestart', onGesture);
      root.removeEventListener('gesturechange', onGesture);
    };
    // No dependency list: the panes change with the view mode.
  });

  const panHandlers = {
    onPointerDown: (e: React.PointerEvent) => {
      dragRef.current = { px: e.clientX, py: e.clientY, view: viewRef.current };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const start = dragRef.current;
      if (!start) return;
      const r = e.currentTarget.getBoundingClientRect();
      setView(
        clampView(
          {
            scale: start.view.scale,
            x: start.view.x + e.clientX - start.px,
            y: start.view.y + e.clientY - start.py,
          },
          r
        )
      );
    },
    onPointerUp: () => (dragRef.current = null),
    onPointerCancel: () => (dragRef.current = null),
    onDoubleClick: (e: React.MouseEvent) =>
      view.scale > 1 ? setView(FIT) : zoom(() => 3, e),
  };

  return {
    ref: setRoot,
    view,
    pane,
    zoom,
    reset: useCallback(() => setView(FIT), []),
    panHandlers,
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
  };
}
