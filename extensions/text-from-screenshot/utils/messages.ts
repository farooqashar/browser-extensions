import { browser } from 'wxt/browser';
import type { Rectangle, Viewport } from './crop';

export type Request =
  | { type: 'start' }
  | { type: 'capture'; pixels: Rectangle; viewport: Viewport }
  | { type: 'copy'; text: string }
  | { type: 'clear' };

export type EngineRequest =
  | { type: 'engine-copy'; text: string }
  | { type: 'engine-ocr'; screenshot: string; pixels: Rectangle; viewport: Viewport };

export type Response =
  | { ok: true; text?: string; copied?: boolean }
  | { ok: false; error: string };

export function failure(error: unknown): Response {
  return { ok: false, error: error instanceof Error ? error.message : 'Could not complete the request.' };
}

export async function send(request: Request): Promise<Response> {
  try {
    return await browser.runtime.sendMessage(request);
  } catch (error) {
    return failure(error);
  }
}
