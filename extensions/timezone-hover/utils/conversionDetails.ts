import { convertTime } from './timeParser';
import type { TimeMatch } from './timeParser';
import type { Preferences } from './preferences';

function dayBadge(shift: number): HTMLElement | undefined {
  if (!shift) return;
  const element = document.createElement('span');
  element.className = 'day-shift';
  element.textContent = (shift > 0 ? '+' : '') + shift + (Math.abs(shift) === 1 ? ' day' : ' days');
  return element;
}

export function conversionDetails(match: TimeMatch, localZone: string, prefs: Preferences): HTMLElement {
  const now = Date.now();
  const wrapper = document.createElement('div');
  wrapper.className = 'conversion-details';

  const local = convertTime(match, localZone, prefs.format, now);
  const source = document.createElement('div');
  source.className = 'conversion-source';
  const original = document.createElement('span');
  original.textContent = match.text;
  const relative = document.createElement('span');
  relative.className = 'relative-time';
  relative.textContent = local.relative;
  source.append(original, relative);
  wrapper.append(source);

  const conversions = [
    local,
    ...prefs.pinnedZones.filter((zone) => zone !== localZone).map((zone) => convertTime(match, zone, prefs.format, now)),
  ];
  conversions.forEach((value, index) => {
    const row = document.createElement('div');
    row.className = index === 0 ? 'zone-row zone-local' : 'zone-row';
    const clock = document.createElement('strong');
    clock.className = 'zone-clock';
    const shiftsDiffer = value.endTime !== undefined && value.dayShift !== value.endDayShift;
    clock.append(value.time);
    const startBadge = shiftsDiffer && dayBadge(value.dayShift);
    if (startBadge) clock.append(startBadge);
    if (value.endTime) clock.append('–', value.endTime);
    const endBadge = dayBadge(value.endDayShift ?? value.dayShift);
    if (endBadge) clock.append(endBadge);
    const zone = document.createElement('div');
    zone.className = 'zone-name';
    zone.textContent = value.abbreviation === value.zone
      ? value.zone
      : value.abbreviation + ' · ' + value.zone;
    row.append(clock, zone);
    wrapper.append(row);
  });
  return wrapper;
}
