import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { PieceColor } from '@/shared/types';
import { exchangeOn, findSacrifice, hangingPieces, passTurn, PIECE_VALUES, winnablePieces, remember } from './exchange';

/**
 * What a move does on the board, in words. Every idea here is checked against the position (legal
 * captures, exchange values), so the coach never claims something that isn't there.
 */
export type IdeaKind =
  | 'checkmate'
  | 'mate_threat'
  | 'double_check'
  | 'discovered_check'
  | 'discovered_attack'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'trapped_piece'
  | 'removes_defender'
  | 'wins_material'
  | 'sacrifice'
  | 'promotion'
  | 'threat'
  | 'recapture'
  | 'trade'
  | 'capture'
  | 'escape'
  | 'defends'
  | 'castle'
  | 'develops'
  | 'centre'
  | 'outpost'
  | 'seventh_rank'
  | 'open_file'
  | 'passed_pawn'
  | 'opposition'
  | 'king_activity'
  | 'check';

export interface Idea {
  kind: IdeaKind;
  /** Third-person phrase that follows "It …" or a move: "forks the king and the rook on a8". */
  text: string;
  /** Higher is said first. */
  weight: number;
  squares: string[];
}

/** Ideas that make a move a tactic (they count when deciding which moves are marked). */
export const TACTICAL_IDEAS = new Set<IdeaKind>([
  'double_check',
  'discovered_check',
  'discovered_attack',
  'fork',
  'pin',
  'skewer',
  'trapped_piece',
  'removes_defender',
  'wins_material',
  'mate_threat',
]);

const NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};
const FILES = 'abcdefgh';
const fileOf = (sq: string) => FILES.indexOf(sq[0]);
const rankOf = (sq: string) => Number(sq[1]);
const other = (c: PieceColor): PieceColor => (c === 'w' ? 'b' : 'w');
/** Rank counted from the mover's own side (1 = home rank). */
const relRank = (sq: string, c: PieceColor) => (c === 'w' ? rankOf(sq) : 9 - rankOf(sq));

interface Placed {
  square: Square;
  type: PieceSymbol;
  color: PieceColor;
}

function placed(chess: Chess): Placed[] {
  return chess.board().flatMap((row) => row.filter((p) => p !== null)) as Placed[];
}

function kingSquare(chess: Chess, color: PieceColor): Square {
  return placed(chess).find((p) => p.type === 'k' && p.color === color)!.square;
}

/** "the king", "the rook on a8" */
function the(p: { type: PieceSymbol; square: string }): string {
  return p.type === 'k' ? 'the king' : `the ${NAMES[p.type]} on ${p.square}`;
}

function list(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const DIRS: Record<string, Array<[number, number]>> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
};
DIRS.q = [...DIRS.b, ...DIRS.r];

/** The first two pieces along each line a slider sees. */
function rays(chess: Chess, from: Square, type: PieceSymbol): Array<[Placed, Placed | null]> {
  const out: Array<[Placed, Placed | null]> = [];
  for (const [df, dr] of DIRS[type] ?? []) {
    const seen: Placed[] = [];
    let f = fileOf(from) + df;
    let r = rankOf(from) + dr;
    while (f >= 0 && f < 8 && r >= 1 && r <= 8 && seen.length < 2) {
      const square = `${FILES[f]}${r}` as Square;
      const p = chess.get(square);
      if (p) seen.push({ square, type: p.type, color: p.color as PieceColor });
      f += df;
      r += dr;
    }
    if (seen[0]) out.push([seen[0], seen[1] ?? null]);
  }
  return out;
}

function mateIdea(after: Chess, move: Move): Idea {
  const them = other(move.color as PieceColor);
  const king = kingSquare(after, them);
  const checkers = after.attackers(king, move.color);
  const checker = checkers.length === 1 ? after.get(checkers[0]) : undefined;
  let text = 'delivers checkmate';
  if (checker?.type === 'n') {
    const f = fileOf(king);
    const r = rankOf(king);
    const boxedIn = placed(after).filter(
      (p) => p.color === them && p.square !== king && Math.max(Math.abs(fileOf(p.square) - f), Math.abs(rankOf(p.square) - r)) === 1,
    ).length;
    const neighbours = (f % 7 === 0 ? 2 : 3) * (r === 1 || r === 8 ? 2 : 3) - 1;
    if (boxedIn === neighbours) text = 'delivers a smothered mate';
  } else if (
    checker &&
    'rq'.includes(checker.type) &&
    relRank(king, them) === 1 &&
    rankOf(checkers[0]) === rankOf(king)
  ) {
    text = 'delivers a back-rank checkmate';
  }
  return { kind: 'checkmate', text, weight: 100, squares: [move.to, king] };
}

