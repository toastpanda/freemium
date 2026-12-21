import { pointsFor } from './levels';
import { localDay, type RushMode } from './rush';

const KEY = 'openreview_puzzles_v1';
const MAX_SEEN = 60000;
const MAX_FAILED = 300;

export interface PuzzleProgress {
  rating: number;
  peak: number;
  /** Earned by every finished puzzle; they set your level. */
  points: number;
  /** Rated puzzles finished. */
  played: number;
  solved: number;
  streak: number;
  bestStreak: number;
  /** True once a starting level has been chosen (or a rated puzzle finished). */
  started: boolean;
  /** Ids of finished puzzles, oldest first. */
  seen: string[];
  /** Missed and not solved since. */
  failed: Array<{ id: string; rating: number }>;
  /** Per theme: [solved, tried]. */
  themes: Record<string, [number, number]>;
  rush: Partial<Record<RushMode, { top: number; today: number; day: string }>>;
}

export const NEW_PROGRESS: PuzzleProgress = {
  rating: 800,
  peak: 800,
  points: 0,
  played: 0,
  solved: 0,
  streak: 0,
  bestStreak: 0,
  started: false,
  seen: [],
  failed: [],
  themes: {},
  rush: {},
};

export interface PuzzleOutcome {
  puzzle: { id: string; rating: number; themes: string[] };
  /** Solved without a wrong move, a hint or the solution. */
  solved: boolean;
  /** Rating points, or null for an unrated puzzle (custom, rush). */
  change: number | null;
  /** A hint was used: solved, but it neither counts for nor against you. */
  assisted?: boolean;
}

export function recordOutcome(prev: PuzzleProgress, o: PuzzleOutcome): PuzzleProgress {
  const next: PuzzleProgress = { ...prev, themes: { ...prev.themes } };
  next.seen = [...prev.seen.filter((id) => id !== o.puzzle.id), o.puzzle.id].slice(-MAX_SEEN);
  if (!o.assisted) {
    for (const theme of o.puzzle.themes) {
      const [won, tried] = prev.themes[theme] ?? [0, 0];
      next.themes[theme] = [won + (o.solved ? 1 : 0), tried + 1];
    }
  }
  const others = prev.failed.filter((f) => f.id !== o.puzzle.id);
  if (o.solved) next.failed = others;
  else if (!o.assisted) next.failed = [...others, { id: o.puzzle.id, rating: o.puzzle.rating }].slice(-MAX_FAILED);

  if (o.change !== null) {
    next.started = true;
    next.played = prev.played + 1;
    next.rating = prev.rating + o.change;
    next.peak = Math.max(prev.peak, next.rating);
    if (o.solved) {
      next.solved = prev.solved + 1;
      next.streak = prev.streak + 1;
      next.bestStreak = Math.max(prev.bestStreak, next.streak);
    } else if (!o.assisted) {
      next.streak = 0;
    }
  }
  next.points = prev.points + pointsFor({ ...o, streak: o.change !== null ? next.streak : 0 });
  return next;
}

export function recordRush(prev: PuzzleProgress, mode: RushMode, score: number, day = localDay()): PuzzleProgress {
  const old = prev.rush[mode];
  return {
    ...prev,
    rush: {
      ...prev.rush,
      [mode]: {
        top: Math.max(old?.top ?? 0, score),
        today: Math.max(old?.day === day ? old.today : 0, score),
        day,
      },
    },
  };
}

const inChrome = () => typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

export async function loadProgress(): Promise<PuzzleProgress> {
  try {
    const saved = inChrome()
      ? ((await chrome.storage.local.get(KEY))[KEY] as Partial<PuzzleProgress> | undefined)
      : (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<PuzzleProgress> | null);
    return { ...NEW_PROGRESS, ...saved };
  } catch {
    return { ...NEW_PROGRESS };
  }
}

export async function saveProgress(progress: PuzzleProgress): Promise<void> {
  try {
    if (inChrome()) await chrome.storage.local.set({ [KEY]: progress });
    else localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage full or blocked: puzzles still work, progress just isn't kept.
  }
}
