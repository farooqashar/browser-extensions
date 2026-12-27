import { browser, type Browser } from 'wxt/browser';
import { failure, type Command, type PageMessage, type Response } from '../utils/messages';
import { readWatchers, WATCHERS } from '../utils/storage';
import { applyCheckError, applySnapshot, createWatcher, INTERVALS, markAsSeen, type Watcher } from '../utils/watcher';

const ALARM = 'check-watched-pages';
const OFFSCREEN = '/offscreen.html';
let openingParser: Promise<void> | undefined;
let writes = Promise.resolve();
const inFlight = new Map<string, Promise<void>>();

async function updateBadge(watchers: readonly Watcher[]): Promise<void> {
  const count = watchers.filter(({ changed }) => changed).length;
  await browser.action.setBadgeText({ text: count ? String(count) : '' });
}

function updateWatchers(update: (watchers: Watcher[]) => Watcher[]): Promise<void> {
  const next = writes.then(async () => {
    const current = await readWatchers();
    const updated = update(current);
    if (current.length === updated.length && current.every((entry, i) => entry === updated[i])) return;
    await browser.storage.local.set({ [WATCHERS]: updated });
    await updateBadge(updated);
  });
  writes = next.catch(() => {});
  return next;
}

function watchableUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const url = new URL(value);
  return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password ? url.href : undefined;
}

async function parseHtml(html: string, selector: string): Promise<string> {
  if (import.meta.env.FIREFOX) {
    const { extractSnapshot } = await import('../utils/parse');
    return extractSnapshot(html, selector);
  }
  openingParser ??= (async () => {
    const contexts = await browser.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [browser.runtime.getURL(OFFSCREEN)],
    });
    if (!contexts.length) {
      await browser.offscreen.createDocument({
        url: OFFSCREEN,
        reasons: ['DOM_PARSER'],
        justification: 'Read the selected text from a fetched page without opening or running that page.',
      });
    }
  })().finally(() => { openingParser = undefined; });
  await openingParser;
  const result: Response = await browser.runtime.sendMessage({ type: 'parse-html', html, selector });
  if (!result.ok) throw new Error(result.error);
  if (result.text === undefined) throw new Error('Could not read the page text.');
  return result.text;
}

async function fetchSnapshot(watcher: Watcher): Promise<string> {
  const response = await fetch(watcher.url, {
    signal: AbortSignal.timeout(20_000), cache: 'no-store', credentials: 'omit', redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error(`The page returned HTTP ${response.status}.`);
  return parseHtml(await response.text(), watcher.selector);
}

function check(watcher: Watcher): Promise<void> {
  const existing = inFlight.get(watcher.id);
  if (existing) return existing;
  const pending = (async () => {
    let result: { text: string } | { error: string };
    try {
      result = { text: await fetchSnapshot(watcher) };
    } catch (error) {
      result = { error: error instanceof Error ? error.message : 'Could not fetch the page.' };
    }
    await updateWatchers((watchers) => watchers.map((current) => {
      if (current.id !== watcher.id || current.lastCheckedAt !== watcher.lastCheckedAt ||
          current.baselineText !== watcher.baselineText) return current;
      return 'text' in result
        ? applySnapshot(current, result.text, Date.now())
        : applyCheckError(current, result.error, Date.now());
    }));
  })().finally(() => { inFlight.delete(watcher.id); });
  inFlight.set(watcher.id, pending);
  return pending;
}

async function checkMany(watchers: Watcher[]): Promise<void> {
  for (let i = 0; i < watchers.length; i += 4) {
    await Promise.all(watchers.slice(i, i + 4).map(check));
  }
}

async function checkDue(): Promise<void> {
  const now = Date.now();
  await checkMany((await readWatchers()).filter((entry) => now - entry.lastCheckedAt >= entry.intervalMinutes * 60_000));
}

async function enableAlarm(): Promise<void> {
  if (!await browser.alarms.get(ALARM)) await browser.alarms.create(ALARM, { periodInMinutes: 1 });
}

async function pick(): Promise<Response> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined || !watchableUrl(tab.url)) {
    return { ok: false, error: 'Open an HTTP or HTTPS page first.' };
  }
  const id = tab.id;
  const start = () => browser.tabs.sendMessage(id, { type: 'show-picker' }, { frameId: 0 });
  try {
    try {
      return await start();
    } catch {
      await browser.scripting.executeScript({ target: { tabId: id }, files: ['/content-scripts/content.js'] });
      return await start();
    }
  } catch {
    return { ok: false, error: 'This page does not allow the element picker.' };
  }
}

