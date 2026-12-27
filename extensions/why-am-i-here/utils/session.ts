export const DURATIONS = [5, 10, 15, 30] as const;
export type Duration = typeof DURATIONS[number];
export const DEFAULT_DURATION: Duration = 10;
export const DEFAULT_DOMAINS = ['youtube.com', 'reddit.com'] as const;

export const MINUTE = 60_000;
export const SNOOZE_MINUTES = 5;
export const SESSION_GRACE = 24 * 60 * MINUTE;
export const HISTORY_LIMIT = 50;
export const INTENT_LIMIT = 160;

export interface WatchedSite {
  domain: string;
  enabled: boolean;
}

export interface Preferences {
  sites: WatchedSite[];
  duration: Duration;
}

export interface IntentSession {
  intent: string;
  startedAt: number;
  nudgeAt: number;
  snoozeCount: number;
  site: string;
}

export type HistoryItem = Pick<IntentSession, 'intent' | 'startedAt' | 'site'>;

export function isDuration(value: unknown): value is Duration {
  return DURATIONS.some((duration) => value === duration);
}

export function normalizeDomain(input: string): string | undefined {
  const value = input.trim().replace(/\.$/, '');
  if (!value || /[\s/:@?#%\\]/u.test(value)) return;
  try {
    const host = new URL('https://' + value).hostname;
    const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
    if (host.length <= 253 && host.split('.').every((part) => label.test(part))) return host;
  } catch {
    return;
  }
}

export function normalizePreferences(input?: unknown): Preferences {
  const data = (input ?? {}) as Partial<Preferences>;
  const sites = new Map<string, boolean>(DEFAULT_DOMAINS.map((domain) => [domain, true]));
  if (Array.isArray(data.sites)) {
    for (const item of data.sites) {
      if (typeof item?.domain !== 'string' || typeof item.enabled !== 'boolean') continue;
      const domain = normalizeDomain(item.domain);
      if (domain) sites.set(domain, item.enabled);
    }
  }
  return {
    sites: Array.from(sites, ([domain, enabled]) => ({ domain, enabled })),
    duration: isDuration(data.duration) ? data.duration : DEFAULT_DURATION,
  };
}

export function siteForHost(host: string, sites: readonly WatchedSite[]): string | undefined {
  const name = host.toLowerCase().replace(/\.$/, '');
  let best: WatchedSite | undefined;
  for (const site of sites) {
    if ((name === site.domain || name.endsWith('.' + site.domain)) &&
      (!best || site.domain.length > best.domain.length)) best = site;
  }
  return best?.enabled ? best.domain : undefined;
}

export function siteForUrl(url: string | undefined, sites: readonly WatchedSite[]): string | undefined {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return siteForHost(parsed.hostname, sites);
  } catch {
    return;
  }
}

export function startSession(site: string, intent: string, duration: Duration, now: number): IntentSession | undefined {
  const text = intent.trim().slice(0, INTENT_LIMIT);
  if (!site || !text || !isDuration(duration)) return;
  return { intent: text, site, startedAt: now, nudgeAt: now + duration * MINUTE, snoozeCount: 0 };
}

export function sessionState(session: IntentSession | undefined, now: number): 'prompt' | 'active' | 'nudge' | 'expired' {
  if (!session) return 'prompt';
  if (now >= session.nudgeAt + SESSION_GRACE) return 'expired';
  return now >= session.nudgeAt ? 'nudge' : 'active';
}

export function snoozeSession(session: IntentSession | undefined, now: number): IntentSession | undefined {
  if (!session || sessionState(session, now) !== 'nudge') return;
  return { ...session, nudgeAt: now + SNOOZE_MINUTES * MINUTE, snoozeCount: session.snoozeCount + 1 };
}

export function appendHistory(history: readonly HistoryItem[], session: IntentSession): HistoryItem[] {
  const { intent, site, startedAt } = session;
  return [{ intent, site, startedAt }, ...history].slice(0, HISTORY_LIMIT);
}
