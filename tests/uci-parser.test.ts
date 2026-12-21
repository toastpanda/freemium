import { describe, expect, it } from 'vitest';
import { normalizeScoreToWhite, parseUciInfoLine, sideToMoveFromFen } from '@/engine/uci-parser';

describe('uci-parser', () => {
  it('extracts side to move from FEN', () => {
    expect(sideToMoveFromFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe('b');
    expect(sideToMoveFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe('w');
  });

  it('normalizes Black-to-move centipawn and mate scores to White perspective', () => {
    expect(normalizeScoreToWhite({ type: 'cp', value: 150 }, 'w')).toEqual({ type: 'cp', value: 150 });
    expect(normalizeScoreToWhite({ type: 'cp', value: 150 }, 'b')).toEqual({ type: 'cp', value: -150 });
    expect(normalizeScoreToWhite({ type: 'mate', value: -3 }, 'b')).toEqual({ type: 'mate', value: 3 });
    expect(normalizeScoreToWhite({ type: 'cp', value: 0 }, 'b')).toEqual({ type: 'cp', value: 0 });
  });

  it('parses MultiPV cp line for White to move', () => {
    const line =
      'info depth 18 seldepth 24 multipv 2 score cp 42 nodes 123456 pv e2e4 e7e5 g1f3 b8c6';
    const parsed = parseUciInfoLine(line, 'w');
    expect(parsed).not.toBeNull();
    expect(parsed?.depth).toBe(18);
    expect(parsed?.multipv).toBe(2);
    expect(parsed?.score).toEqual({ type: 'cp', value: 42 });
    expect(parsed?.pvUci).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    expect(parsed?.isBound).toBe(false);
  });

  it('flips score sign when parsing Black to move mate line', () => {
    const line = 'info depth 12 multipv 1 score mate 2 pv d8h4 g2g3 h4g3';
    const parsed = parseUciInfoLine(line, 'b');
    expect(parsed?.score).toEqual({ type: 'mate', value: -2 });
  });

  it('marks upperbound/lowerbound lines and ignores non-eval lines', () => {
    expect(parseUciInfoLine('info string NNUE evaluation active', 'w')).toBeNull();
    const bounded = parseUciInfoLine('info depth 10 score cp 80 lowerbound pv e2e4', 'w');
    expect(bounded?.isBound).toBe(true);
  });
});
