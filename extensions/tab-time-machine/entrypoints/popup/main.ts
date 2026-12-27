import { browser } from 'wxt/browser';
import { runCommand } from '../../utils/messages';
import type { Command } from '../../utils/messages';
import { defaultSessionName, exportSessionsJson, filterSessions, isInlineIcon, isRestorableUrl } from '../../utils/sessions';
import type { SavedTab, TabSession } from '../../utils/sessions';
import { onSessionsChanged, readSessions, windowTabs } from '../../utils/storage';

const saveForm = document.querySelector<HTMLFormElement>('#save-form')!;
const name = document.querySelector<HTMLInputElement>('#name')!;
const save = document.querySelector<HTMLButtonElement>('#save')!;
const tabCount = document.querySelector<HTMLElement>('#tab-count')!;
const closeAfterSave = document.querySelector<HTMLInputElement>('#close-after-save')!;
const search = document.querySelector<HTMLInputElement>('#search')!;
const sessionsList = document.querySelector<HTMLUListElement>('#sessions')!;
const empty = document.querySelector<HTMLParagraphElement>('#empty')!;
const message = document.querySelector<HTMLParagraphElement>('#message')!;
const toJson = document.querySelector<HTMLButtonElement>('#export')!;
const fromJson = document.querySelector<HTMLButtonElement>('#import')!;
const file = document.querySelector<HTMLInputElement>('#file')!;

let sessions: TabSession[] = [];
let windowId: number | undefined;
let available = 0;
let busy = false;
let loadVersion = 0;
let tabVersion = 0;
let editing: string | undefined;
let confirming: string | undefined;
const expanded = new Set<string>();
const stamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function tabLabel(count: number): string {
  return count + (count === 1 ? ' tab' : ' tabs');
}

function status(text: string, error = false): void {
  message.textContent = text;
  message.classList.toggle('error', error);
}

function badge(text: string): HTMLElement {
  const label = document.createElement('span');
  label.className = 'count';
  label.textContent = text;
  return label;
}

function button(text: string, onClick?: () => void, className = ''): HTMLButtonElement {
  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = text;
  action.className = className;
  if (onClick) action.addEventListener('click', onClick);
  return action;
}

async function perform(command: Command): Promise<boolean> {
  if (busy) return false;
  busy = true;
  save.disabled = true;
  status('');
  try {
    status(await runCommand(command));
    return true;
  } catch (err) {
    status(err instanceof Error ? err.message : 'Could not complete this action.', true);
    return false;
  } finally {
    busy = false;
    save.disabled = available === 0;
  }
}

function icon(tab: SavedTab): HTMLElement {
  const frame = document.createElement('span');
  frame.className = 'favicon';
  frame.setAttribute('aria-hidden', 'true');
  frame.textContent = new URL(tab.url).hostname.replace(/^www\./i, '').slice(0, 1).toUpperCase() || '•';
  let url: string | undefined;
  if (isInlineIcon(tab.favIconUrl)) {
    url = tab.favIconUrl;
  } else if (import.meta.env.CHROME && /^https?:/i.test(tab.url)) {
    const local = new URL('/_favicon/', location.origin);
    local.searchParams.set('pageUrl', tab.url);
    local.searchParams.set('size', '16');
    url = local.href;
  }
  if (url) {
    const image = document.createElement('img');
    image.alt = '';
    image.width = 16;
    image.height = 16;
    image.addEventListener('load', () => { frame.replaceChildren(image); }, { once: true });
    image.src = url;
  }
  return frame;
}

function tabList(session: TabSession): HTMLElement {
  const details = document.createElement('details');
  details.open = expanded.has(session.id);
  details.addEventListener('toggle', () => {
    if (!details.isConnected) return;
    if (details.open) expanded.add(session.id);
    else expanded.delete(session.id);
  });

  const summary = document.createElement('summary');
  summary.textContent = 'View tabs';
  details.append(summary);
  const list = document.createElement('ul');
  list.className = 'tab-list';
  session.tabs.forEach((tab, index) => {
    const item = document.createElement('li');
    const open = button('', () => { void perform({ type: 'open-tab', id: session.id, index, windowId }); }, 'tab');
    open.title = tab.url;
    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || tab.url;
    open.append(icon(tab), title);
    if (tab.pinned) open.append(badge('Pinned'));
    item.append(open);
    list.append(item);
  });
  details.append(list);
  return details;
}

function renameForm(session: TabSession): HTMLElement {
  const form = document.createElement('form');
  form.className = 'rename';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'rename-input';
  input.value = session.name;
  input.maxLength = 120;
  input.required = true;
  input.setAttribute('aria-label', 'New session name');
  const apply = button('Rename', undefined, 'primary');
  apply.type = 'submit';
  form.append(input, apply, button('Cancel', () => { editing = undefined; render(); }, 'quiet'));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void perform({ type: 'rename', id: session.id, name: input.value }).then((ok) => {
      if (ok) {
        editing = undefined;
        void refreshSessions();
      }
    });
  });
  return form;
}

