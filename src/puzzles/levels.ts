import type { PieceSymbol } from 'chess.js';

/** Levels are for fun: every finished puzzle earns points, and they never go down. */
export function pointsFor(o: { solved: boolean; assisted?: boolean; streak: number }): number {
  if (o.solved) return 10 + Math.min(5, Math.max(0, o.streak - 1));
  return o.assisted ? 5 : 2;
}

/** Points needed to go from `level` to the next: quick at first, then steady. */
export function levelCost(level: number): number {
  return Math.min(250, 30 + 15 * (level - 1));
}

export function levelFor(points: number): { level: number; into: number; cost: number } {
  let level = 1;
  let into = Math.max(0, points);
  while (into >= levelCost(level)) into -= levelCost(level++);
  return { level, into, cost: levelCost(level) };
}

const RANKS: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k'];

/** Levels until your piece is promoted, or 0 once it's a king. */
export function levelsToPromotion(level: number): number {
  return level >= 10 * (RANKS.length - 1) ? 0 : 10 - (level % 10);
}

/** Your piece on the puzzle road: a pawn, promoted every ten levels up to the king. */
export function rankFor(level: number): PieceSymbol {
  return RANKS[Math.min(RANKS.length - 1, Math.floor(level / 10))];
}
