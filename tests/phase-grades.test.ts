import { describe, expect, it } from 'vitest';
import { segmentGamePhases } from '@/analysis/phases';
import type { MoveReview } from '@/shared/types';

const mv = (ply: number, phase: MoveReview['phase'], classification: MoveReview['classification'], accuracy: number) =>
  ({ ply, color: ply % 2 === 1 ? 'w' : 'b', phase, classification, accuracy, winPercentBefore: 50 }) as MoveReview;

describe('phase grades', () => {
  it('never grades a phase Brilliant, and shows Book for an all-book phase', () => {
    const moves = [
      mv(1, 'opening', 'book', 100),
      mv(2, 'opening', 'book', 100),
      mv(3, 'endgame', 'best', 100),
      mv(4, 'endgame', 'best', 100),
      mv(5, 'endgame', 'best', 100),
      mv(6, 'endgame', 'mistake', 40),
    ];
    const [opening, endgame] = segmentGamePhases(moves);
    expect(opening.whiteGrade).toBe('book');
    expect(opening.blackGrade).toBe('book');
    expect(endgame.whiteGrade).toBe('great');
    expect(endgame.blackGrade).not.toBe('brilliant');
  });

  it('caps a phase by its worst move, however accurate the rest was', () => {
    const moves = [
      ...Array.from({ length: 20 }, (_, i) => mv(i + 1, 'middlegame', 'best', 100)),
      mv(21, 'middlegame', 'blunder', 0),
      mv(23, 'middlegame', 'inaccuracy', 80),
    ];
    const [middle] = segmentGamePhases(moves);
    expect(middle.whiteGrade).toBe('mistake');
    expect(middle.blackGrade).toBe('great');
  });
});
