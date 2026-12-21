import { Chess } from 'chess.js';
import type { GamePhaseName, MoveClassification, MoveReview, PhaseGrade } from '@/shared/types';
import { computeGameAccuracy } from './accuracy';
import { computeNonPawnMaterial } from './tactics';

/**
 * Chess.com grades a phase with a move-type icon. A phase is never "brilliant": that badge is
 * for a single sacrifice, so the scale tops out at Great.
 * The grade is strict: high thresholds, and capped by the phase's worst move. A side whose
 * phase was all book moves gets the Book icon.
 */
function accuracyToGrade(acc: number): MoveClassification {
  if (acc >= 98.5) return 'great';
  if (acc >= 94) return 'best';
  if (acc >= 87) return 'excellent';
  if (acc >= 77) return 'good';
  if (acc >= 65) return 'inaccuracy';
  if (acc >= 50) return 'mistake';
  return 'blunder';
}

const GRADE_ORDER: MoveClassification[] = [
  'blunder',
  'mistake',
  'inaccuracy',
  'good',
  'excellent',
  'best',
  'great',
];

/** A phase can't grade far above its worst move: one blunder caps it at Mistake, and so on. */
function errorCap(moves: MoveReview[]): MoveClassification {
  if (moves.some((m) => m.classification === 'blunder')) return 'mistake';
  if (moves.some((m) => m.classification === 'mistake' || m.classification === 'miss')) return 'inaccuracy';
  if (moves.some((m) => m.classification === 'inaccuracy')) return 'good';
  return 'great';
}

function lowerGrade(a: MoveClassification, b: MoveClassification): MoveClassification {
  return GRADE_ORDER.indexOf(a) <= GRADE_ORDER.indexOf(b) ? a : b;
}

function phaseGrade(moves: MoveReview[]): { accuracy: number | null; grade: MoveClassification | null } {
  if (moves.length === 0) return { accuracy: null, grade: null };
  const played = moves.filter((m) => m.classification !== 'book');
  if (played.length === 0) return { accuracy: 100, grade: 'book' };
  const accuracy = computeGameAccuracy(
    played.map((m) => m.accuracy),
    played.map((m) => m.winPercentBefore),
  );
  return { accuracy, grade: lowerGrade(accuracyToGrade(accuracy), errorCap(played)) };
}

/**
 * Determines the game phase (`opening` | `middlegame` | `endgame`) for each move ply.
 */
export function detectMovePhases(moves: Array<{ ply: number; fenAfter: string; inBook: boolean }>): GamePhaseName[] {
  if (moves.length === 0) return [];

  let endgameStartIndex = moves.length;
  let middlegameStartIndex = moves.length;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const chess = new Chess(move.fenAfter);
    const { white, black, queens } = computeNonPawnMaterial(chess);

    if (middlegameStartIndex === moves.length) {
      if (!move.inBook && move.ply >= 10) {
        middlegameStartIndex = i;
      } else if (move.ply >= 20) {
        middlegameStartIndex = i;
      }
    }

    if (endgameStartIndex === moves.length && move.ply >= 16) {
      if ((white <= 13 && black <= 13) || (queens === 0 && white <= 16 && black <= 16)) {
        endgameStartIndex = i;
      }
    }
  }

  // Ensure phases advance monotonically
  if (endgameStartIndex < middlegameStartIndex) {
    middlegameStartIndex = endgameStartIndex;
  }

  return moves.map((_, idx) => {
    if (idx < middlegameStartIndex) return 'opening';
    if (idx < endgameStartIndex) return 'middlegame';
    return 'endgame';
  });
}

/**
 * Summarizes accuracy and badge grades per game phase for White and Black.
 */
export function segmentGamePhases(moves: MoveReview[]): PhaseGrade[] {
  const phaseOrder: GamePhaseName[] = ['opening', 'middlegame', 'endgame'];
  const grades: PhaseGrade[] = [];

  for (const phase of phaseOrder) {
    const phaseMoves = moves.filter((m) => m.phase === phase);
    if (phaseMoves.length === 0) continue;

    const white = phaseGrade(phaseMoves.filter((m) => m.color === 'w'));
    const black = phaseGrade(phaseMoves.filter((m) => m.color === 'b'));

    grades.push({
      phase,
      whiteAccuracy: white.accuracy,
      blackAccuracy: black.accuracy,
      whiteGrade: white.grade,
      blackGrade: black.grade,
      startPly: phaseMoves[0].ply,
      endPly: phaseMoves[phaseMoves.length - 1].ply,
    });
  }

  return grades;
}
