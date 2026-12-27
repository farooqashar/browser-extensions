import { snapshotElement } from './watcher';

export function extractSnapshot(html: string, selector: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const matches = doc.querySelectorAll(selector);
  if (matches.length === 0) throw new Error('Element not found in the fetched HTML. Try opening the page for a live check.');
  if (matches.length > 1) throw new Error('The selector matches multiple elements. Pick the element again.');
  return snapshotElement(matches.item(0));
}
