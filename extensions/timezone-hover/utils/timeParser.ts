export type TimeFormat = '12h' | '24h';

type SourceZone = { offset: number } | { iana: string };

interface MatchLocation {
  text: string;
  index: number;
  sourceZone: string;
}

export type TimeMatch = MatchLocation & (
  | { kind: 'iso'; instant: number; sourceDay: number }
  | { kind: 'clock'; zone: SourceZone; minutes: number; endMinutes?: number }
);

export interface ConvertedTime {
  zone: string;
  abbreviation: string;
  time: string;
  dayShift: number;
  endTime?: string;
  endDayShift?: number;
  relative: string;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const offsets: Record<string, number> = {
  UTC: 0, GMT: 0,
  PST: -480, PDT: -420, MST: -420, MDT: -360,
  CST: -360, CDT: -300, EST: -300, EDT: -240,
  BST: 60, CET: 60, CEST: 120, EET: 120, EEST: 180,
  IST: 330, JST: 540, KST: 540, SGT: 480, HKT: 480,
  AEST: 600, AEDT: 660, ACST: 570, ACDT: 630, AWST: 480,
  NZST: 720, NZDT: 780, WET: 0, WEST: 60,
};

const regional: Record<string, string> = {
  PT: 'America/Los_Angeles', MT: 'America/Denver',
  CT: 'America/Chicago', ET: 'America/New_York',
};

const zonePattern = [
  '(?:UTC|GMT)[+−-]\\d{1,2}(?::\\d{2})?',
  ...Object.keys(offsets), ...Object.keys(regional),
].join('|');
const clockPattern = '\\d{1,2}(?::\\d{2})?(?:[ \\t]*(?:am|pm))?';
const isoPattern = '\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d{1,9})?)?(?<isoZone>Z|[+-]\\d{2}:?\\d{2})';

const expression = new RegExp(
  '(?<![\\p{L}\\p{N}_.:+\\-\\p{Sc}])(?:' +
    '(?<iso>' + isoPattern + ')|' +
    '(?<first>' + clockPattern + ')(?:[ \\t]*[-–—][ \\t]*(?<last>' + clockPattern + '))?[ \\t\\u00a0]+(?<zone>' + zonePattern + ')' +
  ')(?![\\p{L}\\p{N}_]|[+−-]\\d|[.:]\\d)',
  'giu',
);

function parseZone(label: string): SourceZone | undefined {
  const name = label.toUpperCase();
  const offset = offsets[name];
  if (offset !== undefined) return { offset };
  const iana = regional[name];
  if (iana) return { iana };

  const numeric = /^(?:UTC|GMT)([+−-])(\d{1,2})(?::(\d{2}))?$/.exec(name);
  if (!numeric) return;
  const hours = Number(numeric[2]);
  const minutes = Number(numeric[3] ?? 0);
  if (hours > 23 || minutes > 59) return;
  return { offset: (numeric[1] === '+' ? 1 : -1) * (hours * 60 + minutes) };
}

function parseClock(text: string, inferred?: string): number | undefined {
  const match = /^(\d{1,2})(?::(\d{2}))?[ \t]*(am|pm)?$/i.exec(text);
  if (!match) return;
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const meridiem = match[3]?.toLowerCase() ?? inferred;
  if (minute > 59) return;
  if (meridiem) {
    if (hour < 1 || hour > 12) return;
    return (hour % 12 + (meridiem === 'pm' ? 12 : 0)) * 60 + minute;
  }
  if (!match[2] || hour > 23) return;
  return hour * 60 + minute;
}

function parseRangeStart(first: string, last: string, end: number): number | undefined {
  if (/[ap]m$/i.test(first)) return parseClock(first);
  if (!/[ap]m$/i.test(last)) return parseClock(first);

  const am = parseClock(first, 'am');
  const pm = parseClock(first, 'pm');
  if (am === undefined || pm === undefined) return parseClock(first);

  const duration = (start: number) => (end - start + 1440) % 1440;
  return duration(am) <= duration(pm) ? am : pm;
}

function parseIso(text: string, sourceZone: string, index: number): TimeMatch | undefined {
  const day = text.slice(0, 10);
  const sourceDay = Date.parse(day + 'T00:00:00Z');
  if (!Number.isFinite(sourceDay) || new Date(sourceDay).toISOString().slice(0, 10) !== day) return;
  const instant = Date.parse(text);
  if (!Number.isFinite(instant) || Number(text.slice(11, 13)) > 23) return;
  return { kind: 'iso', text, index, sourceZone, sourceDay, instant };
}

export function findTimeMatches(text: string): TimeMatch[] {
  const result: TimeMatch[] = [];
  for (const match of text.matchAll(expression)) {
    const { iso, isoZone, first, last, zone: label } = match.groups ?? {};
    if (iso && isoZone) {
      const parsed = parseIso(iso, isoZone, match.index);
      if (parsed) result.push(parsed);
      continue;
    }
    if (!first || !label) continue;
    const zone = parseZone(label);
    if (!zone) continue;

    const meridiem = /[ap]m$/i.exec(first)?.[0].toLowerCase();
    const endMinutes = last ? parseClock(last, meridiem) ?? parseClock(last) : undefined;
    if (last && endMinutes === undefined) continue;
    const minutes = last && endMinutes !== undefined
      ? parseRangeStart(first, last, endMinutes)
      : parseClock(first);
    if (minutes === undefined) continue;
    result.push({ kind: 'clock', text: match[0], index: match.index, sourceZone: label, zone, minutes, endMinutes });
  }
  return result;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string, style: 'parts' | TimeFormat): Intl.DateTimeFormat {
  const key = zone + '/' + style;
  const cached = formatters.get(key);
  if (cached) return cached;
  const created = style === 'parts'
    ? new Intl.DateTimeFormat('en-US', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
    : new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hour: style === '24h' ? '2-digit' : 'numeric', minute: '2-digit',
      hourCycle: style === '24h' ? 'h23' : 'h12', timeZoneName: 'short',
    });
  formatters.set(key, created);
  return created;
}

