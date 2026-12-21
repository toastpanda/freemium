import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { PieceColor } from '@/shared/types';

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/** Attackers sort by value; the king captures last (it can only take undefended pieces). */
const attackerOrder = (type: PieceSymbol) => (type === 'k' ? 100 : PIECE_VALUES[type]);

export interface ExchangeResult {
  /** Material the side to move nets by starting captures on the square (never below 0). */
  gain: number;
  /** The square it captures from (cheapest attacker that can legally take). */
  from: Square;
}

/**
 * Static exchange evaluation on one square, played out with legal moves only, so pinned attackers
 * and attackers that must answer a check don't count. Null when nothing can legally capture there.
 */
export function exchangeOn(chess: Chess, square: Square): ExchangeResult | null {
  const target = chess.get(square);
  const us = chess.turn();
  if (!target || target.color === us || target.type === 'k') return null;
  const attackers = chess
    .attackers(square, us)
    .sort((a, b) => attackerOrder(chess.get(a)!.type) - attackerOrder(chess.get(b)!.type));
  for (const from of attackers) {
    try {
      chess.move({ from, to: square, promotion: 'q' });
    } catch {
      continue; // pinned, or the check isn't answered
    }
    const reply = exchangeOn(chess, square)?.gain ?? 0;
    chess.undo();
    return { gain: Math.max(0, PIECE_VALUES[target.type] - reply), from };
  }
  return null;
}

export interface EnPrisePiece extends ExchangeResult {
  square: Square;
  type: PieceSymbol;
}

/** The enemy pieces the side to move can win material on, most valuable gain first. */
export function winnablePieces(chess: Chess): EnPrisePiece[] {
  const us = chess.turn();
  const found: EnPrisePiece[] = [];
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.color === us || p.type === 'k') continue;
      const ex = exchangeOn(chess, p.square);
      if (ex && ex.gain > 0) found.push({ ...ex, square: p.square, type: p.type });
    }
  }
  return found.sort((a, b) => b.gain - a.gain);
}

/** The same position with the other side to move (what it threatens), or null if that's illegal. */
export function passTurn(chess: Chess): Chess | null {
  const parts = chess.fen().split(' ');
  if (chess.inCheck()) return null;
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  try {
    return new Chess(parts.join(' '));
  } catch {
    return null;
  }
}

/** Pieces of `color` its opponent could win material on, if it were the opponent's move. */
export function hangingPieces(chess: Chess, color: PieceColor): EnPrisePiece[] {
  if (chess.turn() !== color) return winnablePieces(new Chess(chess.fen()));
  const flipped = passTurn(chess);
  return flipped ? winnablePieces(flipped) : [];
}

const OFFER_MIN = 2; // an exchange (rook for a minor piece) or more

export interface SacrificeInfo {
  square: Square;
  type: PieceSymbol;
  /** Material given up if the offer is taken. */
  value: number;
}

function offeredPiece(after: Chess, gained: number): EnPrisePiece | null {
  for (const p of winnablePieces(after)) {
    if (p.type !== 'p' && p.gain - gained >= OFFER_MIN) return p;
  }
  return null;
}

/**
 * The piece a move gives up, or null. A sacrifice nets the opponent at least an exchange if they
 * take it: equal trades, pieces "attacked" only by pinned men, offers that are won straight back
 * by a plain capture, and pieces that were lost whatever was played don't count.
 */
export function findSacrifice(before: Chess, after: Chess, move: Move): SacrificeInfo | null {
  const mover = move.color as PieceColor;
  const gained = move.captured ? PIECE_VALUES[move.captured] : 0;
  const position = new Chess(after.fen());
  const offer = offeredPiece(position, gained);
  if (!offer) return null;
  // A pawn that just promoted is only a pawn's worth of risk.
  if (move.promotion && offer.square === move.to) return null;

  const net = offer.gain - gained;
  position.move({ from: offer.from, to: offer.square, promotion: 'q' });
  const wonBack = winnablePieces(position)[0]?.gain ?? 0;
  if (wonBack >= net) return null;

  // Was it already hanging? Then it's a sacrifice only if the mover could have kept everything.
  const wasOn = offer.square === move.to ? move.from : offer.square;
  const alreadyHanging = hangingPieces(before, mover).some(
    (p) => p.square === wasOn && p.gain >= OFFER_MIN,
  );
  if (alreadyHanging) {
    const probe = new Chess(before.fen());
    const avoidable = probe.moves({ verbose: true }).some((alt) => {
      probe.move(alt);
      const kept = !offeredPiece(probe, alt.captured ? PIECE_VALUES[alt.captured] : 0);
      probe.undo();
      return kept;
    });
    if (!avoidable) return null;
  }
  return { square: offer.square, type: offer.type, value: net };
}
