export type Category = 'countdown' | 'prechecked' | 'scarcity' | 'confirmshaming';

export type Finding = {
  id: string;
  category: Category;
  severity: 'high' | 'medium';
  title: string;
  reason: string;
  snippet: string;
};

type Match = Omit<Finding, 'id'>;
export type CountdownMatch = Match & { seconds: number };

export type TimerObservation = { documentId: string; seconds: number; observedAt: number };
export type TimerRecord = TimerObservation & { resetting: boolean };

const URGENCY = /\b(?:offer ends?|limited[ -]time|hurry|flash sale|cart (?:is )?reserved|expires? in|act now|ends? in|time left|remaining)\b/i;
const OPT_IN = /\b(?:market(?:ing)|newsletters?|promotions?|promotional|offers?|updates|recurring|auto[ -]?renew(?:al|s|ing)?|insurance|protection plans?|warrant(?:y|ies)|tips?|donations?|sms|partners?|third[ -]part(?:y|ies)|add[ -]?ons?)\b/i;
const BENIGN = /\b(?:same as (?:my |the )?(?:shipping|billing)(?: address)?|use (?:my |the )?(?:shipping|billing) address|(?:agree|accept) (?:to )?(?:the )?(?:terms|privacy policy))\b/i;
const OPT_OUT = /\b(?:do not|don['’]t|opt[ -]out|unsubscribe|decline|no marketing|stop sending)\b/i;
const SCARCITY = /\b(?:only\s+\d[\d,]*\s+(?:units?\s+|items?\s+)?left(?:\s+in stock)?|\d[\d,]*\s+people\s+(?:are\s+)?viewing\b.{0,45}\bright now|high demand|selling fast)\b/i;
const SHAMING = /\b(?:i (?:hate|dislike|don['’]t like) (?:saving|discounts?|deals?)|i (?:prefer|would rather) (?:pay(?:ing)? (?:the )?(?:full price|more)|(?:miss|skip)(?:ing)? (?:out|savings))|i (?:don['’]t|do not) want to (?:save|(?:get|receive) (?:a )?(?:discount|savings)))\b/i;

export function cleanText(text: string): string {
  return text.replace(/\s+/gu, ' ').trim();
}

function excerpt(text: string, index = 0): string {
  const start = Math.max(0, Math.min(index - 24, text.length - 140));
  const end = start + 140;
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

export function pageKey(url: string): string {
  const { origin, pathname, search } = new URL(url);
  return origin + pathname + search;
}

export function detectCountdown(text: string, nearby = ''): CountdownMatch | undefined {
  const snippet = cleanText(text);
  const context = cleanText(nearby);
  const urgent = URGENCY.test(snippet) || URGENCY.test(context);
  if (!snippet) return;
  const clock = /(?<![\w:])(\d{1,2})\s*:\s*([0-5]\d)(?:\s*:\s*([0-5]\d))?(?![\w:]|\s*:\s*\d)/g;
  const units = /(?<!\w)(?:(\d{1,2})\s*(?:h|hours?|hrs?)\s*)?(\d{1,3})\s*(?:m|minutes?|mins?)\s*(?:and\s+)?([0-5]?\d)\s*(?:s|seconds?|secs?)(?!\w)/gi;
  let seconds: number | undefined;
  let index = 0;
  for (const match of snippet.matchAll(clock)) {
    if (urgent || (match[3] !== undefined && match[0] === snippet)) {
      seconds = match[3] === undefined
        ? Number(match[1]) * 60 + Number(match[2])
        : Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      index = match.index ?? 0;
      break;
    }
  }
  if (seconds === undefined) {
    for (const match of snippet.matchAll(units)) {
      if (urgent || match[0] === snippet) {
        seconds = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
        index = match.index ?? 0;
        break;
      }
    }
  }
  if (seconds === undefined) return;
  const preview = urgent && !URGENCY.test(snippet) && context.length <= 140 ? context : snippet;
  return {
    category: 'countdown', severity: 'medium', title: 'Suspicious countdown timer',
    reason: urgent ? 'A countdown next to urgent wording can pressure you to act before checking the offer.'
      : 'A countdown may create pressure. The site may still have a real deadline.',
    snippet: excerpt(preview, preview === snippet ? index : 0), seconds,
  };
}

export function observeTimer(previous: TimerRecord | undefined, next: TimerObservation): TimerRecord {
  const end = previous ? previous.observedAt + previous.seconds * 1000 : 0;
  const recent = previous !== undefined && next.observedAt >= previous.observedAt && next.observedAt <= end + 60_000;
  const jumped = recent && next.documentId !== previous.documentId &&
    next.observedAt + next.seconds * 1000 - end >= 3000 && next.seconds > 0;
  return { ...next, resetting: Boolean(jumped || (recent && previous.resetting)) };
}

export function countdownFinding(match: CountdownMatch, resetting: boolean): Match {
  const { seconds: _seconds, ...finding } = match;
  return resetting ? {
    ...finding, severity: 'high', title: 'Resetting countdown timer',
    reason: 'This timer moved its deadline later after the page reloaded. The original deadline may not be real.',
  } : finding;
}

export function isCheckoutPath(pathname: string): boolean {
  return /(?:^|[\/_.-])(?:check[ -]?out|sign[ -]?up|register|cart|basket|orders?|payment|subscribe)(?=$|[\/_.-])/i.test(pathname);
}

export function detectPrechecked(input: {
  checked: boolean; userInteracted: boolean; label: string; inOptInContext: boolean;
}): Match | undefined {
  const label = cleanText(input.label);
  if (!input.inOptInContext || !input.checked || input.userInteracted ||
      BENIGN.test(label) || OPT_OUT.test(label) || !OPT_IN.test(label)) return;
  return {
    category: 'prechecked', severity: 'high', title: 'Pre-checked opt-in',
    reason: 'This box was already selected. Leaving it checked may add an extra, start a subscription, or opt you into messages.',
    snippet: excerpt(label, label.search(OPT_IN)),
  };
}

export function detectScarcity(text: string): Match | undefined {
  const value = cleanText(text);
  const index = value.search(SCARCITY);
  if (index < 0) return;
  return {
    category: 'scarcity', severity: 'medium', title: 'Scarcity or popularity claim',
    reason: 'Low-stock or high-demand messages may pressure you to decide quickly. The claim is not independently verified.',
    snippet: excerpt(value, index),
  };
}

export function detectConfirmshaming(text: string): Match | undefined {
  const value = cleanText(text);
  const index = value.search(SHAMING);
  if (index < 0) return;
  return {
    category: 'confirmshaming', severity: 'high', title: 'Shaming opt-out',
    reason: 'This opt-out makes declining sound foolish or undesirable instead of offering a neutral choice.',
    snippet: excerpt(value, index),
  };
}
