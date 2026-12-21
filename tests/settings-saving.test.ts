// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.chess.com/game/live/1" }
import { afterEach, expect, it, vi } from 'vitest';
import { loadSettings, saveSettings } from '@/storage/settings';

afterEach(() => vi.unstubAllGlobals());

it('says so when an updated extension can’t save, and never uses Chess.com’s storage', async () => {
  for (const chrome of [
    { runtime: {} },
    { storage: { local: { get: async () => ({}), set: async () => Promise.reject(new Error('Extension context invalidated.')) } } },
  ]) {
    vi.stubGlobal('chrome', chrome);
    await expect(saveSettings({ soundVolume: 0.5 })).rejects.toThrow(/Refresh this page/);
  }
  expect(localStorage.length).toBe(0);
});

it('erases what the removed AI coach had stored, and keeps the rest', async () => {
  let stored: Record<string, unknown> = {
    openreview_settings_v1: { settingsRev: 3, soundVolume: 0.4, openRouterApiKey: 'test-key', openRouterModel: 'x', openRouterEnabled: true },
  };
  vi.stubGlobal('chrome', {
    storage: { local: { get: async () => stored, set: async (next: Record<string, unknown>) => void (stored = { ...stored, ...next }) } },
  });
  expect((await loadSettings()).soundVolume).toBe(0.4);
  expect(JSON.stringify(stored)).not.toMatch(/openRouter|test-key/);
  expect(JSON.stringify(stored)).toContain('"soundVolume":0.4');
});
