import { Chess, type Move } from 'chess.js';
import { generateLocalCoachComment, generateLocalGameSummary } from '@/coach/local-coach';
import { createEmptyClassificationCounts } from '@/shared/constants';
import type {
  EvalScore,
  ExtractedGame,
  GameReviewReport,
  MoveReview,
  OpeningInfo,
  PieceColor,
  PositionEval,
} from '@/shared/types';
import { computeGameAccuracy, computeMoveAccuracy } from './accuracy';
import { classifyMove } from './classifier';
import { isBookPosition, lookupOpeningByFen } from './eco-book';
import { detectMovePhases, segmentGamePhases } from './phases';
import { estimateGameRating } from './rating-estimator';
import { reconcileEvals } from './reconcile';
import { detectTacticalMotifs, isPieceSacrifice } from './tactics';
import { gameOverLabel } from './terminal';
import { evalToPlayerFlatPercent, evalToPlayerWinPercent } from './win-probability';

/**
 * How decided a position is, 0 (contested) to 1 (won or lost), from the mover's win %. It ramps up
 * between 20% and 5% (and 80% and 95%), so nothing jumps when a game crosses a threshold.
 */
export function decidedness(winPercent: number): number {
  const edge = Math.min(winPercent, 100 - winPercent);
  const t = Math.min(1, Math.max(0, (DECIDED_FROM - edge) / (DECIDED_FROM - DECIDED_FULL)));
  return t * t * (3 - 2 * t);
}
const DECIDED_FROM = 20;
const DECIDED_FULL = 5;

/**
 * Extracts all FEN positions (start position + after each ply) from a PGN string.
 */
export function extractFensFromPgn(pgn: string): {
  fens: string[];
  moves: Move[];
  clocks: Array<string | undefined>;
} {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const verboseMoves = chess.history({ verbose: true });

  // Extract inline PGN clock annotations if present ([%clk 0:02:58.4])
  const clockMatches = Array.from(pgn.matchAll(/\[%clk\s+([0-9:.]+)\]/g)).map((m) => m[1]);
  const clocks: Array<string | undefined> = verboseMoves.map((_, i) => clockMatches[i]);

  const startFen = chess.getHeaders()['FEN'] || new Chess().fen();
  const replay = new Chess(startFen);
  const fens: string[] = [replay.fen()];
  for (const m of verboseMoves) {
    replay.move(m);
    fens.push(replay.fen());
  }

  return { fens, moves: verboseMoves, clocks };
}

/**
 * Converts a sequence of UCI moves to SAN starting from `fen`.
 */
export function convertUciLineToSan(fen: string, pvUci: string[], maxMoves = 8): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci.slice(0, maxMoves)) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const res = chess.move({ from, to, promotion });
      if (!res) break;
      sans.push(res.san);
    } catch {
      break;
    }
  }
  return sans;
}

function getTopScore(posEval: PositionEval | undefined, fallback: EvalScore): EvalScore {
  const top = posEval?.lines.find((l) => l.multipv === 1) ?? posEval?.lines[0];
  return top ? top.score : fallback;
}

export interface BuildGameReviewOptions {
  engineLabel?: string;
  engineVariant?: 'full' | 'lite' | 'remote';
}

/**
 * Builds a complete Chess.com-style GameReviewReport from an ExtractedGame and
 * per-ply PositionEval array (length = moves.length + 1).
 */