/** Passed: no enemy pawn ahead on this or the neighbouring files. */
function isPassed(chess: Chess, square: string, color: PieceColor): boolean {
  return !placed(chess).some(
    (p) =>
      p.type === 'p' &&
      p.color !== color &&
      Math.abs(fileOf(p.square) - fileOf(square)) <= 1 &&
      relRank(p.square, color) > relRank(square, color),
  );
}

/**
 * Finds the ideas behind a move, best first. `previous` is the move before it (to recognise
 * recaptures). Returns [] for a move that can't be played.
 */
export function describeMove(fen: string, uci: string, previous?: { to: string; captured?: boolean }): Idea[] {
  const key = `${fen} ${uci} ${previous ? previous.to + Number(!!previous.captured) : ''}`;
  return [...remember(() => findIdeas(fen, uci, previous), described, key)];
}
const described = new Map<string, Idea[]>();

function findIdeas(fen: string, uci: string, previous?: { to: string; captured?: boolean }): Idea[] {
  const before = new Chess(fen);
  const after = new Chess(fen);
  let move: Move;
  try {
    move = after.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return [];
  }
  const us = move.color as PieceColor;
  const them = other(us);
  const ideas: Idea[] = [];
  const add = (kind: IdeaKind, weight: number, text: string, ...squares: string[]) =>
    ideas.push({ kind, weight, text, squares });

  if (after.isCheckmate()) return [mateIdea(after, move)];

  const to = move.to as Square;
  const moved = after.get(to)!;
  const enemyKing = kingSquare(after, them);
  const inCheck = after.inCheck();
  const checkers = inCheck ? after.attackers(enemyKing, us) : [];
  const nonPawns = placed(after).filter((p) => p.type !== 'p' && p.type !== 'k');
  // The moved piece can simply be taken: attacks it makes from there aren't worth talking about.
  const enPrise = (exchangeOn(new Chess(after.fen()), to)?.gain ?? 0) > 0;

  // What we threaten next: our captures if it were our turn again. (In check, they must respond.)
  const threatsNow = inCheck ? [] : hangingPieces(after, us === 'w' ? 'b' : 'w');
  const threatsBefore = new Map(winnablePieces(new Chess(before.fen())).map((p) => [p.square, p.gain]));
  const newThreats = threatsNow.filter((t) => t.gain >= 1 && t.gain > (threatsBefore.get(t.square) ?? 0));

  // ---- Checks and discoveries ----
  if (checkers.length >= 2) {
    add('double_check', 90, 'gives double check, so the king has to move', ...checkers, enemyKing);
  } else if (checkers.length === 1 && checkers[0] !== to && !move.isKingsideCastle() && !move.isQueensideCastle()) {
    const c = after.get(checkers[0])!;
    add('discovered_check', 85, `opens a discovered check from ${the({ type: c.type, square: checkers[0] })}`, checkers[0], enemyKing);
  }
  const discovered = newThreats.find((t) => t.from !== to && t.gain >= 2 && 'brq'.includes(after.get(t.from)?.type ?? ''));
  if (discovered && !after.attackers(discovered.square, us).includes(to)) {
    const attacker = after.get(discovered.from)!;
    add(
      'discovered_attack',
      72,
      `uncovers an attack on ${the(discovered)} from ${the({ type: attacker.type, square: discovered.from })}`,
      discovered.from,
      discovered.square,
    );
  }

  // ---- Mate threat ----
  if (!inCheck) {
    const flipped = passTurn(after);
    const mate = flipped?.moves({ verbose: true }).find((m) => m.san.endsWith('#'));
    const hadIt = before.moves().some((san) => san.endsWith('#'));
    if (mate && !hadIt) add('mate_threat', 88, `threatens checkmate with ${mate.san}`, mate.from, mate.to);
  }

  // ---- Forks, pins, skewers by the moved piece ----
  if (!enPrise && moved.type !== 'k') {
    const targets = placed(after).filter((p) => {
      if (p.color !== them || !after.attackers(p.square, us).includes(to)) return false;
      if (p.type === 'k') return true;
      if (PIECE_VALUES[p.type] > PIECE_VALUES[moved.type]) return true;
      return PIECE_VALUES[p.type] >= 3 && after.attackers(p.square, them).length === 0;
    });
    targets.sort((a, b) => (b.type === 'k' ? 99 : PIECE_VALUES[b.type]) - (a.type === 'k' ? 99 : PIECE_VALUES[a.type]));
    if (targets.length >= 2) {
      const hit = targets.slice(0, 3);
      add('fork', 80, `forks ${list(hit.map(the))}`, to, ...hit.map((t) => t.square));
    }
    for (const [first, second] of rays(after, to, moved.type)) {
      if (!second || first.color !== them || second.color !== them || first.type === 'p') continue;
      const v1 = first.type === 'k' ? 99 : PIECE_VALUES[first.type];
      const v2 = second.type === 'k' ? 99 : PIECE_VALUES[second.type];
      if (v2 > v1 && (second.type === 'k' || v2 >= 9) && v2 > PIECE_VALUES[moved.type]) {
        // Already pinned from the same line before the move? Then it's nothing new.
        const old = rays(before, move.from as Square, move.piece).some(
          ([a, b]) => a.square === first.square && b?.square === second.square,
        );
        if (!old) add('pin', 58, `pins ${the(first)} to the ${NAMES[second.type]}`, to, first.square, second.square);
      } else if (v1 > v2 && v1 >= 9 && v2 >= 3 && (first.type === 'k' || v1 > PIECE_VALUES[moved.type])) {
        const free = v2 > PIECE_VALUES[moved.type] || after.attackers(second.square, them).length === 0;
        if (free) add('skewer', 76, `skewers ${the(first)} and ${the(second)}`, to, first.square, second.square);
      }
    }
  }

  // ---- Sacrifices ----
  const offer = findSacrifice(before, after, move);
  if (offer) {
    const text =
      offer.square === to && move.captured
        ? `sacrifices the ${NAMES[offer.type]} for the ${NAMES[move.captured]} on ${to}`
        : offer.square === to
          ? `sacrifices the ${NAMES[offer.type]}`
          : `leaves ${the(offer)} to be taken`;
    add('sacrifice', 60, text, offer.square);
  }

  // ---- Captures ----
  if (move.captured) {
    const value = PIECE_VALUES[move.captured];
    const back = exchangeOn(new Chess(after.fen()), to)?.gain ?? 0;
    const net = value - back;
    const taken = `the ${NAMES[move.captured]} on ${to}`;
    const recaptures = previous?.captured && previous.to === to;
    if (recaptures) add('recapture', 40, back >= value ? 'recaptures' : `takes back on ${to}`, to);
    else if (net >= 2) {
      add('wins_material', 70 + net, back === 0 ? `wins ${taken} for free` : `wins material by taking ${taken}`, to);
    } else if (net === 1) add('wins_material', 46, `wins ${move.captured === 'p' ? taken : 'a pawn’s worth of material'}`, to);
    else if (net === 0 && value >= 3) {
      add('trade', 38, value === PIECE_VALUES[move.piece] && move.piece === move.captured ? `offers to trade ${NAMES[move.piece]}s` : `trades the ${NAMES[move.piece]} for the ${NAMES[move.captured]}`, to);
    } else if (net >= 0) add('capture', 30, `takes ${taken}`, to);

    // The captured piece was the one holding something together.
    const loose = newThreats.find((t) => t.square !== to && t.gain >= 2 && before.attackers(t.square, them).includes(to));
    if (loose) add('removes_defender', 74, `removes the defender of ${the(loose)}`, to, loose.square);
  }
  if (move.promotion) add('promotion', 82, `promotes to a ${NAMES[move.promotion]}`, to);

  // ---- Threats ----
  const bigThreat = newThreats.find((t) => t.from === to && !ideas.some((i) => i.squares.includes(t.square)));
  if (bigThreat && !enPrise) {
    const probe = new Chess(after.fen());
    const flights = probe.moves({ square: bigThreat.square, verbose: true });
    const escapes = flights.some((m) => {
      probe.move(m);
      const lost = exchangeOn(probe, m.to as Square)?.gain ?? 0;
      probe.undo();
      return lost - (m.captured ? PIECE_VALUES[m.captured] : 0) <= 0;
    });
    if (bigThreat.type !== 'p' && bigThreat.gain >= 2 && !escapes) {
      add('trapped_piece', 73, `traps ${the(bigThreat)}`, to, bigThreat.square);
    } else {
      add('threat', bigThreat.gain >= 2 ? 56 : 34, `attacks ${the(bigThreat)}`, to, bigThreat.square);
    }
  }

  if (move.piece === 'q' && !move.captured && !ideas.some((i) => i.weight >= 50)) {
    const rival = placed(after).find((p) => p.type === 'q' && p.color === them);
    // Defended (otherwise it's a blunder, not an offer) and facing the other queen.
    if (rival && after.attackers(rival.square, us).includes(to) && after.attackers(to, us).length > 0) {
      add('trade', 38, 'offers to trade queens', to, rival.square);
    }
  }

  // ---- Looking after our own pieces ----
  const loose = before.inCheck() ? [] : hangingPieces(before, us).filter((p) => p.gain >= 1);
  if (loose.length > 0) {
    const stillLoose = new Set(winnablePieces(new Chess(after.fen())).map((p) => p.square));
    const saved = loose.find((p) => p.square === move.from && p.gain >= 2 && !stillLoose.has(to));
    if (saved && !move.captured) add('escape', 52, `moves the ${NAMES[saved.type]} out of danger`, to);
    const guarded = loose.find((p) => p.square !== move.from && !stillLoose.has(p.square) && after.get(p.square)?.color === us);
    if (guarded && !enPrise) {
      const defends = after.attackers(guarded.square, us).includes(to);
      add('defends', guarded.gain >= 2 ? 54 : 44, `${defends ? 'defends' : 'stops the threat to'} ${the(guarded)}`, to, guarded.square);
    }
  }

  // ---- Plans ----
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    add('castle', 50, 'gets the king to safety and brings the rook into play', to);
  }
  const moveNo = Number(fen.split(' ')[5]) || 1;
  if ((move.piece === 'n' || move.piece === 'b') && relRank(move.from, us) === 1 && relRank(to, us) > 1 && moveNo <= 16) {
    add('develops', 36, `develops the ${NAMES[move.piece]}`, to);
  }
  if (move.piece === 'p' && moveNo <= 14 && !move.captured && /^[de][45]$/.test(to) && relRank(to, us) >= 4) {
    add('centre', 35, relRank(to, us) === 4 ? 'stakes a claim in the centre' : 'gains space in the centre', to);
  }
  if (moved.type === 'n' && relRank(to, us) >= 4 && relRank(to, us) <= 6 && !enPrise && fileOf(to) > 0 && fileOf(to) < 7) {
    const pieces = placed(after);
    const held = after.attackers(to, us).some((sq) => after.get(sq)?.type === 'p');
    const chased = pieces.some(
      (p) => p.type === 'p' && p.color === them && Math.abs(fileOf(p.square) - fileOf(to)) === 1 && relRank(p.square, us) > relRank(to, us),
    );
    if (held && !chased) add('outpost', 42, `plants the knight on a strong outpost on ${to}`, to);
  }
  if (moved.type === 'r' && !enPrise) {
    const pawns = placed(after).filter((p) => p.type === 'p' && fileOf(p.square) === fileOf(to));
    const newFile = move.from[0] !== to[0];
    if (relRank(to, us) === 7 && relRank(move.from, us) !== 7) {
      add('seventh_rank', 43, 'puts the rook on the seventh rank, where it attacks pawns and boxes in the king', to);
    } else if (newFile && pawns.length === 0) {
      add('open_file', 37, `takes control of the open ${to[0]}-file`, to);
    } else if (newFile && !pawns.some((p) => p.color === us)) {
      add('open_file', 31, `puts the rook on the half-open ${to[0]}-file`, to);
    }
  }
  if (moved.type === 'p' && relRank(to, us) >= 5 && isPassed(after, to, us) && !enPrise) {
    const king = kingSquare(after, them);
    const steps = 8 - relRank(to, us);
    const kingSteps = Math.max(Math.abs(fileOf(king) - fileOf(to)), 8 - relRank(king, us));
    // Rule of the square: with only kings and pawns left, can the king still catch it?
    const unstoppable = nonPawns.length === 0 && kingSteps - 1 > steps && Math.abs(fileOf(king) - fileOf(to)) > 0;
    add('passed_pawn', unstoppable ? 78 : 45, unstoppable ? 'runs the passed pawn, and the king can’t catch it' : `pushes the passed pawn to ${to}`, to);
  }
  const fewPieces = nonPawns.reduce((sum, p) => sum + PIECE_VALUES[p.type], 0) <= 12;
  if (move.piece === 'k' && fewPieces && !move.isKingsideCastle() && !move.isQueensideCastle() && !before.inCheck()) {
    const df = Math.abs(fileOf(enemyKing) - fileOf(to));
    const dr = Math.abs(rankOf(enemyKing) - rankOf(to));
    if (nonPawns.length === 0 && ((df === 0 && dr === 2) || (df === 2 && dr === 0))) {
      add('opposition', 48, 'takes the opposition, so the other king has to give way', to, enemyKing);
    } else {
      const fromCentre = (sq: string) => Math.abs(fileOf(sq) - 3.5) + Math.abs(rankOf(sq) - 4.5);
      if (fromCentre(to) <= 4 && fromCentre(to) < fromCentre(move.from)) add('king_activity', 28, 'brings the king toward the centre, where it’s strongest in an endgame', to);
    }
  }
  if (inCheck && !ideas.some((i) => i.squares.includes(enemyKing))) add('check', 32, 'gives check', to, enemyKing);

  return ideas.sort((a, b) => b.weight - a.weight);
}

