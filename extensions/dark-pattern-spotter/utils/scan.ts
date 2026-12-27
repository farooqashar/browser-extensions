import {
  cleanText, detectConfirmshaming, detectCountdown, detectPrechecked, detectScarcity, isCheckoutPath,
  type CountdownMatch, type Finding,
} from './detectors';

type Match = Omit<Finding, 'id'>;
export type Located<T = Match> = { element: Element; match: T };

const IGNORED = 'script,style,template,noscript,textarea,select,[hidden],[aria-hidden="true"]';
const SHORT_TEXT = 240;

function compactText(element: Element | null): string {
  const text = element?.textContent ?? '';
  return text.length > 4 * SHORT_TEXT ? '' : cleanText(text);
}

function visible(element: Element): boolean {
  if (element.closest(IGNORED) || !element.getClientRects().length) return false;
  const style = getComputedStyle(element);
  return style.visibility === 'visible' && style.opacity !== '0';
}

function labelFor(input: HTMLInputElement): string {
  const explicit = cleanText([
    input.getAttribute('aria-label'),
    ...(input.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
      .map((id) => input.ownerDocument.getElementById(id)?.textContent),
    ...Array.from(input.labels ?? [], (label) => label.textContent),
  ].filter(Boolean).join(' '));
  if (explicit) return explicit;
  const container = input.parentElement;
  if (container?.querySelectorAll('input,button,select,textarea').length !== 1) return '';
  const fallback = compactText(container);
  return fallback.length <= SHORT_TEXT ? fallback : '';
}

export function selectorFor(element: Element): string {
  const doc = element.ownerDocument;
  let path = '';
  for (let node: Element | null = element; node; node = node.parentElement) {
    const testId = node.getAttribute('data-testid');
    const anchor = node.id ? '#' + CSS.escape(node.id) : testId ? `[data-testid="${CSS.escape(testId)}"]` : '';
    if (anchor) {
      const selector = path ? anchor + ' > ' + path : anchor;
      if (doc.querySelectorAll(selector).length === 1) return selector;
    }
    let nth = 1;
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.localName === node.localName && sibling.namespaceURI === node.namespaceURI) nth++;
    }
    const part = `${CSS.escape(node.localName)}:nth-of-type(${nth})`;
    path = path ? part + ' > ' + path : part;
    if (doc.querySelectorAll(path).length === 1) return path;
  }
  return path;
}

function smallestMatches<T>(matches: Located<T>[], equivalent: (a: T, b: T) => boolean): Located<T>[] {
  const byElement = new Map(matches.map((entry) => [entry.element, entry.match]));
  const redundant = new Set<Element>();
  for (const { element, match } of matches) {
    for (let node = element.parentElement; node; node = node.parentElement) {
      const parent = byElement.get(node);
      if (parent && equivalent(parent, match)) redundant.add(node);
    }
  }
  return matches.filter(({ element }) => !redundant.has(element));
}

export function scanDocument(initialChecked: WeakMap<HTMLInputElement, boolean>) {
  const found: Located[] = [];
  const timers: Located<CountdownMatch>[] = [];
  const scarcity: Located[] = [];
  const body = document.body;
  if (!body) return { found, timers };

  const checkout = isCheckoutPath(location.pathname);
  for (const input of body.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    if (!initialChecked.has(input)) initialChecked.set(input, input.checked);
    const label = labelFor(input);
    const match = detectPrechecked({
      checked: input.checked, defaultChecked: input.defaultChecked, initiallyChecked: initialChecked.get(input) === true,
      label, inOptInContext: checkout || !!input.form || !!input.closest('[role="form"]'),
    });
    const labelVisible = Array.from(input.labels ?? []).some(visible);
    if (match && (visible(input) || labelVisible)) found.push({ element: input, match });
  }

  for (const element of body.querySelectorAll('a[href],button,[role="button"],input[type="button"]')) {
    const match = detectConfirmshaming(element.getAttribute('aria-label') ||
      (element instanceof HTMLInputElement ? element.value : compactText(element)));
    if (match && visible(element)) found.push({ element, match });
  }

  const candidates = new Set<Element>();
  const nodes = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (!/\d|\b(?:only|left|stock|demand|selling|viewing)\b/i.test(node.nodeValue ?? '')) continue;
    let element = node.parentElement;
    if (element?.closest(IGNORED)) continue;
    for (let depth = 0; element && element !== body && depth < 3; depth++, element = element.parentElement) candidates.add(element);
  }
  for (const element of candidates) {
    const text = compactText(element);
    if (!text || text.length > SHORT_TEXT) continue;
    const match = detectScarcity(text);
    const nearby = compactText(element.parentElement);
    const countdown = detectCountdown(text, nearby.length <= SHORT_TEXT ? nearby : '');
    if ((!match && !countdown) || !visible(element)) continue;
    if (match) scarcity.push({ element, match });
    if (countdown) timers.push({ element, match: countdown });
  }
  found.push(...smallestMatches(scarcity, (a, b) => a.snippet.includes(b.snippet)));
  return { found, timers: smallestMatches(timers, (a, b) => a.seconds === b.seconds) };
}

export function targetFor(element: Element): Element {
  if (element instanceof HTMLInputElement && element.type === 'checkbox') {
    return Array.from(element.labels ?? []).find(visible) ?? element;
  }
  return element;
}
