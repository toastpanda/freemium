import { Chess, type Square } from 'chess.js';
import type { MoveReview } from '@/shared/types';
import { describeMove, type Idea, type IdeaKind } from './ideas';

/*
 * The coach's arrows, in Chess.com's colours: orange is what the move does, red is what it lets the
 * opponent do, blue is what the opponent is up to, and green is the stronger move.
 */
export type CoachArrowTone = 'good' | 'danger' | 'idea' | 'plan';

export interface CoachArrow {
  from: string;
  to: string;
  tone: CoachArrowTone;
}

export interface CoachMarks {
  arrows: CoachArrow[];
  squares: Array<{ square: string; tone: CoachArrowTone }>;
}

const NONE: CoachMarks = { arrows: [], squares: [] };
const ERRORS = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
/** Ideas aimed at particular squares: the first square listed is where they come from. */
const AIMED = new Set<IdeaKind>([
  'fork', 'pin', 'skewer', 'discovered_attack', 'discovered_check', 'trapped_piece', 'mate_threat', 'threat',
]);
/** Ideas about one square on the board. */
const PLACED = new Set<IdeaKind>(['outpost', 'sacrifice', 'defends', 'removes_defender']);

function ideasOf(fen: string, uci: string | undefined, previous?: { to: string; captured?: boolean }): Idea[] {
  if (!uci) return [];
  try {
    return describeMove(fen, uci, previous);
  } catch {
    return [];
  }
}

function drawIdea(idea: Idea, tone: CoachArrowTone, fen: string): CoachMarks {
  if (AIMED.has(idea.kind) && idea.squares.length >= 2) {
    const [from, ...targets] = idea.squares;
    // A pin or skewer runs along one line, so a single arrow to its end shows it.
    const ends = idea.kind === 'pin' || idea.kind === 'skewer' ? targets.slice(-1) : targets;
    const hit = ends.filter((to) => to !== from);
    return { arrows: hit.map((to) => ({ from, to, tone })), squares: hit.map((square) => ({ square, tone: 'danger' })) };
  }
  if (PLACED.has(idea.kind) && idea.squares.length > 0) {
    const square = idea.squares[idea.squares.length - 1];
    if (idea.kind === 'defends' && idea.squares.length >= 2) {
      const mover = new Chess(fen).get(square as Square)?.color;
      const guards = mover && new Chess(fen).attackers(square as Square, mover).includes(idea.squares[0] as Square);
      if (guards) return { arrows: [{ from: idea.squares[0], to: square, tone }], squares: [] };
    }
    return { arrows: [], squares: [{ square, tone }] };
  }
  return NONE;
}

/** What the coach points at on the board after a game move. */
export function coachMarks(move: MoveReview, previous?: MoveReview): CoachMarks {
  if (move.gameOver) return NONE;
  if (ERRORS.has(move.classification)) {
    const better: CoachArrow[] =
      move.bestMoveUci.length >= 4 && move.bestMoveUci !== move.uci
        ? [{ from: move.bestMoveUci.slice(0, 2), to: move.bestMoveUci.slice(2, 4), tone: 'good' }]
        : [];
    const reply = move.replyUci?.[0];
    if (!reply || move.classification === 'miss' || move.classification === 'inaccuracy') return { arrows: better, squares: [] };
    const marks: CoachMarks = {
      arrows: [{ from: reply.slice(0, 2), to: reply.slice(2, 4), tone: 'danger' }],
      squares: [{ square: reply.slice(0, 2), tone: 'danger' }],
    };
    const top = ideasOf(move.fenAfter, reply, { to: move.to, captured: move.san.includes('x') })[0];
    // Its point, when it's a real one: the squares the reply goes after.
    if (top && top.weight >= 70 && top.squares.length >= 2) {
      const after = new Chess(move.fenAfter);
      after.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
      const hit = drawIdea(top, 'danger', after.fen());
      marks.arrows.push(...hit.arrows.filter((a) => a.from === reply.slice(2, 4)));
    }
    marks.arrows.push(...better);
    return marks;
  }
  if (move.classification === 'book') return NONE;
  // A pawn in the centre: show the central squares it now watches.
  if (/^[de][45]$/.test(move.to) && /^[a-h]/.test(move.san) && !move.san.includes('x')) {
    const rank = Number(move.to[1]) + (move.color === 'w' ? 1 : -1);
    const watched = [-1, 1]
      .map((d) => `${String.fromCharCode(move.to.charCodeAt(0) + d)}${rank}`)
      .filter((sq) => /^[de][45]$/.test(sq));
    return {
      arrows: watched.map((to) => ({ from: move.to, to, tone: 'idea' as const })),
      squares: watched.map((square) => ({ square, tone: 'danger' as const })),
    };
  }
  const top = ideasOf(
    move.fenBefore,
    move.uci,
    previous ? { to: previous.to, captured: previous.san.includes('x') } : undefined,
  ).find((i) => AIMED.has(i.kind) || PLACED.has(i.kind));
  if (!top || top.weight < 42) return NONE;
  const { arrows, squares } = drawIdea(top, 'idea', move.fenAfter);
  // The move's own square already wears its rating's colour.
  return { arrows, squares: squares.filter((s) => s.square !== move.to) };
}

/** The point of one move in a line the coach is playing out. */
export function lineMarks(fenBefore: string, uci: string, fenAfter: string, tone: CoachArrowTone): CoachMarks {
  const top = ideasOf(fenBefore, uci).find((i) => AIMED.has(i.kind));
  return top && top.weight >= 56 ? drawIdea(top, tone, fenAfter) : NONE;
}
