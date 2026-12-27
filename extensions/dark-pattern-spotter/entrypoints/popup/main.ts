import { browser } from 'wxt/browser';
import type { Category, Finding } from '../../utils/detectors';
import type { PageCommand, PageResponse } from '../../utils/messages';
import './style.css';

const summary = document.querySelector<HTMLParagraphElement>('#summary')!;
const highlights = document.querySelector<HTMLInputElement>('#highlights')!;
const rescan = document.querySelector<HTMLButtonElement>('#rescan')!;
const uncheck = document.querySelector<HTMLButtonElement>('#uncheck')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const groups = document.querySelector<HTMLDivElement>('#groups')!;
const categoryNames: Record<Category, string> = {
  countdown: 'Countdown', prechecked: 'Pre-checked', scarcity: 'Scarcity', confirmshaming: 'Confirmshaming',
};
let tabId: number | undefined;
let busy = false;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function findingButton(finding: Finding): HTMLButtonElement {
  const card = element('button', 'card');
  card.type = 'button';
  const pills = element('span', 'pills');
  pills.append(
    element('span', `pill ${finding.severity}`, finding.severity === 'high' ? 'High confidence' : 'Medium confidence'),
    element('span', 'pill category', categoryNames[finding.category]),
  );
  card.append(pills, element('strong', 'title', finding.title), element('span', 'reason', finding.reason));
  if (finding.snippet) card.append(element('span', 'snippet', '“' + finding.snippet + '”'));
  card.onclick = () => { void run({ type: 'scroll-to-finding', id: finding.id }); };
  return card;
}

function render({ findings, highlights: enabled, actionable }: Extract<PageResponse, { ok: true }>) {
  const count = findings.length;
  summary.textContent = count ? `${count} possible dark ${count === 1 ? 'pattern' : 'patterns'} on this page` : 'No dark patterns spotted';
  summary.className = count ? 'found' : 'clean';
  highlights.checked = enabled;
  highlights.disabled = rescan.disabled = false;
  uncheck.hidden = !actionable;
  uncheck.textContent = `Uncheck all pre-checked boxes (${actionable})`;
  const blocks = Object.entries(categoryNames).flatMap(([category, name]) => {
    const matching = findings.filter((entry) => entry.category === category)
      .sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'));
    if (!matching.length) return [];
    const section = element('section', 'group');
    section.append(element('h2', '', name), ...matching.map(findingButton));
    return [section];
  });
  groups.replaceChildren(...blocks);
}

async function send(command: PageCommand): Promise<PageResponse> {
  if (tabId === undefined) return { ok: false, error: 'Choose a web page to scan.' };
  try {
    return await browser.tabs.sendMessage(tabId, command, { frameId: 0 });
  } catch {
    return { ok: false, error: 'This page does not allow scanning.' };
  }
}

async function run(command: PageCommand) {
  if (busy) return;
  busy = true;
  highlights.disabled = rescan.disabled = uncheck.disabled = true;
  status.textContent = command.type === 'rescan' ? 'Scanning…' : '';
  const response = await send(command);
  if (!response.ok) {
    status.textContent = response.error;
    if (command.type === 'toggle-highlights') highlights.checked = !command.enabled;
    highlights.disabled = rescan.disabled = false;
  } else if (command.type === 'scroll-to-finding') {
    window.close();
  } else {
    render(response);
    status.textContent = response.unchecked === undefined ? '' : response.unchecked
      ? `Unchecked ${response.unchecked} ${response.unchecked === 1 ? 'box' : 'boxes'}.`
      : 'No boxes could be unchecked.';
  }
  uncheck.disabled = false;
  busy = false;
}

async function load() {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
    let result = await send({ type: 'get-findings' });
    if (!result.ok && tabId !== undefined && /^https?:/.test(tab?.url ?? '')) {
      await browser.scripting.executeScript({ target: { tabId }, files: ['/content-scripts/content.js'] });
      result = await send({ type: 'get-findings' });
    }
    if (result.ok) { render(result); return; }
  } catch {}
  summary.textContent = 'This page can’t be scanned.';
  status.textContent = 'Open a regular web page and try again.';
}

rescan.onclick = () => { void run({ type: 'rescan' }); };
highlights.onchange = () => { void run({ type: 'toggle-highlights', enabled: highlights.checked }); };
uncheck.onclick = () => { void run({ type: 'uncheck-all-prechecked' }); };
void load();
