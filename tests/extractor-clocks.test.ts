import { describe, expect, it } from 'vitest';
import { buildGameReview } from '@/analysis/review-builder';
import { parseChessComTimestamps } from '@/chesscom/extractor';
import type { ExtractedGame, PositionEval } from '@/shared/types';

describe('parseChessComTimestamps', () => {
  it('converts decisecond CSV values into h:mm:ss.t clock strings', () => {
    expect(parseChessComTimestamps('1800,1795,650,95,0')).toEqual([
      '0:03:00.0',
      '0:02:59.5',
      '0:01:05.0',
      '0:00:09.5',
      '0:00:00.0',
    ]);
    expect(parseChessComTimestamps('39120')).toEqual(['1:05:12.0']);
  });

  it('returns empty array on missing or invalid input', () => {
    expect(parseChessComTimestamps(undefined)).toEqual([]);
    expect(parseChessComTimestamps('')).toEqual([]);
    expect(parseChessComTimestamps('1800,bad,1700')).toEqual([]);
  });

  it('propagates ExtractedGame.clocks into MoveReview.clock during buildGameReview', () => {
    const game: ExtractedGame = {
      id: 'clock-test',
      white: { username: 'Alice', rating: 1200, color: 'w' },
      black: { username: 'Bob', rating: 1200, color: 'b' },
      result: '*',
      isFinished: true,
      source: 'callback-api',
      pgn: '1. e4 e5 2. Nf3 Nc6 *',
      clocks: ['0:03:00.0', '0:02:59.5', '0:02:55.0', '0:02:50.2'],
    };

    const evals: PositionEval[] = Array.from({ length: 5 }, () => ({
      fen: '',
      depth: 12,
      source: 'stockfish',
      lines: [
        {
          multipv: 1,
          depth: 12,
          score: { type: 'cp', value: 20 },
          pvUci: ['e2e4'],
          pvSan: ['e4'],
        },
      ],
    }));

    const report = buildGameReview(game, evals, 12);
    expect(report.moves.map((m) => m.clock)).toEqual([
      '0:03:00.0',
      '0:02:59.5',
      '0:02:55.0',
      '0:02:50.2',
    ]);
  });
});
