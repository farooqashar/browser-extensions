import { browser } from 'wxt/browser';
import overlayCss from '../assets/overlay.css?inline';
import { normalizeSelection, type Point, type Viewport } from '../utils/crop';
import { send, type Response } from '../utils/messages';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function mount() {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(overlayCss);
  shadow.adoptedStyleSheets = [sheet];
  document.documentElement.append(host);
  return { host, shadow };
}

function showResult(result: Response): HTMLElement {
  const { host, shadow } = mount();
  const card = element('section', 'card');
  card.setAttribute('aria-label', 'OCR result');
  const header = element('div', 'header');
  const title = element('strong', 'title', 'Text from Screenshot');
  const badge = element('span', 'badge');
  badge.role = 'status';
  const body = element('div', 'body');
  const controls = element('div', 'controls');
  const close = element('button', 'secondary', 'Close');
  close.onclick = () => host.remove();
  header.append(title, badge);
  if (result.ok && result.text) {
    badge.textContent = result.copied ? 'Copied!' : 'Ready to copy';
    const field = element('textarea', 'result');
    field.setAttribute('aria-label', 'Extracted text');
    field.value = result.text;
    field.oninput = () => { badge.textContent = 'Edited'; };
    const copy = element('button', 'primary', 'Copy again');
    copy.onclick = async () => {
      const value = field.value;
      const response = await send({ type: 'copy', text: value });
      badge.textContent = response.ok && response.copied ? 'Copied!' : 'Could not copy';
    };
    body.append(field);
    controls.append(copy);
  } else {
    body.append(element('p', 'notice', result.ok ? 'No text found. Try a larger or clearer area.' : result.error));
  }
  controls.append(close);
  card.append(header, body, controls);
  shadow.append(card);
  return host;
}

function viewport(): Viewport {
  return { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio };
}

export default defineContentScript({
  registration: 'runtime',
  main() {
    const scope = globalThis as typeof globalThis & { screenshotSelectionInstalled?: boolean };
    if (scope.screenshotSelectionInstalled) return;
    scope.screenshotSelectionInstalled = true;
    let selecting = false;
    let processing = false;
    let result: HTMLElement | undefined;

    function select() {
      result?.remove();
      const { host, shadow } = mount();
      const overlay = element('div', 'overlay');
      overlay.tabIndex = -1;
      overlay.setAttribute('aria-label', 'Select an area');
      const box = element('div', 'selection');
      const dimensions = element('span', 'dimensions');
      const hint = element('div', 'hint', 'Drag to select text · Esc to cancel');
      hint.role = 'status';
      box.hidden = true;
      box.append(dimensions);
      overlay.append(box, hint);
      shadow.append(overlay);
      overlay.focus({ preventScroll: true });
      selecting = true;

      const listeners = new AbortController();
      const options = { capture: true, signal: listeners.signal };
      let start: Point | undefined;
      let pointer: number | undefined;
      const close = () => {
        listeners.abort();
        host.remove();
        selecting = false;
      };
      window.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      }, options);
      window.addEventListener('resize', close, options);
      overlay.addEventListener('wheel', (event) => event.preventDefault(), { passive: false });
      overlay.addEventListener('contextmenu', (event) => event.preventDefault());
      overlay.addEventListener('pointerdown', (event) => {
        if (!event.isTrusted || event.button !== 0 || pointer !== undefined) return;
        event.preventDefault();
        pointer = event.pointerId;
        start = { x: event.clientX, y: event.clientY };
        overlay.setPointerCapture(pointer);
      });
      overlay.addEventListener('pointermove', (event) => {
        if (!start || event.pointerId !== pointer) return;
        const selection = normalizeSelection(start, { x: event.clientX, y: event.clientY }, viewport());
        box.hidden = !selection;
        if (!selection) return;
        const { x, y, width, height } = selection.css;
        Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
        dimensions.textContent = `${selection.pixels.width} × ${selection.pixels.height} px`;
        dimensions.classList.toggle('above', height < 35 && y > 36);
      });
      overlay.addEventListener('pointercancel', close);
      overlay.addEventListener('pointerup', async (event) => {
        if (!start || event.pointerId !== pointer) return;
        const area = viewport();
        const selection = normalizeSelection(start, { x: event.clientX, y: event.clientY }, area);
        start = undefined;
        pointer = undefined;
        if (!selection) {
          box.hidden = true;
          hint.textContent = 'Select at least 10 × 10 pixels · Esc to cancel';
          return;
        }
        close();
        processing = true;
        try {
          await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          result = showResult(await send({ type: 'capture', pixels: selection.pixels, viewport: area }));
        } finally {
          processing = false;
        }
      });
    }

    browser.runtime.onMessage.addListener((message, sender, respond: (result: Response) => void) => {
      if (sender.id !== browser.runtime.id || message?.type !== 'show-selection') return;
      if (processing) {
        respond({ ok: false, error: 'Your previous capture is still processing.' });
        return;
      }
      if (!selecting) select();
      respond({ ok: true });
    });
  },
});
