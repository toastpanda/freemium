import { Chess } from 'chess.js';
import type { PieceColor } from '@/shared/types';
import type { Puzzle } from './puzzle';

export interface PuzzlePosition {
  fen: string;
  /** The move that led here (none for the very first position). */
  move: { uci: string; san: string; from: string; to: string } | null;
}

export function playUci(fen: string, uci: string): PuzzlePosition | null {
  try {
    const chess = new Chess(fen);
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { fen: chess.fen(), move: { uci, san: m.san, from: m.from, to: m.to } };
  } catch {
    return null;
  }
}

/** Every position of the solution: [0] before the opponent's move, [1] where you start. */
export function solutionLine(puzzle: Puzzle): PuzzlePosition[] | null {
  const line: PuzzlePosition[] = [{ fen: puzzle.fen, move: null }];
  for (const uci of puzzle.moves) {
    const next = playUci(line[line.length - 1].fen, uci);
    if (!next) return null;
    line.push(next);
  }
  return line.length >= 3 ? line : null;
}

export function solverColor(puzzle: Puzzle): PieceColor {
  return puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w';
}

export type Attempt =
  | { kind: 'illegal' }
  | { kind: 'wrong'; position: PuzzlePosition }
  | { kind: 'right'; position: PuzzlePosition; solved: boolean };

/**
 * Judges your move with `step` moves of the solution already on the board. Only the solution's move
 * is right, except that any checkmate is: a different mate is just as good.
 */
export function judgeMove(puzzle: Puzzle, line: PuzzlePosition[], step: number, uci: string): Attempt {
  const position = playUci(line[step].fen, uci);
  if (!position) return { kind: 'illegal' };
  if (uci === puzzle.moves[step]) {
    return { kind: 'right', position: line[step + 1], solved: step + 1 >= puzzle.moves.length };
  }
  if (position.move?.san.endsWith('#')) return { kind: 'right', position, solved: true };
  return { kind: 'wrong', position };
}
