import { browser } from 'wxt/browser';
import { writeClipboard } from '../../utils/clipboard';

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== browser.runtime.id || message?.type !== 'clipboard-write' || typeof message.text !== 'string') {
    return;
  }
  void writeClipboard(message.text).then(
    () => sendResponse(true),
    () => sendResponse(false),
  );
  return true;
});
