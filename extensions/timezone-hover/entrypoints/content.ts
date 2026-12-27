import { conversionDetails } from '../utils/conversionDetails';
import { defaults, localZone, onPreferencesChanged, readPreferences } from '../utils/preferences';
import { findTimeMatches } from '../utils/timeParser';
import tooltipCss from '../assets/tooltip.css?inline';

function caretAtPoint(x: number, y: number): { node: Node; offset: number } | undefined {
  if (document.caretPositionFromPoint) {
    const shadowRoots: ShadowRoot[] = [];
    let element = document.elementFromPoint(x, y);
    while (element?.shadowRoot) {
      const root = element.shadowRoot;
      const next = root.elementFromPoint(x, y);
      if (!next || next === element) break;
      shadowRoots.push(root);
      element = next;
    }
    const position = document.caretPositionFromPoint(x, y, { shadowRoots });
    if (position?.offsetNode.nodeType === Node.TEXT_NODE) return { node: position.offsetNode, offset: position.offset };
  }
  const range = document.caretRangeFromPoint?.(x, y);
  if (range?.startContainer.nodeType === Node.TEXT_NODE) return { node: range.startContainer, offset: range.startOffset };
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  main() {
    let prefs = defaults;
    let listening = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tooltip: HTMLDivElement | undefined;
    let active: { node: Node; index: number; text: string } | undefined;
    let stylesheet: CSSStyleSheet | undefined;

    function hide(): void {
      clearTimeout(timer);
      tooltip?.remove();
      tooltip = undefined;
      active = undefined;
    }

    function inspect(x: number, y: number): void {
      const caret = caretAtPoint(x, y);
      const text = caret?.node.nodeValue;
      if (!caret || !text) return hide();

      const start = Math.max(caret.offset - 160, 0);
      const sample = text.slice(start, caret.offset + 160);
      const range = document.createRange();
      for (const match of findTimeMatches(sample)) {
        const index = start + match.index;
        const end = index + match.text.length;
        if (caret.offset < index || caret.offset > end) continue;
        range.setStart(caret.node, index);
        range.setEnd(caret.node, end);
        const rect = [...range.getClientRects()].find((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
        if (!rect) continue;
        if (active?.node === caret.node && active.index === index && active.text === match.text) return;
        hide();
        tooltip = document.createElement('div');
        tooltip.setAttribute('role', 'tooltip');
        const shadow = tooltip.attachShadow({ mode: 'closed' });
        if (!stylesheet) {
          stylesheet = new CSSStyleSheet();
          stylesheet.replaceSync(tooltipCss);
        }
        shadow.adoptedStyleSheets = [stylesheet];
        shadow.append(conversionDetails(match, localZone, prefs));
        document.documentElement.append(tooltip);
        const box = tooltip.getBoundingClientRect();
        const left = Math.max(8, Math.min(rect.left, innerWidth - box.width - 8));
        const below = rect.bottom + 7;
        const top = below + box.height <= innerHeight - 8 ? below : Math.max(8, rect.top - box.height - 7);
        tooltip.style.setProperty('--time-zone-hover-left', left + 'px');
        tooltip.style.setProperty('--time-zone-hover-top', top + 'px');
        active = { node: caret.node, index, text: match.text };
        return;
      }
      hide();
    }

    function onMove(event: MouseEvent): void {
      clearTimeout(timer);
      const { clientX, clientY } = event;
      timer = setTimeout(() => inspect(clientX, clientY), 60);
    }

    function update(next: typeof prefs): void {
      prefs = next;
      hide();
      const enabled = prefs.enabled && !prefs.mutedHosts.includes(location.hostname);
      if (enabled === listening) return;
      listening = enabled;
      if (enabled) {
        document.addEventListener('mousemove', onMove, { capture: true, passive: true });
        document.addEventListener('mouseleave', hide);
        window.addEventListener('scroll', hide, { capture: true, passive: true });
        window.addEventListener('resize', hide);
        window.addEventListener('blur', hide);
      } else {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('mouseleave', hide);
        window.removeEventListener('scroll', hide, true);
        window.removeEventListener('resize', hide);
        window.removeEventListener('blur', hide);
      }
    }

    let changed = false;
    onPreferencesChanged((next) => {
      changed = true;
      update(next);
    });
    void readPreferences().then((next) => {
      if (!changed) update(next);
    }).catch(() => {});
  },
});
