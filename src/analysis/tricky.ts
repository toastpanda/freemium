import type { Chess, Move } from 'chess.js';
import { exchangeOn, findSacrifice, PIECE_VALUES } from './exchange';
import { describeMove, type IdeaKind } from './ideas';

/** What a move threatens, grouped so that "another fork" counts as the same kind of idea. */
type ThreatKind = 'sacrifice' | 'mate' | 'fork' | 'line' | 'trap';

const THREATS: Partial<Record<IdeaKind, ThreatKind>> = {
  sacrifice: 'sacrifice',
  mate_threat: 'mate',
  fork: 'fork',
  discovered_attack: 'fork',
  discovered_check: 'fork',
  double_check: 'fork',
  skewer: 'line',
  trapped_piece: 'trap',
};

function threatsOf(fen: string, uci: string): Set<ThreatKind> {
  const kinds = new Set<ThreatKind>();
  for (const idea of describeMove(fen, uci)) {
    const kind = THREATS[idea.kind];
    if (kind) kinds.add(kind);
  }
  return kinds;
}

export interface TrickyInput {
  before: Chess;
  after: Chess;
  move: Move;
  bestMoveUci: string;
  isRecapture: boolean;
}

/**
 * Chess.com's Tricky: a sacrifice or a tactical threat that isn't the strongest move but is hard to
 * meet. It doesn't count when the best move makes the same kind of threat, and neither do simple
 * recaptures, retreats, or an attack that can just be taken. The caller checks how much it cost.
 */
export function isTrickyIdea({ before, after, move, bestMoveUci, isRecapture }: TrickyInput): boolean {
  if (isRecapture || before.inCheck() || move.promotion) return false;
  const fen = before.fen();
  const mine = threatsOf(fen, `${move.from}${move.to}`);
  if (mine.size === 0) return false;

  const offer = findSacrifice(before, after, move);
  // A piece that can simply be won isn't a threat unless giving it up is the idea.
  const lost = exchangeOn(after, move.to)?.gain ?? 0;
  if (!offer && lost > (move.captured ? PIECE_VALUES[move.captured] : 0)) return false;

  // Saving an attacked piece by stepping back is a retreat, whatever it happens to look at.
  const forward = move.color === 'w' ? Number(move.to[1]) - Number(move.from[1]) : Number(move.from[1]) - Number(move.to[1]);
  if (forward < 0 && !move.captured && !offer) return false;

  const best = bestMoveUci ? threatsOf(fen, bestMoveUci) : new Set<ThreatKind>();
  return [...mine].some((kind) => !best.has(kind));
}
