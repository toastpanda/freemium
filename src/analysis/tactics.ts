import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { EvalScore, PieceColor, TacticalMotif } from '@/shared/types';
import { exchangeOn, findSacrifice, PIECE_VALUES, winnablePieces } from './exchange';
import { describeMove, type IdeaKind } from './ideas';
import { isLosingMateFor, isWinningMateFor } from './win-probability';

export { PIECE_VALUES };

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function otherColor(color: PieceColor): PieceColor {
  return color === 'w' ? 'b' : 'w';
}

export function computeMaterialBalance(chess: Chess): {
  white: number;
  black: number;
  diff: number;
} {
  let white = 0;
  let black = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const val = PIECE_VALUES[piece.type];
      if (piece.color === 'w') white += val;
      else black += val;
    }
  }
  return { white, black, diff: white - black };
}

export function computeNonPawnMaterial(chess: Chess): {
  white: number;
  black: number;
  queens: number;
} {
  let white = 0;
  let black = 0;
  let queens = 0;
  for (const row of chess.board()) {
    for (const piece of row) {
      if (!piece || piece.type === 'p' || piece.type === 'k') continue;
      const val = PIECE_VALUES[piece.type];
      if (piece.type === 'q') queens++;
      if (piece.color === 'w') white += val;
      else black += val;
    }
  }
  return { white, black, queens };
}

export interface CapturedPiecesSummary {
  /** Pieces captured BY White (Black pieces missing). */
  whiteCaptured: PieceSymbol[];
  /** Pieces captured BY Black (White pieces missing). */
  blackCaptured: PieceSymbol[];
  /** Material advantage from White's perspective (positive = White up). */
  materialDiff: number;
}

const STARTING_COUNTS: Record<PieceSymbol, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

const CAPTURE_SORT_ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

export function getCapturedPieces(fen: string): CapturedPiecesSummary {
  const chess = new Chess(fen);
  const present: Record<PieceColor, Record<PieceSymbol, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };

  for (const row of chess.board()) {
    for (const piece of row) {
      if (piece) present[piece.color][piece.type]++;
    }
  }

  const whiteCaptured: PieceSymbol[] = [];
  const blackCaptured: PieceSymbol[] = [];
  for (const pieceType of CAPTURE_SORT_ORDER) {
    const missingBlack = Math.max(0, STARTING_COUNTS[pieceType] - present.b[pieceType]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(pieceType);
    const missingWhite = Math.max(0, STARTING_COUNTS[pieceType] - present.w[pieceType]);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(pieceType);
  }

  return {
    whiteCaptured,
    blackCaptured,
    materialDiff: computeMaterialBalance(chess).diff,
  };
}

/** Whether the played move is a genuine piece (or exchange) sacrifice. See `findSacrifice`. */
export function isPieceSacrifice(chessBefore: Chess, chessAfter: Chess, moveObj: Move): boolean {
  return findSacrifice(chessBefore, chessAfter, moveObj) !== null;
}

/** A piece the opponent can win by plain captures after the move (exchange-checked). */
function detectHangingFriendlyPiece(chessAfter: Chess): TacticalMotif | null {
  const worst = winnablePieces(new Chess(chessAfter.fen())).find((p) => p.type !== 'p' && p.gain >= 2);
  if (!worst) return null;
  return {
    kind: 'hanging_piece',
    summary: `leaves the ${PIECE_NAMES[worst.type]} on ${worst.square} without enough protection`,
    squares: [worst.square],
    targetPiece: PIECE_NAMES[worst.type],
  };
}

const IDEA_MOTIFS: Partial<Record<IdeaKind, TacticalMotif['kind']>> = {
  fork: 'fork',
  pin: 'pin',
  skewer: 'skewer',
  double_check: 'double_check',
  discovered_check: 'discovered_attack',
  discovered_attack: 'discovered_attack',
  trapped_piece: 'trapped_piece',
  removes_defender: 'removes_defender',
  mate_threat: 'mate_threat',
};

function detectPassedPawnPush(chessAfter: Chess, moveObj: Move): TacticalMotif | null {
  if (moveObj.piece !== 'p') return null;
  const mover = moveObj.color as PieceColor;
  const opp = otherColor(mover);
  const fileIdx = FILES.indexOf(moveObj.to[0]);
  const rank = Number(moveObj.to[1]);

  if (mover === 'w' && rank < 5) return null;
  if (mover === 'b' && rank > 4) return null;

  for (const row of chessAfter.board()) {
    for (const p of row) {
      if (!p || p.color !== opp || p.type !== 'p') continue;
      const pf = FILES.indexOf(p.square[0]);
      const pr = Number(p.square[1]);
      if (Math.abs(pf - fileIdx) <= 1) {
        if (mover === 'w' && pr > rank) return null;
        if (mover === 'b' && pr < rank) return null;
      }
    }
  }

  return {
    kind: 'passed_pawn',
    summary: `advances a dangerous passed pawn to ${moveObj.to}`,
    squares: [moveObj.to],
  };
}

