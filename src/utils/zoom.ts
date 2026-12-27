export interface View {
  scale: number; // 1 = fit to pane
  x: number; // pan offset from centre, px
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export const FIT: View = { scale: 1, x: 0, y: 0 };
export const MAX_SCALE = 32;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Keeps the zoomed content from being dragged off its pane. */
export function clampView(view: View, pane: Size): View {
  const scale = clamp(view.scale, 1, MAX_SCALE);
  const maxX = ((scale - 1) * pane.width) / 2;
  const maxY = ((scale - 1) * pane.height) / 2;
  return { scale, x: clamp(view.x, -maxX, maxX) || 0, y: clamp(view.y, -maxY, maxY) || 0 };
}

/** Zoom to `scale` while the point (px, py), measured from the pane centre, stays put. */
export function zoomAt(view: View, scale: number, px: number, py: number, pane: Size): View {
  const next = clamp(scale, 1, MAX_SCALE);
  const k = next / view.scale;
  return clampView({ scale: next, x: px - (px - view.x) * k, y: py - (py - view.y) * k }, pane);
}
