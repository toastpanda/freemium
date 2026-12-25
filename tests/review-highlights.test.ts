import { describe, expect, it } from 'vitest';
import type { MoveReview } from '@/shared/types';
import { halfMoveIndex, highlightedPlies, lastBookPly, nextHighlightedPly } from '@/ui/review-highlights';

describe('review highlights', () => {
  const mv = (
    ply: number,
    classification: MoveReview['classification'],
    extra: Partial<MoveReview> = {},
  ) => ({ ply, classification, san: 'e4', to: 'e4', winPercentLoss: 0, winPercentBefore: 50, ...extra }) as MoveReview;

  const fork: MoveReview['motifs'] = [{ kind: 'fork', summary: 'forks the king and rook' }] as MoveReview['motifs'];
  const moves = [
    mv(1, 'book'),
    mv(2, 'book'),
    mv(3, 'book'),
    mv(4, 'best'), // quiet: plain
    mv(5, 'inaccuracy', { winPercentLoss: 5 }), // Chess.com doesn't mark these
    mv(6, 'excellent', { winPercentBefore: 50, secondBestWinPercent: 45 }), // plain
    mv(7, 'mistake', { winPercentLoss: 18 }),
    mv(8, 'best', { motifs: fork }), // punishes the mistake with a tactic: marked
    mv(9, 'good'),
    mv(10, 'tricky'),
    mv(11, 'miss', { winPercentLoss: 19 }),
    mv(12, 'excellent', { san: 'Kh1', to: 'h1', isForced: true }),
    mv(13, 'great'),
    mv(14, 'best'),
  ];

  it('marks the moves worth stopping at, and only the last book move', () => {
    expect(lastBookPly(moves)).toBe(3);
    expect(highlightedPlies(moves)).toEqual([3, 7, 8, 10, 11, 13]);
  });

  it('can mark one player’s moves only, and always marks earned Skills', () => {
    const color = moves.map((m) => ({ ...m, color: m.ply % 2 ? 'w' : 'b' }) as MoveReview);
    expect(highlightedPlies(color, { only: 'b' })).toEqual([3, 8, 10]);
    expect(highlightedPlies(color, { skillPlies: new Set([4]) })).toContain(4);
  });

  it('Next plays through unmarked moves and ends at the last move', () => {
    expect(nextHighlightedPly(moves, 0)).toBe(3);
    expect(nextHighlightedPly(moves, 3)).toBe(7);
    expect(nextHighlightedPly(moves, 11)).toBe(13);
    expect(nextHighlightedPly(moves, 13)).toBe(14);
  });

  it('counts half-moves from a FEN', () => {
    expect(halfMoveIndex('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(0);
    expect(halfMoveIndex('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe(1);
    expect(halfMoveIndex('8/8/8/8/8/8/8/K6k w - - 0 11')).toBe(20);
  });
});
