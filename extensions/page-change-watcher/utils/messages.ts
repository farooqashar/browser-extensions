import { browser } from 'wxt/browser';
import type { PickedElement, Watcher } from './watcher';

export type Command =
  | { type: 'pick' }
  | { type: 'check'; id?: string }
  | { type: 'interval'; id: string; minutes: number }
  | { type: 'seen'; id: string }
  | { type: 'delete'; id: string };

export type PageMessage =
  | { type: 'save'; url: string; element: PickedElement }
  | { type: 'live-list'; url: string }
  | { type: 'live-update'; url: string; samples: { id: string; text: string }[] };

export type ParseRequest = { type: 'parse-html'; html: string; selector: string };
export type Response = {
  ok: true;
  targets?: Pick<Watcher, 'id' | 'selector' | 'latestText'>[];
  text?: string;
  message?: string;
} | { ok: false; error: string };

export function failure(error: unknown): Response {
  return { ok: false, error: error instanceof Error ? error.message : 'Could not complete this action.' };
}

export async function send(message: Command | PageMessage): Promise<Response> {
  try {
    return await browser.runtime.sendMessage(message);
  } catch (error) {
    return failure(error);
  }
}
