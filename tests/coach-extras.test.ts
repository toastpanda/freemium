import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { coachMarks } from '@/analysis/coach-arrows';
import { buildReportCard } from '@/analysis/report-card';
import { buildTakeaways } from '@/analysis/takeaways';
import { isTrickyIdea } from '@/analysis/tricky';
import type { MoveReview } from '@/shared/types';
import { migrate } from '@/storage/settings';
import { clockText, parseTimeControl, timeSpent } from '@/ui/components/MoveReviewView';

function mv(fen: string, san: string, extra: Partial<MoveReview> = {}): MoveReview {
  const chess = new Chess(fen);
  const m = chess.move(san);
  return {
    ply: 21, moveNumber: 11, color: m.color, san: m.san, uci: m.lan, from: m.from, to: m.to, fenBefore: fen, fenAfter: chess.fen(),
    classification: 'best', bestMoveUci: m.lan, motifs: [], phase: 'middlegame', winPercentBefore: 50, winPercentAfter: 50,
    winPercentLoss: 0, accuracy: 100, ...extra,
  } as unknown as MoveReview;
}
const START = new Chess().fen();

describe('coach arrows', () => {
  it('points a centre pawn at the squares it watches', () => {
    expect(coachMarks(mv(START, 'e4')).arrows).toEqual([{ from: 'e4', to: 'd5', tone: 'idea' }]);
  });

  it('shows the reply in red and the better move in green on a blunder, and nothing in the opening book', () => {
    const marks = coachMarks(mv(START, 'f3', { classification: 'blunder', bestMoveUci: 'e2e4', replyUci: ['e7e5'] }));
    expect(marks.arrows).toEqual([
      { from: 'e7', to: 'e5', tone: 'danger' },
      { from: 'e2', to: 'e4', tone: 'good' },
    ]);
    expect(coachMarks(mv(START, 'e4', { classification: 'book' })).arrows).toEqual([]);
  });
});

it('leaves the move’s own square in its rating’s colour', () => {
  const sac = mv('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1', 'Qb8+', { classification: 'brilliant' });
  expect(coachMarks(sac).squares.map((s) => s.square)).not.toContain('b8');
});

describe('Tricky', () => {
  // Nc7+ forks king and rook.
  const fork = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1';
  const ask = (bestMoveUci: string, isRecapture = false) => {
    const before = new Chess(fork);
    const after = new Chess(fork);
    const move = after.move('Nc7+');
    return isTrickyIdea({ before, after, move, bestMoveUci, isRecapture });
  };
  it('needs a threat the best move doesn’t also make', () => {
    expect(ask('e1e2')).toBe(true);
    expect(ask('b5c7')).toBe(false);
    expect(ask('e1e2', true)).toBe(false);
  });
});

describe('takeaways and report card', () => {
  const slip = mv(START, 'f3', { classification: 'mistake', winPercentLoss: 14, bestMoveUci: 'e2e4', phase: 'opening', accuracy: 20 });
  it('gives one lesson per area, for your own real mistakes only', () => {
    const small = { ...slip, ply: 23, classification: 'inaccuracy' as const, phase: 'middlegame' as const };
    expect(buildTakeaways([slip, small], 'w').map((t) => [t.area, t.ply])).toEqual([['opening', 21]]);
    expect(buildTakeaways([slip], 'b')).toEqual([]);
    expect(buildTakeaways([slip])).toEqual([]);
  });
  it('praises a clean game, and leaves out areas nobody reached', () => {
    const great = mv(START, 'e4', { classification: 'great', ply: 30, moveNumber: 15 });
    expect(buildTakeaways([great], 'w')[0].title).toBe('Keep playing like this');
    expect(buildReportCard([great]).map((r) => [r.area, r.whiteGrade, r.blackGrade])).toEqual([['tactics', 'great', null]]);
  });
});

describe('settings from earlier versions', () => {
  it('opens with David unless you pick another coach, and keeps hidden arrows hidden', () => {
    const old = migrate({ settingsRev: 4, coach: 'knight', showBestMoveArrow: false } as never);
    expect(old).toMatchObject({ coach: 'david', reviewArrows: 'off', skills: true });
    expect('showBestMoveArrow' in old).toBe(false);
    expect(migrate({ settingsRev: 5, coach: 'knight' }).coach).toBe('knight');
    expect(migrate({ settingsRev: 4, coach: 'levy' })).toMatchObject({ coach: 'levy', reviewArrows: 'coach' });
  });
});

describe('clocks', () => {
  it('reads the time control and works out the time spent, with increment', () => {
    expect(parseTimeControl('180+2')).toEqual({ base: 180, increment: 2 });
    expect(parseTimeControl('1/86400')).toBeNull();
    expect([clockText(600), clockText(5405), clockText(30)]).toEqual(['10:00', '1:30:05', '0:30']);
    const spent = timeSpent([{ ply: 1, color: 'w', clock: '0:02:58.5' }, { ply: 2, color: 'b', clock: '0:03:01' }] as MoveReview[], '180+2');
    expect(spent.get(1)).toBeCloseTo(3.5);
    expect(spent.get(2)).toBeCloseTo(1);
  });
});
