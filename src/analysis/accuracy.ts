import type { EvalScore, PieceColor } from '@/shared/types';
import { clamp, isLosingMateFor, isWinningMateFor } from './win-probability';

/*
 * Accuracy, fitted to Chess.com's own numbers: 240 public games (480 player-games, ratings 100 to
 * 3300) whose accuracies Chess.com publishes in its API. On games left out of the fit the result is
 * 3.1 points off on average.
 */

/** Win curve used for accuracy, per centipawn: a touch flatter for stronger players. */
const SLOPE = 0.00341;
const SLOPE_PER_1000 = -0.00028;
const MAX_CP = 2000;
/** Losses smaller than this are engine noise. */
const NOISE = 0.9;
const DECAY = 0.1173;
/** Letting in a forced mate, or letting one go, costs more than the chances lost. */
const ALLOWED_MATE = 0.298;
const LOST_MATE = 0.311;
/** Bad moves weigh far more than good ones: the mean of the moves is a power mean. */
const POWER = 0.4283;
const SPREAD = 1.0255;

/** How good one move was, 0 to 100. Scores are from White's side. */
export function computeMoveAccuracy(before: EvalScore, after: EvalScore, color: PieceColor, rating = 1500): number {
  const slope = SLOPE + (SLOPE_PER_1000 * (clamp(rating, 100, 3000) - 1500)) / 1000;
  const chances = (score: EvalScore) => {
    const white = score.type === 'mate' ? Math.sign(score.value) * MAX_CP : clamp(score.value, -MAX_CP, MAX_CP);
    return 100 / (1 + Math.exp(-slope * (color === 'w' ? white : -white)));
  };
  let kept = Math.exp(-DECAY * Math.max(0, chances(before) - chances(after) - NOISE));
  if (isLosingMateFor(after, color) && !isLosingMateFor(before, color)) kept *= ALLOWED_MATE;
  if (isWinningMateFor(before, color) && !isWinningMateFor(after, color)) kept *= LOST_MATE;
  return 100 * kept;
}

/** Accuracy over a set of moves, 0 to 100 with one decimal. */
export function computeGameAccuracy(moveAccuracies: number[]): number {
  if (moveAccuracies.length === 0) return 0;
  const sum = moveAccuracies.reduce((acc, a) => acc + Math.max(a / 100, 0.001) ** POWER, 0);
  const mean = (sum / moveAccuracies.length) ** (1 / POWER);
  return clamp(Math.round(1000 * (1 - SPREAD * (1 - mean))) / 10, 0, 100);
}
