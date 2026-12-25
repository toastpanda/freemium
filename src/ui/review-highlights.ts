import type { MoveClassification, MoveReview, PieceColor, TacticalMotifKind } from '@/shared/types';

/*
 * One set of marked moves drives everything: the move list puts an icon on them, the graph a dot,
 * and Next and K / Shift+K stop on them. `highlightedPlies` is that set.
 */

/** Always marked. An inaccuracy isn't a key move on Chess.com, so Next passes it by. */
export const KEY_CLASSES = new Set<MoveClassification>([
  'brilliant',
  'great',
  'tricky',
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

const ERRORS = new Set<MoveClassification>(['mistake', 'miss', 'blunder']);
/** A best move is marked when the next-best option was this much worse, and it lands a tactic. */
const ONLY_MOVE_GAP = 10;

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
]);

/**
 * Whether a move mattered enough to be marked. Like Chess.com, that's nearly always one of the key
 * classes. A best move joins them now and then: when it was the one move that landed a tactic.
 */
function hasImpact(m: MoveReview, prev: MoveReview | undefined): boolean {
  const cls = m.classification;
  if (KEY_CLASSES.has(cls)) return true;
  if (cls !== 'best' || isBasicMove(m, prev) || !(m.motifs ?? []).some((x) => TACTICS.has(x.kind))) return false;
  if (prev && ERRORS.has(prev.classification)) return true;
  return m.secondBestWinPercent !== undefined && m.winPercentBefore - m.secondBestWinPercent >= ONLY_MOVE_GAP;
}

/** Whether the move list shows this move's classification icon. */
export function isBadgedMove(moves: MoveReview[], index: number, bookPly = lastBookPly(moves)): boolean {
  const m = moves[index];
  if (!m) return false;
  if (m.classification === 'book') return m.ply === bookPly;
  return hasImpact(m, moves[index - 1]);
}

export interface HighlightOptions {
  /** Only this player's moves ("Highlight Key Moves For"). The last book move always counts. */
  only?: PieceColor;
  /** Moves that give a Skill point are key moves too. */
  skillPlies?: ReadonlySet<number>;
}

/** The marked moves (list icons, graph dots, Next, K / Shift+K), ascending. */
export function highlightedPlies(moves: MoveReview[], { only, skillPlies }: HighlightOptions = {}): number[] {
  const book = lastBookPly(moves);
  return moves
    .filter((m, i) => {
      if (skillPlies?.has(m.ply)) return true;
      if (only && m.color !== only && m.classification !== 'book') return false;
      return isBadgedMove(moves, i, book);
    })
    .map((m) => m.ply);
}

/** Where Next stops (it plays briskly through the unmarked moves before it): the next marked ply, else the end of the game. */
export function nextHighlightedPly(moves: MoveReview[], currentPly: number, plies = highlightedPlies(moves)): number {
  return plies.find((p) => p > currentPly) ?? moves.length;
}

/** Half-moves played before `fen` (0 at the standard start). */
export function halfMoveIndex(fen: string): number {
  const parts = fen.split(' ');
  const fullmove = Number(parts[5]) || 1;
  return (fullmove - 1) * 2 + (parts[1] === 'b' ? 1 : 0);
}
