import { CLASSIFICATION_META } from '@/shared/constants';
import type { GameReviewReport, MoveReview, PieceColor } from '@/shared/types';
import { Chess } from 'chess.js';
import { hangingPieces } from '@/analysis/exchange';
import { describeMove, ideasToPhrase, materialOverLine, type Idea } from '@/analysis/ideas';
import { isLosingMateFor, isWinningMateFor } from '@/analysis/win-probability';

type DraftMove = Omit<MoveReview, 'localCoachHeadline' | 'localCoachComment'>;

export interface CoachContext {
  /** The engine's answer to the played move (UCI, opponent first). */
  replyUci?: string[];
  /** The move before this one, to recognise recaptures. */
  previous?: { to: string; captured?: boolean };
  /** Whose game this is, so the coach can say "you". Unset: White and Black. */
  userColor?: PieceColor;
}

/** Same move, same wording; neighbouring moves differ. */
function pick(variants: string[], seed: number): string {
  return variants[Math.abs(seed) % variants.length];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SMALL_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** How the coach refers to a player. */
interface Person {
  /** Sentence subject: "You", "Your opponent", "White". */
  name: string;
  /** After a verb: "you", "your opponent", "White". */
  them: string;
  /** "your", "their". */
  their: string;
  had: string;
  are: string;
}

function person(color: PieceColor, userColor?: PieceColor): Person {
  if (!userColor) {
    const name = color === 'w' ? 'White' : 'Black';
    return { name, them: name, their: 'their', had: `${name} had`, are: `${name} is` };
  }
  return color === userColor
    ? { name: 'You', them: 'you', their: 'your', had: 'You had', are: 'You’re' }
    : { name: 'Your opponent', them: 'your opponent', their: 'their', had: 'Your opponent had', are: 'Your opponent is' };
}

function materialName(points: number): string {
  if (points >= 9) return 'the queen';
  if (points >= 5) return 'a rook';
  if (points >= 3) return 'a piece';
  if (points === 2) return 'the exchange';
  return 'a pawn';
}

/** SAN of a UCI line, empty from the first move that can't be played. */
function lineToSan(fen: string, line: string[], max: number): string[] {
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of line.slice(0, max)) {
    try {
      out.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

function safeIdeas(fen: string, uci: string | undefined, previous?: CoachContext['previous']): Idea[] {
  if (!uci) return [];
  try {
    return describeMove(fen, uci, previous);
  } catch {
    return [];
  }
}

function safeMaterial(fen: string, line: string[]): number | null {
  try {
    return materialOverLine(fen, line);
  } catch {
    return null;
  }
}

/** What a better move would have done, to follow "had a chance to": "fork the king and the rook". */
function chance(move: DraftMove, context: CoachContext): string {
  if (!move.bestMoveSan || move.bestMoveSan === move.san) return '';
  if (isWinningMateFor(move.evalBefore, move.color)) {
    const n = Math.abs(move.evalBefore.value);
    return n <= 1 ? 'give checkmate' : `force checkmate in ${SMALL_NUMBERS[n] ?? n}`;
  }
  const ideas = safeIdeas(move.fenBefore, move.bestMoveUci, context.previous).filter((i) => i.weight >= 44);
  const won = safeMaterial(move.fenBefore, move.bestLineUci);
  // Winning a piece a few moves later says more than a quiet plus does.
  if (won !== null && won >= 3 && (!ideas[0] || ideas[0].weight < 60)) return `win ${materialName(won)}`;
  return ideasToPhrase(ideas, 1, 'infinitive');
}

/** What the played move lets the other side do, from the engine's reply. */
function whatWentWrong(move: DraftMove, context: CoachContext): string {
  const { color, evalAfter, evalBefore, fenAfter } = move;
  const them = person(color === 'w' ? 'b' : 'w', context.userColor);
  const mine = person(color, context.userColor);
  const reply = context.replyUci ?? [];

  if (isLosingMateFor(evalAfter, color) && !isLosingMateFor(evalBefore, color)) {
    const n = Math.abs(evalAfter.value);
    return n <= 1
      ? `This lets ${them.them} give checkmate next move.`
      : `This lets ${them.them} force checkmate in ${SMALL_NUMBERS[n] ?? n}.`;
  }
  const replySan = (() => {
    try {
      return lineToSan(fenAfter, reply, 1)[0];
    } catch {
      return undefined;
    }
  })();
  if (!replySan) return '';

  const ideas = safeIdeas(fenAfter, reply[0], { to: move.to, captured: move.san.includes('x') });
  const lost = safeMaterial(fenAfter, reply);
  // Tidying up (saving or guarding a piece, castling) isn't what makes a reply hurt.
  const strong = ideas.filter((i) => i.weight >= 50 && !['castle', 'defends', 'escape'].includes(i.kind));
  if (strong.length > 0 && !(lost !== null && lost >= 3 && strong[0].weight < 60)) {
    return `This lets ${them.them} ${ideasToPhrase(strong, 1, 'infinitive')}.`;
  }
  if (lost !== null && lost >= 2) return `This lets ${them.them} win ${materialName(lost)}.`;
  try {
    const loose = hangingPieces(new Chess(fenAfter), color).find((p) => p.gain >= 2);
    const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
    if (loose) return `This leaves ${mine.their} ${names[loose.type]} on ${loose.square} without enough protection.`;
  } catch {
    // Not a position we can probe
  }
  if (move.winPercentLoss >= 10 && move.winPercentBefore >= 65 && move.winPercentAfter < 58) {
    return `${mine.had} the upper hand, and this lets it slip.`;
  }
  return '';
}

/** Where the game stands, for moves with nothing sharper to say. */
function standing(move: DraftMove, me: Person): string {
  const w = move.winPercentAfter;
  const v = (options: string[]) => pick(options, move.ply);
  if (w >= 90) return v([`${me.are} winning, and this keeps it simple.`, 'This keeps a winning position under control.']);
  if (w >= 68) return v([`This keeps ${me.their} advantage intact.`, 'This holds on to the better position.', 'This keeps the pressure on.']);
  if (w >= 40) return v(['This keeps the game balanced.', 'The position stays level.', 'Neither side has an edge yet.']);
  if (w >= 15) return v(['This is the toughest defense available.', `${me.are} worse, but this keeps the game going.`]);
  return v(['The position is very difficult, but this holds out longest.', 'Nothing saves the game here, but this puts up a fight.']);
}

/**
 * Coach commentary with no API calls, in one or two short sentences. Every reason given is read off
 * the board or the engine's line (see analysis/ideas.ts); with nothing concrete to say, it says
 * where the game stands instead of inventing a reason.
 */
export function generateLocalCoachComment(
  move: DraftMove,
  context: CoachContext = {},
): { headline: string; comment: string } {
  const { classification } = move;
  const headline = CLASSIFICATION_META[classification].label;
  const ideas = safeIdeas(move.fenBefore, move.uci, context.previous);
  const phrase = ideasToPhrase(ideas);
  const v = (options: string[]) => pick(options, move.ply);
  const me = person(move.color, context.userColor);
  const say = (comment: string) => ({ headline, comment });

  if (ideas[0]?.kind === 'checkmate' || move.motifs.some((m) => m.kind === 'checkmate')) {
    const how = ideas[0]?.kind === 'checkmate' ? ideas[0].text.replace(/^delivers /, '') : 'checkmate';
    return say(how === 'checkmate' ? 'Checkmate! The king has nowhere to go.' : `That’s ${how}! The king has nowhere to go.`);
  }
  if (move.isForced) return say(phrase ? `The only legal move. This ${phrase}.` : 'This was the only legal move.');

  const mateIn = Math.abs(move.evalAfter.value);
  const mating = isWinningMateFor(move.evalAfter, move.color) && mateIn > 0;
  const forcesMate = mating ? `This forces checkmate in ${SMALL_NUMBERS[mateIn] ?? mateIn}.` : '';
  const missed = () => {
    const what = chance(move, context);
    return what ? `${me.had} a chance to ${what}.` : '';
  };

  switch (classification) {
    case 'brilliant': {
      const sac = move.motifs.find((m) => m.kind === 'sacrifice');
      const gives = `${me.name} gave up ${sac?.targetPiece ? `the ${sac.targetPiece}` : 'material'}, and it works!`;
      const point = ideasToPhrase(ideas.filter((i) => i.kind !== 'sacrifice'), 1);
      const why = forcesMate || (point ? `This ${point}.` : v(['The attack is worth more than the piece.', 'Taking it costs even more.']));
      return say(`${gives} ${why}`);
    }

    case 'great': {
      const only = v(['Nothing else works here.', 'Every other move was clearly worse.', 'This was the only good move.']);
      return say(`${forcesMate || (phrase ? `This ${phrase}.` : '')} ${only}`.trim());
    }

    case 'tricky':
      return say(
        `${phrase ? `This ${phrase}` : 'This sets a problem'}. ${v(['It isn’t the strongest move, but it’s hard to answer.', 'There was something stronger, but this is easy to get wrong.'])}`,
      );

    case 'book': {
      const name = move.opening?.name;
      return say(name ? `${v(['This is', 'We’re in', 'This is known as'])} the ${name.replace(/^the /i, '')}.` : 'This is known opening theory.');
    }

    case 'best':
    case 'excellent':
      return say(forcesMate || (phrase ? `This ${phrase}.` : standing(move, me)));

    case 'good': {
      const better = safeIdeas(move.fenBefore, move.bestMoveUci, context.previous)[0]?.weight ?? 0;
      return say(`${phrase ? `This ${phrase}.` : standing(move, me)}${better >= 60 ? ` ${missed()}` : ''}`.trim());
    }

    case 'inaccuracy':
      return say(
        missed() ||
          whatWentWrong(move, context) ||
          (move.winPercentBefore < 35 ? 'This makes a hard position harder.' : v([`This gives away part of ${me.their} advantage.`.replace('advantage', move.winPercentBefore >= 58 ? 'advantage' : 'position'), 'There was something better here.'])),
      );

    case 'mistake':
    case 'blunder':
      return say(
        whatWentWrong(move, context) ||
          missed() ||
          (classification === 'blunder' ? 'This gives the other side a decisive chance.' : `This makes ${me.their} position noticeably worse.`),
      );

    case 'miss':
      return say(missed() || v([`${me.had} a chance to take over the game.`, 'The last move was a slip, and this lets it go.']));

    default:
      return say(standing(move, me));
  }
}

/** One line on a move in a side line or the engine's best line. Empty when there's nothing to add. */
export function explainLineMove(fenBefore: string, uci: string, previous?: CoachContext['previous']): string {
  const phrase = ideasToPhrase(safeIdeas(fenBefore, uci, previous));
  return phrase ? `${cap(phrase)}.` : '';
}

const ERRORS = new Set(['mistake', 'miss', 'blunder']);

/** The game in one line, for the top of the report. */
export function generateLocalGameSummary(report: Omit<GameReviewReport, 'localSummary'>): string {
  const { game, moves } = report;
  const decisive = game.result === '1-0' || game.result === '0-1';
  const winner: PieceColor = game.result === '0-1' ? 'b' : 'w';
  const nameOf = (c: PieceColor) => (c === 'w' ? game.white : game.black).username || (c === 'w' ? 'White' : 'Black');
  if (moves.length === 0) return 'No moves were played in this game.';

  const chances = (color: PieceColor) => moves.map((m) => (m.color === color ? m.winPercentAfter : 100 - m.winPercentAfter));
  const accuracyOf = (c: PieceColor) => (c === 'w' ? report.whiteAccuracy : report.blackAccuracy);
  const last = moves[moves.length - 1];

  if (!decisive) {
    if (game.result !== '1/2-1/2') return 'Let’s look at how this game went.';
    const { userColor } = game;
    if (userColor) {
      const best = Math.max(...chances(userColor));
      const worst = Math.min(...chances(userColor));
      if (best >= 85) return 'You were winning at one point, but this one got away as a draw.';
      if (worst <= 15) return 'You were in real trouble, but you held on for a draw.';
    }
    return 'A balanced game, and a fair result.';
  }

  const loser: PieceColor = winner === 'w' ? 'b' : 'w';
  const low = Math.min(...chances(winner));
  const errors = moves.filter((m) => m.color === loser && ERRORS.has(m.classification));
  // The slip that settled it: after it the winner was never worse than clearly better.
  const track = chances(winner);
  const decider = errors.find((m) => track.slice(m.ply - 1).every((p) => p >= 65));
  const mated = last.san.endsWith('#');

  if (game.userColor === winner) {
    if (low <= 15) return 'What a comeback! You turned a lost position into a win.';
    if (accuracyOf(winner) >= 90 && low >= 40) return 'You were in control from start to finish. Great game!';
    if (mated) return 'You kept up the attack and finished with checkmate. Well played!';
    if (decider) return `You took over after move ${decider.moveNumber} and never let go. Nice win!`;
    return 'It went back and forth, but you came out on top.';
  }
  if (game.userColor === loser) {
    if (low <= 15) return 'You were winning this one, but it slipped away. Let’s see where.';
    if (decider) return `This was a game until move ${decider.moveNumber}. Let’s look at what changed.`;
    if (accuracyOf(winner) >= 90) return 'Your opponent played very well here. There’s still something to learn.';
    return 'A tough loss, but there’s plenty to learn from it.';
  }
  if (low <= 15) return `${nameOf(winner)} came back from a lost position to win.`;
  if (decider) return `${nameOf(winner)} took over after move ${decider.moveNumber} and won.`;
  return `${nameOf(winner)} won after a back-and-forth game.`;
}
