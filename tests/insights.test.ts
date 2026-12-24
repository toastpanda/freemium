import { describe, expect, it } from 'vitest';
import { buildGameReview, extractFensFromPgn } from '@/analysis/review-builder';
import { summarizeCheck } from '@/insights/check-game';
import {
  explore,
  indexPositions,
  monthsBack,
  openingFamily,
  sansOf,
  toExtracted,
  toPlayedGame,
  type PublicGame,
} from '@/insights/games';
import {
  accuracyTrend,
  countResults,
  dayPart,
  endingShares,
  groupResults,
  opponentGroup,
  tacticShares,
  weekday,
  type CheckedGame,
} from '@/insights/stats';
import type { PositionEval } from '@/shared/types';

let n = 0;
function raw(over: Partial<PublicGame> & { me?: 'white' | 'black'; mine?: string; theirs?: string; moves?: string; opp?: number }): PublicGame {
  const { me = 'white', mine = 'win', theirs = 'resigned', moves = '1. e4 {[%clk 0:04:59]} 1... e5 {[%clk 0:04:58.1]} 2. Nf3 {[%clk 0:04:50]} 1-0', opp = 1500, ...rest } = over;
  const mineP = { username: 'Tester', rating: 1500, result: mine };
  const theirsP = { username: 'Other', rating: opp, result: theirs };
  return {
    url: `https://www.chess.com/game/live/${++n}`,
    pgn: `[Event "Live Chess"]\n[Site "Chess.com"]\n\n${moves}\n`,
    rules: 'chess',
    time_class: 'rapid',
    time_control: '600',
    end_time: 1796141297,
    eco: 'https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.Ng5',
    white: me === 'white' ? mineP : theirsP,
    black: me === 'white' ? theirsP : mineP,
    ...rest,
  };
}
const game = (over: Parameters<typeof raw>[0] = {}) => toPlayedGame(raw(over), 'tester')!;