function dayStart(instant: number): number {
  return Math.floor(instant / DAY) * DAY;
}

function wallTime(instant: number, zone: string): number {
  const parts = formatter(zone, 'parts').formatToParts(instant);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const date = new Date(0);
  date.setUTCFullYear(values.year!, values.month! - 1, values.day!);
  date.setUTCHours(values.hour!, values.minute!, values.second!);
  return date.valueOf();
}

function toInstant(wall: number, zone: SourceZone): number {
  if ('offset' in zone) return wall - zone.offset * MINUTE;
  const offsets = [wall - DAY, wall, wall + DAY].map((sample) => wallTime(sample, zone.iana) - sample);
  const candidates = [...new Set(offsets)].map((offset) => wall - offset).sort((a, b) => a - b);
  // Repeated wall times use the earlier instant; nonexistent times move forward through the gap.
  return candidates.find((instant) => wallTime(instant, zone.iana) === wall)
    ?? candidates.find((instant) => wallTime(instant, zone.iana) > wall)
    ?? candidates[0]!;
}

function relativeTime(instant: number, now: number): string {
  const delta = instant - now;
  const minutes = Math.round(Math.abs(delta) / MINUTE);
  if (!minutes) return 'now';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  const duration = hours ? `${hours}h${remainder ? ` ${remainder}m` : ''}` : `${minutes}m`;
  return delta > 0 ? `in ${duration}` : `${duration} ago`;
}

export function formatTime(instant: number, zone: string, format: TimeFormat): { time: string; abbreviation: string } {
  const parts = formatter(zone, format).formatToParts(instant);
  const abbreviation = parts.find(({ type }) => type === 'timeZoneName')?.value ?? zone;
  const time = parts.slice(0, parts.findIndex(({ type }) => type === 'timeZoneName'))
    .map(({ value }) => value).join('').trim().replace(/\s+/g, ' ');
  return { time, abbreviation };
}

export function convertTime(match: TimeMatch, target: string, format: TimeFormat, now: number = Date.now()): ConvertedTime {
  let day: number;
  let instant: number;
  let end: number | undefined;

  if (match.kind === 'iso') {
    day = match.sourceDay;
    instant = match.instant;
  } else {
    const source = 'offset' in match.zone ? now + match.zone.offset * MINUTE : wallTime(now, match.zone.iana);
    day = dayStart(source);
    instant = toInstant(day + match.minutes * MINUTE, match.zone);
    if (match.endMinutes !== undefined) {
      const endDay = day + (match.endMinutes < match.minutes ? DAY : 0);
      end = toInstant(endDay + match.endMinutes * MINUTE, match.zone);
    }
  }

  const start = formatTime(instant, target, format);
  const finish = end === undefined ? undefined : formatTime(end, target, format);
  return {
    zone: target,
    abbreviation: finish && finish.abbreviation !== start.abbreviation
      ? start.abbreviation + ' → ' + finish.abbreviation
      : start.abbreviation,
    time: start.time,
    dayShift: (dayStart(wallTime(instant, target)) - day) / DAY,
    endTime: finish?.time,
    endDayShift: end === undefined ? undefined : (dayStart(wallTime(end, target)) - day) / DAY,
    relative: relativeTime(instant, now),
  };
}
