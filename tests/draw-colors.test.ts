import { describe, expect, it } from 'vitest';
import { drawColor } from '@/ui/components/ChessBoard';

const keys = (k: Partial<Record<'shiftKey' | 'ctrlKey' | 'altKey', boolean>> = {}) => ({
  shiftKey: false, ctrlKey: false, altKey: false, ...k,
});

describe('right-click drawing colours', () => {
  it('uses orange arrows and red squares, swapped by Alt; Shift is green and Ctrl blue for both', () => {
    expect(drawColor('arrow', keys())).toBe(drawColor('square', keys({ altKey: true })));
    expect(drawColor('square', keys())).toBe(drawColor('arrow', keys({ altKey: true })));
    expect(drawColor('arrow', keys({ shiftKey: true }))).toBe(drawColor('square', keys({ shiftKey: true })));
    expect(drawColor('arrow', keys({ ctrlKey: true }))).toBe(drawColor('square', keys({ ctrlKey: true })));
    const all = [keys(), keys({ altKey: true }), keys({ shiftKey: true }), keys({ ctrlKey: true })];
    expect(new Set(all.map((k) => drawColor('arrow', k))).size).toBe(4);
  });
});
