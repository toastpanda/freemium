import type { MoveClassification, MoveReview, TacticalMotifKind } from '@/shared/types';

/*
 * One set of marked moves drives everything: the move list puts an icon on them, the graph a dot,
 * and Next and K / Shift+K stop on them. `highlightedPlies` is that set.
 */

/** The big moments among the marked moves: their text is coloured and their graph dot is larger. */
export const KEY_CLASSES = new Set<MoveClassification>([
  'brilliant',
  'great',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

/** Ply of the last book move, or 0 if the game never had one. */
export function lastBookPly(moves: MoveReview[]): number {
  let last = 0;
  for (const m of moves) {
    if (m.classification === 'book') last = m.ply;
    else if (last > 0) break;
  }
  return last;
}

const ROUTINE = new Set<MoveClassification>(['best', 'excellent', 'good']);

/**
 * A "nothing" move: the only move, or a plain recapture of what was just taken, that played
 * fine. These stay unmarked and Next plays straight through them.
 */
export function isBasicMove(m: MoveReview, prev: MoveReview | undefined): boolean {
  if (!ROUTINE.has(m.classification)) return false;
  if (m.isForced) return true;
  return !!prev && prev.san.includes('x') && m.san.includes('x') && prev.to === m.to;
}

const ERRORS = new Set<MoveClassification>(['inaccuracy', 'mistake', 'miss', 'blunder']);
/** A routine move is marked when it answers an opponent error of at least this size… */
const PUNISHED_ERROR_LOSS = 5;
/** …or was clearly the only good move: the next-best option was this much worse. */
const ONLY_MOVE_GAP: Partial<Record<MoveClassification, number>> = { best: 8, excellent: 12 };

/** Motifs that make a best move a tactic worth stopping on (a plain check or castling isn't). */
const TACTICS = new Set<TacticalMotifKind>([
  'checkmate',
  'mate_threat',
  'sacrifice',
  'fork',
  'skewer',
  'discovered_attack',
  'double_check',
  'trapped_piece',
  'removes_defender',
  'free_capture',
  'promotion',
]);

/**
 * Whether a move mattered enough to be marked. Like Chess.com, quiet best/excellent/good moves
 * stay plain; the ones that punish an error, find the only move or land a tactic are marked,
 * along with every inaccuracy and worse. (About a third of all moves.)
 */
function hasImpact(m: MoveReview, prev: MoveReview | undefined): boolean {
  const cls = m.classification;
  if (KEY_CLASSES.has(cls)) return true;
  if (!ROUTINE.has(cls) || isBasicMove(m, prev)) return false;
  if (prev && ERRORS.has(prev.classification) && prev.winPercentLoss >= PUNISHED_ERROR_LOSS) return true;
  const gap = ONLY_MOVE_GAP[cls];
  if (gap !== undefined && m.secondBestWinPercent !== undefined && m.winPercentBefore - m.secondBestWinPercent >= gap) {
    return true;
  }
  return cls === 'best' && (m.motifs ?? []).some((x) => TACTICS.has(x.kind));
}

/** Whether the move list shows this move's classification icon. */
export function isBadgedMove(moves: MoveReview[], index: number, bookPly = lastBookPly(moves)): boolean {
  const m = moves[index];
  if (!m) return false;
  if (m.classification === 'book') return m.ply === bookPly;
  return hasImpact(m, moves[index - 1]);
}

/** The marked moves (list icons, graph dots, Next, K / Shift+K), ascending. */
export function highlightedPlies(moves: MoveReview[]): number[] {
  const book = lastBookPly(moves);
  return moves.filter((_, i) => isBadgedMove(moves, i, book)).map((m) => m.ply);
}

/** Where Next stops (it plays briskly through the unmarked moves before it): the next marked ply, else the end of the game. */
export function nextHighlightedPly(moves: MoveReview[], currentPly: number): number {
  return highlightedPlies(moves).find((p) => p > currentPly) ?? moves.length;
}

/** Half-moves played before `fen` (0 at the standard start). */
export function halfMoveIndex(fen: string): number {
  const parts = fen.split(' ');
  const fullmove = Number(parts[5]) || 1;
  return (fullmove - 1) * 2 + (parts[1] === 'b' ? 1 : 0);
}
