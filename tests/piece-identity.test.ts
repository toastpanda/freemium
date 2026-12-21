import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { matchPieces, type BoardPiece, type IdentifiedPiece } from '@/ui/piece-identity';

let n = 0;
const newId = () => `p${++n}`;
const pieces = (c: Chess): BoardPiece[] =>
  c.board().flat().flatMap((p) => (p ? [{ square: p.square, color: p.color, type: p.type }] : []));
const at = (list: IdentifiedPiece[], sq: string) => list.find((p) => p.square === sq);

describe('matchPieces', () => {
  it('keeps one identity through a promotion with capture, and back again', () => {
    const c = new Chess('1n2k3/P7/8/8/8/8/8/Q3K3 w - - 0 1');
    const before = matchPieces([], pieces(c), newId).pieces;
    c.move('axb8=Q');
    const after = matchPieces(before, pieces(c), newId);
    // It's the pawn that arrives on b8, not the queen that was already on a1.
    expect(at(after.pieces, 'b8')).toMatchObject({ id: at(before, 'a7')!.id, was: 'p', movedFrom: 'a7' });
    expect(at(after.pieces, 'a1')!.id).toBe(at(before, 'a1')!.id);
    expect(after.gone.map((g) => g.square)).toEqual(['b8']);

    c.undo();
    const back = matchPieces(after.pieces, pieces(c), newId);
    expect(at(back.pieces, 'a7')).toMatchObject({ id: at(before, 'a7')!.id, was: 'q', movedFrom: 'b8' });
  });

  it('moves both pieces when castling and loses none', () => {
    const c = new Chess('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
    const before = matchPieces([], pieces(c), newId).pieces;
    c.move('O-O');
    const after = matchPieces(before, pieces(c), newId);
    expect(at(after.pieces, 'g1')!.id).toBe(at(before, 'e1')!.id);
    expect(at(after.pieces, 'f1')!.id).toBe(at(before, 'h1')!.id);
    expect(after.gone).toEqual([]);
    expect(after.changed).toBe(2);
  });
});
