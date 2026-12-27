import { browser } from 'wxt/browser';
import { normalizePreferences } from './session';
import type { HistoryItem, Preferences } from './session';

const SETTINGS = 'intentPreferences';
const HISTORY = 'intentHistory';

export async function readPreferences(): Promise<Preferences> {
  return normalizePreferences((await browser.storage.local.get(SETTINGS))[SETTINGS]);
}

export function savePreferences(prefs: Preferences): Promise<void> {
  return browser.storage.local.set({ [SETTINGS]: prefs });
}

export async function readHistory(): Promise<HistoryItem[]> {
  const value: unknown = (await browser.storage.local.get(HISTORY))[HISTORY];
  return Array.isArray(value) ? value as HistoryItem[] : [];
}

export function saveHistory(history: HistoryItem[]): Promise<void> {
  return browser.storage.local.set({ [HISTORY]: history });
}

export function onPreferencesChanged(update: (prefs: Preferences) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[SETTINGS];
    if (area === 'local' && change) update(normalizePreferences(change.newValue));
  });
}

export function onHistoryChanged(update: () => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[HISTORY]) update();
  });
}
