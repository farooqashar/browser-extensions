export const INTERVALS = [15, 30, 60, 360] as const;
export const DEFAULT_INTERVAL = 30;

export type Watcher = {
  id: string;
  url: string;
  title: string;
  selector: string;
  label: string;
  intervalMinutes: number;
  baselineText: string;
  latestText: string;
  lastCheckedAt: number;
  changed: boolean;
  changedAt?: number;
  lastError?: string;
};

export type PickedElement = Pick<Watcher, 'title' | 'selector' | 'label'> & { text: string };

export function normalizeSnapshot(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

export function computeChangeSummary(before: string, after: string): { before: string; after: string } {
  before = normalizeSnapshot(before);
  after = normalizeSnapshot(after);
  let offset = 0;
  if (before !== after) {
    while (offset < before.length && offset < after.length && before[offset] === after[offset]) offset++;
  }
  const preview = (text: string) => {
    const start = Math.max(0, Math.min(offset - 30, text.length - 120));
    const end = start + 120;
    return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
  };
  return { before: preview(before), after: preview(after) };
}

export function createWatcher(url: string, element: PickedElement, now = Date.now()): Watcher {
  const { text, ...metadata } = element;
  const baseline = normalizeSnapshot(text);
  return {
    ...metadata, id: crypto.randomUUID(), url, intervalMinutes: DEFAULT_INTERVAL,
    baselineText: baseline, latestText: baseline, lastCheckedAt: now, changed: false,
  };
}

export function applySnapshot(watcher: Watcher, text: string, checkedAt: number): Watcher {
  const latestText = normalizeSnapshot(text);
  const changed = watcher.baselineText !== latestText;
  const next = { ...watcher, latestText, lastCheckedAt: checkedAt, changed };
  delete next.lastError;
  if (changed) next.changedAt = watcher.changedAt ?? checkedAt;
  else delete next.changedAt;
  return next;
}

export function applyCheckError(watcher: Watcher, error: string, checkedAt: number): Watcher {
  return { ...watcher, lastError: error, lastCheckedAt: checkedAt };
}

export function markAsSeen(watcher: Watcher): Watcher {
  const next = { ...watcher, baselineText: watcher.latestText, changed: false };
  delete next.changedAt;
  return next;
}

export function buildCssSelector(el: Element): string {
  const doc = el.ownerDocument;
  const unique = (selector: string, target: Element) => {
    const matches = doc.querySelectorAll(selector);
    return matches.length === 1 && matches[0] === target;
  };
  const anchored = (element: Element) => {
    if (element.id && unique('#' + CSS.escape(element.id), element)) return '#' + CSS.escape(element.id);
    const value = element.getAttribute('data-testid');
    if (value) {
      const selector = `[data-testid="${CSS.escape(value)}"]`;
      if (unique(selector, element)) return selector;
    }
  };

  let path = '';
  for (let node: Element | null = el; node; node = node.parentElement) {
    const anchor = anchored(node);
    if (anchor) {
      const selector = path ? anchor + ' > ' + path : anchor;
      if (unique(selector, el)) return selector;
    }
    const siblings = node.parentElement
      ? Array.from(node.parentElement.children).filter(({ localName, namespaceURI }) => localName === node!.localName && namespaceURI === node!.namespaceURI)
      : [];
    const tag = CSS.escape(node.localName);
    const segment = siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(node) + 1})` : tag;
    path = path ? segment + ' > ' + path : segment;
    if (unique(path, el)) return path;
  }
  throw new Error('This element cannot be selected reliably.');
}

export function snapshotElement(element: Element): string {
  const text: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      text.push(node.nodeValue ?? '');
      return;
    }
    if (node.nodeType !== 1 || (node as Element).matches('script, style, template, noscript')) return;
    if ((node as Element).matches('br')) text.push(' ');
    else node.childNodes.forEach(visit);
  };
  visit(element);
  return normalizeSnapshot(text.join(''));
}

export function readLiveSample(doc: Document, target: Pick<Watcher, 'id' | 'selector' | 'latestText'>) {
  const matches = doc.querySelectorAll(target.selector);
  if (matches.length !== 1) return;
  const text = snapshotElement(matches.item(0));
  if (text !== target.latestText) return { id: target.id, text };
}
