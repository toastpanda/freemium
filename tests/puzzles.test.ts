import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { levelCost, levelFor, pointsFor } from '@/puzzles/levels';
import { mainTheme, hintText, promptText, solvedText } from '@/puzzles/puzzle-coach';
import { NEW_PROGRESS, recordOutcome, recordRush } from '@/puzzles/progress';
import { bandOf, packPuzzle, unpackPuzzle, unpackShard, type Puzzle } from '@/puzzles/puzzle';
import { ratingChange } from '@/puzzles/rating';
import { rushRating } from '@/puzzles/rush';
import { judgeMove, solutionLine, solverColor } from '@/puzzles/solver';
import { PuzzleSource } from '@/puzzles/source';
import { PUZZLE_THEMES, themeCode, themeFromCode } from '@/puzzles/themes';

// Black grabs a pawn, and White has two different mates on the back rank.
const TWO_MATES: Puzzle = {
  id: 'two',
  fen: 'r5k1/5ppp/8/8/8/p7/5PPP/RR4K1 b - - 0 1',
  moves: ['a3a2', 'b1b8', 'a8b8', 'a1b1'],
  rating: 900,
  themes: ['mate', 'backRankMate', 'endgame'],
};
const MATE_IN_1: Puzzle = {
  id: 'one',
  fen: '6k1/5ppp/8/8/8/p7/5PPP/RQ4K1 b - - 0 1',
  moves: ['a3a2', 'b1b8'],
  rating: 500,
  themes: ['mate', 'mateIn1'],
};

describe('puzzle format', () => {
  it('survives packing, and every theme has its own code', () => {
    expect(unpackPuzzle(packPuzzle(TWO_MATES))).toEqual(TWO_MATES);
    const codes = PUZZLE_THEMES.map((t) => themeCode(t.id)!);
    expect(new Set(codes).size).toBe(PUZZLE_THEMES.length);
    expect(codes).not.toContain(',');
    expect(codes.map(themeFromCode)).toEqual(PUZZLE_THEMES.map((t) => t.id));
  });
  it('keeps every rating in an existing band', () => {
    expect([bandOf(100), bandOf(1499), bandOf(1500), bandOf(3300)]).toEqual([400, 1400, 1500, 2900]);
  });
});

describe('solving', () => {
  it('accepts the solution, rejects others and ignores illegal moves', () => {
    const line = solutionLine(TWO_MATES)!;
    expect(solverColor(TWO_MATES)).toBe('w');
    expect(judgeMove(TWO_MATES, line, 1, 'b1b8')).toMatchObject({ kind: 'right', solved: false });
    expect(judgeMove(TWO_MATES, line, 1, 'a1a2').kind).toBe('wrong');
    expect(judgeMove(TWO_MATES, line, 1, 'a1h8').kind).toBe('illegal');
  });
  it('accepts a different checkmate', () => {
    const line = solutionLine(MATE_IN_1)!;
    expect(judgeMove(MATE_IN_1, line, 1, 'b1b8')).toMatchObject({ kind: 'right', solved: true });
    const other: Puzzle = { ...MATE_IN_1, moves: ['a3a2', 'a1a2'] };
    expect(judgeMove(other, solutionLine(other)!, 1, 'b1b8')).toMatchObject({ kind: 'right', solved: true });
  });
  it('refuses broken data', () => {
    expect(solutionLine({ ...MATE_IN_1, moves: ['a3a2', 'h1h8'] })).toBeNull();
  });
});

describe('rating', () => {
  const base = { user: 1000, puzzle: 1000, solved: true, seconds: 5, yourMoves: 2, played: 50 };
  it('rewards harder puzzles and speed, and always moves the right way', () => {
    expect(ratingChange({ ...base, puzzle: 1300 })).toBeGreaterThan(ratingChange(base));
    expect(ratingChange(base)).toBeGreaterThan(ratingChange({ ...base, seconds: 600 }));
    expect(ratingChange({ ...base, puzzle: 400, seconds: 600 })).toBeGreaterThan(0);
    expect(ratingChange({ ...base, solved: false })).toBeLessThan(0);
    expect(ratingChange({ ...base, user: 100, solved: false })).toBe(0);
  });
});

describe('progress', () => {
  const puzzle = { id: 'x', rating: 900, themes: ['fork'] };
  it('tracks rating, streak, theme score and missed puzzles', () => {
    let p = recordOutcome(NEW_PROGRESS, { puzzle, solved: true, change: 12 });
    expect(p).toMatchObject({ rating: 812, streak: 1, solved: 1, played: 1, themes: { fork: [1, 1] } });
    p = recordOutcome(p, { puzzle, solved: false, change: -8 });
    expect(p).toMatchObject({ rating: 804, peak: 812, streak: 0, bestStreak: 1, themes: { fork: [1, 2] } });
    expect(p.failed).toEqual([{ id: 'x', rating: 900 }]);
    expect(p.seen).toEqual(['x']);
    p = recordOutcome(p, { puzzle, solved: true, change: null });
    expect(p.failed).toEqual([]);
    expect(p.rating).toBe(804);
  });
  it('a hint neither breaks the streak nor counts', () => {
    const p = recordOutcome({ ...NEW_PROGRESS, streak: 4 }, { puzzle, solved: false, change: 0, assisted: true });
    expect(p).toMatchObject({ streak: 4, rating: 800, failed: [], themes: {} });
  });
  it('keeps the top rush score and restarts the daily best', () => {
    let p = recordRush(NEW_PROGRESS, '5min', 14, '2026-12-20');
    p = recordRush(p, '5min', 9, '2026-12-21');
    expect(p.rush['5min']).toEqual({ top: 14, today: 9, day: '2026-12-21' });
  });
});

