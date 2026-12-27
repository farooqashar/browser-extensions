import { browser } from 'wxt/browser';
import type { Browser } from 'wxt/browser';
import type { IntentRequest, IntentResponse } from '../utils/messages';
import { appendHistory, isDuration, sessionState, siteForUrl, snoozeSession, startSession } from '../utils/session';
import type { IntentSession, Preferences } from '../utils/session';
import { onPreferencesChanged, readHistory, readPreferences, saveHistory } from '../utils/storage';

const tabKey = (tabId: number) => 'tabIntent:' + tabId;

async function setBadge(tab: Browser.tabs.Tab, prefs: Preferences): Promise<void> {
  if (tab.id === undefined) return;
  const tabId = tab.id;
  const site = siteForUrl(tab.url, prefs.sites);
  await Promise.allSettled([
    browser.action.setBadgeText({ tabId, text: site ? '•' : '' }),
    ...(site ? [browser.action.setBadgeBackgroundColor({ tabId, color: '#6c4bb1' })] : []),
  ]);
}

async function refreshBadges(prefs?: Preferences): Promise<void> {
  const options = prefs ?? await readPreferences();
  const tabs = await browser.tabs.query({});
  await Promise.all(tabs.map((tab) => setBadge(tab, options)));
}

async function handle(message: IntentRequest, sender: Browser.runtime.MessageSender): Promise<IntentResponse> {
  if (message.type === 'clear-history') {
    if (sender.url !== browser.runtime.getURL('/popup.html')) return { ok: false };
    await saveHistory([]);
    return { ok: true };
  }

  const tabId = sender.tab?.id;
  if (tabId === undefined || sender.frameId !== 0) return { ok: false };
  const prefs = await readPreferences();
  const site = siteForUrl(sender.url, prefs.sites);
  if (!site) return { ok: true };
  if (message.type === 'close-tab') {
    const currentTab = await browser.tabs.get(tabId);
    if (siteForUrl(currentTab.url, prefs.sites) !== site) return { ok: false };
    await browser.tabs.remove(tabId);
    return { ok: true };
  }

  const now = Date.now();
  const key = tabKey(tabId);
  const value: unknown = (await browser.storage.session.get(key))[key];
  const stored = Array.isArray(value) ? value as IntentSession[] : [];
  const sessions = stored.filter((session) => sessionState(session, now) !== 'expired');
  let session = sessions.find((session) => session.site === site);

  if (message.type === 'start-session') {
    if (typeof message.intent !== 'string' || !isDuration(message.duration)) return { ok: false };
    session = startSession(site, message.intent, message.duration, now);
    if (!session) return { ok: false };
    await saveHistory(appendHistory(await readHistory(), session));
  } else if (message.type === 'snooze-session') {
    session = snoozeSession(session, now);
    if (!session) return { ok: false };
  }

  if (message.type !== 'session-state' || sessions.length !== stored.length) {
    const next = sessions.filter((stored) => stored.site !== site);
    if (session) next.push(session);
    if (next.length) await browser.storage.session.set({ [key]: next });
    else await browser.storage.session.remove(key);
  }
  return { ok: true, site, duration: prefs.duration, session };
}

export default defineBackground(() => {
  let queue = Promise.resolve();
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task);
    queue = result.then(() => {}, () => {});
    return result;
  };

  browser.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== browser.runtime.id || ![
      'session-state', 'start-session', 'snooze-session', 'close-tab', 'clear-history',
    ].includes(message?.type)) return;
    void enqueue(() => handle(message, sender)).then(respond, () => respond({ ok: false }));
    return true;
  });
  browser.tabs.onRemoved.addListener((id) => {
    void enqueue(() => browser.storage.session.remove(tabKey(id))).catch(() => {});
  });
  browser.tabs.onUpdated.addListener((_id, change, tab) => {
    if (change.url !== undefined || change.status === 'complete') {
      void readPreferences().then((prefs) => setBadge(tab, prefs)).catch(() => {});
    }
  });
  browser.runtime.onInstalled.addListener(() => { void refreshBadges().catch(() => {}); });
  browser.runtime.onStartup.addListener(() => { void refreshBadges().catch(() => {}); });
  onPreferencesChanged((prefs) => { void refreshBadges(prefs).catch(() => {}); });
});
