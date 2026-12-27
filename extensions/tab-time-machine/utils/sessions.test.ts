import { describe, expect, it } from 'vitest';
import { createSession, defaultSessionName, exportSessionsJson, filterSessions, parseImportedSessions } from './sessions';

const createdAt = new Date(2026, 11, 27, 22, 15).getTime();
const a = createSession('  Weekend reading ', [
  { url: 'https://example.com/recipes', title: 'Cake recipe', pinned: true, favIconUrl: 'https://example.com/favicon.ico' },
  { url: 'file:///tmp/test.html' },
  { url: 'chrome://settings/' },
  { url: 'not a valid URL' },
  {},
], createdAt, 'a');
const b = createSession('', [{ url: 'http://work.example.com/docs', title: 'Guide' }], createdAt, 'b');

describe('createSession', () => {
  it('keeps restorable tabs in order and preserves their optional metadata', () => {
    expect(a).toEqual({
      id: 'a',
      name: 'Weekend reading',
      createdAt,
      tabs: [
        { url: 'https://example.com/recipes', title: 'Cake recipe', pinned: true, favIconUrl: 'https://example.com/favicon.ico' },
        { url: 'file:///tmp/test.html', title: 'file:///tmp/test.html' },
      ],
    });
  });

  it('uses a local-date default name and generates a unique ID when none is supplied', () => {
    expect(b.name).toBe('Session — Dec 27, 10:15 PM');
    expect(defaultSessionName(createdAt)).toBe(b.name);
    expect(createSession('', []).id).not.toBe(createSession('', []).id);
  });

  it('represents an empty collection if no tabs are restorable', () => {
    expect(createSession('Private pages', [{ url: 'about:blank' }, { url: 'javascript:alert(1)' }]).tabs).toEqual([]);
  });
});

describe('filterSessions', () => {
  it('finds sessions by name, tab title, or URL', () => {
    expect(filterSessions([a, b], ' WeekEND ')).toEqual([a]);
    expect(filterSessions([a, b], 'cake')).toEqual([a]);
    expect(filterSessions([a, b], 'WORK.EXAMPLE')).toEqual([b]);
    expect(filterSessions([a, b], 'unknown')).toEqual([]);
    expect(filterSessions([a, b], '   ')).toEqual([a, b]);
  });
});

describe('session JSON', () => {
  it('round-trips the export and deduplicates ids, keeping the first copy', () => {
    expect(parseImportedSessions(exportSessionsJson([a, b, { ...a, name: 'duplicate' }]))).toEqual([a, b]);
    expect(parseImportedSessions(exportSessionsJson([]))).toEqual([]);
  });

  it('rejects malformed JSON and non-array roots', () => {
    expect(() => parseImportedSessions('{oops')).toThrow('not valid JSON');
    expect(() => parseImportedSessions('{"sessions":[]}')).toThrow('JSON array');
  });

  it.each([
    { ...a, id: '' },
    { ...a, name: null },
    { ...a, createdAt: '2026-12-27' },
    { ...a, createdAt: 9_000_000_000_000_000 },
    { ...a, unknown: 1 },
    { ...a, tabs: null },
    { ...a, tabs: [{ url: 'about:blank', title: 'Invalid' }] },
    { ...a, tabs: [{ url: 'https://hey.example/', title: 42 }] },
    { ...a, tabs: [{ url: 'https://hey.example/', title: 'Wrong type', pinned: 'yes' }] },
    { ...a, tabs: [{ url: 'https://hey.example/', title: 'Unsafe icon', favIconUrl: 'javascript:alert(1)' }] },
  ])('rejects a wrong shape or invalid tab URL', (session) => {
    expect(() => parseImportedSessions(JSON.stringify([a, session]))).toThrow('Session 2 has invalid');
  });
});
