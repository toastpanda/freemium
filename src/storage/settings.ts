import { DEFAULT_SETTINGS } from '@/shared/constants';
import type { OpenReviewSettings } from '@/shared/types';

const STORAGE_KEY = 'openreview_settings_v1';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

/** Outside the extension (the playground) settings live in the page. Never on Chess.com itself. */
function pageStorage(): Storage {
  if (/(^|\.)chess\.com$/.test(window.location.hostname)) throw new Error(STALE);
  return localStorage;
}

/** After the extension is reloaded or updated, pages opened before that are cut off from it. */
const STALE = 'Not saved: Freemium was updated. Refresh this page, then try again.';

/** Settings that no longer exist. The AI coach's key (removed in rev 4) must not stay behind. */
const REMOVED = ['openRouterEnabled', 'openRouterApiKey', 'openRouterModel', 'showBestMoveArrow'];

/** Carries older saved settings over to the current ones. */
export function migrate(saved: Partial<OpenReviewSettings> | undefined): OpenReviewSettings {
  const merged = { ...DEFAULT_SETTINGS, ...saved, settingsRev: DEFAULT_SETTINGS.settingsRev };
  // Before rev 2 the default volume was 70%, about half as loud as Chess.com itself.
  if (saved && (saved.settingsRev ?? 1) < 2 && saved.soundVolume === 0.7) {
    merged.soundVolume = DEFAULT_SETTINGS.soundVolume;
  }
  if (saved && (saved.settingsRev ?? 1) < 5) {
    // The review now opens with Chess.com's own default coach, and arrows became a choice of four.
    if (saved.coach === 'knight') merged.coach = DEFAULT_SETTINGS.coach;
    if ((saved as { showBestMoveArrow?: boolean }).showBestMoveArrow === false) merged.reviewArrows = 'off';
  }
  for (const key of REMOVED) delete (merged as unknown as Record<string, unknown>)[key];
  return merged;
}

export async function loadSettings(): Promise<OpenReviewSettings> {
  try {
    if (hasChromeStorage()) {
      const data = await chrome.storage.local.get(STORAGE_KEY);
      const saved = data[STORAGE_KEY] as Partial<OpenReviewSettings> | undefined;
      const settings = migrate(saved);
      if (saved && REMOVED.some((key) => key in saved)) await chrome.storage.local.set({ [STORAGE_KEY]: settings });
      return settings;
    }
    const raw = pageStorage().getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<OpenReviewSettings>;
    return migrate(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Saves and returns the new settings. Rejects with a readable message if they couldn't be saved. */
export async function saveSettings(
  next: Partial<OpenReviewSettings>,
): Promise<OpenReviewSettings> {
  const current = await loadSettings();
  const merged: OpenReviewSettings = { ...current, ...next };
  if (hasChromeStorage()) {
    try {
      await chrome.storage.local.set({ [STORAGE_KEY]: merged });
    } catch {
      throw new Error(STALE);
    }
  } else {
    pageStorage().setItem(STORAGE_KEY, JSON.stringify(merged));
  }
  return merged;
}

/** Calls back when settings are saved anywhere, such as in the toolbar popup. Returns an unsubscribe. */
export function watchSettings(onChange: (settings: OpenReviewSettings) => void): () => void {
  if (!hasChromeStorage() || !chrome.storage.onChanged) return () => {};
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    const next = changes[STORAGE_KEY]?.newValue as Partial<OpenReviewSettings> | undefined;
    if (area === 'local' && next) onChange(migrate(next));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => {
    try {
      chrome.storage.onChanged.removeListener(listener);
    } catch {
      // The extension was reloaded; the listener is gone already
    }
  };
}
