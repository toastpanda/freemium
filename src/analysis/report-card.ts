import type { MoveClassification, MoveReview, PieceColor, ReportCardArea, ReportCardRow } from '@/shared/types';
import { gradeMoves } from './phases';

const AREAS: ReportCardArea[] = ['opening', 'tactics', 'strategy', 'endgame'];

const TACTICAL_CLASSES = new Set<MoveClassification>(['brilliant', 'great', 'tricky', 'miss']);
const TACTICAL_MOTIFS = new Set([
  'fork', 'pin', 'skewer', 'sacrifice', 'mate_threat', 'missed_mate', 'checkmate', 'discovered_attack',
  'double_check', 'trapped_piece', 'removes_defender', 'free_capture', 'hanging_piece', 'blundered_piece',
]);
/** One move this much better than the rest means there was something concrete to see. */
const SHARP_GAP = 10;

/** Whether a move was decided by calculation (tactics) rather than by plans (strategy). */
export function isTacticalMoment(m: MoveReview): boolean {
  if (TACTICAL_CLASSES.has(m.classification)) return true;
  if (m.motifs.some((x) => TACTICAL_MOTIFS.has(x.kind))) return true;
  return m.secondBestWinPercent !== undefined && m.winPercentBefore - m.secondBestWinPercent >= SHARP_GAP;
}

export function areaOf(m: MoveReview): ReportCardArea {
  if (m.phase === 'opening') return 'opening';
  if (isTacticalMoment(m)) return 'tactics';
  return m.phase === 'endgame' ? 'endgame' : 'strategy';
}

/**
 * Chess.com's report card: the opening and the endgame, and the middlegame split into tactics and
 * strategy. Tactics are counted wherever they happen after the opening, and a tactical endgame
 * move counts for both. Areas nobody reached are left out.
 */
export function buildReportCard(moves: MoveReview[]): ReportCardRow[] {
  const inArea = (m: MoveReview, area: ReportCardArea) =>
    area === 'endgame' ? m.phase === 'endgame' : areaOf(m) === area;
  const grade = (area: ReportCardArea, color: PieceColor) =>
    gradeMoves(moves.filter((m) => m.color === color && inArea(m, area))).grade;
  return AREAS.map((area) => ({ area, whiteGrade: grade(area, 'w'), blackGrade: grade(area, 'b') })).filter(
    (row) => row.whiteGrade !== null || row.blackGrade !== null,
  );
}
