import type { EvalScore, MoveClassification } from '@/shared/types';
import {
  evalToPlayerWinPercent,
  isLosingMateFor,
  isWinningMateFor,
} from './win-probability';

export interface ClassifyMoveInput {
  ply: number;
  color: 'w' | 'b';
  playedUci: string;
  bestMoveUci: string;
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  secondBestScore?: EvalScore;
  legalMoveCount: number;
  inBook: boolean;
  isSacrifice: boolean;
  /** Takes back on the square where the opponent just captured. */
  isRecapture?: boolean;
  isCheckmate?: boolean;
}

/**
 * Classifies a single chess move into one of the 10 Chess.com Game Review categories.
 */
export function classifyMove(input: ClassifyMoveInput): MoveClassification {
  const {
    ply,
    color,
    playedUci,
    bestMoveUci,
    evalBefore,
    evalAfter,
    secondBestScore,
    legalMoveCount,
    inBook,
    isSacrifice,
    isRecapture = false,
    isCheckmate = false,
  } = input;

  // Mate ends the game: nothing beats it, and spotting it is no more than Best.
  if (isCheckmate) return 'best';

  const winBefore = evalToPlayerWinPercent(evalBefore, color);
  const winAfter = evalToPlayerWinPercent(evalAfter, color);
  const winLoss = Math.max(0, winBefore - winAfter);
  const secondBestWin = secondBestScore
    ? evalToPlayerWinPercent(secondBestScore, color)
    : undefined;
  const gapToSecond = secondBestWin !== undefined ? winBefore - secondBestWin : 0;
  // How well the mover stood without finding this move.
  const winOtherwise = secondBestWin ?? winBefore;

  const isTopMove = bestMoveUci !== '' && playedUci === bestMoveUci;
  const enteredForcedMate = !isLosingMateFor(evalBefore, color) && isLosingMateFor(evalAfter, color);
  const missedForcedMate = isWinningMateFor(evalBefore, color) && !isWinningMateFor(evalAfter, color);

  // 1. Opening book move (within first 24 plies and not a blatant blunder)
  if (inBook && ply <= 24 && winLoss < 12 && !enteredForcedMate) {
    return 'book';
  }

  // 2. Blunder when walking into forced mate from a non-mated, non-hopeless position
  if (enteredForcedMate) {
    if (winBefore >= 12) {
      return 'blunder';
    }
    if (legalMoveCount === 1) return 'good';
    return Math.abs(evalAfter.value) <= 3 ? 'mistake' : 'inaccuracy';
  }

  // 2b. Single legal move: unless it delivers immediate checkmate, don't inflate Best/Great counts
  if (legalMoveCount === 1) {
    const deliversMateIn1 = isWinningMateFor(evalAfter, color) && Math.abs(evalAfter.value) === 1;
    if (deliversMateIn1) return 'best';
    return winLoss <= 5.0 ? 'good' : 'mistake';
  }

  // 3. Brilliant: a sound piece sacrifice, by Chess.com's own definition: not bad for you after it,
  //    and you weren't completely winning anyway without finding it.
  if (
    isSacrifice &&
    winLoss <= 2.5 &&
    winOtherwise <= 90 &&
    winBefore >= 20 &&
    winAfter >= 45 &&
    !missedForcedMate &&
    (isTopMove || gapToSecond >= 4)
  ) {
    return 'brilliant';
  }

  // 4. Great: the only move that keeps or turns the game. Taking back is too obvious, and so is
  //    choosing between two crushing moves.
  if (
    !isRecapture &&
    winOtherwise <= 85 &&
    winLoss <= 1.5 &&
    (isTopMove || winLoss <= 0.5) &&
    gapToSecond >= 12 &&
    winAfter >= 40
  ) {
    return 'great';
  }

  // 5. Miss (failed to convert a big winning chance or forced mate, yet not completely lost)
  if (
    (missedForcedMate || (winBefore >= 65 && gapToSecond >= 14)) &&
    winLoss >= 12 &&
    winAfter >= 35
  ) {
    return 'miss';
  }

  // 6. Standard accuracy tiers (strict Chess.com V2: only engine #1 earns Best)
  if (isTopMove && winLoss <= 1.5) {
    if (winBefore <= 6 && !isWinningMateFor(evalAfter, color)) {
      return 'good';
    }
    if (winBefore >= 96 && !isWinningMateFor(evalAfter, color) && gapToSecond < 1.0) {
      return 'excellent';
    }
    return 'best';
  }
  if (winLoss <= 2.0) {
    return 'excellent';
  }
  if (winLoss <= 5.0) {
    return 'good';
  }
  if (winLoss <= 10.0) {
    return 'inaccuracy';
  }
  if (winLoss <= 20.0) {
    return 'mistake';
  }
  return 'blunder';
}
