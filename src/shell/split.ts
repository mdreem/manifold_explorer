/** A rectangle in pixels: x, y, width, height. */
export type Rect = readonly [number, number, number, number];

/**
 * Splits a w×h area into `n` equal panes: side by side (columns) when it is wide, stacked
 * (rows) when it is tall, as on a phone held upright. Panes after the first leave a `gap`
 * before them, so the seams show.
 */
export function splitRects(w: number, h: number, n: number, gap = 0): Rect[] {
  const wide = w >= h;
  const rects: Rect[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(((wide ? w : h) * i) / n);
    const b = Math.floor(((wide ? w : h) * (i + 1)) / n);
    const g = i > 0 ? Math.max(0, Math.min(gap, b - a - 1)) : 0;
    rects.push(wide ? [a + g, 0, b - a - g, h] : [0, a + g, w, b - a - g]);
  }
  return rects;
}