async function handleCommand(command: Command): Promise<Response> {
  switch (command.type) {
    case 'pick':
      return pick();
    case 'check': {
      const watchers = (await readWatchers()).filter(({ id }) => command.id === undefined || command.id === id);
      await checkMany(watchers);
      const successes = (await readWatchers()).filter((entry) => !entry.lastError && watchers.some(({ id }) => id === entry.id)).length;
      const errors = watchers.length - successes;
      return { ok: true, message: watchers.length ? `Checked ${watchers.length} ${watchers.length === 1 ? 'watcher' : 'watchers'}${errors ? ` · ${errors} with errors` : ''}.` : 'No watchers to check.' };
    }
    case 'interval':
      if (!INTERVALS.some((interval) => interval === command.minutes)) throw new Error('Unsupported interval.');
      await updateWatchers((watchers) => watchers.map((entry) => entry.id === command.id ? { ...entry, intervalMinutes: command.minutes } : entry));
      break;
    case 'seen':
      await updateWatchers((watchers) => watchers.map((entry) => entry.id === command.id ? markAsSeen(entry) : entry));
      break;
    case 'delete':
      await updateWatchers((watchers) => watchers.filter(({ id }) => id !== command.id));
      break;
  }
  return { ok: true };
}

async function handlePage(message: PageMessage, sender: Browser.runtime.MessageSender): Promise<Response> {
  const url = watchableUrl(message.url);
  const tab = sender.tab?.id === undefined ? undefined : await browser.tabs.get(sender.tab.id);
  if (!url || url !== watchableUrl(tab?.url)) return { ok: false, error: 'This page is no longer active.' };
  if (message.type === 'live-list') {
    return { ok: true, targets: (await readWatchers()).filter((entry) => entry.url === url)
      .map(({ id, selector, latestText }) => ({ id, selector, latestText })) };
  }
  if (message.type === 'live-update') {
    const samples = new Map(message.samples.map(({ id, text }) => [id, text]));
    await updateWatchers((watchers) => watchers.map((entry) => {
      const text = entry.url === url ? samples.get(entry.id) : undefined;
      return text === undefined ? entry : applySnapshot(entry, text, Date.now());
    }));
    return { ok: true };
  }
  const watcher = createWatcher(url, message.element);
  let added = false;
  await updateWatchers((watchers) => {
    if (watchers.some((entry) => entry.url === url && entry.selector === watcher.selector)) return watchers;
    added = true;
    return [...watchers, watcher];
  });
  return { ok: true, message: added ? 'Element added to Page Change Watcher.' : 'This element is already watched.' };
}

export default defineBackground(() => {
  browser.alarms.onAlarm.addListener(({ name }) => {
    if (name === ALARM) void checkDue().catch(console.error);
  });
  browser.runtime.onMessage.addListener((message: Command | PageMessage, sender, respond: (result: Response) => void) => {
    if (sender.id !== browser.runtime.id) return;
    let result: Promise<Response>;
    switch (message?.type) {
      case 'pick': case 'check': case 'interval': case 'seen': case 'delete':
        if (sender.url !== browser.runtime.getURL('/popup.html')) return;
        result = handleCommand(message);
        break;
      case 'save': case 'live-list': case 'live-update':
        if (sender.frameId !== 0 || !sender.tab) return;
        result = handlePage(message, sender);
        break;
      default:
        return;
    }
    void result.then(respond, (error: unknown) => respond(failure(error)));
    return true;
  });
  void enableAlarm().catch(console.error);
  void readWatchers().then(updateBadge).catch(console.error);
});
