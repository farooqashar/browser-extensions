import { browser } from 'wxt/browser';
import { writeClipboard } from '../utils/clipboard';
import { cleanUrl } from '../utils/cleanUrl';
import { readPreferences, recordCopy } from '../utils/preferences';

const COMMAND = 'copy-clean-link';
const OFFSCREEN = '/offscreen.html';
let creatingOffscreen: Promise<void> | undefined;

async function copyText(text: string): Promise<void> {
  if (typeof document !== 'undefined') {
    await writeClipboard(text);
    return;
  }

  creatingOffscreen ??= (async () => {
    const contexts = await browser.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [browser.runtime.getURL(OFFSCREEN)],
    });
    if (!contexts.length) {
      await browser.offscreen.createDocument({
        url: OFFSCREEN,
        reasons: ['CLIPBOARD'],
        justification: 'Copy the selected clean link to the clipboard.',
      });
    }
  })().finally(() => { creatingOffscreen = undefined; });
  await creatingOffscreen;
  const copied = await browser.runtime.sendMessage({ type: 'clipboard-write', text });
  if (copied !== true) throw new Error('Clipboard unavailable');
}

async function copyCleanLink(url: string): Promise<number> {
  const { options } = await readPreferences();
  const result = cleanUrl(url, options);
  await copyText(result.cleanedUrl);
  const count = result.removedParams.length;
  await recordCopy(count).catch(() => {});
  return count;
}

function showToast(message: string): void {
  const id = 'clean-link-copy-toast';
  document.getElementById(id)?.remove();

  const host = document.createElement('div');
  host.id = id;
  Object.assign(host.style, {
    position: 'fixed',
    inset: 'auto 18px 18px auto',
    zIndex: '2147483647',
    pointerEvents: 'none',
  });
  const toast = document.createElement('div');
  toast.role = 'status';
  toast.textContent = message;
  Object.assign(toast.style, {
    background: '#163638',
    color: '#fff',
    padding: '10px 14px',
    borderRadius: '9px',
    boxShadow: '0 4px 18px #0003',
    font: '600 13px system-ui, sans-serif',
  });
  host.attachShadow({ mode: 'closed' }).append(toast);
  document.documentElement.append(host);
  setTimeout(() => host.remove(), 2200);
}

const badgeTimers = new Map<number, ReturnType<typeof setTimeout>>();

async function showFeedback(tabId: number, count: number | null): Promise<void> {
  clearTimeout(badgeTimers.get(tabId));
  await Promise.allSettled([
    browser.action.setBadgeText({ tabId, text: count === null ? '!' : count ? `-${count}` : '✓' }),
    browser.action.setBadgeBackgroundColor({ tabId, color: count === null ? '#9f2940' : '#145e64' }),
    browser.scripting.executeScript({
      target: { tabId },
      func: showToast,
      args: [
        count === null ? 'Could not copy link' :
        count ? `Copied clean link · ${count} removed` : 'Copied clean link',
      ],
    }),
  ]);
  clearTimeout(badgeTimers.get(tabId));
  badgeTimers.set(tabId, setTimeout(() => {
    badgeTimers.delete(tabId);
    void browser.action.setBadgeText({ tabId, text: '' }).catch(() => {});
  }, 2200));
}

async function copyWithFeedback(url: string | undefined, tabId: number | undefined): Promise<void> {
  let count: number | null = null;
  if (url) {
    try {
      count = await copyCleanLink(url);
    } catch {
      // The badge and toast report clipboard errors.
    }
  }
  if (tabId !== undefined) await showFeedback(tabId, count);
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(() => {
    void browser.contextMenus.removeAll().then(() => {
      browser.contextMenus.create({
        id: COMMAND,
        title: 'Copy clean link',
        contexts: ['link', 'page'],
      });
    }).catch(() => {});
  });

  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== COMMAND) return;
    void (async () => {
      const active = tab ?? (await browser.tabs.query({ active: true, currentWindow: true }))[0];
      await copyWithFeedback(active?.url, active?.id);
    })().catch(() => {});
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === COMMAND) {
      void copyWithFeedback(info.linkUrl ?? info.pageUrl ?? tab?.url, tab?.id);
    }
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== browser.runtime.id || message?.type !== COMMAND || typeof message.url !== 'string' || !message.url) {
      return;
    }
    void copyCleanLink(message.url).then(
      () => sendResponse(true),
      () => sendResponse(false),
    );
    return true;
  });
});
