import type { PieceSymbol, Square } from 'chess.js';
import type { PieceColor } from '@/shared/types';

export interface BoardPiece {
  square: Square;
  color: PieceColor;
  type: PieceSymbol;
}

export interface IdentifiedPiece extends BoardPiece {
  id: string;
  /** Set while this piece has just turned into another (promotion, or taking one back). */
  was?: PieceSymbol;
  /** The square it came from, if it moved in this update. */
  movedFrom?: Square;
}

const FILES = 'abcdefgh';

function squareDistance(a: string, b: string): number {
  return Math.abs(FILES.indexOf(a[0]) - FILES.indexOf(b[0])) + Math.abs(Number(a[1]) - Number(b[1]));
}

/** Whether a pawn on `pawnSq` can promote on `pieceSq` (straight or by capturing). */
function isPromotionStep(pawnSq: string, pieceSq: string, color: PieceColor): boolean {
  const [from, to] = color === 'w' ? ['7', '8'] : ['2', '1'];
  return (
    pawnSq[1] === from &&
    pieceSq[1] === to &&
    Math.abs(FILES.indexOf(pawnSq[0]) - FILES.indexOf(pieceSq[0])) <= 1
  );
}

/**
 * Carries piece identities from one position to the next, so each piece slides to its new square
 * instead of being redrawn there. A pawn that promotes (or un-promotes, going back) keeps its
 * identity and turns into the other piece. Pieces left over were captured.
 */
export function matchPieces(
  previous: IdentifiedPiece[],
  next: BoardPiece[],
  newId: () => string,
): { pieces: IdentifiedPiece[]; gone: IdentifiedPiece[]; changed: number } {
  const left = new Map(previous.map((p) => [p.square, p]));
  const pieces: IdentifiedPiece[] = [];
  const pending: BoardPiece[] = [];
  for (const p of next) {
    const same = left.get(p.square);
    if (same && same.type === p.type && same.color === p.color) {
      pieces.push({ ...p, id: same.id });
      left.delete(p.square);
    } else pending.push(p);
  }

  const unmatched: BoardPiece[] = [];
  for (const p of pending) {
    let best: IdentifiedPiece | null = null;
    for (const q of left.values()) {
      if (q.type !== p.type || q.color !== p.color) continue;
      if (!best || squareDistance(q.square, p.square) < squareDistance(best.square, p.square)) best = q;
    }
    if (best) {
      left.delete(best.square);
      pieces.push({ ...p, id: best.id, movedFrom: best.square });
    } else unmatched.push(p);
  }

  for (const p of unmatched) {
    const twin = [...left.values()].find(
      (q) =>
        q.color === p.color &&
        ((q.type === 'p' && isPromotionStep(q.square, p.square, p.color)) ||
          (p.type === 'p' && isPromotionStep(p.square, q.square, p.color))),
    );
    if (twin) {
      left.delete(twin.square);
      pieces.push({ ...p, id: twin.id, was: twin.type, movedFrom: twin.square });
    } else pieces.push({ ...p, id: newId() });
  }

  return { pieces, gone: [...left.values()], changed: pending.length };
}
