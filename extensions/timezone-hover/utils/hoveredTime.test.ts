import { afterEach, describe, expect, it, vi } from 'vitest';
import { hoveredTime } from './hoveredTime';

function fixture(prefix = 'Meet at ') {
  vi.stubGlobal('NodeFilter', { SHOW_TEXT: 4 });
  const before = { nodeValue: prefix };
  const time = { nodeValue: '3:00 PM', parentElement: { textContent: '3:00 PM', parentElement: {} } };
  const after = { nodeValue: ' EST tomorrow', parentElement: time.parentElement.parentElement };
  Object.assign(after.parentElement, {
    textContent: [before, time, after].map(({ nodeValue }) => nodeValue).join(''),
    ownerDocument: {
      createTreeWalker() {
        const nodes = [before, time, after];
        return { nextNode: () => nodes.shift() ?? null };
      },
    },
  });
  const range = {
    setStart: vi.fn(),
    setEnd: vi.fn(),
    getClientRects: () => [{ left: 5, top: 5, right: 80, bottom: 20 }],
  };
  return {
    time, after, range,
    hover: (node: typeof time | typeof after, offset: number, x = 10) =>
      hoveredTime({ node: node as unknown as Node, offset }, range as unknown as Range, x, 10),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('hoveredTime', () => {
  it('finds a time split by inline styling on either side of the node boundary', () => {
    const { time, after, range, hover } = fixture();
    expect(hover(time, 2)?.match.text).toBe('3:00 PM EST');
    expect(hover(after, 2)?.match.text).toBe('3:00 PM EST');
    expect(range.setStart).toHaveBeenLastCalledWith(time, 0);
    expect(range.setEnd).toHaveBeenLastCalledWith(after, 4);
  });

  it('rejects a nonmatching caret offset or pointer outside the matched rectangle', () => {
    const { time, after, hover } = fixture();
    expect(hover(after, 8)).toBeUndefined();
    expect(hover(time, 2, 90)).toBeUndefined();
  });

  it('skips large containing elements', () => {
    const { time, hover } = fixture(' '.repeat(300));
    expect(hover(time, 2)).toBeUndefined();
  });
});
