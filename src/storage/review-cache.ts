import type { CachedReviewSummary, GameReviewReport } from '@/shared/types';

const DB_NAME = 'openreview-db';
const DB_VERSION = 1;
const STORE_NAME = 'reviews';
const MAX_CACHED_REVIEWS = 40;

interface StoredReviewRecord {
  id: string; // `${gameKey}@d${depth}@${engineTag}@v${ANALYSIS_VERSION}`
  gameKey: string;
  depth: number;
  analyzedAt: number;
  report: GameReviewReport;
}

/**
 * Bump when accuracy, classification or rating maths changes, so reviews cached under the old
 * maths are recomputed instead of shown.
 * v2: book moves left out of accuracy; Game Rating re-anchored.
 * v3: strict Best classification, expanded ECO book, tightened accuracy & calibrated Game Rating.
 * v4: accuracy decay back to 0.04354 (closest to Chess.com), garbage-time weighting kept;
 *     every position along a known opening line counts as Book.
 * v5: phase grades top out at Great (never Brilliant); all-book phases show Book.
 * v6: flat-curve loss in decided positions, stricter phase grades capped by the worst move,
 *     cautious Game Rating credit for playing above your rating.
 * v7: repeatable node-limited search, smooth decided-position curve, real exchange evaluation for
 *     sacrifices, richer coach text, larger opening book.
 * v8: move labels follow the player's rating, Tricky moves, report card by area, takeaways,
 *     refitted accuracy and Game Rating, shorter coach text.
 */
const ANALYSIS_VERSION = 9;

function makeRecordId(gameKey: string, depth: number, engineTag = 'lite'): string {
  return `${gameKey}@d${depth}@${engineTag}@v${ANALYSIS_VERSION}`;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('analyzedAt', 'analyzedAt', { unique: false });
          store.createIndex('gameKey', 'gameKey', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedReview(
  gameKey: string,
  depth: number,
  engineTag = 'lite',
): Promise<GameReviewReport | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(makeRecordId(gameKey, depth, engineTag));
    req.onsuccess = () => {
      const record = req.result as StoredReviewRecord | undefined;
      resolve(record?.report ?? null);
    };
    req.onerror = () => resolve(null);
  });
}

export async function saveCachedReview(report: GameReviewReport, engineTag?: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  const tag = engineTag ?? report.engineVariant ?? 'lite';
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const record: StoredReviewRecord = {
      id: makeRecordId(report.gameKey, report.depth, tag),
      gameKey: report.gameKey,
      depth: report.depth,
      analyzedAt: report.analyzedAt,
      report,
    };
    store.put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });

  // Trim oldest records beyond cap
  void trimOldReviews(db);
  await rememberRecentReview(report);
}

/**
 * IndexedDB written from the content script lives in chess.com's origin, which the popup can't
 * read. A short summary list in chrome.storage.local (shared by every extension context) is what
 * the popup's "Recent reviews" reads.
 */
const RECENT_KEY = 'openreview.recentReviews';
const MAX_RECENT = 8;

function hasExtensionStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

function summarize(r: GameReviewReport): CachedReviewSummary {
  return {
    gameKey: r.gameKey,
    depth: r.depth,
    analyzedAt: r.analyzedAt,
    whiteUsername: r.game.white.username,
    blackUsername: r.game.black.username,
    whiteAccuracy: r.whiteAccuracy,
    blackAccuracy: r.blackAccuracy,
    result: r.game.result,
    url: r.game.url,
    openingName: r.opening?.name,
  };
}

interface RecentIndex {
  version: number;
  items: CachedReviewSummary[];
}

async function rememberRecentReview(report: GameReviewReport): Promise<void> {
  if (!hasExtensionStorage()) return;
  try {
    const data = await chrome.storage.local.get(RECENT_KEY);
    const prev = data[RECENT_KEY] as RecentIndex | undefined;
    const items = prev?.version === ANALYSIS_VERSION ? prev.items : [];
    const next = [summarize(report), ...items.filter((i) => i.gameKey !== report.gameKey)].slice(0, MAX_RECENT);
    await chrome.storage.local.set({ [RECENT_KEY]: { version: ANALYSIS_VERSION, items: next } satisfies RecentIndex });
  } catch {
    // Best effort: the popup list is a convenience.
  }
}

/**
 * Favourites: the header's heart, like Chess.com's. A short list of game summaries the popup
 * shows above Recent Reviews. It holds links only, so it survives re-analysis and cache clears.
 */
const FAVORITES_KEY = 'openreview.favoriteReviews';
const MAX_FAVORITES = 50;

export async function listFavoriteReviews(): Promise<CachedReviewSummary[]> {
  if (!hasExtensionStorage()) return [];
  try {
    const data = await chrome.storage.local.get(FAVORITES_KEY);
    const items = data[FAVORITES_KEY] as CachedReviewSummary[] | undefined;
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function isFavoriteReview(gameKey: string): Promise<boolean> {
  return (await listFavoriteReviews()).some((i) => i.gameKey === gameKey);
}

/** Adds or removes the game; returns whether it is now a favourite. */
export async function toggleFavoriteReview(report: GameReviewReport): Promise<boolean> {
  if (!hasExtensionStorage()) return false;
  const items = await listFavoriteReviews();
  const has = items.some((i) => i.gameKey === report.gameKey);
  const next = has
    ? items.filter((i) => i.gameKey !== report.gameKey)
    : [summarize(report), ...items].slice(0, MAX_FAVORITES);
  try {
    await chrome.storage.local.set({ [FAVORITES_KEY]: next });
  } catch {
    return has;
  }
  return !has;
}

async function trimOldReviews(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const idx = store.index('analyzedAt');
    const req = idx.openCursor(null, 'prev');
    let count = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve();
        return;
      }
      count++;
      if (count > MAX_CACHED_REVIEWS) {
        cursor.delete();
      }
      cursor.continue();
    };
    req.onerror = () => resolve();
  });
}

export async function listRecentReviews(limit = 15): Promise<CachedReviewSummary[]> {
  if (hasExtensionStorage()) {
    try {
      const data = await chrome.storage.local.get(RECENT_KEY);
      const index = data[RECENT_KEY] as RecentIndex | undefined;
      if (index?.version === ANALYSIS_VERSION && index.items.length > 0) return index.items.slice(0, limit);
    } catch {
      // Fall through to this origin's IndexedDB.
    }
  }
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const idx = store.index('analyzedAt');
    const items: CachedReviewSummary[] = [];
    const req = idx.openCursor(null, 'prev');
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor || items.length >= limit) {
        resolve(items);
        return;
      }
      const record = cursor.value as StoredReviewRecord;
      // Skip reviews cached under older maths: stale numbers, and a duplicate once re-analysed.
      if (!record.id.endsWith(`@v${ANALYSIS_VERSION}`)) {
        cursor.continue();
        return;
      }
      items.push(summarize(record.report));
      cursor.continue();
    };
    req.onerror = () => resolve([]);
  });
}

export async function clearReviewCache(): Promise<void> {
  if (hasExtensionStorage()) {
    try {
      await chrome.storage.local.remove(RECENT_KEY);
    } catch {
      // ignore
    }
  }
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
