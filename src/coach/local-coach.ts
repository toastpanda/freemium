import { CLASSIFICATION_META } from '@/shared/constants';
import type { GameReviewReport, MoveReview, PieceColor } from '@/shared/types';
import { Chess } from 'chess.js';
import { hangingPieces } from '@/analysis/exchange';
import { describeMove, ideasToPhrase, materialOverLine, type Idea } from '@/analysis/ideas';
import { formatEval, isLosingMateFor, isWinningMateFor } from '@/analysis/win-probability';

type DraftMove = Omit<MoveReview, 'localCoachHeadline' | 'localCoachComment'>;

export interface CoachContext {
  /** The engine's answer to the played move (UCI, opponent first). */
  replyUci?: string[];
  /** The move before this one, to recognise recaptures. */
  previous?: { to: string; captured?: boolean };
}

/** Same move, same wording; neighbouring moves differ. */
function pick(variants: string[], seed: number): string {
  return variants[Math.abs(seed) % variants.length];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const side = (c: PieceColor) => (c === 'w' ? 'White' : 'Black');
const SMALL_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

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

/** Why the engine's move is better: ", which …", or the moves that follow when words don't fit. */
function whyBest(move: DraftMove, context: CoachContext): string {
  const { bestMoveSan, bestLineSan, bestLineUci, fenBefore, color } = move;
  if (isWinningMateFor(move.evalBefore, color)) {
    const n = Math.abs(move.evalBefore.value);
    return n <= 1 ? `${bestMoveSan} was checkmate` : `${bestMoveSan} forced mate in ${SMALL_NUMBERS[n] ?? n}`;
  }
  const ideas = safeIdeas(fenBefore, move.bestMoveUci, context.previous);
  const phrase = ideasToPhrase(ideas);
  let won: number | null = null;
  try {
    won = materialOverLine(fenBefore, bestLineUci);
  } catch {
    // Not a playable line
  }
  // Winning a piece a few moves later says more than "gives check" does.
  if (phrase && !(won !== null && won >= 3 && ideas[0].weight < 60)) return `${bestMoveSan} ${phrase}`;
  if (won !== null && won >= 2) return `${bestMoveSan} wins ${materialName(won)} by force`;
  // The line starts with the best move itself; the continuation is what follows it.
  const rest = bestLineSan[0] === bestMoveSan ? bestLineSan.slice(1, 3) : bestLineSan.slice(0, 2);
  return rest.length > 0 ? `${bestMoveSan} (continuing ${rest.join(' ')})` : bestMoveSan;
}

function betterWas(move: DraftMove, context: CoachContext, lead: string[]): string {
  if (!move.bestMoveSan || move.bestMoveSan === move.san) return '';
  const why = whyBest(move, context);
  const rest = why.slice(move.bestMoveSan.length);
  const joined =
    rest === '' || rest.startsWith(' (') ? why : `${move.bestMoveSan}, which ${rest.trimStart()}`;
  return ` ${pick(lead, move.ply)} ${joined}.`;
}

/** What goes wrong after a bad move, from the engine's reply. */
function whatWentWrong(move: DraftMove, context: CoachContext): string {
  const { color, evalAfter, evalBefore, fenAfter } = move;
  const them = side(color === 'w' ? 'b' : 'w');
  const reply = context.replyUci ?? [];
  const replySan = (() => {
    try {
      return lineToSan(fenAfter, reply, 1)[0];
    } catch {
      return undefined;
    }
  })();

  if (isLosingMateFor(evalAfter, color) && !isLosingMateFor(evalBefore, color)) {
    const n = Math.abs(evalAfter.value);
    const how = replySan ? (n <= 1 ? ` with ${replySan}` : `, starting with ${replySan}`) : '';
    return n <= 1
      ? `This allows checkmate next move${how}.`
      : `This walks into a forced mate in ${SMALL_NUMBERS[n] ?? n}${how}.`;
  }
  if (!replySan) return '';

  const ideas = safeIdeas(fenAfter, reply[0], { to: move.to, captured: move.san.includes('x') });
  let lost: number | null = null;
  try {
    lost = materialOverLine(fenAfter, reply);
  } catch {
    // Not a playable line
  }
  // Tidying up (saving or guarding a piece, castling) isn't what makes a reply hurt.
  const strong = ideas.filter((i) => i.weight >= 50 && !['castle', 'defends', 'escape'].includes(i.kind));
  if (strong.length > 0 && !(lost !== null && lost >= 3 && strong[0].weight < 60)) {
    return pick(
      [
        `Now ${replySan} is strong: it ${ideasToPhrase(strong, 1)}.`,
        `${them} can answer with ${replySan}, which ${ideasToPhrase(strong, 1)}.`,
        `The problem is ${replySan}, which ${ideasToPhrase(strong, 1)}.`,
      ],
      move.ply,
    );
  }
  if (lost !== null && lost >= 2) {
    return `After ${replySan}, ${them} comes out ${lost >= 3 ? `${materialName(lost)} ahead` : 'ahead in material'}.`;
  }
  let loose;
  try {
    loose = hangingPieces(new Chess(fenAfter), color).find((p) => p.gain >= 2);
  } catch {
    loose = undefined;
  }
  if (loose) {
    const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const;
    return `It leaves the ${names[loose.type]} on ${loose.square} without enough protection.`;
  }
  if (move.winPercentLoss >= 10) {
    if (move.winPercentBefore >= 65 && move.winPercentAfter < 58) {
      return `You had the upper hand, and this lets it slip: ${them} holds on with ${replySan}.`;
    }
    const quiet = ideasToPhrase(ideas, 1);
    return quiet
      ? `${them} gets the better game with ${replySan}, which ${quiet}.`
      : `${them} gets the better game with ${replySan}.`;
  }
  return '';
}

/** Where the game stands, for moves with nothing sharper to say. */
function standing(move: DraftMove): string {
  const w = move.winPercentAfter;
  const v = (options: string[]) => pick(options, move.ply);
  if (w >= 90) return v(['You’re winning, and this keeps it simple.', 'It keeps a winning position under control.']);
  if (w >= 68) return v(['It keeps your advantage intact.', 'You hold on to the better position.', 'The pressure stays on your opponent.']);
  if (w >= 40) return v(['It keeps the game balanced.', 'The position stays level.', 'Neither side has an edge yet.']);
  if (w >= 15) return v(['It’s the toughest defense available.', 'You’re worse, but this makes your opponent work for it.']);
  return v(['The position is very difficult, but this holds out longest.', 'Nothing saves the game here, and this puts up the most resistance.']);
}

/**
 * Chess.com-style coach commentary with no API calls. Every reason given is read off the board or
 * the engine's line (see analysis/ideas.ts); with nothing concrete to say, it says where the game
 * stands instead of inventing a reason.
 */
export function generateLocalCoachComment(
  move: DraftMove,
  context: CoachContext = {},
): { headline: string; comment: string } {
  const { san, ply, classification } = move;
  const ideas = safeIdeas(move.fenBefore, move.uci, context.previous);
  const phrase = ideasToPhrase(ideas);
  const top = ideas[0];
  const v = (options: string[]) => pick(options, ply);

  if (top?.kind === 'checkmate' || move.motifs.some((m) => m.kind === 'checkmate')) {
    const how = top?.kind === 'checkmate' ? top.text.replace(/^delivers /, '') : 'checkmate';
    return {
      headline: `${san} is checkmate!`,
      comment: how === 'checkmate' ? 'Checkmate! The king has nowhere to go.' : `That’s ${how}! The king has nowhere to go.`,
    };
  }

  if (move.isForced) {
    return {
      headline: `${san} is forced`,
      comment: phrase ? `This was the only legal move. It ${phrase}.` : 'This was the only legal move.',
    };
  }

  const mating = isWinningMateFor(move.evalAfter, move.color);
  const mateIn = Math.abs(move.evalAfter.value);
  const mateText = mating && mateIn > 0 ? `mate in ${SMALL_NUMBERS[mateIn] ?? mateIn}` : '';

  switch (classification) {
    case 'brilliant': {
      const sac = move.motifs.find((m) => m.kind === 'sacrifice');
      const gives = sac?.targetPiece ? `You gave up the ${sac.targetPiece}` : 'You gave up material';
      const point = ideasToPhrase(ideas.filter((i) => i.kind !== 'sacrifice'));
      const why = mateText
        ? `it forces ${mateText}`
        : point
          ? `it ${point}`
          : v(['the attack is worth more than the piece', 'your opponent can’t take it without paying more']);
      return { headline: `${san} is brilliant!`, comment: `${gives}, and it works: ${why}.` };
    }

    case 'great': {
      const why = mateText ? `It forces ${mateText}.` : phrase ? `It ${phrase}.` : '';
      const only = v([
        'Every other move was clearly worse.',
        'This was the only move that works here.',
        'Nothing else comes close in this position.',
      ]);
      return { headline: `${san} is a great move!`, comment: why ? `${why} ${only}` : only };
    }

    case 'book': {
      const name = move.opening?.name;
      const lead = phrase ? `It ${phrase}. ` : '';
      return {
        headline: `${san} is a book move`,
        comment: name
          ? `${lead}${v([`This is ${name} theory.`, `You’re still in the ${name}.`, `A well-known move in the ${name}.`])}`
          : `${lead}This is known opening theory.`,
      };
    }

    case 'best': {
      if (mateText) return { headline: `${san} is best`, comment: `It ${phrase ? `${phrase}, and ` : ''}leads to ${mateText}.` };
      return {
        headline: `${san} is best`,
        comment: phrase ? (top.weight >= 50 ? `${v(['It', 'This'])} ${phrase}.` : `It ${phrase}. ${standing(move)}`) : standing(move),
      };
    }

    case 'excellent':
    case 'good': {
      const own = phrase ? `It ${phrase}.` : standing(move);
      const alt = classification === 'good' ? betterWas(move, context, ['A bit stronger was', 'Even better was', 'You could also look at']) : '';
      return {
        headline: classification === 'excellent' ? `${san} is excellent` : `${san} is good`,
        comment: `${own}${alt}`,
      };
    }

    case 'inaccuracy': {
      const wrong = whatWentWrong(move, context);
      const lead = wrong || v(['This gives away part of your advantage.', 'There was something better here.', 'This lets your opponent off a little.']);
      return {
        headline: `${san} is an inaccuracy`,
        comment: `${move.winPercentBefore < 35 && !wrong ? 'This makes a hard position harder.' : lead}${betterWas(move, context, ['Better was', 'More precise was', 'Stronger was'])}`,
      };
    }

    case 'mistake':
    case 'blunder': {
      const wrong =
        whatWentWrong(move, context) ||
        (classification === 'blunder' ? 'This gives your opponent a decisive chance.' : 'This makes your position noticeably worse.');
      return {
        headline: `${san} is a ${classification}`,
        comment: `${wrong}${betterWas(move, context, ['Better was', 'You needed', 'The right move was'])}`,
      };
    }

    case 'miss': {
      const mate = isWinningMateFor(move.evalBefore, move.color);
      const why = move.bestMoveSan && move.bestMoveSan !== san ? `${whyBest(move, context)}.` : '';
      return {
        headline: `${san} is a miss`,
        comment: `${mate ? 'You had a forced checkmate.' : v(['You missed a chance to win material or take over the game.', 'Your opponent slipped, and this lets them off.'])} ${why}`.trim(),
      };
    }

    default:
      return { headline: `${san} is played`, comment: `The evaluation is ${formatEval(move.evalAfter)}.` };
  }
}

/** One line on a move in a side line or the engine's best line. Empty when there's nothing to add. */
export function explainLineMove(fenBefore: string, uci: string, previous?: CoachContext['previous']): string {
  const phrase = ideasToPhrase(safeIdeas(fenBefore, uci, previous));
  return phrase ? `${cap(phrase)}.` : '';
}

/**
 * Generates an overall deterministic end-of-game summary for the Summary tab.
 */
export function generateLocalGameSummary(
  report: Omit<GameReviewReport, 'localSummary'>,
): string {
  const { game, whiteAccuracy, blackAccuracy, moves, opening } = report;
  const whiteName = game.white.username || 'White';
  const blackName = game.black.username || 'Black';

  let resultLine = game.result === '1/2-1/2' ? 'The game ended in a draw.' : 'This game has no recorded result.';
  if (game.result === '1-0') {
    resultLine = `${whiteName} won the game playing White.`;
  } else if (game.result === '0-1') {
    resultLine = `${blackName} won the game playing Black.`;
  }

  const accDiff = Math.abs(whiteAccuracy - blackAccuracy).toFixed(1);
  const whiteLeads = whiteAccuracy >= blackAccuracy;
  const leader = whiteLeads ? whiteName : blackName;
  const [hi, lo] = whiteLeads ? [whiteAccuracy, blackAccuracy] : [blackAccuracy, whiteAccuracy];
  const accLine =
    Number(accDiff) >= 3
      ? `${leader} led in accuracy by ${accDiff} points (${hi.toFixed(1)}% vs ${lo.toFixed(1)}%).`
      : `Both players were closely matched in accuracy (${hi.toFixed(1)}% vs ${lo.toFixed(1)}%).`;

  const openingLine = opening ? ` Opening: ${opening.name} (${opening.eco}).` : '';

  const biggestSwing = moves.reduce<MoveReview | null>((best, move) => {
    if (!best || move.winPercentLoss > best.winPercentLoss) return move;
    return best;
  }, null);

  const turningPoint =
    biggestSwing && biggestSwing.winPercentLoss >= 15
      ? ` The biggest turning point came on move ${biggestSwing.moveNumber}${biggestSwing.color === 'w' ? '.' : '...'} ${biggestSwing.san} (${CLASSIFICATION_META[biggestSwing.classification].label}).`
      : '';

  return `${resultLine} ${accLine}${openingLine}${turningPoint}`;
}
