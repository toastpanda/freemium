import { describe, expect, it } from 'vitest';
import type { MoveReview } from '@/shared/types';
import { halfMoveIndex, highlightedPlies, lastBookPly, nextHighlightedPly } from '@/ui/review-highlights';

describe('review highlights', () => {
  const mv = (
    ply: number,
    classification: MoveReview['classification'],
    extra: Partial<MoveReview> = {},
  ) => ({ ply, classification, san: 'e4', to: 'e4', winPercentLoss: 0, winPercentBefore: 50, ...extra }) as MoveReview;

  const moves = [
    mv(1, 'book'),
    mv(2, 'book'),
    mv(3, 'book'),
    mv(4, 'best'), // quiet best: plain
    mv(5, 'inaccuracy', { winPercentLoss: 5 }), // inaccuracies: marked
    mv(6, 'excellent', { winPercentBefore: 50, secondBestWinPercent: 45 }), // answers the inaccuracy: marked
    mv(7, 'mistake', { winPercentLoss: 18 }),
    mv(8, 'best'), // punishes the mistake: marked
    mv(9, 'good'), // quiet good: plain (8 was a best move, not an error)
    mv(10, 'best', { winPercentBefore: 60, secondBestWinPercent: 30 }), // only move: marked
    mv(11, 'inaccuracy', { winPercentLoss: 9 }), // costly: marked
    mv(12, 'excellent', { san: 'Kh1', to: 'h1', isForced: true }), // forced: plain
    mv(13, 'great'),
    mv(14, 'best'),
  ];

  it('marks only moves with real impact, and only the last book move', () => {
    expect(lastBookPly(moves)).toBe(3);
    expect(highlightedPlies(moves)).toEqual([3, 5, 6, 7, 8, 10, 11, 13]);
  });

  it('Next plays through unmarked moves and ends at the last move', () => {
    expect(nextHighlightedPly(moves, 0)).toBe(3);
    expect(nextHighlightedPly(moves, 3)).toBe(5);
    expect(nextHighlightedPly(moves, 8)).toBe(10);
    expect(nextHighlightedPly(moves, 11)).toBe(13);
    expect(nextHighlightedPly(moves, 13)).toBe(14);
  });

  it('counts half-moves from a FEN', () => {
    expect(halfMoveIndex('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(0);
    expect(halfMoveIndex('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe(1);
    expect(halfMoveIndex('8/8/8/8/8/8/8/K6k w - - 0 11')).toBe(20);
  });
});
