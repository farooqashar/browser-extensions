import { browser, type Browser } from 'wxt/browser';
import { HISTORY, readHistory } from '../utils/history';
import { failure, type EngineRequest, type Request, type Response } from '../utils/messages';

const COMMAND = 'capture-region';
const OFFSCREEN = '/offscreen.html';
let creatingOffscreen: Promise<void> | undefined;
let capturing = false;
let writes = Promise.resolve();

function updateHistory(update: () => Promise<void>): Promise<void> {
  const next = writes.then(update);
  writes = next.catch(() => {});
  return next;
}

async function runEngine(request: EngineRequest): Promise<Response> {
  if (import.meta.env.FIREFOX) {
    const engine = await import('../utils/engine-request');
    return engine.runEngine(request);
  }

  creatingOffscreen ??= (async () => {
    const contexts = await browser.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [browser.runtime.getURL(OFFSCREEN)],
    });
    if (!contexts.length) {
      await browser.offscreen.createDocument({
        url: OFFSCREEN,
        reasons: ['WORKERS', 'CLIPBOARD'],
        justification: 'Recognize text on-device and copy the result to the clipboard.',
      });
    }
  })().finally(() => { creatingOffscreen = undefined; });
  await creatingOffscreen;
  return browser.runtime.sendMessage(request);
}

async function start(tabId?: number): Promise<Response> {
  if (tabId === undefined) return { ok: false, error: 'Open a page first.' };
  const show = () => browser.tabs.sendMessage(tabId, { type: 'show-selection' }, { frameId: 0 });
  try {
    try {
      return await show();
    } catch {
      await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/content.js'] });
      return await show();
    }
  } catch {
    return { ok: false, error: 'This page does not allow region capture.' };
  }
}

async function capture(tab: Browser.tabs.Tab, request: Extract<Request, { type: 'capture' }>): Promise<Response> {
  if (capturing) return { ok: false, error: 'Another capture is processing. Try again in a moment.' };
  const activeTabMatches = async () => {
    const [active] = await browser.tabs.query({ windowId: tab.windowId, active: true });
    return active?.id === tab.id;
  };
  const inactive = { ok: false, error: 'Keep this tab active while taking the screenshot.' } as const;
  capturing = true;
  try {
    if (!await activeTabMatches()) return inactive;
    const screenshot = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    if (!await activeTabMatches()) return inactive;
    const { pixels, viewport } = request;
    const result = await runEngine({ type: 'engine-ocr', screenshot, pixels, viewport });
    if (result.ok && result.text) {
      const entry = { text: result.text, createdAt: Date.now() };
      await updateHistory(async () => {
        await browser.storage.local.set({ [HISTORY]: [entry, ...await readHistory()].slice(0, 10) });
      });
    }
    return result;
  } finally {
    capturing = false;
  }
}

async function startFromAction(tabId?: number): Promise<void> {
  const result = await start(tabId);
  if (tabId !== undefined) {
    await browser.action.setBadgeText({ tabId, text: result.ok ? '' : '!' }).catch(() => {});
  }
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.create({ id: COMMAND, title: 'Extract text from area', contexts: ['all'] });
  });
  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === COMMAND) void startFromAction(tab?.id);
  });
  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== COMMAND) return;
    void (async () => {
      const target = tab ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0];
      await startFromAction(target?.id);
    })().catch(() => {});
  });
  browser.runtime.onMessage.addListener((request: Request, sender, respond: (result: Response) => void) => {
    if (sender.id !== browser.runtime.id) return;
    const popup = sender.url === browser.runtime.getURL('/popup.html');
    const page = sender.frameId === 0 ? sender.tab : undefined;
    let result: Promise<Response>;
    switch (request?.type) {
      case 'start':
        if (!popup) return;
        result = browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => start(tab?.id));
        break;
      case 'capture':
        if (!page) return;
        result = capture(page, request);
        break;
      case 'copy':
        if ((!popup && !page) || typeof request.text !== 'string') return;
        result = runEngine({ type: 'engine-copy', text: request.text });
        break;
      case 'clear':
        if (!popup) return;
        result = updateHistory(() => browser.storage.local.remove(HISTORY)).then(() => ({ ok: true }));
        break;
      default:
        return;
    }
    void result.then(respond, (error: unknown) => respond(failure(error)));
    return true;
  });
});
