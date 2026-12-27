import { request } from '../../utils/messages';
import { DEFAULT_DOMAINS, isDuration, normalizeDomain, normalizePreferences } from '../../utils/session';
import type { HistoryItem, Preferences } from '../../utils/session';
import { onHistoryChanged, readHistory, readPreferences, savePreferences } from '../../utils/storage';

const sites = document.querySelector<HTMLUListElement>('#sites')!;
const siteForm = document.querySelector<HTMLFormElement>('#site-form')!;
const siteInput = document.querySelector<HTMLInputElement>('#site-input')!;
const add = document.querySelector<HTMLButtonElement>('#add')!;
const duration = document.querySelector<HTMLSelectElement>('#duration')!;
const settingsMessage = document.querySelector<HTMLParagraphElement>('#settings-message')!;
const historyList = document.querySelector<HTMLOListElement>('#history')!;
const empty = document.querySelector<HTMLParagraphElement>('#empty')!;
const clear = document.querySelector<HTMLButtonElement>('#clear')!;
const historyMessage = document.querySelector<HTMLParagraphElement>('#history-message')!;

let prefs = normalizePreferences();
let queue = Promise.resolve();
let historyRequest = 0;
let clearing = false;
const stamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function update(next: Preferences): void {
  prefs = next;
  settingsMessage.textContent = '';
  renderSettings();
  queue = queue.then(() => savePreferences(next)).catch(async () => {
    if (prefs !== next) return;
    settingsMessage.textContent = 'Could not save your settings. Try again.';
    const stored = await readPreferences().catch(() => undefined);
    if (stored && prefs === next) {
      prefs = stored;
      renderSettings();
    }
  });
}

function renderSettings(): void {
  const focus = document.activeElement?.id;
  sites.replaceChildren(...prefs.sites.map((site) => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.role = 'switch';
    toggle.id = 'toggle-' + site.domain;
    toggle.checked = site.enabled;
    toggle.addEventListener('change', () => {
      update({ ...prefs, sites: prefs.sites.map((row) => row.domain === site.domain ? { ...row, enabled: toggle.checked } : row) });
    });
    const name = document.createElement('span');
    name.textContent = site.domain;
    label.append(toggle, name);
    item.append(label);
    if (!DEFAULT_DOMAINS.some((domain) => domain === site.domain)) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.setAttribute('aria-label', 'Remove ' + site.domain);
      remove.textContent = '×';
      remove.addEventListener('click', () => {
        update({ ...prefs, sites: prefs.sites.filter((row) => row.domain !== site.domain) });
        siteInput.focus();
      });
      item.append(remove);
    }
    return item;
  }));
  duration.value = String(prefs.duration);
  if (focus?.startsWith('toggle-')) document.getElementById(focus)?.focus();
}

function renderHistory(history: HistoryItem[]): void {
  historyList.replaceChildren(...history.map((entry) => {
    const item = document.createElement('li');
    const intent = document.createElement('strong');
    intent.textContent = entry.intent;
    const meta = document.createElement('div');
    const site = document.createElement('span');
    site.textContent = entry.site;
    const time = document.createElement('time');
    time.dateTime = new Date(entry.startedAt).toISOString();
    time.textContent = stamp.format(entry.startedAt);
    meta.append(site, time);
    item.append(intent, meta);
    return item;
  }));
  historyList.hidden = !history.length;
  empty.hidden = Boolean(history.length);
  clear.disabled = clearing || !history.length;
}

async function refreshHistory(): Promise<void> {
  const current = ++historyRequest;
  try {
    const history = await readHistory();
    if (current === historyRequest) renderHistory(history);
  } catch {
    if (current === historyRequest) historyMessage.textContent = 'Could not load intent history.';
  }
}

siteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const domain = normalizeDomain(siteInput.value);
  if (!domain) {
    settingsMessage.textContent = 'Enter a domain without a URL or path.';
    return;
  }
  if (prefs.sites.some((site) => site.domain === domain)) {
    settingsMessage.textContent = 'That site is already on your list.';
    return;
  }
  siteInput.value = '';
  update({ ...prefs, sites: [...prefs.sites, { domain, enabled: true }] });
});

siteInput.addEventListener('input', () => { settingsMessage.textContent = ''; });
duration.addEventListener('change', () => {
  const value = Number(duration.value);
  if (isDuration(value)) update({ ...prefs, duration: value });
});

clear.addEventListener('click', async () => {
  clearing = true;
  clear.disabled = true;
  historyMessage.textContent = '';
  try {
    await request({ type: 'clear-history' });
  } catch {
    historyMessage.textContent = 'Could not clear intent history. Try again.';
  } finally {
    clearing = false;
    await refreshHistory();
  }
});

void readPreferences().then((stored) => {
  prefs = stored;
  renderSettings();
  siteInput.disabled = false;
  add.disabled = false;
  duration.disabled = false;
}).catch(() => {
  settingsMessage.textContent = 'Could not load local settings.';
});

onHistoryChanged(() => { void refreshHistory(); });
void refreshHistory();
