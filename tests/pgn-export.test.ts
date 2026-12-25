import { describe, expect, it } from 'vitest';
import { exportAnnotatedPgn } from '@/analysis/pgn-export';
import { createEmptyClassificationCounts } from '@/shared/constants';
import type { GameReviewReport } from '@/shared/types';

describe('exportAnnotatedPgn', () => {
  it('exports valid headers, NAGs, evals, clocks, best-move comments, and result', () => {
    const report: GameReviewReport = {
      gameKey: 'callback-api:123',
      analyzedAt: Date.now(),
      depth: 16,
      engineLabel: 'Stockfish 19 Full NNUE',
      engineVariant: 'full',
      opening: { eco: 'C50', name: 'Italian Game' },
      whiteAccuracy: 88.2,
      blackAccuracy: 61.5,
      whiteEstimatedRating: 1600,
      blackEstimatedRating: 1100,
      counts: { w: createEmptyClassificationCounts(), b: createEmptyClassificationCounts() },
      phases: [],
      reportCard: [],
      takeaways: [],
      localSummary: 'Summary',
      game: {
        id: '123',
        url: 'https://www.chess.com/game/live/123',
        white: { username: 'Alice', rating: 1500, color: 'w' },
        black: { username: 'Bob', rating: 1480, color: 'b' },
        result: '1-0',
        timeControl: '300',
        timeClass: 'blitz',
        date: '2026.12.20',
        isFinished: true,
        source: 'callback-api',
        pgn: '1. e4 e5 1-0',
      },
      moves: [
        {
          ply: 1,
          moveNumber: 1,
          color: 'w',
          san: 'e4',
          uci: 'e2e4',
          from: 'e2',
          to: 'e4',
          fenBefore: '',
          fenAfter: '',
          evalBefore: { type: 'cp', value: 20 },
          evalAfter: { type: 'cp', value: 25 },
          winPercentBefore: 52,
          winPercentAfter: 52,
          winPercentLoss: 0,
          accuracy: 100,
          classification: 'brilliant',
          bestMoveUci: 'e2e4',
          bestMoveSan: 'e4',
          bestLineUci: ['e2e4'],
          bestLineSan: ['e4'],
          phase: 'opening',
          motifs: [],
          localCoachHeadline: '',
          localCoachComment: '',
          clock: '0:05:00.0',
        },
        {
          ply: 2,
          moveNumber: 1,
          color: 'b',
          san: 'f6',
          uci: 'f7f6',
          from: 'f7',
          to: 'f6',
          fenBefore: '',
          fenAfter: '',
          evalBefore: { type: 'cp', value: 25 },
          evalAfter: { type: 'mate', value: 2 },
          winPercentBefore: 48,
          winPercentAfter: 0,
          winPercentLoss: 48,
          accuracy: 10,
          classification: 'blunder',
          bestMoveUci: 'e7e5',
          bestMoveSan: 'e5',
          bestLineUci: ['e7e5'],
          bestLineSan: ['e5'],
          phase: 'opening',
          motifs: [],
          localCoachHeadline: '',
          localCoachComment: '',
          clock: '0:04:58.2',
        },
      ],
    };

    const pgn = exportAnnotatedPgn(report);
    expect(pgn).toContain('[White "Alice"]');
    expect(pgn).toContain('[Black "Bob"]');
    expect(pgn).toContain('[ECO "C50"]');
    expect(pgn).toContain('[Annotator "Freemium (Stockfish 19 Full NNUE, depth 16)"]');
    expect(pgn).toContain('1. e4 $3 { [%eval 0.25] [%clk 0:05:00.0] }');
    expect(pgn).toContain('f6 $4 { [%eval #2] [%clk 0:04:58.2] Best was e5 }');
    expect(pgn.trim().endsWith('1-0')).toBe(true);
  });
});