export function detectTacticalMotifs(
  chessBefore: Chess,
  chessAfter: Chess,
  moveObj: Move,
  evalBefore: EvalScore,
  evalAfter: EvalScore,
  winPercentLoss: number,
  sacrificeFlag: boolean,
): TacticalMotif[] {
  const motifs: TacticalMotif[] = [];
  const mover = moveObj.color as PieceColor;

  if (chessAfter.isCheckmate()) {
    motifs.push({
      kind: 'checkmate',
      summary: 'delivers checkmate',
      squares: [moveObj.to],
    });
    return motifs;
  }

  if (isWinningMateFor(evalBefore, mover) && !isWinningMateFor(evalAfter, mover)) {
    motifs.push({
      kind: 'missed_mate',
      summary: 'missed a forced checkmate sequence',
    });
  } else if (isLosingMateFor(evalAfter, mover) && !isLosingMateFor(evalBefore, mover)) {
    motifs.push({
      kind: 'mate_threat',
      summary: 'allows a forced checkmate',
    });
  } else if (isWinningMateFor(evalAfter, mover) && !isWinningMateFor(evalBefore, mover)) {
    motifs.push({
      kind: 'mate_threat',
      summary: `forces checkmate in ${Math.abs(evalAfter.value)}`,
    });
  }

  if (moveObj.flags.includes('k') || moveObj.flags.includes('q')) {
    motifs.push({
      kind: 'castle',
      summary: moveObj.flags.includes('k') ? 'castles kingside for safety' : 'castles queenside',
      squares: [moveObj.to],
    });
  }

  if (moveObj.promotion) {
    motifs.push({
      kind: 'promotion',
      summary: `promotes a pawn to a ${PIECE_NAMES[moveObj.promotion]}`,
      squares: [moveObj.to],
      targetPiece: PIECE_NAMES[moveObj.promotion],
    });
  }

  if (chessAfter.inCheck()) {
    motifs.push({
      kind: 'check',
      summary: 'gives check',
      squares: [moveObj.to],
    });
  }

  if (sacrificeFlag && winPercentLoss <= 3.0) {
    const offer = findSacrifice(chessBefore, chessAfter, moveObj);
    const piece = PIECE_NAMES[offer?.type ?? moveObj.piece];
    motifs.push({
      kind: 'sacrifice',
      summary: `sacrifices the ${piece}`,
      squares: [offer?.square ?? moveObj.to],
      targetPiece: piece,
    });
  }

  if (winPercentLoss >= 8) {
    const hanging = detectHangingFriendlyPiece(chessAfter);
    if (hanging) {
      motifs.push({
        ...hanging,
        kind: winPercentLoss >= 18 ? 'blundered_piece' : 'hanging_piece',
      });
    }
  }

  if (winPercentLoss < 12) {
    const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;
    for (const idea of describeMove(chessBefore.fen(), uci)) {
      const kind = IDEA_MOTIFS[idea.kind];
      if (!kind || motifs.some((m) => m.kind === kind)) continue;
      const target = idea.squares.length > 1 ? chessAfter.get(idea.squares[1] as Square) : undefined;
      motifs.push({
        kind,
        summary: idea.text,
        squares: idea.squares,
        ...(target ? { targetPiece: PIECE_NAMES[target.type] } : {}),
      });
    }
  }

  // Only a piece that can't be won back counts as free: an even recapture is not a tactic.
  if (moveObj.captured && PIECE_VALUES[moveObj.captured] >= 3) {
    const cost = exchangeOn(new Chess(chessAfter.fen()), moveObj.to as Square)?.gain ?? 0;
    if (cost === 0 && chessBefore.attackers(moveObj.to as Square, otherColor(mover)).length === 0) {
      motifs.push({
        kind: 'free_capture',
        summary: `captures an undefended ${PIECE_NAMES[moveObj.captured]}`,
        squares: [moveObj.to],
        targetPiece: PIECE_NAMES[moveObj.captured],
      });
    }
  }

  const passed = detectPassedPawnPush(chessAfter, moveObj);
  if (passed && winPercentLoss < 10) motifs.push(passed);

  return motifs;
}
