import { browser } from 'wxt/browser';
import { send, type Command } from '../../utils/messages';
import { readWatchers, WATCHERS } from '../../utils/storage';
import { computeChangeSummary, INTERVALS, type Watcher } from '../../utils/watcher';
import './style.css';

const pick = document.querySelector<HTMLButtonElement>('#pick')!;
const checkAll = document.querySelector<HTMLButtonElement>('#check-all')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const watchers = document.querySelector<HTMLDivElement>('#watchers')!;
const empty = document.querySelector<HTMLParagraphElement>('#empty')!;
const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const pending = new Set<string>();
const intervals = ['15m', '30m', '1h', '6h'];
let count = 0;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(text: string, click: () => void, className = ''): HTMLButtonElement {
  const node = element('button', className, text);
  node.type = 'button';
  node.onclick = click;
  return node;
}

function card(watcher: Watcher, expanded: boolean): HTMLElement {
  const root = element('article', watcher.changed ? 'card changed' : 'card');
  const header = element('div', 'card-top');
  const title = element('h3', 'label', watcher.label);
  const pill = watcher.lastError
    ? element('span', 'pill error', 'Error')
    : watcher.changed ? element('span', 'pill accent', 'Changed') : element('span', 'pill neutral', 'No change');
  header.append(title, pill);
  root.append(header);
  if (watcher.title && watcher.title !== watcher.label) root.append(element('p', 'page-title', watcher.title));
  root.append(element('p', 'metadata', new URL(watcher.url).hostname + ' · Checked ' + timestamp.format(watcher.lastCheckedAt)));
  if (watcher.lastError) root.append(element('p', 'problem', watcher.lastError));

  const controls = element('div', 'card-controls');
  if (watcher.changed) {
    const details = element('details', 'diff');
    details.open = expanded;
    details.dataset.id = watcher.id;
    const { before, after } = computeChangeSummary(watcher.baselineText, watcher.latestText);
    const panel = element('dl', 'comparison');
    panel.append(
      element('dt', '', 'Before'), element('dd', 'before', before || '(No text)'),
      element('dt', '', 'After'), element('dd', 'after', after || '(No text)'),
    );
    details.append(element('summary', '', 'View change'), panel);
    root.append(details);
    controls.append(button('Mark as seen', () => { void run({ type: 'seen', id: watcher.id }); }, 'seen'));
  }

  const open = button('Open page', () => {
    void browser.tabs.create({ url: watcher.url }).catch(() => { status.textContent = 'Could not open the page.'; });
  });
  const crossCheck = pending.has('*') || pending.has(watcher.id);
  const check = button(crossCheck ? 'Checking…' : 'Check now', () => {
    void run({ type: 'check', id: watcher.id });
  });
  check.disabled = crossCheck;
  const interval = element('select', 'interval');
  interval.setAttribute('aria-label', 'Check interval for ' + watcher.label);
  INTERVALS.forEach((minutes, index) => {
    const option = element('option', '', intervals[index]);
    option.value = String(minutes);
    interval.append(option);
  });
  interval.value = String(watcher.intervalMinutes);
  interval.onchange = () => { void run({ type: 'interval', id: watcher.id, minutes: Number(interval.value) }); };
  const remove = button('Delete', () => { void run({ type: 'delete', id: watcher.id }); }, 'remove');
  remove.setAttribute('aria-label', 'Delete watcher for ' + watcher.label);
  controls.append(open, check, interval, remove);
  root.append(controls);
  return root;
}

async function refresh() {
  try {
    const entries = await readWatchers();
    const expanded = new Set([...watchers.querySelectorAll<HTMLDetailsElement>('details[open]')].map((entry) => entry.dataset.id));
    count = entries.length;
    checkAll.disabled = !count || pending.has('*');
    empty.hidden = !!count;
    entries.sort((a, b) => Number(b.changed) - Number(a.changed) || (b.changedAt ?? 0) - (a.changedAt ?? 0));
    watchers.replaceChildren(...entries.map((entry) => card(entry, expanded.has(entry.id))));
  } catch {
    status.textContent = 'Could not load watched elements.';
  }
}

async function run(command: Command) {
  const key = command.type === 'check' ? command.id ?? '*' : undefined;
  if (key) {
    if (pending.has(key) || pending.has('*')) return;
    pending.add(key);
    status.textContent = 'Checking…';
    if (key === '*') checkAll.disabled = true;
    void refresh();
  }
  const response = await send(command);
  if (key) {
    pending.delete(key);
    await refresh();
  }
  if (!response.ok) {
    status.textContent = response.error;
  } else if (command.type === 'pick') {
    window.close();
  } else {
    status.textContent = response.message ?? '';
  }
}

pick.onclick = async () => {
  pick.disabled = true;
  await run({ type: 'pick' });
  pick.disabled = false;
};
checkAll.onclick = () => { void run({ type: 'check' }); };
browser.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && WATCHERS in changes) void refresh();
});
void refresh();
