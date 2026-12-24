import { Chess } from 'chess.js';
import { describeMove, materialOverLine, type IdeaKind } from '@/analysis/ideas';
import { buildGameReview, extractFensFromPgn } from '@/analysis/review-builder';
import type { EngineClient } from '@/engine/engine-client';
import type { GameReviewReport, MoveReview, OpenReviewSettings, PieceColor } from '@/shared/types';
import { toExtracted, type PlayedGame } from './games';
import type { CheckedGame, Tactic } from './stats';

/** Quicker than a full review (depth 16): enough for averages over many games. */
export const CHECK_DEPTH = 12;

const TACTIC_OF: Partial<Record<IdeaKind, Tactic>> = {
  fork: 'Forks',
  pin: 'Pins and skewers',
  skewer: 'Pins and skewers',
};

/** Which tactic the position held for the player, going by the engine's best move. */
function chanceIn(m: MoveReview): Tactic | null {
  const { evalBefore: e, color } = m;
  if (e.type === 'mate') {
    const mateIn = color === 'w' ? e.value : -e.value;
    if (mateIn === 1) return 'Mate in one';
    return mateIn === 2 || mateIn === 3 ? 'Mate in two or three' : null;
  }
  // Only a tactic that wins something counts as a chance.
  if ((materialOverLine(m.fenBefore, m.bestLineUci) ?? 0) < 2) return null;
  for (const idea of describeMove(m.fenBefore, m.bestMoveUci)) {
    const tactic = TACTIC_OF[idea.kind];
    if (tactic) return tactic;
  }
  const best = new Chess(m.fenBefore).get(m.bestMoveUci.slice(2, 4) as Parameters<Chess['get']>[0]);
  return best ? 'Free pieces' : null;
}

/** Taken: the mate was kept (or given), or the move played was about as good as the best one. */
function wasTaken(m: MoveReview, tactic: Tactic): boolean {
  if (tactic === 'Mate in one') return m.san.endsWith('#');
  if (tactic === 'Mate in two or three') {
    return m.san.endsWith('#') || (m.evalAfter.type === 'mate' && m.evalAfter.value > 0 === (m.color === 'w'));
  }
  return m.winPercentLoss < 5;
}

export function summarizeCheck(id: string, report: GameReviewReport, color: PieceColor): CheckedGame {
  const tactics: CheckedGame['tactics'] = {};
  for (const m of report.moves) {
    if (m.color !== color || m.isForced || m.classification === 'book') continue;
    const tactic = chanceIn(m);
    if (!tactic) continue;
    const [taken, chances] = tactics[tactic] ?? [0, 0];
    tactics[tactic] = [taken + (wasTaken(m, tactic) ? 1 : 0), chances + 1];
  }
  const phases: CheckedGame['phases'] = { opening: null, middlegame: null, endgame: null };
  for (const p of report.phases) {
    const [accuracy, grade] = color === 'w' ? [p.whiteAccuracy, p.whiteGrade] : [p.blackAccuracy, p.blackGrade];
    if (grade !== 'book') phases[p.phase] = accuracy;
  }
  return { id, accuracy: color === 'w' ? report.whiteAccuracy : report.blackAccuracy, phases, tactics };
}

export async function checkGame(
  engine: EngineClient,
  game: PlayedGame,
  settings: OpenReviewSettings,
  signal: AbortSignal,
): Promise<CheckedGame> {
  const { fens, moves } = extractFensFromPgn(game.pgn);
  const evals = await engine.analyzeGame({
    fens,
    depth: CHECK_DEPTH,
    multipv: 1,
    workerCount: settings.workerCount,
    useLichessCloud: false,
    playedMovesUci: moves.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`),
    engineVariant: settings.engineVariant,
    signal,
    onProgress: () => {},
  });
  return summarizeCheck(game.id, buildGameReview(toExtracted(game), evals, CHECK_DEPTH), game.color);
}

/* ---- Kept between visits, so each game is only checked once ---- */

/** Bump when the accuracy maths or the tactics above change. */
const CHECK_VERSION = 1;
const STORE = 'checks';

interface StoredCheck extends CheckedGame {
  key: string;
}

const keyOf = (g: PlayedGame) => `v${CHECK_VERSION}:${g.id}:${g.color}`;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('openreview-insights', 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savedChecks(games: PlayedGame[]): Promise<Map<string, CheckedGame>> {
  const out = new Map<string, CheckedGame>();
  const db = await openDb();
  if (!db) return out;
  const wanted = new Set(games.map(keyOf));
  await new Promise<void>((resolve) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    req.onsuccess = () => {
      for (const c of req.result as StoredCheck[]) if (wanted.has(c.key)) out.set(c.id, c);
      resolve();
    };
    req.onerror = () => resolve();
  });
  db.close();
  return out;
}

export async function saveCheck(game: PlayedGame, check: CheckedGame): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ ...check, key: keyOf(game) } satisfies StoredCheck);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}
