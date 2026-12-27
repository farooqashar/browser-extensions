import { request } from '../utils/messages';
import { DEFAULT_DURATION, DURATIONS, INTENT_LIMIT, MINUTE, SESSION_GRACE, SNOOZE_MINUTES, sessionState, siteForUrl } from '../utils/session';
import type { Duration, IntentSession, Preferences } from '../utils/session';
import { onPreferencesChanged, readPreferences } from '../utils/storage';
import overlayCss from '../assets/overlay.css?inline';

const presets = ['Watch one specific video', 'Look up an answer', 'Quick break', 'Just browsing'] as const;
type Mode = 'prompt' | 'active' | 'nudge';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(label: string, style: string, onClick?: () => void): HTMLButtonElement {
  const element = node('button', style, label);
  element.type = 'button';
  if (onClick) element.addEventListener('click', onClick);
  return element;
}

function countdown(deadline: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' left';
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  main() {
    let host: HTMLDivElement | undefined;
    let shadow: ShadowRoot | undefined;
    let sheet: CSSStyleSheet | undefined;
    let returnFocus: HTMLElement | undefined;
    let prefs: Preferences | undefined;
    let site: string | undefined;
    let session: IntentSession | undefined;
    let defaultDuration: Duration = DEFAULT_DURATION;
    let selectedDuration = defaultDuration;
    let editing = false;
    let minimized = false;
    let mode: Mode | undefined;
    let clock: HTMLElement | undefined;
    let error: HTMLElement | undefined;
    let timer: number | undefined;
    let version = 0;
    let busy = false;

    function releaseFocus(): void {
      if (returnFocus?.isConnected && shadow?.activeElement) returnFocus.focus({ preventScroll: true });
      returnFocus = undefined;
    }

    function hide(): void {
      window.clearTimeout(timer);
      releaseFocus();
      host?.remove();
      host = undefined;
      shadow = undefined;
      mode = undefined;
      clock = undefined;
      error = undefined;
    }

    function root(): ShadowRoot {
      if (shadow) return shadow;
      host = node('div');
      shadow = host.attachShadow({ mode: 'closed' });
      if (!sheet) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(overlayCss);
      }
      shadow.adoptedStyleSheets = [sheet];
      document.documentElement.append(host);
      return shadow;
    }

    function report(text: string): void {
      if (error) error.textContent = text;
    }

    async function act(task: () => Promise<void>, failure: string): Promise<void> {
      if (busy) return;
      busy = true;
      report('');
      try {
        await task();
      } catch {
        report(failure);
      } finally {
        busy = false;
      }
    }

    function closeTab(): void {
      void act(async () => { await request({ type: 'close-tab' }); }, 'Could not close this tab.');
    }

    function errorMessage(): HTMLElement {
      error = node('p', 'error');
      error.setAttribute('role', 'status');
      return error;
    }

    function renderPrompt(): HTMLElement {
      const overlay = node('div', 'overlay');
      for (const type of ['keydown', 'keypress', 'keyup', 'input']) {
        overlay.addEventListener(type, (event) => event.stopPropagation());
      }
      const dialog = node('form', 'dialog');
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'intent-heading');
      const title = node('h1', '', 'Why are you here?');
      title.id = 'intent-heading';
      const label = node('label', 'sr-only', 'Your intent');
      label.htmlFor = 'intent-entry';
      const input = node('input', 'intent-input');
      input.id = 'intent-entry';
      input.type = 'text';
      input.placeholder = 'I’m here to…';
      input.maxLength = INTENT_LIMIT;
      input.required = true;
      input.autocomplete = 'off';
      input.value = editing ? session?.intent ?? '' : '';

      const shortcuts = node('div', 'chips');
      shortcuts.setAttribute('aria-label', 'Quick intents');
      for (const preset of presets) {
        shortcuts.append(button(preset, 'chip', () => {
          input.value = preset;
          input.focus({ preventScroll: true });
        }));
      }

      const durations = node('fieldset', 'durations');
      durations.append(node('legend', '', 'Nudge me in'));
      for (const duration of DURATIONS) {
        const pill = node('label', 'duration');
        const choice = node('input', 'sr-only');
        choice.type = 'radio';
        choice.name = 'duration';
        choice.checked = duration === selectedDuration;
        choice.value = String(duration);
        choice.addEventListener('change', () => { selectedDuration = duration; });
        pill.append(choice, node('span', '', duration + 'm'));
        durations.append(pill);
      }

      const controls = node('div', 'actions');
      const start = button('Start session', 'primary');
      start.type = 'submit';
      controls.append(start, button('Close tab', 'quiet', closeTab));
      dialog.append(
        node('p', 'eyebrow', 'A moment of intention'),
        title,
        node('p', 'helper', 'Give this visit a purpose, then get on with it.'),
        label, input, shortcuts, durations, controls, errorMessage(),
      );

      dialog.addEventListener('submit', (event) => {
        event.preventDefault();
        const intent = input.value.trim();
        if (!intent) return report('Enter an intent or choose a preset.');
        void act(async () => {
          const response = await request({ type: 'start-session', intent, duration: selectedDuration });
          if (!response.session) throw new Error('Site is no longer watched');
          session = response.session;
          editing = false;
          minimized = false;
          tick();
        }, 'Could not start this session. Try again.');
      });

      dialog.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        const choices = [...dialog.querySelectorAll<HTMLElement>('button, input:not([type=radio]), input[type=radio]:checked')];
        const current = shadow?.activeElement;
        if (event.shiftKey && current === choices[0]) {
          event.preventDefault();
          choices.at(-1)?.focus();
        } else if (!event.shiftKey && current === choices.at(-1)) {
          event.preventDefault();
          choices[0]?.focus();
        }
      });

      overlay.append(dialog);
      return overlay;
    }

    function renderActive(current: IntentSession): HTMLElement {
      const pill = button('', minimized ? 'dot' : 'pill', () => {
        minimized = !minimized;
        mode = undefined;
        tick();
        shadow?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
      });
      const mark = node('span', 'mark');
      mark.setAttribute('aria-hidden', 'true');
      pill.append(mark);
      if (minimized) {
        pill.setAttribute('aria-label', 'Expand intent timer');
        pill.title = current.intent;
      } else {
        pill.setAttribute('aria-label', 'Minimize timer: ' + current.intent);
        const intent = node('span', 'pill-intent', current.intent);
        intent.title = current.intent;
        clock = node('span', 'clock');
        pill.append(intent, clock);
      }
      return pill;
    }

    function renderNudge(current: IntentSession): HTMLElement {
      const card = node('section', 'nudge');
      card.setAttribute('aria-label', 'Intent reminder');
      const minutes = current.snoozeCount ? SNOOZE_MINUTES : (current.nudgeAt - current.startedAt) / MINUTE;
      const announcement = node('div');
      announcement.setAttribute('role', 'status');
      const intent = node('strong', '', current.intent);
      const detail = node('p', 'helper', 'You came here to: ');
      detail.append(intent);
      announcement.append(node('p', 'eyebrow', 'Gentle check-in'), node('h2', '', minutes + ' minutes up'), detail);
      const controls = node('div', 'actions nudge-actions');
      controls.append(
        button('Still on track (+5 min)', 'primary', () => {
          void act(async () => {
            const response = await request({ type: 'snooze-session' });
            if (!response.session) throw new Error('No active session');
            session = response.session;
            tick();
          }, 'Could not snooze this session. Try again.');
        }),
        button('Change intent', 'secondary', () => {
          editing = true;
          selectedDuration = defaultDuration;
          tick();
        }),
        button("I'm done (close tab)", 'quiet', closeTab),
      );
      card.append(announcement, controls, errorMessage());
      return card;
    }

    function render(next: Mode): void {
      if (mode === 'prompt') releaseFocus();
      clock = undefined;
      error = undefined;
      const surface = root();
      const output = next === 'prompt' ? renderPrompt()
        : next === 'active' ? renderActive(session!)
          : renderNudge(session!);
      mode = next;
      if (next === 'prompt' && document.activeElement instanceof HTMLElement) returnFocus = document.activeElement;
      surface.replaceChildren(output);
      if (next === 'prompt') surface.querySelector<HTMLInputElement>('#intent-entry')?.focus({ preventScroll: true });
    }

    function tick(): void {
      window.clearTimeout(timer);
      if (!site) return hide();
      const now = Date.now();
      const state = sessionState(session, now);
      if (state === 'expired' && !editing) {
        session = undefined;
        selectedDuration = defaultDuration;
      }
      const next: Mode = editing || state === 'prompt' || state === 'expired' ? 'prompt' : state;
      if (mode !== next || !host?.isConnected) {
        if (host && !host.isConnected) hide();
        render(next);
      }

      if (session && next === 'active') {
        if (clock) clock.textContent = countdown(session.nudgeAt, now);
        timer = window.setTimeout(tick, Math.min(1000, session.nudgeAt - now));
      } else if (session && next === 'nudge') {
        timer = window.setTimeout(tick, session.nudgeAt + SESSION_GRACE - now);
      }
    }

    async function refresh(options: Preferences): Promise<void> {
      prefs = options;
      const current = ++version;
      const watched = siteForUrl(location.href, options.sites);
      if (!watched) {
        site = undefined;
        session = undefined;
        editing = false;
        return hide();
      }
      try {
        const response = await request({ type: 'session-state' });
        if (current !== version) return;
        if (site !== response.site) {
          editing = false;
          minimized = false;
          hide();
        }
        site = response.site;
        session = response.session;
        defaultDuration = response.duration ?? options.duration;
        if (mode !== 'prompt') selectedDuration = defaultDuration;
        tick();
      } catch {
        if (current === version && site === watched) tick();
      }
    }

    onPreferencesChanged((options) => { void refresh(options); });
    void readPreferences().then((options) => {
      if (!prefs) void refresh(options);
    }).catch(() => {});
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && prefs) void refresh(prefs);
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && site) tick();
    });
  },
});