describe('choosing puzzles', () => {
  const at = (id: string, rating: number, themes = ['fork']): Puzzle => ({ ...TWO_MATES, id, rating, themes });
  const all = [at('a', 990), at('b', 1010), at('c', 1450, ['pin']), at('d', 2600, ['skewer'])];
  const make = () => {
    const asked: number[] = [];
    const src = new PuzzleSource(async (band) => {
      asked.push(band);
      return all.filter((p) => bandOf(p.rating) === band).map(packPuzzle).join('\n');
    }, () => 0);
    return { src, asked };
  };
  it('prefers new puzzles, then repeats when all are seen', async () => {
    const { src } = make();
    expect((await src.pick({ rating: 1000, range: [900, 1100], seen: new Set(['a']) }))?.id).toBe('b');
    expect(await src.pick({ rating: 1000, range: [900, 1100], seen: new Set(['a', 'b']) })).not.toBeNull();
  });
  it('looks further away for a rare theme but stays in the range', async () => {
    const { src } = make();
    expect((await src.pick({ rating: 1000, themes: ['skewer'] }))?.id).toBe('d');
    expect(await src.pick({ rating: 1000, themes: ['skewer'], range: [800, 1500] })).toBeNull();
  });
  it('reads only nearby bands, and tries again after a failure', async () => {
    const { src, asked } = make();
    await src.pick({ rating: 1000 });
    expect(asked.sort()).toEqual([1000, 1100, 900].sort());
    let broken = true;
    const flaky = new PuzzleSource(async () => {
      if (broken) throw new Error('offline');
      return packPuzzle(all[0]);
    });
    await expect(flaky.pick({ rating: 1000 })).rejects.toThrow();
    broken = false;
    expect(await flaky.pick({ rating: 1000 })).not.toBeNull();
  });
  it('rush gets harder', () => {
    expect(rushRating(0)).toBeLessThan(rushRating(10));
    expect(rushRating(500)).toBe(2900);
  });
});

describe('levels', () => {
  it('go up exactly when the cost is met, and every puzzle earns something', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, into: 0 });
    expect(levelFor(levelCost(1) - 1).level).toBe(1);
    expect(levelFor(levelCost(1))).toMatchObject({ level: 2, into: 0 });
    expect(pointsFor({ solved: false, streak: 0 })).toBeGreaterThan(0);
    expect(pointsFor({ solved: true, streak: 9 })).toBeGreaterThan(pointsFor({ solved: true, streak: 1 }));
  });
});

describe('coach', () => {
  it('names the most telling idea without giving it away first', () => {
    expect(mainTheme(TWO_MATES)).toBe('backRankMate');
    expect(mainTheme({ ...TWO_MATES, themes: ['bishopEndgame', 'deflection', 'endgame'] })).toBe('deflection');
    expect(mainTheme({ ...TWO_MATES, themes: ['endgame', 'rookEndgame'] })).toBe('rookEndgame');
    expect(hintText(TWO_MATES)).toMatch(/back rank/);
    expect(promptText(TWO_MATES)).not.toMatch(/back rank/);
    expect(solvedText(TWO_MATES)).toMatch(/back rank mate/);
  });
});

const packed = import.meta.glob<string>('../public/puzzles/*.txt', { query: '?raw', import: 'default' });
describe('the packed puzzles', () => {
  it('every band is there, ids are unique, and a wide sample plays through legally', async () => {
    const files = Object.entries(packed);
    expect(files.length).toBe(26);
    const ids = new Set<string>();
    let total = 0;
    for (const [path, load] of files) {
      const list = unpackShard(await load());
      const band = Number(path.match(/(\d+)\.txt$/)![1]);
      expect(list.length).toBeGreaterThan(200);
      total += list.length;
      list.forEach((p, i) => {
        ids.add(p.id);
        if (bandOf(p.rating) !== band || p.moves.length % 2 !== 0) throw new Error(`bad puzzle ${p.id}`);
        if (i % 40 !== 0) return;
        const line = solutionLine(p);
        if (!line) throw new Error(`illegal puzzle ${p.id}`);
        if (p.themes.includes('mate') && !new Chess(line[line.length - 1].fen).isCheckmate()) {
          throw new Error(`${p.id} should end in mate`);
        }
      });
    }
    expect(ids.size).toBe(total);
  }, 60000);
});
