import { browser } from 'wxt/browser';
import { runEngine } from '../../utils/engine-request';
import { failure, type EngineRequest, type Response } from '../../utils/messages';

browser.runtime.onMessage.addListener((request: EngineRequest, sender, respond: (result: Response) => void) => {
  if (sender.id !== browser.runtime.id || sender.tab ||
      (request?.type !== 'engine-copy' && request?.type !== 'engine-ocr')) return;
  void runEngine(request).then(respond, (error: unknown) => respond(failure(error)));
  return true;
});
