import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { findSacrifice } from '@/analysis/exchange';
import { describeMove, type IdeaKind } from '@/analysis/ideas';
import { computeMaterialBalance, computeNonPawnMaterial } from '@/analysis/tactics';
import type { ExtractedGame, GameReviewReport, MoveClassification, MoveReview, PieceColor } from '@/shared/types';
import { SKILLS } from './catalog';
import { isUnlocked } from './progress';
import type { SkillAward, SkillId, SkillProgress } from './types';

/** Only moves rated Good or better earn a point. */
const EARNS = new Set<MoveClassification>(['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book']);

/** A game can earn points for this long after it ends. */
export const SKILL_WINDOW_MS = 48 * 3600 * 1000;

/** When a move shows several Skills, the rarest one takes the point. */
const PRIORITY: SkillId[] = [
  'queen-sacrifice', 'brilliant-sacrifice', 'queen-checkmate', 'rook-checkmate', 'checkmates', 'double-checks',
  'traps-pieces', 'removes-defenders', 'discovered-attacks', 'skewers', 'forks', 'mate-threats', 'pins',
  'promotions', 'king-pawn-endgames', 'rook-endgames', 'queen-endgames', 'minor-endgames',
  'free-pieces', 'completes-development', 'connects-rooks', 'fianchettos', 'castles', 'good-trades', 'recaptures',
  'strikes-at-center', 'seventh-rank', 'outposts', 'defends-pieces', 'open-files', 'passed-pawns', 'active-king',
  'pawns-in-center', 'develops-pieces', 'checks', 'captures',
];

const IDEA_SKILLS: Partial<Record<IdeaKind, SkillId>> = {
  fork: 'forks',
  pin: 'pins',
  skewer: 'skewers',
  double_check: 'double-checks',
  discovered_check: 'discovered-attacks',
  discovered_attack: 'discovered-attacks',
  removes_defender: 'removes-defenders',
  trapped_piece: 'traps-pieces',
  mate_threat: 'mate-threats',
  recapture: 'recaptures',
  develops: 'develops-pieces',
  outpost: 'outposts',
  seventh_rank: 'seventh-rank',
  passed_pawn: 'passed-pawns',
  king_activity: 'active-king',
  opposition: 'active-king',
  promotion: 'promotions',
  defends: 'defends-pieces',
};

const CENTER = ['d4', 'e4', 'd5', 'e5'];
const file = (sq: string) => sq.charCodeAt(0) - 97;

function squaresOf(chess: Chess, color: PieceColor, type: PieceSymbol): Square[] {
  return chess
    .board()
    .flat()
    .filter((p) => p && p.color === color && p.type === type)
    .map((p) => p!.square);
}

function rooksConnected(chess: Chess, color: PieceColor): boolean {
  const home = color === 'w' ? '1' : '8';
  const [a, b] = squaresOf(chess, color, 'r').filter((sq) => sq[1] === home);
  if (!a || !b) return false;
  const [lo, hi] = [file(a), file(b)].sort((x, y) => x - y);
  for (let f = lo + 1; f < hi; f++) if (chess.get(`${String.fromCharCode(97 + f)}${home}` as Square)) return false;
  return true;
}

/** Every remaining minor piece is off its home square and the king has left the middle. */
function isDeveloped(chess: Chess, color: PieceColor): boolean {
  const home = color === 'w' ? '1' : '8';
  const minors = [...squaresOf(chess, color, 'n'), ...squaresOf(chess, color, 'b')];
  if (minors.length < 3) return false;
  const asleep = (['b', 'g'] as const).some((f) => chess.get(`${f}${home}` as Square)?.type === 'n' && chess.get(`${f}${home}` as Square)?.color === color)
    || (['c', 'f'] as const).some((f) => chess.get(`${f}${home}` as Square)?.type === 'b' && chess.get(`${f}${home}` as Square)?.color === color);
  const king = squaresOf(chess, color, 'k')[0];
  return !asleep && king !== `e${home}` && king !== `d${home}`;
}

