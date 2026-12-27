import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveCurrentWindow } from './storage';

const mocks = vi.hoisted(() => ({
  storage: { local: { get: vi.fn(), set: vi.fn() } },
  tabs: { query: vi.fn(), create: vi.fn(), remove: vi.fn() },
}));

vi.mock('wxt/browser', () => ({
  browser: mocks,
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('saveCurrentWindow', () => {
  it.each([[true, 1], [false, 2]])('closes only restorable tabs (Firefox: %s)', async (firefox, closed) => {
    vi.stubEnv('FIREFOX', firefox ? 'true' : '');
    mocks.storage.local.get.mockResolvedValue({});
    mocks.tabs.query.mockResolvedValue([
      { id: 1, index: 0, windowId: 3, url: 'https://example.com/', pinned: false, highlighted: false, active: true, incognito: false },
      { id: 2, index: 1, windowId: 3, url: 'file:///tmp/local.html', pinned: false, highlighted: false, active: false, incognito: false },
    ]);

    const result = await saveCurrentWindow('Saved tabs', true);

    expect(result.session.tabs).toHaveLength(2);
    expect(result).toMatchObject({ closed, notClosed: 2 - closed });
    expect(mocks.tabs.remove).toHaveBeenCalledWith(1);
    if (firefox) {
      expect(mocks.tabs.remove).not.toHaveBeenCalledWith(2);
      expect(mocks.tabs.create).not.toHaveBeenCalled();
    } else {
      expect(mocks.tabs.remove).toHaveBeenCalledWith(2);
      expect(mocks.tabs.create).toHaveBeenCalledWith({ windowId: 3 });
    }
  });
});