export function buildGameReview(
  game: ExtractedGame,
  rawEvals: PositionEval[],
  depth: number,
  gameKey?: string,
  options?: BuildGameReviewOptions,
): GameReviewReport {
  const parser = new Chess();
  parser.loadPgn(game.pgn);
  const verboseMoves = parser.history({ verbose: true });
  const evalsByPly = reconcileEvals(
    rawEvals,
    verboseMoves.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`),
  );
  const startFen = parser.getHeaders()['FEN'] || new Chess().fen();
  const clockMatches = Array.from(game.pgn.matchAll(/\[%clk\s+([0-9:.]+)\]/g)).map((m) => m[1]);

  const replay = new Chess(startFen);
  let lastOpening: OpeningInfo | undefined;

  const bookFlags: boolean[] = [];
  const tempMoves: Array<{
    ply: number;
    moveObj: (typeof verboseMoves)[number];
    fenBefore: string;
    fenAfter: string;
    legalMoveCount: number;
    opening?: OpeningInfo;
    inBook: boolean;
  }> = [];

  for (let i = 0; i < verboseMoves.length; i++) {
    const moveObj = verboseMoves[i];
    const fenBefore = replay.fen();
    const legalMoveCount = replay.moves().length;
    replay.move(moveObj);
    const fenAfter = replay.fen();
    const opening = lookupOpeningByFen(fenAfter);
    if (opening) lastOpening = opening;
    // Any position on a known line is theory (Book), not only the ones an opening is named at.
    const inBook = Boolean(opening) || isBookPosition(fenAfter);
    bookFlags.push(inBook);
    tempMoves.push({
      ply: i + 1,
      moveObj,
      fenBefore,
      fenAfter,
      legalMoveCount,
      opening: opening ?? lastOpening,
      inBook,
    });
  }

  const phasesByPly = detectMovePhases(
    tempMoves.map((m) => ({ ply: m.ply, fenAfter: m.fenAfter, inBook: m.inBook })),
  );

  const counts = {
    w: createEmptyClassificationCounts(),
    b: createEmptyClassificationCounts(),
  };

  const reviewMoves: MoveReview[] = [];
  const defaultEval: EvalScore = { type: 'cp', value: 20 };

  for (let i = 0; i < tempMoves.length; i++) {
    const item = tempMoves[i];
    const { moveObj, fenBefore, fenAfter, ply, legalMoveCount, inBook } = item;
    const color = moveObj.color as PieceColor;
    const playedUci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;

    const beforeEvalObj = evalsByPly[i];
    const afterEvalObj = evalsByPly[i + 1];

    const bestLine =
      beforeEvalObj?.lines.find((l) => l.multipv === 1) ?? beforeEvalObj?.lines[0];
    const secondLine = beforeEvalObj?.lines.find((l) => l.multipv === 2);

    const evalBefore = getTopScore(beforeEvalObj, defaultEval);
    let evalAfter: EvalScore;
    const isCheckmate = new Chess(fenAfter).isCheckmate();
    // The last position of a drawn game can be a repetition, which its FEN alone doesn't show.
    const endedInDraw =
      i === tempMoves.length - 1 && game.result === '1/2-1/2' && parser.isDraw();
    if (isCheckmate) {
      // Represent checkmate cleanly as winning mate for the side that delivered it
      evalAfter = { type: 'mate', value: color === 'w' ? 1 : -1 };
    } else if (endedInDraw || new Chess(fenAfter).isDraw()) {
      evalAfter = { type: 'cp', value: 0 };
    } else {
      evalAfter = getTopScore(afterEvalObj, evalBefore);
    }

    const winPercentBefore = evalToPlayerWinPercent(evalBefore, color);
    const winPercentAfter = evalToPlayerWinPercent(evalAfter, color);
    const winPercentLoss = Math.max(0, winPercentBefore - winPercentAfter);
    // In a decided position the normal curve barely moves, so also measure the move on the
    // flatter curve (accuracy only; classification keeps the standard win-% loss).
    const flatLoss = Math.max(
      0,
      evalToPlayerFlatPercent(evalBefore, color) - evalToPlayerFlatPercent(evalAfter, color),
    );
    const accuracy = computeMoveAccuracy(
      Math.max(winPercentLoss, flatLoss * decidedness(winPercentBefore)),
    );

    const chessBefore = new Chess(fenBefore);
    const chessAfter = new Chess(fenAfter);
    const sacrificeFlag = isPieceSacrifice(chessBefore, chessAfter, moveObj);

    const bestMoveUci = bestLine?.pvUci[0] ?? playedUci;
    const bestLineUci = bestLine?.pvUci ?? [bestMoveUci];
    const bestLineSan =
      bestLine?.pvSan && bestLine.pvSan.length > 0
        ? bestLine.pvSan
        : convertUciLineToSan(fenBefore, bestLineUci, 8);
    const bestMoveSan = bestLineSan[0] ?? moveObj.san;

    const classification = classifyMove({
      ply,
      color,
      playedUci,
      bestMoveUci,
      evalBefore,
      evalAfter,
      secondBestScore: secondLine?.score,
      legalMoveCount,
      inBook,
      isSacrifice: sacrificeFlag,
      isRecapture: Boolean(
        moveObj.captured && i > 0 && verboseMoves[i - 1].captured && verboseMoves[i - 1].to === moveObj.to,
      ),
      isCheckmate,
    });

    counts[color][classification]++;

    const motifs = detectTacticalMotifs(
      chessBefore,
      chessAfter,
      moveObj,
      evalBefore,
      evalAfter,
      winPercentLoss,
      sacrificeFlag,
    );

    const partialMove: Omit<MoveReview, 'localCoachHeadline' | 'localCoachComment'> = {
      ply,
      moveNumber: Math.floor((ply + 1) / 2),
      color,
      san: moveObj.san,
      uci: playedUci,
      from: moveObj.from,
      to: moveObj.to,
      fenBefore,
      fenAfter,
      evalBefore,
      evalAfter,
      winPercentBefore,
      winPercentAfter,
      winPercentLoss,
      accuracy,
      classification,
      bestMoveUci,
      bestMoveSan,
      bestLineUci,
      bestLineSan,
      secondBestWinPercent: secondLine
        ? evalToPlayerWinPercent(secondLine.score, color)
        : undefined,
      isForced: legalMoveCount === 1,
      gameOver: gameOverLabel(fenAfter) ?? (endedInDraw ? '½-½' : undefined),
      opening: item.opening,
      phase: phasesByPly[i] ?? 'middlegame',
      motifs,
      clock: game.clocks?.[i] ?? clockMatches[i],
    };

    const { headline, comment } = generateLocalCoachComment(partialMove, {
      replyUci: rawEvals[i + 1]?.lines[0]?.pvUci,
      previous:
        i > 0 ? { to: verboseMoves[i - 1].to, captured: Boolean(verboseMoves[i - 1].captured) } : undefined,
    });
    reviewMoves.push({
      ...partialMove,
      localCoachHeadline: headline,
      localCoachComment: comment,
    });
  }

  const whiteMoves = reviewMoves.filter((m) => m.color === 'w');
  const blackMoves = reviewMoves.filter((m) => m.color === 'b');

  // Opening-book moves are left out of accuracy. Against chess.com's own accuracies for 157 public
  // games this was the one change that helped on both train and held-out games (a small gain,
  // ~0.1 points mean error); see docs/PLAN.md §3.2.
  // With fewer than 5 moves left, one move would decide the whole score, so very short games
  // keep their book moves.
  const accuracyMoves = (moves: MoveReview[]) => {
    const played = moves.filter((m) => m.classification !== 'book');
    return played.length >= 5 ? played : moves;
  };
  const whiteScored = accuracyMoves(whiteMoves);
  const blackScored = accuracyMoves(blackMoves);
  const whiteAccuracy = computeGameAccuracy(
    whiteScored.map((m) => m.accuracy),
    whiteScored.map((m) => m.winPercentBefore),
  );
  const blackAccuracy = computeGameAccuracy(
    blackScored.map((m) => m.accuracy),
    blackScored.map((m) => m.winPercentBefore),
  );

  const whiteEstimatedRating = estimateGameRating(whiteAccuracy, {
    playerRating: game.white.rating,
    opponentRating: game.black.rating,
    blunders: counts.w.blunder,
    mistakes: counts.w.mistake,
    misses: counts.w.miss,
    moveCount: whiteMoves.length,
  });
  const blackEstimatedRating = estimateGameRating(blackAccuracy, {
    playerRating: game.black.rating,
    opponentRating: game.white.rating,
    blunders: counts.b.blunder,
    mistakes: counts.b.mistake,
    misses: counts.b.miss,
    moveCount: blackMoves.length,
  });

  const phases = segmentGamePhases(reviewMoves);
  const computedKey = gameKey ?? `${game.source}:${game.id}`;

  const reportWithoutSummary: Omit<GameReviewReport, 'localSummary'> = {
    gameKey: computedKey,
    analyzedAt: Date.now(),
    depth,
    game,
    moves: reviewMoves,
    opening: lastOpening,
    whiteAccuracy,
    blackAccuracy,
    whiteEstimatedRating,
    blackEstimatedRating,
    engineLabel: options?.engineLabel,
    engineVariant: options?.engineVariant,
    counts,
    phases,
  };

  return {
    ...reportWithoutSummary,
    localSummary: generateLocalGameSummary(reportWithoutSummary),
  };
}
