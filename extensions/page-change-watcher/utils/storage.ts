import { browser } from 'wxt/browser';
import type { Watcher } from './watcher';

export const WATCHERS = 'pageWatchers';

export async function readWatchers(): Promise<Watcher[]> {
  const { [WATCHERS]: watchers } = await browser.storage.local.get(WATCHERS);
  return Array.isArray(watchers) ? watchers : [];
}
