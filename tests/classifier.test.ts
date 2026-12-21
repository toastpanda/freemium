import { describe, expect, it } from 'vitest';
import { classifyMove } from '@/analysis/classifier';

describe('classifier — all 10 move classifications', () => {
  it('classifies book', () => {
    expect(
      classifyMove({
        ply: 4,
        color: 'w',
        playedUci: 'e2e4',
        bestMoveUci: 'e2e4',
        evalBefore: { type: 'cp', value: 20 },
        evalAfter: { type: 'cp', value: 15 },
        legalMoveCount: 20,
        inBook: true,
        isSacrifice: false,
      }),
    ).toBe('book');
  });

  it('classifies brilliant', () => {
    expect(
      classifyMove({
        ply: 20,
        color: 'w',
        playedUci: 'f3h7',
        bestMoveUci: 'f3h7',
        evalBefore: { type: 'cp', value: 120 }, // ~61% win
        evalAfter: { type: 'cp', value: 150 },  // ~63% win
        secondBestScore: { type: 'cp', value: -20 },
        legalMoveCount: 30,
        inBook: false,
        isSacrifice: true,
      }),
    ).toBe('brilliant');
  });

  it('classifies great', () => {
    expect(
      classifyMove({
        ply: 18,
        color: 'w',
        playedUci: 'd1h5',
        bestMoveUci: 'd1h5',
        evalBefore: { type: 'cp', value: 220 }, // ~69% win
        evalAfter: { type: 'cp', value: 215 },
        secondBestScore: { type: 'cp', value: 0 }, // 50% win -> gap ~19%
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('great');
  });

  it('classifies best', () => {
    expect(
      classifyMove({
        ply: 15,
        color: 'w',
        playedUci: 'g1f3',
        bestMoveUci: 'g1f3',
        evalBefore: { type: 'cp', value: 50 },
        evalAfter: { type: 'cp', value: 48 },
        secondBestScore: { type: 'cp', value: 30 },
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('best');
  });

  it('classifies excellent', () => {
    expect(
      classifyMove({
        ply: 15,
        color: 'w',
        playedUci: 'b1c3',
        bestMoveUci: 'g1f3',
        evalBefore: { type: 'cp', value: 50 },
        evalAfter: { type: 'cp', value: 38 }, // ~1.1% loss
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('excellent');
  });

  it('classifies good', () => {
    expect(
      classifyMove({
        ply: 15,
        color: 'w',
        playedUci: 'a2a3',
        bestMoveUci: 'g1f3',
        evalBefore: { type: 'cp', value: 50 },
        evalAfter: { type: 'cp', value: 10 }, // ~3.7% loss
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('good');
  });

  it('classifies inaccuracy', () => {
    expect(
      classifyMove({
        ply: 15,
        color: 'w',
        playedUci: 'h2h3',
        bestMoveUci: 'g1f3',
        evalBefore: { type: 'cp', value: 60 },
        evalAfter: { type: 'cp', value: -25 }, // ~7.8% loss
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('inaccuracy');
  });

  it('classifies mistake', () => {
    expect(
      classifyMove({
        ply: 15,
        color: 'w',
        playedUci: 'f2f3',
        bestMoveUci: 'g1f3',
        evalBefore: { type: 'cp', value: 60 },
        evalAfter: { type: 'cp', value: -100 }, // ~14.7% loss
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('mistake');
  });

  it('classifies miss', () => {
    expect(
      classifyMove({
        ply: 24,
        color: 'w',
        playedUci: 'e1g1',
        bestMoveUci: 'd1h5',
        evalBefore: { type: 'cp', value: 450 }, // ~84% win
        evalAfter: { type: 'cp', value: 20 },   // ~52% win (still not lost!)
        secondBestScore: { type: 'cp', value: 20 },
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('miss');
  });

  it('classifies blunder', () => {
    expect(
      classifyMove({
        ply: 22,
        color: 'w',
        playedUci: 'g2g4',
        bestMoveUci: 'd2d4',
        evalBefore: { type: 'cp', value: 50 },
        evalAfter: { type: 'cp', value: -350 }, // ~34% loss
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('blunder');
  });

  it('classifies walking into forced mate as blunder from equal/winning positions, not hopeless ones', () => {
    expect(
      classifyMove({
        ply: 30,
        color: 'w',
        playedUci: 'g1h1',
        bestMoveUci: 'f1e1',
        evalBefore: { type: 'cp', value: 0 },
        evalAfter: { type: 'mate', value: -2 },
        legalMoveCount: 20,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('blunder');

    expect(
      classifyMove({
        ply: 30,
        color: 'b',
        playedUci: 'f6d7',
        bestMoveUci: 'e6d7',
        evalBefore: { type: 'cp', value: 850 },
        evalAfter: { type: 'mate', value: 2 },
        legalMoveCount: 20,
        inBook: false,
        isSacrifice: false,
      }),
    ).not.toBe('blunder');
  });

  it('requires exact top engine move for Best (near-equal alternative is Excellent)', () => {
    expect(
      classifyMove({
        ply: 18,
        color: 'w',
        playedUci: 'd2d3',
        bestMoveUci: 'c2c3',
        evalBefore: { type: 'cp', value: 50 },
        evalAfter: { type: 'cp', value: 47 }, // ~0.28% loss — NOT top move
        legalMoveCount: 25,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('excellent');
  });

  it('does not inflate Best count for forced moves or hopeless positions', () => {
    // Only legal move (not mate in 1)
    expect(
      classifyMove({
        ply: 32,
        color: 'w',
        playedUci: 'g1h1',
        bestMoveUci: 'g1h1',
        evalBefore: { type: 'cp', value: -120 },
        evalAfter: { type: 'cp', value: -120 },
        legalMoveCount: 1,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('good');

    // Only legal move delivering mate in 1 still earns Best
    expect(
      classifyMove({
        ply: 35,
        color: 'w',
        playedUci: 'd1d8',
        bestMoveUci: 'd1d8',
        evalBefore: { type: 'mate', value: 1 },
        evalAfter: { type: 'mate', value: 1 },
        legalMoveCount: 1,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('best');

    // Hopeless position (winBefore <= 6%)
    expect(
      classifyMove({
        ply: 40,
        color: 'w',
        playedUci: 'a2a3',
        bestMoveUci: 'a2a3',
        evalBefore: { type: 'cp', value: -900 },
        evalAfter: { type: 'cp', value: -900 },
        legalMoveCount: 18,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('good');

    // Already-crushing garbage time (winBefore >= 96%, tiny gap)
    expect(
      classifyMove({
        ply: 42,
        color: 'w',
        playedUci: 'a2a3',
        bestMoveUci: 'a2a3',
        evalBefore: { type: 'cp', value: 950 },
        evalAfter: { type: 'cp', value: 950 },
        secondBestScore: { type: 'cp', value: 920 },
        legalMoveCount: 18,
        inBook: false,
        isSacrifice: false,
      }),
    ).toBe('excellent');
  });
});