/** Ideas that say the same thing twice when mentioned together. */
const OVERLAPS: Array<[IdeaKind, IdeaKind]> = [
  ['threat', 'discovered_attack'],
  ['passed_pawn', 'promotion'],
  ['castle', 'defends'],
  ['centre', 'threat'],
];

/** Joins the top ideas into one phrase: "develops the knight and attacks the queen on e7". */
export function ideasToPhrase(ideas: Idea[], max = 2, form: 'present' | 'infinitive' = 'present'): string {
  const picked: Idea[] = [];
  for (const idea of ideas) {
    if (picked.length >= max) break;
    const clash = picked.some(
      (p) =>
        p.kind === idea.kind ||
        OVERLAPS.some(([a, b]) => (p.kind === a && idea.kind === b) || (p.kind === b && idea.kind === a)),
    );
    // A small plus after a big one is noise ("wins the queen and develops the knight").
    if (clash || (picked[0] && picked[0].weight >= 70 && idea.weight < 50)) continue;
    picked.push(idea);
  }
  // Quiet purpose first, point second: "develops the bishop and pins the knight".
  const quiet = picked.findIndex((p) => p.kind === 'develops' || p.kind === 'check');
  if (quiet > 0) picked.unshift(...picked.splice(quiet, 1));
  return list(picked.map((p) => (form === 'infinitive' ? toInfinitive(p.text) : p.text)));
}

