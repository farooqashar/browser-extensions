import { browser } from 'wxt/browser';

export const HISTORY = 'ocrCaptures';
export type Capture = { text: string; createdAt: number };

export async function readHistory(): Promise<Capture[]> {
  const { [HISTORY]: captures } = await browser.storage.local.get(HISTORY);
  return Array.isArray(captures) ? captures : [];
}
