import type { EvalScore, PieceColor } from '@/shared/types';
import { clamp, MAX_CP_FOR_WIN_PROB } from './win-probability';

/*
 * Expected points: how likely a player of this rating is to score from a position. Chess.com's
 * move labels come from how much of it a move gives away, so the same lead is worth less to a
 * beginner than to a master.
 */

/** Slope of the win curve per centipawn, by rating. */
const SLOPES: ReadonlyArray<[rating: number, slope: number]> = [
  [400, 0.0029],
  [1000, 0.0032],
  [1600, 0.0034],
  [2200, 0.0036],
  [2800, 0.0038],
];
const UNRATED = 1200;

export function winSlope(rating?: number): number {
  const r = typeof rating === 'number' && rating >= 100 ? rating : UNRATED;
  if (r <= SLOPES[0][0]) return SLOPES[0][1];
  for (let i = 1; i < SLOPES.length; i++) {
    const [r0, s0] = SLOPES[i - 1];
    const [r1, s1] = SLOPES[i];
    if (r <= r1) return s0 + ((r - r0) / (r1 - r0)) * (s1 - s0);
  }
  return SLOPES[SLOPES.length - 1][1];
}

/** Expected score for `color`, 0–100. */
export function expectedPoints(score: EvalScore, color: PieceColor, rating?: number): number {
  let white: number;
  if (score.type === 'mate') white = score.value > 0 ? 100 : score.value < 0 ? 0 : 50;
  else white = 100 / (1 + Math.exp(-winSlope(rating) * clamp(score.value, -MAX_CP_FOR_WIN_PROB, MAX_CP_FOR_WIN_PROB)));
  return color === 'w' ? white : 100 - white;
}

/**
 * How forgiving the special labels are: 1 for a beginner, 0 from about 2000. Chess.com hands out
 * Brilliant and Great more freely to newer players.
 */
export function generosity(rating?: number): number {
  const r = typeof rating === 'number' && rating >= 100 ? rating : UNRATED;
  return clamp((2000 - r) / 1400, 0, 1);
}
