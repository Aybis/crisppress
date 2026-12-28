import { SLICES, SliceId } from './slices';

export const INNER_RATIO = 0.36;

/** Which slice is under the point, in a `size`-wide square. Centre and corners are none. */
export function sliceAt(x: number, y: number, size: number): SliceId | null {
  const radius = size / 2;
  const dx = x - radius;
  const dy = y - radius;
  const distance = Math.hypot(dx, dy);
  if (distance > radius || distance < radius * INNER_RATIO) return null;

  const step = 360 / SLICES.length;
  // 0 degrees is straight up, growing clockwise; the first slice is centred there.
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return SLICES[Math.floor(((angle + 360 + step / 2) % 360) / step)].id;
}
