import { describe, expect, it } from 'vitest';
import { computeGameAccuracy, computeMoveAccuracy } from '@/analysis/accuracy';

describe('accuracy', () => {
  it('scores zero win-percent loss near 100%', () => {
    expect(computeMoveAccuracy(0)).toBeGreaterThanOrEqual(99.5);
    expect(computeMoveAccuracy(0)).toBeLessThanOrEqual(100);
  });

  it('drops monotonically as win-percent loss increases', () => {
    const a0 = computeMoveAccuracy(0);
    const a5 = computeMoveAccuracy(5);
    const a15 = computeMoveAccuracy(15);
    const a35 = computeMoveAccuracy(35);
    expect(a0).toBeGreaterThan(a5);
    expect(a5).toBeGreaterThan(a15);
    expect(a15).toBeGreaterThan(a35);
    expect(a35).toBeGreaterThanOrEqual(0);
  });

  it('aggregates game accuracy cleanly within [0, 100] and down-weights garbage-time moves', () => {
    const high = computeGameAccuracy([98, 97, 99, 95, 96], [52, 55, 58, 60, 62]);
    const low = computeGameAccuracy([95, 30, 20, 80, 15], [50, 50, 20, 15, 5]);
    expect(high).toBeGreaterThan(94);
    expect(low).toBeLessThan(65);
    expect(low).toBeGreaterThan(0);

    // Padded with 100% moves at 1% win chance (already lost) should NOT surge accuracy massively
    const noPad = computeGameAccuracy([40, 50, 45, 55], [50, 45, 30, 15]);
    const padded = computeGameAccuracy(
      [40, 50, 45, 55, 100, 100, 100, 100],
      [50, 45, 30, 15, 2, 1, 1, 1],
    );
    const fullWeight = computeGameAccuracy(
      [40, 50, 45, 55, 100, 100, 100, 100],
      [50, 45, 30, 15, 50, 50, 50, 50],
    );
    expect(padded).toBeLessThan(fullWeight);
    expect(padded).toBeGreaterThan(noPad);
  });
});
