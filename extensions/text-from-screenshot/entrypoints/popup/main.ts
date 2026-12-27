import { browser } from 'wxt/browser';
import { HISTORY, readHistory } from '../../utils/history';
import { send } from '../../utils/messages';
import './style.css';

const capture = document.querySelector<HTMLButtonElement>('#capture')!;
const clear = document.querySelector<HTMLButtonElement>('#clear')!;
const status = document.querySelector<HTMLElement>('#status')!;
const shortcut = document.querySelector<HTMLElement>('#shortcut')!;
const history = document.querySelector<HTMLUListElement>('#history')!;
const empty = document.querySelector<HTMLElement>('#empty')!;
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function refresh(): Promise<void> {
  try {
    const captures = await readHistory();
    clear.disabled = !captures.length;
    empty.hidden = !!captures.length;
    history.replaceChildren(...captures.map(({ text, createdAt }) => {
      const row = document.createElement('li');
      const content = document.createElement('div');
      const preview = document.createElement('p');
      preview.textContent = text;
      const date = document.createElement('time');
      date.textContent = timestamp.format(createdAt);
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Copy';
      copy.onclick = async () => {
        const response = await send({ type: 'copy', text });
        status.textContent = response.ok && response.copied ? 'Copied!' : 'Could not copy to the clipboard.';
      };
      content.append(preview, date);
      row.append(content, copy);
      return row;
    }));
  } catch {
    status.textContent = 'Could not load recent captures.';
  }
}

capture.onclick = async () => {
  capture.disabled = true;
  const response = await send({ type: 'start' });
  if (response.ok) {
    window.close();
  } else {
    capture.disabled = false;
    status.textContent = response.error;
  }
};

clear.onclick = async () => {
  const response = await send({ type: 'clear' });
  status.textContent = response.ok ? 'Recent captures cleared.' : response.error;
};

browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && HISTORY in changes) void refresh();
});
void browser.commands.getAll().then((commands) => {
  shortcut.textContent = commands.find(({ name }) => name === 'capture-region')?.shortcut || 'Not assigned';
}).catch(() => {});
void refresh();
