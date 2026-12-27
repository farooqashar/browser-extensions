export interface SavedTab {
  url: string;
  title: string;
  favIconUrl?: string;
  pinned?: boolean;
}

export interface TabSession {
  id: string;
  name: string;
  createdAt: number;
  tabs: SavedTab[];
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

export function defaultSessionName(createdAt: number = Date.now()): string {
  return 'Session — ' + dateFormat.format(createdAt).replace(/\s+/g, ' ');
}

export function isRestorableUrl(value?: string): value is string {
  if (!value || value !== value.trim() || !/^(?:https?|file):\/\//i.test(value) || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'file:' || Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function isInlineIcon(value?: string): value is string {
  return Boolean(value && /^data:image\/(?:png|jpeg|gif|webp|avif|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/]+={0,2}$/i.test(value));
}

function isIconUrl(value: unknown): value is string {
  return typeof value === 'string' && (isInlineIcon(value) || isRestorableUrl(value));
}

export function createSession(
  name: string,
  tabs: readonly Partial<SavedTab>[],
  createdAt = Date.now(),
  id: string = crypto.randomUUID(),
): TabSession {
  const saved = tabs.flatMap((tab): SavedTab[] => {
    const url = tab.url?.trim();
    if (!isRestorableUrl(url)) return [];
    return [{
      url,
      title: tab.title?.trim() || url,
      ...(isIconUrl(tab.favIconUrl) && { favIconUrl: tab.favIconUrl }),
      ...(typeof tab.pinned === 'boolean' && { pinned: tab.pinned }),
    }];
  });
  return { id, name: name.trim() || defaultSessionName(createdAt), createdAt, tabs: saved };
}

export function filterSessions(sessions: readonly TabSession[], query: string): TabSession[] {
  const text = query.trim().toLowerCase();
  return sessions.filter((session) => !text || session.name.toLowerCase().includes(text) ||
    session.tabs.some((tab) => tab.title.toLowerCase().includes(text) || tab.url.toLowerCase().includes(text)));
}

export function exportSessionsJson(sessions: readonly TabSession[]): string {
  return JSON.stringify(sessions, null, 2);
}

function recordWithKeys(value: unknown, allowed: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).every((key) => allowed.includes(key));
}

function isSavedTab(value: unknown): value is SavedTab {
  return recordWithKeys(value, ['url', 'title', 'favIconUrl', 'pinned']) &&
    typeof value.url === 'string' && isRestorableUrl(value.url) &&
    typeof value.title === 'string' &&
    (!('favIconUrl' in value) || isIconUrl(value.favIconUrl)) &&
    (!('pinned' in value) || typeof value.pinned === 'boolean');
}

function isSession(value: unknown): value is TabSession {
  return recordWithKeys(value, ['id', 'name', 'createdAt', 'tabs']) &&
    typeof value.id === 'string' && Boolean(value.id.trim()) &&
    typeof value.name === 'string' && Boolean(value.name.trim()) &&
    typeof value.createdAt === 'number' && Number.isSafeInteger(value.createdAt) &&
    value.createdAt >= 0 && Number.isFinite(new Date(value.createdAt).getTime()) &&
    Array.isArray(value.tabs) && value.tabs.every(isSavedTab);
}

export function parseImportedSessions(json: string): TabSession[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!Array.isArray(data)) throw new Error('Expected a JSON array of saved sessions.');

  const result = new Map<string, TabSession>();
  for (const [index, item] of data.entries()) {
    if (!isSession(item)) throw new Error(`Session ${index + 1} has invalid fields or tab URLs.`);
    if (!result.has(item.id)) result.set(item.id, item);
  }
  return [...result.values()];
}
