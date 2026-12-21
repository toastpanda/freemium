import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { findSacrifice } from '@/analysis/exchange';
import { describeMove, ideasToPhrase } from '@/analysis/ideas';
import { gameOverLabel } from '@/analysis/terminal';

function sacrifice(fen: string, san: string) {
  const before = new Chess(fen);
  const after = new Chess(fen);
  return findSacrifice(before, after, after.move(san));
}
const kinds = (fen: string, uci: string) => describeMove(fen, uci).map((i) => i.kind);

describe('sacrifices', () => {
  it("sees Morphy's queen sacrifice (Opera Game, 16.Qb8+)", () => {
    const s = sacrifice('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16', 'Qb8+');
    expect(s).toMatchObject({ square: 'b8', type: 'q' });
  });

  it('does not call an equal trade a sacrifice', () => {
    // Bxc6 bxc6: a bishop for a knight.
    expect(sacrifice('r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 2 3', 'Bxc6')).toBeNull();
  });

  it('ignores an attacker that is pinned and cannot legally take', () => {
    // The e7 rook is pinned to its king by the e1 rook, so the knight on b7 is not on offer.
    expect(sacrifice('4k3/4r3/8/2N5/8/8/8/4RK2 w - - 0 1', 'Nb7')).toBeNull();
  });
});

describe('ideas the coach may mention', () => {
  it('names a royal fork', () => {
    const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
    expect(kinds(fen, 'd5c7')).toContain('fork');
    expect(ideasToPhrase(describeMove(fen, 'd5c7'))).toMatch(/fork/);
  });

  it('names checkmate and castling, and nothing for an illegal move', () => {
    expect(kinds('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')[0]).toBe('checkmate');
    expect(kinds('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toContain('castle');
    expect(describeMove('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'h1a8')).toEqual([]);
  });
});

describe('gameOverLabel', () => {
  it('shows the result instead of a mate count', () => {
    expect(gameOverLabel('3R4/8/8/8/8/8/5PPP/3k2K1 b - - 0 1')).toBeNull();
    expect(gameOverLabel('R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1')).toBe('1-0');
    expect(gameOverLabel('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe('0-1');
    expect(gameOverLabel('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBe('½-½');
  });
});
