import { findTimeMatches } from './timeParser';

type Caret = { node: Node; offset: number };
type TextPart = { node: Node; start: number; end: number };

function* samples(caret: Caret) {
  const text = caret.node.nodeValue ?? '';
  const start = Math.max(caret.offset - 160, 0);
  yield {
    text: text.slice(start, caret.offset + 160),
    offset: caret.offset - start,
    parts: [{ node: caret.node, start: -start, end: text.length - start }],
  };

  let parent = caret.node.parentElement;
  for (let depth = 0; parent && depth < 2; depth++, parent = parent.parentElement) {
    const text = parent.textContent ?? '';
    if (text.length > 300) break;
    if (!text || text === caret.node.nodeValue) continue;
    const walker = parent.ownerDocument.createTreeWalker(parent, NodeFilter.SHOW_TEXT);
    const parts: TextPart[] = [];
    let end = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = end;
      end += node.nodeValue?.length ?? 0;
      if (end > start) parts.push({ node, start, end });
    }
    const part = parts.find(({ node }) => node === caret.node);
    if (part) yield { text, offset: part.start + caret.offset, parts };
  }
}

export function hoveredTime(caret: Caret, range: Range, x: number, y: number) {
  for (const { text, offset, parts } of samples(caret)) {
    for (const match of findTimeMatches(text)) {
      const end = match.index + match.text.length;
      if (offset < match.index || offset > end) continue;
      const first = parts.find((part) => match.index < part.end);
      const last = parts.find((part) => end <= part.end);
      if (!first || !last) continue;
      range.setStart(first.node, match.index - first.start);
      range.setEnd(last.node, end - last.start);
      const rect = Array.from(range.getClientRects()).find((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
      if (rect) return { match, rect, node: first.node, index: match.index - first.start };
    }
  }
}
