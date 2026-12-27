export type Point = { x: number; y: number };
export type Viewport = { width: number; height: number; devicePixelRatio: number };
export type Rectangle = { x: number; y: number; width: number; height: number };
export type Selection = { css: Rectangle; pixels: Rectangle };

export function normalizeSelection(start: Point, end: Point, viewport: Viewport): Selection | null {
  const { width, height, devicePixelRatio: scale } = viewport;
  if (![start.x, start.y, end.x, end.y, width, height, scale].every(Number.isFinite) ||
      width <= 0 || height <= 0 || scale <= 0) return null;

  const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
  const left = clamp(Math.min(start.x, end.x), width);
  const right = clamp(Math.max(start.x, end.x), width);
  const top = clamp(Math.min(start.y, end.y), height);
  const bottom = clamp(Math.max(start.y, end.y), height);
  if (right - left < 10 || bottom - top < 10) return null;

  const x = Math.floor(left * scale);
  const y = Math.floor(top * scale);
  return {
    css: { x: left, y: top, width: right - left, height: bottom - top },
    pixels: { x, y, width: Math.ceil(right * scale) - x, height: Math.ceil(bottom * scale) - y },
  };
}
