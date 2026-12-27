import { browser } from 'wxt/browser';
import { failure, type ParseRequest, type Response } from '../../utils/messages';
import { extractSnapshot } from '../../utils/parse';

browser.runtime.onMessage.addListener((request: ParseRequest, sender, respond: (result: Response) => void) => {
  if (request?.type !== 'parse-html' || sender.id !== browser.runtime.id || sender.tab) return;
  try {
    respond({ ok: true, text: extractSnapshot(request.html, request.selector) });
  } catch (error) {
    respond(failure(error));
  }
});
