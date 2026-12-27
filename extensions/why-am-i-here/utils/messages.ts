import { browser } from 'wxt/browser';
import type { Duration, IntentSession } from './session';

export type IntentRequest =
  | { type: 'session-state' }
  | { type: 'start-session'; intent: string; duration: Duration }
  | { type: 'snooze-session' }
  | { type: 'close-tab' }
  | { type: 'clear-history' };

export type IntentResponse =
  | { ok: true; site?: string; duration?: Duration; session?: IntentSession }
  | { ok: false };

export async function request(message: IntentRequest): Promise<Extract<IntentResponse, { ok: true }>> {
  const response: IntentResponse | undefined = await browser.runtime.sendMessage(message);
  if (!response?.ok) throw new Error('Could not update intent session');
  return response;
}
