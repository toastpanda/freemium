import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { GameReviewReport, MoveClassification, MoveReview, PieceColor } from '@/shared/types';
import { SKILLS } from '@/skills/catalog';
import { availableAwards, gameEndTime, skillsShownBy } from '@/skills/detect';
import { claim, EMPTY_PROGRESS, isUnlocked, menuOrder } from '@/skills/progress';

function play(fen: string | undefined, sans: string[], classification: MoveClassification = 'best'): MoveReview[] {
  const chess = new Chess(fen);
  return sans.map((san, i) => {
    const fenBefore = chess.fen();
    const m = chess.move(san);
    return {
      ply: i + 1, color: m.color, san: m.san, uci: m.lan, from: m.from, to: m.to, fenBefore, fenAfter: chess.fen(),
      classification, motifs: [], phase: 'opening', winPercentBefore: 50, winPercentAfter: 50, winPercentLoss: 0,
    } as unknown as MoveReview;
  });
}
const report = (moves: MoveReview[], userColor: PieceColor | undefined = 'w', pgn = '', result = '*') =>
  ({ gameKey: 'g', moves, game: { userColor, pgn, result } }) as unknown as GameReviewReport;

describe('skills', () => {
  it('has a legal example for every Skill that really shows it', () => {
    const wrong: string[] = [];
    for (const skill of SKILLS) {
      const chess = new Chess(skill.example.fen);
      const from = skill.example.move;
      const m = chess.move({ from: from.slice(0, 2), to: from.slice(2, 4), promotion: from[4] });
      const [move] = play(skill.example.fen, [m.san], skill.id.endsWith('sacrifice') ? 'brilliant' : 'best');
      if (skill.category === 'endgames') move.phase = 'endgame';
      // Recaptures need the capture that came before.
      const moves = skill.id === 'recaptures' ? [{ ...move, san: `x${m.to}` }, move] : [move];
      const shown = skillsShownBy(report(moves, m.color, '', m.color === 'w' ? '1-0' : '0-1'), moves.length - 1);
      if (!shown.includes(skill.id)) wrong.push(`${skill.id}: ${shown.join(', ') || 'nothing'}`);
    }
    expect(wrong).toEqual([]);
  });

  it('gives points only to you, for good moves, on unlocked Skills', () => {
    const moves = play(undefined, ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5']);
    expect(availableAwards(report(moves), EMPTY_PROGRESS, { anyAge: true })).toEqual([
      { ply: 3, skill: 'captures' },
      { ply: 5, skill: 'develops-pieces' },
    ]);
    expect(availableAwards(report(moves, undefined), { ...EMPTY_PROGRESS }, { anyAge: true })).not.toContainEqual({ ply: 4, skill: 'captures' });
    const bad = moves.map((m) => ({ ...m, classification: 'mistake' as const }));
    expect(availableAwards(report(bad), EMPTY_PROGRESS, { anyAge: true })).toEqual([]);
  });

  it('only counts games from the last 48 hours', () => {
    const pgn = '[UTCDate "2026.12.20"]\n[UTCTime "10:00:00"]\n';
    const moves = play(undefined, ['e4', 'd5', 'exd5']);
    const end = gameEndTime({ pgn, date: undefined })!;
    expect(end).toBe(Date.UTC(2026, 11, 20, 10));
    expect(availableAwards(report(moves, 'w', pgn), EMPTY_PROGRESS, { now: end + 47 * 3600e3 })).toHaveLength(1);
    expect(availableAwards(report(moves, 'w', pgn), EMPTY_PROGRESS, { now: end + 49 * 3600e3 })).toEqual([]);
    expect(availableAwards(report(moves), EMPTY_PROGRESS)).toEqual([]);
  });

  it('counts a move once, and mastering a Skill opens the next', () => {
    let progress = EMPTY_PROGRESS;
    expect(isUnlocked('checks', progress)).toBe(false);
    for (let ply = 1; ply <= 9; ply++) progress = claim(progress, 'g', { ply, skill: 'captures' })!.progress;
    expect(claim(progress, 'g', { ply: 9, skill: 'captures' })).toBeNull();
    const last = claim(progress, 'g', { ply: 10, skill: 'captures' })!;
    expect(last).toMatchObject({ points: 10, mastered: true });
    expect(last.unlocked.map((s) => s.id)).toEqual(['checks']);
    expect(menuOrder('fundamentals', last.progress).slice(0, 2).map((s) => s.id)).toEqual(['checks', 'captures']);
  });
});
