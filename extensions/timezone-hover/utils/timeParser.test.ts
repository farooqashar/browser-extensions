import { describe, expect, it } from 'vitest';
import { convertTime, findTimeMatches, formatTime } from './timeParser';

const winter = Date.parse('2026-12-27T12:00:00Z');
const summer = Date.parse('2026-07-15T12:00:00Z');

function convert(text: string, target = 'UTC', now = winter) {
  const [match] = findTimeMatches(text);
  expect(match).toBeDefined();
  return convertTime(match!, target, '24h', now);
}

describe('findTimeMatches', () => {
  it.each([
    ['2 PM–4 ET', 14 * 60, 16 * 60],
    ['2 AM–4:30 ET', 2 * 60, 4 * 60 + 30],
    ['2 PM–4 AM ET', 14 * 60, 4 * 60],
  ])('handles a start meridiem in %s', (text, minutes, endMinutes) => {
    expect(findTimeMatches(text)).toMatchObject([{ text, minutes, endMinutes }]);
  });

  it.each([
    '3pm PST', '3:30 PM EST', '9:00am UTC', '12:15 pm GMT+2', '11am PT',
    '2:30pm ET', '4pm CT', '6pm MT', '8am BST', '10am CEST', '9:30pm IST',
    '7am JST', '5pm AEST', '1pm SGT', '3pm KST',
    '14:30 UTC', '09:00 CET', '21:45 GMT-5', '18:00 UTC+05:30',
    '10:00-11:30 AM EST', '2pm - 4pm PST', '14:00–16:00 UTC',
    '2026-12-27T15:30:00Z', '2026-12-27T10:00:00-05:00',
  ])('finds %s in ordinary text with exact location', (time) => {
    expect(findTimeMatches(`Meet at ${time}, please.`)).toMatchObject([{ text: time, index: 8 }]);
  });

  it('finds more than one match without wrapping nearby punctuation', () => {
    expect(findTimeMatches('(10am ET), then 11:30 UTC.').map(({ text }) => text))
      .toEqual(['10am ET', '11:30 UTC']);
  });

  it.each([
    '', '3 4.99 USD and $14.99', 'build 1.2.14:30 UTC', '3pm with no time zone',
    '12 PST', '15:99 UTC', '25:00 UTC', '3pm Unknown', '3pm UTC+25', '3pm GMT-4:78',
    '2026-02-30T09:00:00Z', '2026-12-27T24:00:00Z', '2026-12-27T10:00:00',
    'price$3pm PST', 'v14:30 UTC', '3pm PSTish',
  ])('ignores %j', (text) => {
    expect(findTimeMatches(text)).toEqual([]);
  });
});

describe('convertTime', () => {
  it('converts 12h expressions and preserves 12am versus 12pm', () => {
    expect(convert('3:30 PM EST').time).toBe('20:30');
    expect(convert('12:00am UTC').time).toBe('00:00');
    expect(convert('12:00pm UTC').time).toBe('12:00');
  });

  it('converts UTC and GMT offsets including half-hour offsets', () => {
    expect(convert('12:15 pm GMT+2').time).toBe('10:15');
    expect(convert('18:00 UTC+05:30').time).toBe('12:30');
    expect(convert('21:45 GMT-5')).toMatchObject({ time: '02:45', dayShift: 1 });
    expect(convert('9:30pm IST').time).toBe('16:00');
  });

  it('converts local and ISO time zones with both day-shift directions', () => {
    expect(convert('2026-12-27T01:30:00Z', 'America/Los_Angeles'))
      .toMatchObject({ time: '17:30', abbreviation: 'PST', dayShift: -1 });
    expect(convert('2026-12-27T22:00:00-05:00', 'Asia/Tokyo'))
      .toMatchObject({ time: '12:00', dayShift: 1 });
    expect(convert('2026-12-27T10:00:00-05:00'))
      .toMatchObject({ time: '15:00', relative: 'in 3h', dayShift: 0 });
  });

  it('uses the source calendar day rather than the UTC day for undated time', () => {
    expect(convert('11pm PST', 'UTC', Date.parse('2026-12-27T01:00:00Z')))
      .toMatchObject({ time: '07:00', dayShift: 1, relative: 'in 6h' });
  });

  it('anchors PT/ET to DST-aware regions but keeps PST/EST explicit', () => {
    expect(convert('11am PT', 'UTC', winter).time).toBe('19:00');
    expect(convert('11am PT', 'UTC', summer).time).toBe('18:00');
    expect(convert('11am PST', 'UTC', summer).time).toBe('19:00');
    expect(convert('2:30pm ET', 'America/Los_Angeles', summer))
      .toMatchObject({ time: '11:30', abbreviation: 'PDT' });
    expect(convert('2:30pm EST', 'UTC', summer).time).toBe('19:30');
    expect(convert('10am CEST', 'Europe/Berlin', summer).time).toBe('10:00');
  });

  it('handles regional daylight-saving gaps and overlaps deterministically', () => {
    expect(convert('2:30am ET', 'UTC', Date.parse('2026-03-08T12:00:00Z')).time).toBe('07:30');
    expect(convert('1:30am ET', 'UTC', Date.parse('2026-11-01T12:00:00Z')).time).toBe('05:30');
  });

  it('converts ranges with shared or explicit meridiem and handles midnight rollover', () => {
    expect(convert('10:00-11:30 AM EST')).toMatchObject({ time: '15:00', endTime: '16:30' });
    expect(convert('2pm - 4pm PST')).toMatchObject({ time: '22:00', endTime: '00:00', endDayShift: 1 });
    expect(convert('14:00–16:00 UTC', 'Asia/Tokyo'))
      .toMatchObject({ time: '23:00', dayShift: 0, endTime: '01:00', endDayShift: 1 });
    expect(convert('11:00–1:00 PM UTC')).toMatchObject({ time: '11:00', endTime: '13:00' });
    expect(convert('23:00–02:00 UTC')).toMatchObject({ time: '23:00', endTime: '02:00', endDayShift: 1 });
  });

  it('formats 12h/24h and past/current relative time', () => {
    expect(formatTime(winter, 'UTC', '12h')).toEqual({ time: '12:00 PM', abbreviation: 'UTC' });
    expect(formatTime(winter, 'UTC', '24h')).toEqual({ time: '12:00', abbreviation: 'UTC' });
    expect(convert('09:00 UTC').relative).toBe('3h ago');
    expect(convert('12:00 UTC').relative).toBe('now');
  });
});
