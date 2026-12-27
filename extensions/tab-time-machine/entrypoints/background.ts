import { browser } from 'wxt/browser';
import type { Command, CommandResponse } from '../utils/messages';
import {
  deleteSession, importSessions, readSessions, renameSession, restoreSession,
  restoreSingleTab, saveCurrentWindow,
} from '../utils/storage';

function tabs(count: number): string {
  return count === 1 ? '1 tab' : count + ' tabs';
}

async function handle(command: Command): Promise<string> {
  switch (command.type) {
    case 'save': {
      const { session, closed, notClosed } = await saveCurrentWindow(command.name, command.close, command.windowId);
      return 'Saved ' + tabs(session.tabs.length) +
        (closed ? '; closed ' + tabs(closed) : '') +
        (notClosed ? '; left ' + tabs(notClosed) + ' open' : '') + '.';
    }
    case 'restore':
    case 'open-tab': {
      const session = (await readSessions()).find(({ id }) => id === command.id);
      if (!session) throw new Error('This session no longer exists.');
      if (command.type === 'open-tab') {
        const tab = session.tabs[command.index];
        if (!tab) throw new Error('This tab no longer exists.');
        await restoreSingleTab(tab, command.windowId);
        return 'Tab opened.';
      }
      const { opened, failed } = await restoreSession(session, command.mode, command.windowId);
      return 'Restored ' + tabs(opened) + (failed ? '; could not open ' + tabs(failed) : '') + '.';
    }
    case 'rename':
      await renameSession(command.id, command.name);
      return 'Session renamed.';
    case 'delete':
      await deleteSession(command.id);
      return 'Session deleted.';
    case 'import': {
      const count = await importSessions(command.json);
      return count ? `Imported ${count} ${count === 1 ? 'session' : 'sessions'}.` : 'No new sessions to import.';
    }
    default:
      throw new Error('Unknown session action.');
  }
}

export default defineBackground(() => {
  let writes = Promise.resolve();

  browser.runtime.onMessage.addListener((command: Command, sender, respond: (result: CommandResponse) => void) => {
    if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL('/popup.html')) return;
    const run = writes.then(() => handle(command));
    writes = run.then(() => {}, () => {});
    void run.then(
      (message) => respond({ ok: true, message }),
      (err: unknown) => respond({ ok: false, message: err instanceof Error ? err.message : 'Could not complete this action.' }),
    );
    return true;
  });
});