/** "forks the king and the rook" → "fork the king and the rook". */
function toInfinitive(text: string): string {
  const plain = (verb: string) => verb.replace(/(sh|ss|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');
  return text.replace(/^[a-z]+/, plain).replace(/ and (brings) /, ' and bring ');
}

/**
 * Material the side to move gains (or loses, negative) over a line, counted where the captures
 * have stopped. Null if the line is too short or ends mid-exchange.
 */
export function materialOverLine(fen: string, line: string[], maxPlies = 8): number | null {
  const chess = new Chess(fen);
  const us = chess.turn();
  let gained = 0;
  let settled: number | null = null;
  const moves = line.slice(0, maxPlies);
  for (let i = 0; i < moves.length; i++) {
    let m: Move;
    try {
      m = chess.move({ from: moves[i].slice(0, 2), to: moves[i].slice(2, 4), promotion: moves[i][4] });
    } catch {
      break;
    }
    const delta = (m.captured ? PIECE_VALUES[m.captured] : 0) + (m.promotion ? PIECE_VALUES[m.promotion] - 1 : 0);
    gained += m.color === us ? delta : -delta;
    // Quiet enough to count: nothing just taken, or the taker can't be recaptured with profit.
    const open = winnablePieces(new Chess(chess.fen()))[0]?.gain ?? 0;
    if (i >= 1 && !m.captured && !chess.inCheck() && open < 2) settled = gained;
  }
  return settled;
}
