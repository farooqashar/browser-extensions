import { browser } from 'wxt/browser';
import type { Browser } from 'wxt/browser';
import { createSession, isRestorableUrl, parseImportedSessions } from './sessions';
import type { SavedTab, TabSession } from './sessions';

const KEY = 'tabSessions';
export type RestoreMode = 'new-window' | 'current-window';

type SaveResult = { session: TabSession; closed: number; notClosed: number };
type RestoreResult = { opened: number; failed: number };

export async function readSessions(): Promise<TabSession[]> {
  const value: unknown = (await browser.storage.local.get(KEY))[KEY];
  return Array.isArray(value) ? value as TabSession[] : [];
}

export function onSessionsChanged(update: () => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) update();
  });
}

function writeSessions(sessions: TabSession[]): Promise<void> {
  return browser.storage.local.set({ [KEY]: sessions });
}

export async function importSessions(json: string): Promise<number> {
  const imported = parseImportedSessions(json);
  const sessions = await readSessions();
  const existing = new Set(sessions.map(({ id }) => id));
  const unique = imported.filter(({ id }) => !existing.has(id));
  if (unique.length) await writeSessions([...sessions, ...unique]);
  return unique.length;
}

export async function renameSession(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Enter a name for the session.');
  const sessions = await readSessions();
  if (!sessions.some((session) => session.id === id)) throw new Error('This session no longer exists.');
  await writeSessions(sessions.map((session) => session.id === id ? { ...session, name: trimmed } : session));
}

export async function deleteSession(id: string): Promise<void> {
  await writeSessions((await readSessions()).filter((session) => session.id !== id));
}

export function windowTabs(windowId?: number): Promise<Browser.tabs.Tab[]> {
  return browser.tabs.query(windowId === undefined ? { currentWindow: true } : { windowId })
    .then((tabs) => tabs.sort((a, b) => a.index - b.index));
}

export async function saveCurrentWindow(
  name: string,
  closeAfterSave = false,
  windowId?: number,
): Promise<SaveResult> {
  const tabs = await windowTabs(windowId);
  const session = createSession(name, tabs);
  if (!session.tabs.length) throw new Error('This window has no restorable web or file tabs.');
  await writeSessions([session, ...await readSessions()]);
  if (!closeAfterSave) return { session, closed: 0, notClosed: 0 };

  const captured = new Map(tabs
    .filter((tab) => {
      const url = tab.url?.trim();
      return tab.id !== undefined && isRestorableUrl(url) &&
        !(import.meta.env.FIREFOX && new URL(url).protocol === 'file:');
    })
    .map((tab) => [tab.id!, tab.url]));
  const originalWindow = tabs[0]!.windowId;
  const current = await windowTabs(originalWindow).catch(() => []);
  const candidates = current.filter((tab) => tab.id !== undefined && captured.has(tab.id) &&
    captured.get(tab.id) === tab.url && (!tab.pendingUrl || tab.pendingUrl === tab.url));

  if (candidates.length && candidates.length === current.length) {
    try {
      await browser.tabs.create({ windowId: originalWindow });
    } catch {
      return { session, closed: 0, notClosed: session.tabs.length };
    }
  }

  const outcomes = await Promise.allSettled(candidates.map((tab) => browser.tabs.remove(tab.id!)));
  const closed = outcomes.filter(({ status }) => status === 'fulfilled').length;
  return { session, closed, notClosed: session.tabs.length - closed };
}

function openTab(tab: SavedTab, windowId?: number, active = false): Promise<Browser.tabs.Tab> {
  if (!isRestorableUrl(tab.url)) throw new Error('This tab URL cannot be restored.');
  return browser.tabs.create({ url: tab.url, pinned: Boolean(tab.pinned), active, windowId });
}

export async function restoreSingleTab(tab: SavedTab, windowId?: number): Promise<void> {
  await openTab(tab, windowId, true);
}

export async function restoreSession(session: TabSession, mode: RestoreMode, currentWindowId?: number): Promise<RestoreResult> {
  if (!session.tabs.length) throw new Error('This session has no tabs to restore.');

  let windowId = currentWindowId;
  let placeholder: number | undefined;
  if (mode === 'new-window') {
    const created = await browser.windows.create({ focused: false, url: 'about:blank' });
    windowId = created?.id;
    if (windowId === undefined) throw new Error('Could not open a new window.');
    placeholder = (created?.tabs ?? await windowTabs(windowId))[0]?.id;
  }

  const opened: Browser.tabs.Tab[] = [];
  for (const tab of session.tabs) {
    try {
      opened.push(await openTab(tab, windowId));
    } catch {
      // A blocked URL should not prevent the other tabs from being restored.
    }
  }

  if (!opened.length) {
    if (mode === 'new-window' && windowId !== undefined) await browser.windows.remove(windowId).catch(() => {});
    throw new Error('None of the tabs could be opened. Your saved session is unchanged.');
  }

  if (placeholder !== undefined) {
    const tab = await browser.tabs.get(placeholder).catch(() => undefined);
    if (tab && (!tab.url || tab.url === 'about:blank') && (!tab.pendingUrl || tab.pendingUrl === 'about:blank')) {
      await browser.tabs.remove(placeholder).catch(() => {});
    }
  }

  const failed = session.tabs.length - opened.length;
  if (!failed) {
    const first = opened[0]?.id;
    if (first !== undefined) await browser.tabs.update(first, { active: true }).catch(() => {});
    if (mode === 'new-window' && windowId !== undefined) await browser.windows.update(windowId, { focused: true }).catch(() => {});
  }
  return { opened: opened.length, failed };
}
