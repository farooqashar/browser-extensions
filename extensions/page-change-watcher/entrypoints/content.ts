import { browser } from 'wxt/browser';
import overlayCss from '../assets/overlay.css?inline';
import { send, type Response } from '../utils/messages';
import { WATCHERS } from '../utils/storage';
import { buildCssSelector, snapshotElement, type Watcher } from '../utils/watcher';

function mount() {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(overlayCss);
  root.adoptedStyleSheets = [sheet];
  document.documentElement.append(host);
  return { host, root };
}

function label(className: string, text = ''): HTMLDivElement {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  return element;
}

function toast(message: string): void {
  const { host, root } = mount();
  const notice = label('toast', message);
  notice.role = 'status';
  root.append(notice);
  setTimeout(() => host.remove(), 2600);
}

function startPicker(): Promise<Element | null> {
  const { host, root } = mount();
  const outline = label('outline');
  const preview = label('preview');
  const instructions = label('instructions', 'Click an element to watch · Esc to cancel');
  instructions.role = 'status';
  outline.hidden = preview.hidden = true;
  root.append(outline, preview, instructions);
  const abort = new AbortController();
  const options = { capture: true, signal: abort.signal };
  let hovered: Element | null = null;
  let pointer: { x: number; y: number } | undefined;

  const update = () => {
    const target = pointer && document.elementFromPoint(pointer.x, pointer.y);
    if (!target) {
      hovered = null;
      outline.hidden = preview.hidden = true;
      return;
    }
    if (hovered !== target) {
      const text = snapshotElement(target);
      preview.textContent = target.localName + (text ? ' · ' + text.slice(0, 70) + (text.length > 70 ? '…' : '') : '');
      hovered = target;
    }
    const box = target.getBoundingClientRect();
    if (!box.width || !box.height) {
      outline.hidden = preview.hidden = true;
      return;
    }
    outline.hidden = preview.hidden = false;
    Object.assign(outline.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    const x = Math.max(6, Math.min(box.left, window.innerWidth - preview.offsetWidth - 6));
    const y = box.top >= 38 ? box.top - 33 : Math.min(box.bottom + 5, window.innerHeight - 30);
    Object.assign(preview.style, { left: `${x}px`, top: `${Math.max(4, y)}px` });
  };
  const suppress = (event: Event) => {
    if (!event.isTrusted) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  return new Promise((resolve) => {
    const finish = (element: Element | null) => {
      abort.abort();
      host.remove();
      resolve(element);
    };
    window.addEventListener('pointermove', (event) => {
      pointer = { x: event.clientX, y: event.clientY };
      update();
    }, options);
    window.addEventListener('scroll', update, options);
    window.addEventListener('resize', update, options);
    for (const event of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
      window.addEventListener(event, suppress, options);
    }
    window.addEventListener('click', (event) => {
      if (!event.isTrusted || event.button !== 0) return;
      suppress(event);
      const element = document.elementFromPoint(event.clientX, event.clientY);
      if (element) finish(element);
    }, options);
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      suppress(event);
      finish(null);
    }, options);
  });
}

function startLiveChecks() {
  type Target = { id: string; selector: string };
  let url = '';
  let targets: Target[] = [];
  const reported = new Map<string, string>();
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(schedule);

  function schedule() {
    if (timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      void sample();
    }, 400);
  }

  async function sample() {
    if (url !== location.href) {
      void refresh();
      return;
    }
    const batch = targets.flatMap(({ selector, id }) => {
      const matches = document.querySelectorAll(selector);
      if (matches.length !== 1) return [];
      const text = snapshotElement(matches.item(0));
      if (reported.get(id) === text) return [];
      reported.set(id, text);
      return [{ id, text }];
    });
    if (!batch.length) return;
    const current = revision;
    const response = await send({ type: 'live-update', url, samples: batch });
    if (!response.ok && current === revision) {
      for (const { id, text } of batch) {
        if (reported.get(id) === text) reported.delete(id);
      }
    }
  }

  async function refresh() {
    const locationUrl = location.href;
    if (locationUrl !== url) reported.clear();
    url = locationUrl;
    const current = ++revision;
    observer.disconnect();
    targets = [];
    const response = await send({ type: 'live-list', url });
    if (!response.ok || current !== revision || locationUrl !== location.href) return;
    targets = response.targets ?? [];
    if (targets.length) {
      observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['id', 'aria-label', 'data-testid'] });
      schedule();
    }
  }

  window.addEventListener('popstate', refresh);
  window.addEventListener('hashchange', refresh);
  const { navigation } = window as Window & { navigation?: EventTarget };
  navigation?.addEventListener('currententrychange', refresh);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !(WATCHERS in changes)) return;
    const onPage = (entries: unknown): Watcher[] => Array.isArray(entries)
      ? entries.filter((entry) => entry.url === location.href)
      : [];
    const previous = new Set(onPage(changes[WATCHERS].oldValue).map(({ id }) => id));
    const matching = onPage(changes[WATCHERS].newValue);
    if (matching.length === previous.size && matching.every(({ id }) => previous.has(id))) return;
    if (url === location.href) {
      for (const entry of matching) {
        if (!previous.has(entry.id)) reported.set(entry.id, entry.baselineText);
      }
    }
    void refresh();
  });
  void refresh();
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  main() {
    const scope = globalThis as typeof globalThis & { pageChangeWatcherInstalled?: boolean };
    if (scope.pageChangeWatcherInstalled) return;
    scope.pageChangeWatcherInstalled = true;
    let picking = false;
    browser.runtime.onMessage.addListener((message, sender, respond: (result: Response) => void) => {
      if (sender.id !== browser.runtime.id || message?.type !== 'show-picker') return;
      if (!picking) {
        picking = true;
        void startPicker().then(async (selected) => {
          if (!selected) return;
          try {
            const selector = buildCssSelector(selected);
            const text = snapshotElement(selected);
            const source = text || selected.getAttribute('aria-label') || selected.id || selected.localName;
            const response = await send({
              type: 'save', url: location.href,
              element: { selector, text, title: document.title, label: source.slice(0, 70) + (source.length > 70 ? '…' : '') },
            });
            toast(response.ok ? response.message ?? 'Element saved.' : response.error);
          } catch (error) {
            toast(error instanceof Error ? error.message : 'Could not save this element.');
          }
        }).finally(() => { picking = false; });
      }
      respond({ ok: true });
    });
    startLiveChecks();
  },
});
