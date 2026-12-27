import { browser } from 'wxt/browser';
import { observeTimer, pageKey, type TimerRecord } from '../utils/detectors';
import type { BackgroundMessage } from '../utils/messages';

const HISTORY = 'darkPatternTimerHistory';
const DAY = 24 * 60 * 60 * 1000;
type SeenTimer = TimerRecord & { selector: string; tabId: number };
type TimerPage = { page: string; records: SeenTimer[] };
type Observation = Extract<BackgroundMessage, { type: 'observe-timers' }>;
let writes = Promise.resolve();

function trackTimers(request: Observation, tabId: number): Promise<string[]> {
  const tracking = writes.then(async () => {
    const now = Date.now();
    const { [HISTORY]: saved } = await browser.storage.local.get(HISTORY);
    const pages: TimerPage[] = Array.isArray(saved) ? saved : [];
    const records = pages.find((entry) => entry.page === request.page)?.records
      .filter((entry) => now - entry.observedAt < DAY) ?? [];
    const resetting: string[] = [];
    const updated: SeenTimer[] = [];
    const selectors = new Set<string>();
    let dirty = false;
    for (const { selector, seconds } of request.timers.slice(0, 40)) {
      if (selectors.has(selector)) continue;
      selectors.add(selector);
      const previous = records.find((entry) => entry.tabId === tabId && entry.selector === selector);
      if (previous && previous.documentId === request.documentId && now - previous.observedAt < 4000) {
        if (previous.resetting) resetting.push(selector);
        updated.push(previous);
        continue;
      }
      const observed = observeTimer(previous, { documentId: request.documentId, seconds, observedAt: now });
      if (observed.resetting) resetting.push(selector);
      updated.push({ ...observed, selector, tabId });
      dirty = true;
    }
    if (dirty) {
      const other = records.filter((entry) => entry.tabId !== tabId || !selectors.has(entry.selector));
      const history = [{ page: request.page, records: [...updated, ...other].slice(0, 80) },
        ...pages.filter((entry) => entry.page !== request.page && entry.records.some((record) => now - record.observedAt < DAY))];
      await browser.storage.local.set({ [HISTORY]: history.slice(0, 60) });
    }
    return resetting;
  });
  writes = tracking.then(() => {}, () => {});
  return tracking;
}

async function updateBadge(tabId: number, count: number, high: boolean): Promise<void> {
  if (count > 0) await browser.action.setBadgeBackgroundColor({ tabId, color: high ? '#a72e44' : '#a85a00' });
  await browser.action.setBadgeText({ tabId, text: count > 99 ? '99+' : count > 0 ? String(count) : '' });
}

export default defineBackground(() => {
  browser.tabs.onUpdated.addListener((tabId, change) => {
    if (change.status === 'loading') void updateBadge(tabId, 0, false).catch(() => {});
  });
  browser.runtime.onMessage.addListener((request: BackgroundMessage, sender, respond) => {
    const tabId = sender.tab?.id;
    if (sender.id !== browser.runtime.id || sender.frameId !== 0 || tabId === undefined) return;
    if (request?.type === 'observe-timers' && sender.url && pageKey(sender.url) === request.page) {
      void trackTimers(request, tabId).then(respond, () => respond([]));
      return true;
    }
    if (request?.type === 'finding-count') {
      void updateBadge(tabId, request.count, request.high).then(() => respond(true), () => respond(false));
      return true;
    }
  });
});
