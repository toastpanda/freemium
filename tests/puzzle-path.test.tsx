// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { levelsToPromotion, rankFor } from '@/puzzles/levels';
import { BoardCelebration } from '@/ui/components/BoardCelebration';
import { PuzzlePath } from '@/ui/components/PuzzlePath';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let close = () => {};
afterEach(() => close());
function show(node: React.ReactNode): HTMLElement {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  act(() => root.render(node));
  close = () => {
    act(() => root.unmount());
    el.remove();
  };
  return el;
}

describe('the puzzle road', () => {
  it('promotes your piece every ten levels, up to the king', () => {
    expect([1, 9, 10, 20, 30, 40, 50, 99].map(rankFor).join('')).toBe('ppnbrqkk');
    expect([1, 9, 10, 49, 50].map(levelsToPromotion)).toEqual([9, 1, 10, 1, 0]);
  });

  it('draws at any level without broken numbers, and starts puzzles from your stone', () => {
    for (const level of [1, 2, 9, 10, 37, 120]) {
      const onPlay = vi.fn();
      const el = show(<PuzzlePath level={level} progress={0.5} onPlay={onPlay} />);
      expect(el.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
      act(() => el.querySelector('.or-pz-play')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      expect(onPlay).toHaveBeenCalledOnce();
      expect(el.querySelector('.or-pz-hop')).toBeNull();
      close();
    }
    close = () => {};
  });

  it('hops up from the level last shown', () => {
    expect(show(<PuzzlePath level={10} from={9} />).querySelectorAll('.or-pz-hop, .or-pz-road-in')).toHaveLength(2);
  });

  it('celebrates a promotion by name, and other levels by number', () => {
    expect(show(<BoardCelebration celebration={{ kind: 'level', value: 10 }} />).textContent).toContain('You’re a knight!');
    close();
    expect(show(<BoardCelebration celebration={{ kind: 'level', value: 11 }} />).textContent).toContain('Level 11');
  });
});
