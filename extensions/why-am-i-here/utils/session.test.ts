import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DURATION, HISTORY_LIMIT, MINUTE, SESSION_GRACE, appendHistory,
  normalizeDomain, normalizePreferences, sessionState, siteForHost, siteForUrl, snoozeSession, startSession,
} from './session';

const defaults = normalizePreferences();

describe('watched domains', () => {
  it.each(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'reddit.com', 'old.reddit.com'])(
    'matches %s as a default', (host) => expect(siteForHost(host, defaults.sites)).toBe(host.endsWith('youtube.com') ? 'youtube.com' : 'reddit.com'),
  );

  it.each(['notyoutube.com', 'youtube.com.example.com', '', 'example.com'])(
    'does not match %j', (host) => expect(siteForHost(host, defaults.sites)).toBeUndefined(),
  );

  it('normalizes custom domains and lets specific toggles override parents', () => {
    const prefs = normalizePreferences({
      duration: 15,
      sites: [{ domain: 'News.YCombinator.com. ', enabled: true }, { domain: 'm.YouTube.com', enabled: false }],
    });
    expect(prefs.duration).toBe(15);
    expect(siteForUrl('https://news.ycombinator.com/item?id=1', prefs.sites)).toBe('news.ycombinator.com');
    expect(siteForHost('m.youtube.com', prefs.sites)).toBeUndefined();
    expect(siteForHost('www.youtube.com', prefs.sites)).toBe('youtube.com');
  });

  it('handles disabled defaults, invalid input, and non-web URLs', () => {
    const prefs = normalizePreferences({ duration: 20, sites: [{ domain: 'reddit.com', enabled: false }] });
    expect(prefs.duration).toBe(DEFAULT_DURATION);
    expect(siteForUrl('https://old.reddit.com/', prefs.sites)).toBeUndefined();
    expect(siteForUrl('chrome://youtube.com/', prefs.sites)).toBeUndefined();
    expect(siteForUrl('invalid URL', prefs.sites)).toBeUndefined();
    expect(normalizeDomain('youtube.com/watch')).toBeUndefined();
    expect(normalizeDomain('-invalid.com')).toBeUndefined();
    expect(normalizeDomain('  EXAMPLE.COM. ')).toBe('example.com');
  });
});

describe('intent sessions', () => {
  it('starts a validated session or stays at prompt for empty intent', () => {
    expect(sessionState(undefined, 0)).toBe('prompt');
    expect(startSession('reddit.com', '  ', 10, 0)).toBeUndefined();
    expect(startSession('reddit.com', '  Find answer  ', 10, 1234)).toEqual({
      site: 'reddit.com', intent: 'Find answer', startedAt: 1234, nudgeAt: 1234 + 10 * MINUTE, snoozeCount: 0,
    });
  });

  it('becomes due at the deadline and expires after a day without action', () => {
    const session = startSession('youtube.com', 'One video', 5, 100)!;
    expect(sessionState(session, session.nudgeAt - 1)).toBe('active');
    expect(sessionState(session, session.nudgeAt)).toBe('nudge');
    expect(sessionState(session, session.nudgeAt + SESSION_GRACE - 1)).toBe('nudge');
    expect(sessionState(session, session.nudgeAt + SESSION_GRACE)).toBe('expired');
    expect(snoozeSession(session, session.nudgeAt + SESSION_GRACE)).toBeUndefined();
  });

  it('snoozes only a due session, increments count, and gives five minutes from the action', () => {
    const session = startSession('youtube.com', 'One video', 15, 0)!;
    expect(snoozeSession(session, session.nudgeAt - 1)).toBeUndefined();
    const now = session.nudgeAt + MINUTE;
    const snoozed = snoozeSession(session, now)!;
    expect(snoozed).toEqual({ ...session, snoozeCount: 1, nudgeAt: now + 5 * MINUTE });
    expect(sessionState(snoozed, now)).toBe('active');
    expect(sessionState(snoozed, snoozed.nudgeAt)).toBe('nudge');
    expect(snoozeSession(snoozed, snoozed.nudgeAt)?.snoozeCount).toBe(2);
  });

  it('caps history to the newest 50 independent entries', () => {
    let history: ReturnType<typeof appendHistory> = [];
    for (let n = 0; n <= HISTORY_LIMIT; n++) {
      history = appendHistory(history, startSession('reddit.com', 'Intent ' + n, 10, n)!);
    }
    expect(history).toHaveLength(50);
    expect(history[0]).toEqual({ site: 'reddit.com', intent: 'Intent 50', startedAt: 50 });
    expect(history[49]?.startedAt).toBe(1);
  });
});
