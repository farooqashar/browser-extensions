import { browser } from 'wxt/browser';
import { cleanUrl } from '../../utils/cleanUrl';
import { readPreferences, saveExtraParams } from '../../utils/preferences';

const preview = document.querySelector<HTMLParagraphElement>('#preview-url')!;
const status = document.querySelector<HTMLSpanElement>('#clean-status')!;
const removed = document.querySelector<HTMLUListElement>('#removed')!;
const copy = document.querySelector<HTMLButtonElement>('#copy')!;
const copyLabel = document.querySelector<HTMLSpanElement>('#copy-label')!;
const copyMessage = document.querySelector<HTMLParagraphElement>('#copy-message')!;
const linksCleaned = document.querySelector<HTMLElement>('#links-cleaned')!;
const paramsStripped = document.querySelector<HTMLElement>('#params-stripped')!;
const customForm = document.querySelector<HTMLFormElement>('#custom-form')!;
const customName = document.querySelector<HTMLInputElement>('#custom-name')!;
const customList = document.querySelector<HTMLUListElement>('#custom-list')!;
const customMessage = document.querySelector<HTMLParagraphElement>('#custom-message')!;
const add = document.querySelector<HTMLButtonElement>('#add')!;
const shortcut = document.querySelector<HTMLElement>('#shortcut')!;

let tabUrl: string | undefined;
let extraParams: readonly string[] = [];
let saving = false;
let resetCopyLabel: ReturnType<typeof setTimeout> | undefined;

async function refresh(): Promise<void> {
  const { options, stats } = await readPreferences();
  extraParams = options.extraParams;
  linksCleaned.textContent = stats.linksCleaned.toLocaleString();
  paramsStripped.textContent = stats.paramsStripped.toLocaleString();
  add.disabled = saving || !customName.value.trim();

  customList.replaceChildren(...extraParams.map((name) => {
    const item = document.createElement('li');
    item.className = 'chip editable';
    const label = document.createElement('span');
    label.textContent = name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Remove ' + name);
    remove.addEventListener('click', () => {
      void updateCustomParams(extraParams.filter((param) => param !== name));
    });
    item.append(label, remove);
    return item;
  }));
  customList.hidden = !extraParams.length;

  if (!tabUrl) {
    preview.textContent = 'No page link available for this tab.';
    return;
  }
  const result = cleanUrl(tabUrl, options);
  preview.textContent = result.cleanedUrl;
  status.hidden = result.changed;
  removed.replaceChildren(...result.removedParams.map(({ key }) => {
    const chip = document.createElement('li');
    chip.className = 'chip';
    chip.textContent = key;
    return chip;
  }));
  removed.hidden = !result.changed;
}

async function updateCustomParams(params: readonly string[]): Promise<boolean> {
  if (saving) return false;
  saving = true;
  add.disabled = true;
  customMessage.textContent = '';
  try {
    await saveExtraParams(params);
    await refresh();
    return true;
  } catch {
    customMessage.textContent = 'Could not save your parameters. Try again.';
    return false;
  } finally {
    saving = false;
    add.disabled = !customName.value.trim();
  }
}

customName.addEventListener('input', () => {
  add.disabled = saving || !customName.value.trim();
  customMessage.textContent = '';
});
customForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = customName.value.trim().toLowerCase();
  if (!name) return;
  if (extraParams.some((param) => param.trim().toLowerCase() === name)) {
    customMessage.textContent = 'That parameter is already on your list.';
    return;
  }
  void updateCustomParams([...extraParams, name]).then((saved) => {
    if (saved && customName.value.trim().toLowerCase() === name) {
      customName.value = '';
      add.disabled = true;
    }
  });
});

copy.addEventListener('click', async () => {
  if (!tabUrl) return;
  clearTimeout(resetCopyLabel);
  copy.disabled = true;
  copyMessage.textContent = '';
  try {
    const success = await browser.runtime.sendMessage({ type: 'copy-clean-link', url: tabUrl });
    if (success !== true) throw new Error('Clipboard unavailable');
    copyLabel.textContent = 'Copied!';
    copyMessage.textContent = 'Clean link copied to clipboard.';
    resetCopyLabel = setTimeout(() => {
      copyLabel.textContent = 'Copy Clean Link';
      copyMessage.textContent = '';
    }, 1900);
  } catch {
    copyLabel.textContent = 'Copy Clean Link';
    copyMessage.textContent = 'Could not copy this link. Try again.';
  } finally {
    copy.disabled = false;
  }
});

async function init(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  tabUrl = tab?.url;
  await refresh();
  copy.disabled = !tabUrl;
  void browser.commands.getAll().then((commands) => {
    const binding = commands.find((command) => command.name === 'copy-clean-link')?.shortcut;
    shortcut.textContent = binding ? binding.split('+').join(' + ') : 'Shortcut not set';
    shortcut.hidden = false;
  }).catch(() => {});
  browser.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local' && !saving) {
      void refresh().catch(() => {
        customMessage.textContent = 'Could not refresh local settings.';
      });
    }
  });
}

void init().catch(() => {
  preview.textContent = 'Could not load the current link.';
});
