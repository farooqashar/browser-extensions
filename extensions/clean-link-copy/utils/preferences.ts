import { browser } from 'wxt/browser';
import type { CleanOptions } from './cleanUrl';

export interface CopyStats {
  linksCleaned: number;
  paramsStripped: number;
}

const keys = ['extraParams', 'allowlist', 'linksCleaned', 'paramsStripped'];

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export async function readPreferences(): Promise<{ options: Required<CleanOptions>; stats: CopyStats }> {
  const { extraParams, allowlist, linksCleaned, paramsStripped } = await browser.storage.local.get(keys);
  return {
    options: { extraParams: strings(extraParams), allowlist: strings(allowlist) },
    stats: { linksCleaned: count(linksCleaned), paramsStripped: count(paramsStripped) },
  };
}

export async function saveExtraParams(extraParams: readonly string[]): Promise<void> {
  await browser.storage.local.set({ extraParams });
}

let pendingStats = Promise.resolve();

export function recordCopy(removedCount: number): Promise<void> {
  const write = pendingStats.then(async () => {
    const { stats } = await readPreferences();
    await browser.storage.local.set({
      linksCleaned: stats.linksCleaned + 1,
      paramsStripped: stats.paramsStripped + removedCount,
    });
  });
  pendingStats = write.catch(() => {});
  return write;
}
