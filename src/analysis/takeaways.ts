import type { MoveReview, PieceColor, ReportCardArea, Takeaway } from '@/shared/types';
import { CLASSIFICATION_META } from '@/shared/constants';
import { describeMove, ideasToPhrase, TACTICAL_IDEAS } from './ideas';
import { areaOf } from './report-card';

const ERRORS = new Set(['mistake', 'miss', 'blunder']);
const HIGHLIGHTS = new Set(['brilliant', 'great', 'tricky']);
/** Below this a slip isn't worth a lesson. */
const MIN_LOSS = 6;

const biggest = (moves: MoveReview[]) =>
  moves.reduce<MoveReview | null>((best, m) => (!best || m.winPercentLoss > best.winPercentLoss ? m : best), null);

/** The idea the player missed, or the one the slip allowed, as a short noun: "Fork", "Loose piece". */
const NAMES: Record<string, string> = {
  fork: 'a fork', pin: 'a pin', skewer: 'a skewer', discovered_attack: 'a discovered attack',
  discovered_check: 'a discovered check', double_check: 'a double check', trapped_piece: 'a trapped piece',
  removes_defender: 'an overloaded defender', wins_material: 'a loose piece', mate_threat: 'a mate threat',
  checkmate: 'checkmate',
};

function tacticIn(fen: string, uci: string | undefined) {
  if (!uci) return undefined;
  try {
    return describeMove(fen, uci).find((i) => i.kind === 'checkmate' || (TACTICAL_IDEAS.has(i.kind) && i.weight >= 56));
  } catch {
    return undefined;
  }
}

function lesson(area: ReportCardArea, m: MoveReview): Omit<Takeaway, 'area' | 'ply'> {
  const at = `move ${m.moveNumber}`;
  if (area === 'tactics') {
    const missed = m.bestMoveUci !== m.uci ? tacticIn(m.fenBefore, m.bestMoveUci) : undefined;
    if (missed && NAMES[missed.kind]) {
      return {
        title: `Look for ${NAMES[missed.kind]}`,
        text: `On ${at} there was a way to ${ideasToPhrase([missed], 1, 'infinitive')}. Before you move, check every capture and check you have.`,
      };
    }
    const allowed = tacticIn(m.fenAfter, m.replyUci?.[0]);
    if (allowed && NAMES[allowed.kind]) {
      return {
        title: `Watch out for ${NAMES[allowed.kind]}`,
        text: `On ${at} the reply was able to ${ideasToPhrase([allowed], 1, 'infinitive')}. Ask what your opponent wants before you commit to a move.`,
      };
    }
    return { title: 'Slow down when it gets sharp', text: `The position on ${at} had one move that stood out. When pieces start touching, take a little longer.` };
  }
  if (area === 'opening') {
    const undeveloped = m.san[0] === 'Q' || /^[a-h]/.test(m.san);
    return undeveloped
      ? { title: 'Get your pieces out first', text: `On ${at} there was a more useful move. Knights and bishops first, then castle, then look for more.` }
      : { title: 'Know this opening a little deeper', text: `${m.opening ? `In the ${m.opening.name}, ` : ''}${m.opening ? at : cap(at)} is where things started to drift. It’s worth learning the next few moves.` };
  }
  if (area === 'endgame') {
    return m.san[0] === 'K' || m.san[0] === 'R'
      ? { title: 'Keep your pieces active', text: `On ${at} a more active move was there. In the endgame, an active king and rook are worth more than a pawn.` }
      : { title: 'Take your time in the endgame', text: `One move changed a lot on ${at}. With few pieces left, every pawn move counts.` };
  }
  return m.san.includes('x')
    ? { title: 'Think twice before trading', text: `The exchange on ${at} helped the other side more. Ask who is happier once the pieces come off.` }
    : { title: 'Improve your worst piece', text: `On ${at} there wasn’t anything to calculate, only a better plan. Find your least useful piece and give it a job.` };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Up to one lesson per area for the player whose game it is, worst first within the area, in the
 * report card's order. A clean game gets its best move instead.
 */
export function buildTakeaways(moves: MoveReview[], userColor?: PieceColor): Takeaway[] {
  if (!userColor) return [];
  const mine = moves.filter((m) => m.color === userColor);
  const found: Takeaway[] = [];
  for (const area of ['opening', 'tactics', 'strategy', 'endgame'] as const) {
    const worst = biggest(mine.filter((m) => areaOf(m) === area && ERRORS.has(m.classification)));
    if (worst && worst.winPercentLoss >= MIN_LOSS) found.push({ area, ply: worst.ply, ...lesson(area, worst) });
  }
  if (found.length > 0) return found;
  const star = mine.find((m) => HIGHLIGHTS.has(m.classification));
  if (!star) return [];
  return [
    {
      area: areaOf(star),
      ply: star.ply,
      title: 'Keep playing like this',
      text: `There’s little to fix here. Take another look at move ${star.moveNumber}, your ${CLASSIFICATION_META[star.classification].label.toLowerCase()} move.`,
    },
  ];
}
