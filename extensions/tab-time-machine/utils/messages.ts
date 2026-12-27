import { browser } from 'wxt/browser';
import type { RestoreMode } from './storage';

export type Command =
  | { type: 'save'; name: string; close: boolean; windowId?: number }
  | { type: 'restore'; id: string; mode: RestoreMode; windowId?: number }
  | { type: 'open-tab'; id: string; index: number; windowId?: number }
  | { type: 'rename'; id: string; name: string }
  | { type: 'delete'; id: string }
  | { type: 'import'; json: string };

export type CommandResponse = { ok: boolean; message: string };

export async function runCommand(command: Command): Promise<string> {
  const response: CommandResponse | undefined = await browser.runtime.sendMessage(command);
  if (!response?.ok) throw new Error(response?.message ?? 'Could not complete this action.');
  return response.message;
}
