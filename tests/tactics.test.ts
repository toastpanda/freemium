import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { detectTacticalMotifs, getCapturedPieces, isPieceSacrifice } from '@/analysis/tactics';

describe('tactics', () => {
  it('detects a knight fork on king and rook', () => {
    const before = new Chess('r3k3/8/8/5N2/8/8/8/4K3 w - - 0 1');
    const after = new Chess(before.fen());
    const mv = after.move('Nd6+');
    // Fork squares d6 attacking e8? Knight on d6 attacks b7,c8,e8,f7,f5,e4,c4,b5 — let's use f7 fork
    expect(mv).toBeTruthy();

    const forkBefore = new Chess('4k2r/8/8/4N3/8/8/8/4K3 w - - 0 1');
    const forkAfter = new Chess(forkBefore.fen());
    const forkMove = forkAfter.move('Nf7'); // wait: e8 is king, h8 is rook -> g6 doesn't fork e8/h8; f7 attacks d8,e5,g5,h8,h6,d6
    expect(forkMove).toBeTruthy();

    const realForkBefore = new Chess('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1');
    const realForkAfter = new Chess(realForkBefore.fen());
    const rf = realForkAfter.move('Nc7+'); // attacks e8 (king) and a8 (rook)
    const motifs = detectTacticalMotifs(
      realForkBefore,
      realForkAfter,
      rf,
      { type: 'cp', value: 500 },
      { type: 'cp', value: 700 },
      0,
      false,
    );
    expect(motifs.some((m) => m.kind === 'fork')).toBe(true);
    expect(motifs.some((m) => m.kind === 'check')).toBe(true);
  });

  it('detects piece sacrifice when leaving moved piece undefended to capture', () => {
    // Classic Opera-like bishop/knight sac onto a pawn-defended square
    const before = new Chess('r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4');
    const after = new Chess(before.fen());
    const sac = after.move('Bxf7+'); // Black king can take bishop
    expect(isPieceSacrifice(before, after, sac)).toBe(true);
  });

  it('detects checkmate and castling motifs', () => {
    const before = new Chess('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2');
    const after = new Chess(before.fen());
    const mate = after.move('Qh4#');
    const motifs = detectTacticalMotifs(
      before,
      after,
      mate,
      { type: 'mate', value: -1 },
      { type: 'mate', value: -1 },
      0,
      false,
    );
    expect(motifs.some((m) => m.kind === 'checkmate')).toBe(true);

    const castleBefore = new Chess('rnbqk2r/ppppbppp/5n2/4p3/4P3/5N2/PPPPBPPP/RNBQK2R w KQkq - 4 4');
    const castleAfter = new Chess(castleBefore.fen());
    const castleMove = castleAfter.move('O-O');
    const castleMotifs = detectTacticalMotifs(
      castleBefore,
      castleAfter,
      castleMove,
      { type: 'cp', value: 20 },
      { type: 'cp', value: 25 },
      0,
      false,
    );
    expect(castleMotifs.some((m) => m.kind === 'castle')).toBe(true);
  });

  it('summarizes captured pieces and material difference accurately', () => {
    const summary = getCapturedPieces('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(summary.whiteCaptured).toEqual(['q']);
    expect(summary.blackCaptured).toEqual([]);
    expect(summary.materialDiff).toBe(9);
  });
});
