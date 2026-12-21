import { describe, expect, it } from 'vitest';
import {
  evalToBarPercent,
  evalToPlayerWinPercent,
  evalToWhiteWinPercent,
  formatEval,
} from '@/analysis/win-probability';

describe('win-probability', () => {
  it('returns 50% for equal evaluation', () => {
    expect(evalToWhiteWinPercent({ type: 'cp', value: 0 })).toBeCloseTo(50, 4);
  });

  it('is symmetric for White and Black', () => {
    const plus300 = evalToWhiteWinPercent({ type: 'cp', value: 300 });
    const minus300 = evalToWhiteWinPercent({ type: 'cp', value: -300 });
    expect(plus300 + minus300).toBeCloseTo(100, 4);
    expect(evalToPlayerWinPercent({ type: 'cp', value: -300 }, 'b')).toBeCloseTo(plus300, 4);
  });

  it('handles forced mates cleanly', () => {
    expect(evalToWhiteWinPercent({ type: 'mate', value: 3 })).toBe(100);
    expect(evalToWhiteWinPercent({ type: 'mate', value: -2 })).toBe(0);
    expect(evalToPlayerWinPercent({ type: 'mate', value: -2 }, 'b')).toBe(100);
    expect(evalToBarPercent({ type: 'mate', value: 1 })).toBe(100);
    expect(evalToBarPercent({ type: 'mate', value: -1 })).toBe(0);
  });

  it('clamps non-mate eval bar percentage to [5, 95]', () => {
    expect(evalToBarPercent({ type: 'cp', value: 2500 })).toBe(95);
    expect(evalToBarPercent({ type: 'cp', value: -2500 })).toBe(5);
  });

  it('formats cp and mate scores cleanly', () => {
    expect(formatEval({ type: 'cp', value: 145 })).toBe('+1.4');
    expect(formatEval({ type: 'cp', value: -30 })).toBe('-0.3');
    expect(formatEval({ type: 'cp', value: 2 })).toBe('0.0');
    expect(formatEval({ type: 'mate', value: 3 })).toBe('M3');
    expect(formatEval({ type: 'mate', value: -2 })).toBe('-M2');
  });
});
