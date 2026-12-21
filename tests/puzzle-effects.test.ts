// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BoardCelebration, isStreakMilestone } from '@/ui/components/BoardCelebration';
import { flyPoints } from '@/ui/puzzle-effects';

describe('puzzle rewards', () => {
  it('celebrates only the round streaks', () => {
    const hits = Array.from({ length: 31 }, (_, n) => n).filter(isStreakMilestone);
    expect(hits).toEqual([5, 10, 20, 30]);
  });

  it('says what was earned', () => {
    const level = renderToStaticMarkup(createElement(BoardCelebration, { celebration: { kind: 'level', value: 7 } }));
    expect(level).toContain('Level 7');
    const streak = renderToStaticMarkup(createElement(BoardCelebration, { celebration: { kind: 'streak', value: 10 } }));
    expect(streak).toContain('10 in a row');
  });

  it('leaves the page alone when animations are not available', () => {
    const root = document.createElement('div');
    const stop = flyPoints(root, root, root);
    expect(root.children.length).toBe(0);
    expect(stop).not.toThrow();
  });
});
