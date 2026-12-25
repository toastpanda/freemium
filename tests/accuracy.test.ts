import { describe, expect, it } from 'vitest';
import { computeGameAccuracy, computeMoveAccuracy } from '@/analysis/accuracy';
import type { EvalScore } from '@/shared/types';

const cp = (value: number): EvalScore => ({ type: 'cp', value });
const mate = (value: number): EvalScore => ({ type: 'mate', value });

describe('accuracy', () => {
  it('gives a perfect move, and a perfect game, exactly 100', () => {
    expect(computeMoveAccuracy(cp(30), cp(30), 'w')).toBe(100);
    expect(computeMoveAccuracy(cp(30), cp(28), 'w')).toBe(100);
    expect(computeGameAccuracy(Array(30).fill(100))).toBe(100);
  });

  it('drops as a move gives away more, the same for both sides', () => {
    const lost = [50, 150, 300, 600].map((c) => computeMoveAccuracy(cp(0), cp(-c), 'w'));
    expect([...lost].sort((a, b) => b - a)).toEqual(lost);
    expect(computeMoveAccuracy(cp(0), cp(150), 'b')).toBeCloseTo(lost[1]);
  });

  it('punishes walking into mate and letting one go', () => {
    expect(computeMoveAccuracy(cp(-900), mate(-2), 'w')).toBeLessThan(computeMoveAccuracy(cp(-900), cp(-1500), 'w') / 2);
    expect(computeMoveAccuracy(mate(2), cp(900), 'w')).toBeLessThan(40);
    expect(computeMoveAccuracy(mate(2), mate(4), 'w')).toBe(100);
  });

  it('lets bad moves weigh more than good ones, and stays within 0 to 100', () => {
    expect(computeGameAccuracy([100, 100, 100, 0])).toBeLessThan(75);
    expect(computeGameAccuracy([0, 0, 0])).toBe(0);
    expect(computeGameAccuracy([])).toBe(0);
  });
});
