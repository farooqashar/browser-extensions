import { browser } from 'wxt/browser';
import { conversionDetails } from '../../utils/conversionDetails';
import { defaults, localZone, normalizeZone, readPreferences, savePreferences } from '../../utils/preferences';
import type { Preferences } from '../../utils/preferences';
import { findTimeMatches, formatTime } from '../../utils/timeParser';

const enabled = document.querySelector<HTMLInputElement>('#enabled')!;
const mute = document.querySelector<HTMLInputElement>('#mute')!;
const format = document.querySelector<HTMLSelectElement>('#format')!;
const siteName = document.querySelector<HTMLElement>('#site-name')!;
const clock = document.querySelector<HTMLElement>('#clock')!;
const localZoneLabel = document.querySelector<HTMLElement>('#local-zone')!;
const pinForm = document.querySelector<HTMLFormElement>('#pin-form')!;
const pinZone = document.querySelector<HTMLInputElement>('#pin-zone')!;
const pinAdd = document.querySelector<HTMLButtonElement>('#pin-add')!;
const zoneOptions = document.querySelector<HTMLDataListElement>('#zone-options')!;
const pinnedList = document.querySelector<HTMLUListElement>('#pinned-list')!;
const testInput = document.querySelector<HTMLInputElement>('#test-input')!;
const result = document.querySelector<HTMLDivElement>('#result')!;
const message = document.querySelector<HTMLParagraphElement>('#settings-message')!;

let prefs = defaults;
let host: string | undefined;
let pending = Promise.resolve();

function hostname(url: string | undefined): string | undefined {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.hostname;
  } catch {
    return;
  }
}

function update(next: Preferences): void {
  prefs = next;
  message.textContent = '';
  render();
  pending = pending.then(() => savePreferences(next)).catch(async () => {
    if (prefs !== next) return;
    message.textContent = 'Could not save your settings. Try again.';
    const saved = await readPreferences().catch(() => undefined);
    if (saved && prefs === next) {
      prefs = saved;
      render();
    }
  });
}

function renderClock(): void {
  const { time, abbreviation } = formatTime(Date.now(), localZone, prefs.format);
  clock.textContent = time;
  localZoneLabel.textContent = abbreviation === localZone ? localZone : abbreviation + ' · ' + localZone;
}

function renderTest(): void {
  const text = testInput.value.trim();
  const [match] = findTimeMatches(text);
  if (match) result.replaceChildren(conversionDetails(match, localZone, prefs));
  else result.textContent = text ? 'Enter a time with a zone, like 14:30 UTC.' : '';
}

function render(): void {
  enabled.checked = prefs.enabled;
  mute.checked = host !== undefined && prefs.mutedHosts.includes(host);
  format.value = prefs.format;
  pinnedList.replaceChildren(...prefs.pinnedZones.map((zone) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = zone;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Remove ' + zone);
    remove.onclick = () => update({ ...prefs, pinnedZones: prefs.pinnedZones.filter((pinned) => pinned !== zone) });
    item.append(label, remove);
    return item;
  }));
  pinnedList.hidden = !prefs.pinnedZones.length;
  renderClock();
  renderTest();
}

enabled.addEventListener('change', () => update({ ...prefs, enabled: enabled.checked }));
mute.addEventListener('change', () => {
  if (!host) return;
  const site = host;
  const mutedHosts = prefs.mutedHosts.filter((known) => known !== site);
  if (mute.checked) mutedHosts.push(site);
  update({ ...prefs, mutedHosts });
});
format.addEventListener('change', () => update({ ...prefs, format: format.value === '24h' ? '24h' : '12h' }));
pinForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const zone = normalizeZone(pinZone.value);
  if (!zone) {
    message.textContent = 'Choose an IANA zone, like Europe/London.';
    return;
  }
  if (zone === localZone || prefs.pinnedZones.includes(zone)) {
    message.textContent = 'That time zone is already shown.';
    return;
  }
  pinZone.value = '';
  update({ ...prefs, pinnedZones: [...prefs.pinnedZones, zone] });
});
pinZone.addEventListener('input', () => { message.textContent = ''; });
testInput.addEventListener('input', renderTest);

function fillZoneOptions(): void {
  const common = [
    'UTC', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York',
    'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Singapore',
    'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland',
  ];
  const all = Intl.supportedValuesOf?.('timeZone') ?? [];
  zoneOptions.replaceChildren(...[...new Set([...common, ...all])].map((zone) => new Option(zone, zone)));
}

async function init(): Promise<void> {
  const [loaded, tabs] = await Promise.all([
    readPreferences(),
    browser.tabs.query({ active: true, currentWindow: true }).catch(() => []),
  ]);
  prefs = loaded;
  host = hostname(tabs[0]?.url);
  siteName.textContent = host ?? 'No website available';
  enabled.disabled = false;
  mute.disabled = !host;
  format.disabled = false;
  pinZone.disabled = false;
  pinAdd.disabled = false;
  render();
}

fillZoneOptions();
renderClock();
setInterval(renderClock, 3000);
void init().catch(() => { message.textContent = 'Could not load local settings.'; });
