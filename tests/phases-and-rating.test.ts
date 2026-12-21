import { describe, expect, it } from 'vitest';
import { buildGameReview } from '@/analysis/review-builder';
import { estimateGameRating, expectedAccuracy } from '@/analysis/rating-estimator';
import type { ExtractedGame, PositionEval } from '@/shared/types';

describe('phases and rating estimator', () => {
  it('anchors Game Rating on the player rating and moves it by accuracy vs the typical accuracy there', () => {
    const typical1200 = expectedAccuracy(1200);
    // Playing exactly as expected for your rating gives your rating back.
    expect(estimateGameRating(typical1200, { playerRating: 1200, opponentRating: 1250 })).toBe(1200);
    // Better than expected goes up, worse goes down, all rounded to 50.
    const good = estimateGameRating(typical1200 + 10, { playerRating: 1200 });
    const bad = estimateGameRating(typical1200 - 10, { playerRating: 1200 });
    expect(good).toBeGreaterThan(1200);
    expect(bad).toBeLessThan(1200);
    expect(good % 50).toBe(0);
    expect(bad % 50).toBe(0);
    // A strong player's ordinary game must not be dragged toward the middle (the old estimator
    // reported ~750 below the real rating for 3200+ players).
    expect(estimateGameRating(expectedAccuracy(3300), { playerRating: 3300 })).toBe(3300);
    expect(estimateGameRating(expectedAccuracy(300), { playerRating: 300 })).toBe(300);
  });

  it('gives unrated players a calibrated accuracy-based estimate, nudged toward a known opponent', () => {
    expect(estimateGameRating(60)).toBe(600);
    expect(estimateGameRating(75)).toBe(1100);
    expect(estimateGameRating(80)).toBe(1350);
    expect(estimateGameRating(95)).toBe(2400);
    // A guest at 70% against a 3200 bot is not credited excessively just for the opponent.
    const vsStrongBot = estimateGameRating(70, { opponentRating: 3200 });
    const vsWeakBot = estimateGameRating(70, { opponentRating: 300 });
    expect(vsStrongBot).toBeGreaterThan(vsWeakBot);
    expect(vsStrongBot).toBeLessThanOrEqual(1400);
    expect(vsWeakBot).toBeGreaterThanOrEqual(750);
    for (const acc of [0, 30, 50, 100]) {
      const r = estimateGameRating(acc);
      expect(r).toBeGreaterThanOrEqual(100);
      expect(r).toBeLessThanOrEqual(3500);
    }
  });

  it('penalizes blunders and dampens short-game rating spikes', () => {
    const clean = estimateGameRating(85, { playerRating: 1200, blunders: 0, mistakes: 0, moveCount: 30 });
    const blunderHeavy = estimateGameRating(85, { playerRating: 1200, blunders: 3, mistakes: 2, moveCount: 30 });
    expect(blunderHeavy).toBeLessThan(clean);

    const shortGame = estimateGameRating(92, { playerRating: 1200, moveCount: 6 });
    const fullGame = estimateGameRating(92, { playerRating: 1200, moveCount: 32 });
    expect(shortGame).toBeLessThanOrEqual(fullGame);
  });

  it('builds a full GameReviewReport with phases and summary', () => {
    const game: ExtractedGame = {
      id: 'test-1',
      white: { username: 'Alice', rating: 1400, color: 'w' },
      black: { username: 'Bob', rating: 1400, color: 'b' },
      result: '1-0',
      isFinished: true,
      source: 'manual',
      pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. O-O d6 1-0',
    };

    const evals: PositionEval[] = Array.from({ length: 11 }, (_, i) => ({
      fen: '',
      depth: 14,
      source: 'stockfish',
      lines: [
        {
          multipv: 1,
          depth: 14,
          score: { type: 'cp', value: 20 + i * 3 },
          pvUci: ['e2e4'],
          pvSan: ['e4'],
        },
      ],
    }));

    const report = buildGameReview(game, evals, 14);
    expect(report.moves).toHaveLength(10);
    expect(report.opening?.name).toContain('Italian');
    expect(report.whiteAccuracy).toBeGreaterThan(90);
    expect(report.phases.length).toBeGreaterThanOrEqual(1);
    expect(report.localSummary).toContain('Alice');
  });
});