type EndgameSkill = 'king-pawn-endgames' | 'rook-endgames' | 'queen-endgames' | 'minor-endgames';

/** Which kind of endgame a position is, by the pieces left besides kings and pawns. */
export function endgameKind(chess: Chess): EndgameSkill | null {
  const left = new Set<PieceSymbol>();
  let pawns = 0;
  for (const p of chess.board().flat()) {
    if (!p || p.type === 'k') continue;
    if (p.type === 'p') pawns++;
    else left.add(p.type);
  }
  if (left.size === 0) return pawns > 0 ? 'king-pawn-endgames' : null;
  if (left.size === 1 && left.has('r')) return 'rook-endgames';
  if (left.size === 1 && left.has('q')) return 'queen-endgames';
  if (!left.has('q') && !left.has('r')) return 'minor-endgames';
  return null;
}

/** The mate needs the king: lift it off the board and some escape square opens up. */
function kingHelpsMate(after: Chess, color: PieceColor): boolean {
  const king = squaresOf(after, color, 'k')[0];
  const them = color === 'w' ? 'b' : 'w';
  const target = squaresOf(after, them, 'k')[0];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      const f = file(target) + df;
      const r = Number(target[1]) + dr;
      if ((!df && !dr) || f < 0 || f > 7 || r < 1 || r > 8) continue;
      const sq = `${String.fromCharCode(97 + f)}${r}` as Square;
      if (after.get(sq)?.color === them) continue;
      const guards = after.attackers(sq, color);
      if (guards.length === 1 && guards[0] === king) return true;
    }
  }
  return false;
}

/** Every Skill a move shows, whether or not it is unlocked. */
export function skillsShownBy(report: Pick<GameReviewReport, 'moves' | 'game'>, index: number): SkillId[] {
  const move = report.moves[index];
  if (!move || !EARNS.has(move.classification)) return [];
  const { color } = move;
  const before = new Chess(move.fenBefore);
  const after = new Chess(move.fenAfter);
  const played = new Chess(move.fenBefore).move({ from: move.from, to: move.to, promotion: move.uci[4] });
  const prev = report.moves[index - 1];
  const ideas = describeMove(move.fenBefore, move.uci, prev ? { to: prev.to, captured: prev.san.includes('x') } : undefined);
  const found = new Set<SkillId>();
  const won = report.game.result === (color === 'w' ? '1-0' : '0-1');
  const endgame = endgameKind(before);

  if (played.captured) found.add('captures');
  if (after.inCheck()) found.add('checks');
  if (played.isKingsideCastle() || played.isQueensideCastle()) found.add('castles');
  if (after.isCheckmate()) {
    found.add('checkmates');
    const { white, black } = computeNonPawnMaterial(after);
    const mine = color === 'w' ? white : black;
    if (move.phase === 'endgame' && mine <= 9 && kingHelpsMate(after, color)) {
      if (squaresOf(after, color, 'q').length === 1) found.add('queen-checkmate');
      else if (squaresOf(after, color, 'r').length > 0) found.add('rook-checkmate');
    }
  }
  for (const idea of ideas) {
    const skill = IDEA_SKILLS[idea.kind];
    if (skill) found.add(skill);
    if (idea.kind === 'open_file' && idea.text.includes('open') && !idea.text.includes('half-open')) found.add('open-files');
    if (idea.kind === 'wins_material' && idea.text.endsWith('for free') && played.captured && played.captured !== 'p') found.add('free-pieces');
    if (idea.kind === 'trade' && played.captured) {
      const { diff } = computeMaterialBalance(before);
      if ((color === 'w' ? diff : -diff) >= 3) found.add('good-trades');
    }
  }
  if (move.classification === 'brilliant') {
    const offer = findSacrifice(before, after, played);
    if (offer) found.add(offer.type === 'q' ? 'queen-sacrifice' : 'brilliant-sacrifice');
  }
  if (move.phase === 'opening' || move.ply <= 24) {
    if (played.piece === 'p' && !played.captured) {
      if (CENTER.includes(move.to)) found.add('pawns-in-center');
      const step = color === 'w' ? 1 : -1;
      const hits = [-1, 1].map((d) => `${String.fromCharCode(move.to.charCodeAt(0) + d)}${Number(move.to[1]) + step}`);
      const foe = color === 'w' ? 'b' : 'w';
      if (hits.some((sq) => CENTER.includes(sq) && after.get(sq as Square)?.type === 'p' && after.get(sq as Square)?.color === foe)) {
        found.add('strikes-at-center');
      }
    }
    if (played.piece === 'b' && (color === 'w' ? ['b2', 'g2'] : ['b7', 'g7']).includes(move.to) && 'cf'.includes(move.from[0])) {
      found.add('fianchettos');
    }
  }
  if (move.ply <= 50) {
    if (rooksConnected(after, color) && !rooksConnected(before, color)) found.add('connects-rooks');
    if (isDeveloped(after, color) && !isDeveloped(before, color)) found.add('completes-development');
  }
  // An endgame counts once it's won, on your last move in it.
  if (won && endgame) {
    const later = report.moves.slice(index + 1).some((m) => m.color === color);
    if (!later) found.add(endgame);
  }
  return PRIORITY.filter((id) => found.has(id));
}

