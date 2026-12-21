import type { EvalScore, PieceColor } from '@/shared/types';

export const MAX_CP_FOR_WIN_PROB = 1500;
const WIN_PROB_COEFF = -0.00368208;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Converts a White-perspective EvalScore to White's winning probability in [0, 100].
 * Uses the widely calibrated Lichess/Chess.com logistic centipawn curve.
 */
export function evalToWhiteWinPercent(score: EvalScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const cp = clamp(score.value, -MAX_CP_FOR_WIN_PROB, MAX_CP_FOR_WIN_PROB);
  const win = 50 + 50 * (2 / (1 + Math.exp(WIN_PROB_COEFF * cp)) - 1);
  return clamp(win, 0, 100);
}

/**
 * Returns the winning probability [0, 100] from the perspective of `color`.
 */
export function evalToPlayerWinPercent(score: EvalScore, color: PieceColor): number {
  const whiteWin = evalToWhiteWinPercent(score);
  return color === 'w' ? whiteWin : 100 - whiteWin;
}

/**
 * A flatter win curve for decided positions. On the normal curve a +12 and a +6 position are
 * both ~100%, so in a won or lost game almost any move "loses nothing" and scores ~100 accuracy.
 * This curve keeps separating such evals, so throwing away a big advantage (or collapsing further
 * in a lost one) still shows up.
 */
const FLAT_COEFF = WIN_PROB_COEFF * 0.3;
const FLAT_MAX_CP = 3000;

export function evalToPlayerFlatPercent(score: EvalScore, color: PieceColor): number {
  let cp: number;
  if (score.type === 'mate') cp = score.value > 0 ? FLAT_MAX_CP : score.value < 0 ? -FLAT_MAX_CP : 0;
  else cp = clamp(score.value, -FLAT_MAX_CP, FLAT_MAX_CP);
  const white = 50 + 50 * (2 / (1 + Math.exp(FLAT_COEFF * cp)) - 1);
  return color === 'w' ? white : 100 - white;
}

/**
 * Compares two White-perspective EvalScores. Returns >0 if `a` is better for White than `b`.
 */
export function compareWhiteScores(a: EvalScore, b: EvalScore): number {
  if (a.type === 'mate' && b.type === 'mate') {
    if (a.value > 0 && b.value > 0) return b.value - a.value; // shorter mate is better
    if (a.value < 0 && b.value < 0) return b.value - a.value; // longer loss is better (-5 > -2)
    return a.value > 0 ? 1 : -1;
  }
  if (a.type === 'mate') {
    return a.value > 0 ? 1 : -1;
  }
  if (b.type === 'mate') {
    return b.value > 0 ? -1 : 1;
  }
  return a.value - b.value;
}

/**
 * Formats an EvalScore for display (e.g. "+1.4", "-0.3", "0.0", "M3", "-M2").
 */
export function formatEval(score: EvalScore, decimals = 1): string {
  if (score.type === 'mate') {
    if (score.value === 0) return '0.0';
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(decimals)}`;
}

/**
 * Converts a White-perspective EvalScore to a vertical Eval Bar white-fill percentage.
 * Forced mates fill to 100% (White mating) or 0% (Black mating); normal positions clamp to [5, 95].
 */
export function evalToBarPercent(score: EvalScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  const raw = evalToWhiteWinPercent(score);
  return clamp(raw, 5, 95);
}

/**
 * True when `score` represents a forced mate for the specified player.
 */
export function isWinningMateFor(score: EvalScore, color: PieceColor): boolean {
  if (score.type !== 'mate') return false;
  return color === 'w' ? score.value > 0 : score.value < 0;
}

/**
 * True when `score` represents getting force-mated for the specified player.
 */
export function isLosingMateFor(score: EvalScore, color: PieceColor): boolean {
  if (score.type !== 'mate') return false;
  return color === 'w' ? score.value < 0 : score.value > 0;
}