describe('reading public games', () => {
  it('reads moves, side, result and how it ended', () => {
    const g = game({ me: 'black', mine: 'timeout', theirs: 'win' });
    expect(g).toMatchObject({ color: 'b', outcome: 'lost', ending: 'Time', opening: 'Italian Game', sans: ['e4', 'e5', 'Nf3'] });
    expect(toExtracted(g).result).toBe('1-0');
    expect(game({ mine: 'repetition', theirs: 'repetition' })).toMatchObject({ outcome: 'drawn', ending: 'Draw' });
  });

  it('skips variants, odd starts, other people’s games and games without moves', () => {
    expect(toPlayedGame(raw({ rules: 'chess960' }), 'tester')).toBeNull();
    expect(toPlayedGame(raw({ initial_setup: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1' }), 'tester')).toBeNull();
    expect(toPlayedGame(raw({}), 'someone-else')).toBeNull();
    expect(toPlayedGame(raw({ moves: '1. e4 {[%clk 0:05:00]} 1-0' }), 'tester')).toBeNull();
  });

  it('keeps every move of a longer game', () => {
    expect(sansOf('[A "1. x"]\n\n1. e4 c5 2. Nf3 {a note} 2... d6 10. O-O-O+ b8=Q# 0-1')).toEqual(['e4', 'c5', 'Nf3', 'd6', 'O-O-O+', 'b8=Q#']);
  });

  it('names opening families', () => {
    const url = (s: string) => `https://www.chess.com/openings/${s}`;
    expect(openingFamily(url('Modern-Defense-Averbakh-Variation-4...Nd7-5.Be2-e5'))).toBe('Modern Defense');
    expect(openingFamily(url('Caro-Kann-Defense-Advance-Variation-3...Bf5'))).toBe('Caro-Kann Defense');
    expect(openingFamily(url('Queens-Gambit-Declined-3.Nc3'))).toBe("Queen's Gambit Declined");
    expect(openingFamily(url('Kings-Indian-Defense'))).toBe("King's Indian Defense");
    expect(openingFamily(url('Nimzo-Indian-Defense-4.e3'))).toBe('Nimzo-Indian Defense');
    expect(openingFamily(undefined)).toBe('Other');
  });

  it('asks for the right months, across a year end', () => {
    expect(monthsBack(30, new Date('2027-01-10T12:00:00Z'))).toEqual(['2027/01', '2026/12']);
    expect(monthsBack(365, new Date('2026-12-24T12:00:00Z'))).toHaveLength(13);
  });
});

describe('openings from your games', () => {
  const italian = game({ moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 1-0' });
  const lost = game({ moves: '1. e4 c5 2. Nf3 d6 0-1', mine: 'resigned', theirs: 'win' });
  const otherOrder = game({ moves: '1. Nf3 Nc6 2. e4 e5 3. Bb5 a6 1-0' });

  it('counts each next move with its results, most played first', () => {
    expect(explore([italian, lost, otherOrder], [])).toEqual([
      { san: 'e4', wdl: [1, 0, 1] },
      { san: 'Nf3', wdl: [1, 0, 0] },
    ]);
    expect(explore([italian, lost], ['d4'])).toEqual([]);
  });

  it('finds the same position reached another way', async () => {
    const line = ['e4', 'e5', 'Nf3', 'Nc6'];
    expect(explore([italian, otherOrder], line)).toHaveLength(1);
    await indexPositions([italian, otherOrder]);
    expect(explore([italian, otherOrder], line).map((m) => m.san)).toEqual(['Bc4', 'Bb5']);
  });
});

describe('statistics', () => {
  const games = [
    game({ opp: 1650 }),
    game({ opp: 1520, mine: 'checkmated', theirs: 'win' }),
    game({ opp: 1300, mine: 'agreed', theirs: 'agreed' }),
    game({ opp: 1550 }),
  ];

  it('counts results, groups and endings', () => {
    expect(countResults(games)).toEqual([2, 1, 1]);
    expect(groupResults(games, opponentGroup, ['100+ above you', 'Around your rating', '100+ below you'])).toEqual([
      { name: '100+ above you', wdl: [1, 0, 0] },
      { name: 'Around your rating', wdl: [1, 0, 1] },
      { name: '100+ below you', wdl: [0, 1, 0] },
    ]);
    expect(endingShares(games)[0]).toEqual({ name: 'Resignation', count: 2, percent: 50 });
  });

  it('places games in the player’s own day', () => {
    const at = (h: number) => new Date(2026, 11, 24, h).getTime();
    expect([4, 9, 14, 20, 23].map((h) => dayPart(at(h)))).toEqual(['Night', 'Morning', 'Afternoon', 'Evening', 'Night']);
    expect(weekday(at(12))).toBe('Thursday');
  });

  it('averages accuracy in steps, oldest first', () => {
    const list = Array.from({ length: 30 }, (_, i) => game({ end_time: 1796000000 + i * 1000 }));
    const checked = new Map<string, CheckedGame>(
      list.map((g, i) => [g.id, { id: g.id, accuracy: i, phases: { opening: null, middlegame: null, endgame: null }, tactics: {} }]),
    );
    const trend = accuracyTrend([...list].reverse(), checked, 10);
    expect(trend).toHaveLength(10);
    expect(trend[0]).toMatchObject({ games: 3, accuracy: 1 });
    expect(trend.reduce((sum, p) => sum + p.games, 0)).toBe(30);
    expect(accuracyTrend(list, new Map())).toEqual([]);
  });
});

describe('checking a game', () => {
  it('counts a mate that was there and played', () => {
    const g = game({ moves: '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0' });
    const { fens, moves } = extractFensFromPgn(g.pgn);
    const evals: PositionEval[] = fens.map((fen, i) => ({
      fen,
      depth: 12,
      source: 'stockfish',
      lines: [
        {
          multipv: 1,
          depth: 12,
          score: i >= 6 ? { type: 'mate', value: 1 } : { type: 'cp', value: 30 },
          pvUci: [i === 6 ? 'h5f7' : moves[i] ? `${moves[i].from}${moves[i].to}` : 'a2a3'],
          pvSan: [],
        },
      ],
    }));
    const mine = summarizeCheck(g.id, buildGameReview(toExtracted(g), evals, 12), 'w');
    expect(mine.tactics['Mate in one']).toEqual([1, 1]);
    expect(mine.accuracy).toBeGreaterThan(90);
    expect(tacticShares([mine])).toEqual([{ name: 'Mate in one', taken: 1, chances: 1, percent: 100 }]);
  });
});