function sessionCard(session: TabSession): HTMLElement {
  const item = document.createElement('li');
  item.className = 'panel session';
  const heading = document.createElement('div');
  heading.className = 'row';
  const title = document.createElement('h3');
  title.textContent = session.name;
  heading.append(title, badge(tabLabel(session.tabs.length)));
  const time = document.createElement('time');
  time.dateTime = new Date(session.createdAt).toISOString();
  time.textContent = stamp.format(session.createdAt);
  item.append(heading, time);

  if (editing === session.id) item.append(renameForm(session));
  if (session.tabs.length) item.append(tabList(session));

  const actions = document.createElement('div');
  actions.className = 'actions';
  const restore = button('Restore in new window', () => {
    void perform({ type: 'restore', id: session.id, mode: 'new-window', windowId });
  }, 'primary');
  const here = button('Restore here', () => {
    void perform({ type: 'restore', id: session.id, mode: 'current-window', windowId });
  });
  restore.disabled = here.disabled = !session.tabs.length;
  actions.append(restore, here);
  if (confirming === session.id) {
    actions.append(button('Confirm delete', () => {
      void perform({ type: 'delete', id: session.id }).then((ok) => {
        if (ok) {
          confirming = undefined;
          expanded.delete(session.id);
          void refreshSessions();
        }
      });
    }, 'danger'), button('Cancel', () => { confirming = undefined; render(); }, 'quiet'));
  } else {
    if (editing !== session.id) {
      actions.append(button('Rename', () => {
        confirming = undefined;
        editing = session.id;
        render();
        const editor = sessionsList.querySelector<HTMLInputElement>('.rename-input');
        editor?.focus();
        editor?.select();
      }, 'quiet'));
    }
    actions.append(button('Delete', () => {
      confirming = session.id;
      editing = undefined;
      render();
    }, 'quiet'));
  }
  item.append(actions);
  return item;
}

function render(): void {
  const matching = filterSessions(sessions, search.value);
  sessionsList.replaceChildren(...matching.map(sessionCard));
  sessionsList.hidden = !matching.length;
  empty.hidden = Boolean(matching.length);
  empty.textContent = sessions.length ? 'No sessions match your search.' : 'No saved sessions yet.';
  toJson.disabled = !sessions.length;
}

async function refreshSessions(): Promise<void> {
  const version = ++loadVersion;
  try {
    const stored = await readSessions();
    if (version !== loadVersion) return;
    sessions = stored.sort((a, b) => b.createdAt - a.createdAt);
    render();
  } catch {
    if (version === loadVersion) status('Could not load saved sessions.', true);
  }
}

async function refreshTabs(): Promise<void> {
  const version = ++tabVersion;
  try {
    const tabs = await windowTabs(windowId);
    if (version !== tabVersion) return;
    available = tabs.filter(({ url }) => isRestorableUrl(url?.trim())).length;
    tabCount.textContent = tabLabel(available);
    save.disabled = busy || available === 0;
  } catch {
    if (version === tabVersion) tabCount.textContent = 'Tabs unavailable';
  }
}

saveForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!available) return;
  void perform({ type: 'save', name: name.value, close: closeAfterSave.checked, windowId }).then((ok) => {
    if (ok) {
      name.value = '';
      name.placeholder = defaultSessionName();
      closeAfterSave.checked = false;
    }
  });
});
search.addEventListener('input', render);

toJson.addEventListener('click', () => {
  const data = new Blob([exportSessionsJson(sessions)], { type: 'application/json' });
  const href = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = href;
  link.download = 'tab-time-machine-sessions.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
  status('Exported saved sessions.');
});
fromJson.addEventListener('click', () => { if (!busy) file.click(); });
file.addEventListener('change', async () => {
  const selected = file.files?.[0];
  file.value = '';
  if (!selected) return;
  try {
    await perform({ type: 'import', json: await selected.text() });
  } catch {
    status('Could not read the selected JSON file.', true);
  }
});

name.placeholder = defaultSessionName();
onSessionsChanged(() => { void refreshSessions(); });
void refreshSessions();
void browser.windows.getCurrent().then((current) => {
  windowId = current.id;
}).catch(() => {}).then(() => {
  void refreshTabs();
  browser.tabs.onCreated.addListener((tab) => { if (tab.windowId === windowId) void refreshTabs(); });
  browser.tabs.onRemoved.addListener((_id, info) => { if (info.windowId === windowId) void refreshTabs(); });
  browser.tabs.onUpdated.addListener((_id, change, tab) => {
    if (change.url !== undefined && tab.windowId === windowId) void refreshTabs();
  });
  browser.tabs.onAttached.addListener((_id, info) => { if (info.newWindowId === windowId) void refreshTabs(); });
  browser.tabs.onDetached.addListener((_id, info) => { if (info.oldWindowId === windowId) void refreshTabs(); });
});
