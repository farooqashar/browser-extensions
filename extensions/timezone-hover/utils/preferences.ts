import { browser } from 'wxt/browser';
import type { TimeFormat } from './timeParser';

export interface Preferences {
  enabled: boolean;
  format: TimeFormat;
  mutedHosts: string[];
  pinnedZones: string[];
}

const KEY = 'timezoneHoverSettings';

export const defaults: Preferences = { enabled: true, format: '12h', mutedHosts: [], pinnedZones: [] };
export const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function normalizeZone(value: string): string | undefined {
  const input = value.trim();
  if (!input || /^[+-]/.test(input)) return;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: input }).resolvedOptions().timeZone;
  } catch {
    return;
  }
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function normalize(value: unknown): Preferences {
  if (!value || typeof value !== 'object') return defaults;
  const data = value as Partial<Preferences>;
  return {
    enabled: data.enabled !== false,
    format: data.format === '24h' ? '24h' : '12h',
    mutedHosts: [...new Set(strings(data.mutedHosts))],
    pinnedZones: [...new Set(strings(data.pinnedZones).map(normalizeZone).filter((zone): zone is string => Boolean(zone)))],
  };
}

export async function readPreferences(): Promise<Preferences> {
  return normalize((await browser.storage.local.get(KEY))[KEY]);
}

export function savePreferences(prefs: Preferences): Promise<void> {
  return browser.storage.local.set({ [KEY]: prefs });
}

export function onPreferencesChanged(update: (prefs: Preferences) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[KEY];
    if (area === 'local' && change) update(normalize(change.newValue));
  });
}
