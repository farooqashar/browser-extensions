import { describe, expect, it } from 'vitest';
import { applyCheckError, applySnapshot, computeChangeSummary, createWatcher, markAsSeen, normalizeSnapshot } from './watcher';

const makeWatcher = (text = ' In stock ') => createWatcher('https://example.com/stock', {
  title: 'Stock', label: 'Availability', selector: '#availability', text,
}, 100);

describe('normalizeSnapshot', () => {
  it('collapses newlines, tabs and non-breaking spaces without changing text content', () => {
    expect(normalizeSnapshot('  Price:\r\n  $20\u00a0\t Today ')).toBe('Price: $20 Today');
  });

  it('normalizes empty and whitespace-only snapshots', () => {
    expect(normalizeSnapshot('')).toBe('');
    expect(normalizeSnapshot(' \n\t')).toBe('');
  });
});

describe('computeChangeSummary', () => {
  it('returns concise before and after values for short snapshots', () => {
    expect(computeChangeSummary(' In stock ', '\nOut of stock')).toEqual({ before: 'In stock', after: 'Out of stock' });
  });

  it('shows the differing text even after a long shared prefix', () => {
    const prefix = 'shared content '.repeat(20);
    const suffix = 'more content '.repeat(20);
    const result = computeChangeSummary(prefix + 'one ' + suffix, prefix + 'two ' + suffix);
    expect(result.before).toMatch(/^….{0,119}one.{0,119}…$/);
    expect(result.after).toContain('two');
    expect(result.before.length).toBeLessThanOrEqual(122);
    expect(result.after.length).toBeLessThanOrEqual(122);
  });

  it('handles an empty side and identical values', () => {
    expect(computeChangeSummary(' ', 'New')).toEqual({ before: '', after: 'New' });
    expect(computeChangeSummary('Same', 'Same')).toEqual({ before: 'Same', after: 'Same' });
  });
});

describe('watcher state', () => {
  it('creates a baseline with the default interval and ignores formatting changes', () => {
    const original = makeWatcher();
    expect(original).toMatchObject({ baselineText: 'In stock', latestText: 'In stock', intervalMinutes: 30, lastCheckedAt: 100, changed: false });
    expect(applySnapshot(original, 'In\nstock ', 200)).toEqual({ ...original, lastCheckedAt: 200 });
  });

  it('keeps the original baseline and first change time until acknowledged or reverted', () => {
    const original = makeWatcher();
    const changed = applySnapshot(original, 'Out of stock', 200);
    expect(changed).toMatchObject({ baselineText: 'In stock', latestText: 'Out of stock', changed: true, changedAt: 200, lastCheckedAt: 200 });
    expect(applySnapshot(changed, 'Backorder', 300).changedAt).toBe(200);
    const reverted = applySnapshot(changed, 'In stock', 400);
    expect(reverted.changed).toBe(false);
    expect(reverted.changedAt).toBeUndefined();
    expect(original.changed).toBe(false);
  });

  it('acknowledges the latest text, including an empty snapshot, and detects another change', () => {
    const seen = markAsSeen(applySnapshot(makeWatcher(), ' ', 200));
    expect(seen).toMatchObject({ baselineText: '', latestText: '', changed: false, lastCheckedAt: 200 });
    expect(seen.changedAt).toBeUndefined();
    expect(applySnapshot(seen, 'In stock', 300)).toMatchObject({ changed: true, changedAt: 300 });
  });

  it('keeps the previous snapshot on errors and clears the error on recovery', () => {
    const changed = applySnapshot(makeWatcher(), 'Out of stock', 200);
    const failed = applyCheckError(changed, 'Element not found.', 300);
    expect(failed).toEqual({ ...changed, lastError: 'Element not found.', lastCheckedAt: 300 });
    expect(applySnapshot(failed, 'Out of stock', 400)).toEqual({ ...changed, lastCheckedAt: 400 });
  });
});