/** When the game ended, from its PGN. Null when the PGN doesn't say. */
export function gameEndTime(game: Pick<ExtractedGame, 'pgn' | 'date'>): number | null {
  const tag = (name: string) => new RegExp(`\\[${name} "([^"]*)"\\]`).exec(game.pgn)?.[1];
  const at = (date?: string, time?: string): number | null => {
    const d = date && /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(date);
    if (!d) return null;
    const clock = time ? (/^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(time) ?? null) : null;
    // Only a day: count it from the day's end.
    return Date.UTC(+d[1], +d[2] - 1, +d[3], clock ? +clock[1] : 23, clock ? +clock[2] : 59, clock?.[3] ? +clock[3] : 0);
  };
  const end = tag('EndTime');
  // "EndTime" carries a time zone name such as "13:05:12 PST"; only GMT/UTC ones are exact.
  if (tag('EndDate') && end && (/GMT|UTC/.test(end) || !/[A-Z]/.test(end))) return at(tag('EndDate'), end);
  return at(tag('UTCDate'), tag('UTCTime')) ?? at(tag('EndDate') ?? tag('Date')) ?? at(game.date);
}

/**
 * The moves of this game that still have a point to give: yours, recent, not claimed yet, and for
 * an unlocked Skill you haven't mastered. One point per move.
 */
export function availableAwards(
  report: GameReviewReport,
  progress: SkillProgress,
  options: { now?: number; anyAge?: boolean } = {},
): SkillAward[] {
  const { userColor } = report.game;
  if (!userColor) return [];
  if (!options.anyAge) {
    const ended = gameEndTime(report.game);
    if (ended === null || (options.now ?? Date.now()) - ended > SKILL_WINDOW_MS) return [];
  }
  const claimed = new Set(progress.claimed[report.gameKey] ?? []);
  const points = { ...progress.points };
  const awards: SkillAward[] = [];
  report.moves.forEach((move: MoveReview, i) => {
    if (move.color !== userColor || claimed.has(move.ply)) return;
    const skill = skillsShownBy(report, i).find((id) => {
      const def = SKILLS.find((s) => s.id === id)!;
      return isUnlocked(id, progress) && (points[id] ?? 0) < def.target;
    });
    if (!skill) return;
    points[skill] = (points[skill] ?? 0) + 1;
    awards.push({ ply: move.ply, skill });
  });
  return awards;
}
