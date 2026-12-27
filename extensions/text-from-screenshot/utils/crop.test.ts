import { describe, expect, it } from 'vitest';
import { normalizeSelection } from './crop';
import { cleanOcrText } from './ocr';

const viewport = { width: 200, height: 100, devicePixelRatio: 1 };

describe('normalizeSelection', () => {
  it.each([
    [20, 30, 50, 70], [50, 30, 20, 70], [20, 70, 50, 30], [50, 70, 20, 30],
  ])('normalizes a drag from (%s, %s) to (%s, %s)', (x1, y1, x2, y2) => {
    const rectangle = { x: 20, y: 30, width: 30, height: 40 };
    expect(normalizeSelection({ x: x1, y: y1 }, { x: x2, y: y2 }, viewport))
      .toEqual({ css: rectangle, pixels: rectangle });
  });

  it('scales for HiDPI and rounds fractional device edges outward', () => {
    expect(normalizeSelection({ x: 1.1, y: 3.1 }, { x: 11.4, y: 17.1 }, {
      ...viewport, devicePixelRatio: 2.5,
    })?.pixels).toEqual({ x: 2, y: 7, width: 27, height: 36 });
  });

  it('clamps to the viewport', () => {
    expect(normalizeSelection({ x: -50, y: -40 }, { x: 210, y: 300 }, viewport)?.css)
      .toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  it('accepts exactly 10×10 CSS pixels', () => {
    expect(normalizeSelection({ x: 0, y: 0 }, { x: 10, y: 10 }, viewport)).not.toBeNull();
  });

  it.each([[9, 20], [20, 9], [0, 0], [NaN, 40]])('rejects invalid/tiny areas (%s × %s)', (x, y) => {
    expect(normalizeSelection({ x: 0, y: 0 }, { x, y }, viewport)).toBeNull();
  });

  it('rejects areas made too small by clamping', () => {
    expect(normalizeSelection({ x: -30, y: 0 }, { x: 5, y: 50 }, viewport)).toBeNull();
  });
});

describe('cleanOcrText', () => {
  it('trims outer blank space and line endings without collapsing internal layout', () => {
    expect(cleanOcrText('\r\n  First line \t\r\n \r\n  Second line\t \r\n\r\n'))
      .toBe('First line\n\n  Second line');
  });

  it('returns empty text for a blank result', () => {
    expect(cleanOcrText(' \n\t\r\n')).toBe('');
  });
});
