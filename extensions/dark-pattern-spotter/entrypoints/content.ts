import { browser } from 'wxt/browser';
import overlayCss from '../assets/overlay.css?inline';
import { countdownFinding, pageKey, type Category, type Finding } from '../utils/detectors';
import { HIGHLIGHTS, type BackgroundMessage, type PageCommand, type PageResponse } from '../utils/messages';
import { scanDocument, selectorFor, targetFor, type Located } from '../utils/scan';

type Entry = { element: Element; finding: Finding };

const badges: Record<Category, string> = {
  countdown: 'Timer', prechecked: 'Pre-checked', scarcity: 'Pressure', confirmshaming: 'Opt-out',
};

function createOverlay() {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(overlayCss);
  shadow.adoptedStyleSheets = [sheet];
  document.documentElement.append(host);
  let shown: Entry[] = [];
  let pulsed: Entry | undefined;
  let pulseTimeout: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  const render = () => {
    frame = 0;
    const marks = document.createDocumentFragment();
    for (const entry of [...shown, ...(pulsed && !shown.includes(pulsed) ? [pulsed] : [])]) {
      if (!entry.element.isConnected) continue;
      const rect = targetFor(entry.element).getBoundingClientRect();
      if (!rect.width || !rect.height || rect.bottom < 0 || rect.top > window.innerHeight ||
          rect.right < 0 || rect.left > window.innerWidth) continue;
      const mark = document.createElement('div');
      const pulse = pulsed?.finding.id === entry.finding.id;
      mark.className = `mark ${entry.finding.severity}${pulse ? ' pulse' : ''}`;
      Object.assign(mark.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
      const tag = document.createElement('span');
      tag.className = 'tag' + (rect.top < 22 ? ' below' : '');
      tag.textContent = badges[entry.finding.category];
      mark.append(tag);
      marks.append(mark);
    }
    shadow.replaceChildren(marks);
  };
  const invalidate = () => { if (!frame) frame = requestAnimationFrame(render); };
  window.addEventListener('scroll', invalidate, true);
  window.addEventListener('resize', invalidate);
  return {
    show(entries: Entry[]) { shown = entries; invalidate(); },
    pulse(entry: Entry) {
      clearTimeout(pulseTimeout);
      pulsed = entry;
      invalidate();
      pulseTimeout = setTimeout(() => { pulsed = undefined; invalidate(); }, 1800);
    },
  };
}

function toEntry({ element, match }: Located): Entry {
  return { element, finding: { ...match, id: match.category + ':' + selectorFor(element) } };
}

function isActionable(entry: Entry): entry is Entry & { element: HTMLInputElement } {
  return entry.finding.category === 'prechecked' && entry.element instanceof HTMLInputElement &&
    entry.element.isConnected && entry.element.checked && !entry.element.matches(':disabled');
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  main() {
    const scope = globalThis as typeof globalThis & { darkPatternSpotterInstalled?: boolean };
    if (scope.darkPatternSpotterInstalled) return;
    scope.darkPatternSpotterInstalled = true;

    const overlay = createOverlay();
    const interacted = new WeakSet<HTMLInputElement>();
    const documentId = crypto.getRandomValues(new Uint32Array(4)).join('-');
    let highlights = true;
    let entries: Entry[] = [];
    let pending: Promise<void> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let scheduledAt = 0;
    let lastBadge = '';
    const updateOverlay = () => overlay.show(highlights ? entries : []);
    const respondWith = (unchecked?: number): PageResponse => ({
      ok: true, findings: entries.map(({ finding }) => finding), highlights,
      actionable: entries.filter(isActionable).length, unchecked,
    });

    async function scan() {
      const page = pageKey(location.href);
      const { found, timers } = scanDocument(interacted);
      const observations = timers.map(({ element, match }) => ({ selector: selectorFor(element), seconds: match.seconds }));
      const message: BackgroundMessage = { type: 'observe-timers', page, documentId, timers: observations };
      const resetting: string[] = observations.length
        ? await browser.runtime.sendMessage(message).catch(() => []) ?? []
        : [];
      if (page !== pageKey(location.href)) {
        schedule();
        return;
      }
      const resets = new Set(resetting);
      entries = [
        ...found.map(toEntry),
        ...timers.map(({ element, match }, index) => toEntry({
          element, match: countdownFinding(match, resets.has(observations[index]?.selector ?? '')),
        })),
      ];
      updateOverlay();
      const count = entries.length;
      const high = entries.some(({ finding }) => finding.severity === 'high');
      const badge = `${count}:${high}`;
      if (badge !== lastBadge) {
        lastBadge = badge;
        const report: BackgroundMessage = { type: 'finding-count', count, high };
        const updated: boolean = await browser.runtime.sendMessage(report).catch(() => false);
        if (updated !== true) lastBadge = '';
      }
    }

    function runScan(force = false): Promise<void> {
      if (pending) return force ? pending.then(() => runScan()) : pending;
      pending = scan().finally(() => { pending = undefined; });
      return pending;
    }

    function schedule() {
      if (!scheduledAt) scheduledAt = Date.now();
      clearTimeout(timer);
      timer = setTimeout(() => {
        scheduledAt = 0;
        void runScan().catch(() => {});
      }, Math.max(0, Math.min(350, 1000 - (Date.now() - scheduledAt))));
    }

    async function handle(command: PageCommand): Promise<PageResponse> {
      switch (command.type) {
        case 'get-findings':
          await pending;
          break;
        case 'rescan':
          await runScan(true);
          break;
        case 'toggle-highlights':
          await browser.storage.local.set({ [HIGHLIGHTS]: command.enabled });
          highlights = command.enabled;
          updateOverlay();
          break;
        case 'scroll-to-finding': {
          const entry = entries.find(({ finding }) => finding.id === command.id);
          if (!entry?.element.isConnected) return { ok: false, error: 'That element is no longer on the page. Try rescanning.' };
          targetFor(entry.element).scrollIntoView({
            block: 'center', inline: 'nearest',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          });
          overlay.pulse(entry);
          break;
        }
        case 'uncheck-all-prechecked': {
          await runScan(true);
          let unchecked = 0;
          for (const entry of entries.filter(isActionable)) {
            if (!isActionable(entry) || interacted.has(entry.element)) continue;
            entry.element.click();
            if (!entry.element.checked) unchecked++;
          }
          await runScan(true);
          return respondWith(unchecked);
        }
      }
      return respondWith();
    }

    browser.runtime.onMessage.addListener((command: PageCommand, sender, respond: (result: PageResponse) => void) => {
      if (sender.id !== browser.runtime.id || sender.url !== browser.runtime.getURL('/popup.html')) return;
      void handle(command).then(respond, () => respond({ ok: false, error: 'Could not complete the action on this page.' }));
      return true;
    });
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !(HIGHLIGHTS in changes)) return;
      highlights = changes[HIGHLIGHTS].newValue !== false;
      updateOverlay();
    });
    void browser.storage.local.get(HIGHLIGHTS).then((settings) => {
      highlights = settings[HIGHLIGHTS] !== false;
      updateOverlay();
    }).catch(() => {});
    document.addEventListener('click', (event) => {
      const target = event.target;
      if (event.isTrusted && target instanceof HTMLInputElement && target.type === 'checkbox') {
        interacted.add(target);
        schedule();
      }
    }, true);
    document.addEventListener('change', schedule, true);
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['checked', 'type', 'role', 'aria-label', 'aria-labelledby', 'aria-hidden', 'hidden', 'class', 'style'],
    });
    window.addEventListener('popstate', schedule);
    const { navigation } = window as Window & { navigation?: EventTarget };
    navigation?.addEventListener('currententrychange', schedule);
    void runScan().catch(() => {});
  },
});
