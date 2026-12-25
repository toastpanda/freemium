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
import { buildReportCard } from './report-card';
import { buildTakeaways } from './takeaways';
import { detectTacticalMotifs, isPieceSacrifice } from './tactics';
import { gameOverLabel } from './terminal';
import { isTrickyIdea } from './tricky';
import { evalToPlayerWinPercent } from './win-probability';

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
    const accuracy = computeMoveAccuracy(evalBefore, evalAfter, color, (color === 'w' ? game.white : game.black).rating);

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

    const isRecapture = Boolean(
      moveObj.captured && i > 0 && verboseMoves[i - 1].captured && verboseMoves[i - 1].to === moveObj.to,
    );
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
      isRecapture,
      isCheckmate,
      rating: (color === 'w' ? game.white : game.black).rating,
      isTrickyIdea: () =>
        isTrickyIdea({ before: chessBefore, after: chessAfter, move: moveObj, bestMoveUci, isRecapture }),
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
      replyUci: rawEvals[i + 1]?.lines[0]?.pvUci.slice(0, 6),
      clock: game.clocks?.[i] ?? clockMatches[i],
    };

    const { headline, comment } = generateLocalCoachComment(partialMove, {
      replyUci: rawEvals[i + 1]?.lines[0]?.pvUci,
      userColor: game.userColor,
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

  const whiteAccuracy = computeGameAccuracy(whiteMoves.map((m) => m.accuracy));
  const blackAccuracy = computeGameAccuracy(blackMoves.map((m) => m.accuracy));

  const whiteEstimatedRating = estimateGameRating(whiteAccuracy, {
    playerRating: game.white.rating,
    opponentRating: game.black.rating,
    moveCount: whiteMoves.length,
  });
  const blackEstimatedRating = estimateGameRating(blackAccuracy, {
    playerRating: game.black.rating,
    opponentRating: game.white.rating,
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
    reportCard: buildReportCard(reviewMoves),
    takeaways: buildTakeaways(reviewMoves, game.userColor),
  };

  return {
    ...reportWithoutSummary,
    localSummary: generateLocalGameSummary(reportWithoutSummary),
  };
}
