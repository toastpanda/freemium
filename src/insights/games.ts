import { Chess } from 'chess.js';
import { normalizeFenKey } from '@/analysis/eco-book';
import type { ExtractedGame, PieceColor } from '@/shared/types';

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily';
export type Outcome = 'won' | 'drawn' | 'lost';
export type Ending = 'Checkmate' | 'Resignation' | 'Time' | 'Draw' | 'Other';

/** One of the player's finished games, as Chess.com's public game list gives it. */
export interface PlayedGame {
  id: string;
  url: string;
  pgn: string;
  sans: string[];
  color: PieceColor;
  outcome: Outcome;
  ending: Ending;
  timeClass: TimeClass;
  timeControl: string;
  /** Milliseconds. */
  endedAt: number;
  rating: number;
  opponentRating: number;
  white: string;
  black: string;
  /** e.g. "Sicilian Defense" */
  opening: string;
}

interface PublicPlayer {
  username: string;
  rating: number;
  result: string;
}

export interface PublicGame {
  url: string;
  pgn?: string;
  rules: string;
  time_class: string;
  time_control: string;
  end_time: number;
  eco?: string;
  initial_setup?: string;
  white: PublicPlayer;
  black: PublicPlayer;
}

const API = 'https://api.chess.com/pub/player';
const DRAWS = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq';

/**
 * The opening's family from Chess.com's opening link. The link runs names and moves together with
 * no punctuation ("Caro-Kann-Defense-Advance-Variation-3...Bf5"), so cut after the word that ends
 * a family name.
 */
export function openingFamily(eco: string | undefined): string {
  const slug = decodeURIComponent(eco?.split('/openings/')[1] ?? '').replace(/-\d.*$/, '');
  if (!slug) return 'Other';
  const name = slug
    .replace(/-/g, ' ')
    .replace(/\b(Caro) (Kann)\b|\b(Nimzo) (Indian|Larsen)\b|\b(Semi) (Slav|Tarrasch)\b/, (w) => w.replace(' ', '-'))
    .replace(/\b(Queens|Kings|Bishops|Petrovs|Birds|Alekhines|Philidors|Larsens|Van t Kruijs)\b/g, (w) =>
      w === 'Van t Kruijs' ? "Van 't Kruijs" : w.replace(/s$/, "'s"),
    );
  const family = name.match(/^.*?\b(Defense|Gambit(?: (?:Accepted|Declined))?|Game|Opening|Attack|System|Variation)\b/);
  return family?.[0] ?? name;
}

function outcomeOf(mine: string): Outcome {
  if (mine === 'win') return 'won';
  return DRAWS.includes(mine) ? 'drawn' : 'lost';
}

function endingOf(mine: string, theirs: string): Ending {
  if (DRAWS.includes(mine)) return 'Draw';
  const loser = mine === 'win' ? theirs : mine;
  if (loser === 'checkmated') return 'Checkmate';
  if (loser === 'resigned') return 'Resignation';
  if (loser === 'timeout') return 'Time';
  return 'Other';
}

/** The moves of a PGN without checking them, which is far faster than replaying hundreds of games. */
export function sansOf(pgn: string): string[] {
  return pgn
    .replace(/^\s*\[[^\n]*\]\s*$/gm, '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\d+\.+/g, ' ')
    .replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, '')
    .split(/\s+/)
    .filter(Boolean);
}

/** Null for variants, odd starting positions, and games that ended before both sides moved. */
export function toPlayedGame(raw: PublicGame, username: string): PlayedGame | null {
  if (raw.rules !== 'chess' || !raw.pgn) return null;
  if (raw.initial_setup && !raw.initial_setup.startsWith(START)) return null;
  const me = username.toLowerCase();
  const color: PieceColor | null =
    raw.white.username.toLowerCase() === me ? 'w' : raw.black.username.toLowerCase() === me ? 'b' : null;
  if (!color) return null;
  const [mine, theirs] = color === 'w' ? [raw.white, raw.black] : [raw.black, raw.white];
  const sans = sansOf(raw.pgn);
  if (sans.length < 2) return null;
  return {
    id: raw.url.split('/').pop() ?? raw.url,
    url: raw.url,
    pgn: raw.pgn,
    sans,
    color,
    outcome: outcomeOf(mine.result),
    ending: endingOf(mine.result, theirs.result),
    timeClass: raw.time_class as TimeClass,
    timeControl: raw.time_control,
    endedAt: raw.end_time * 1000,
    rating: mine.rating,
    opponentRating: theirs.rating,
    white: raw.white.username,
    black: raw.black.username,
    opening: openingFamily(raw.eco),
  };
}

/** The shape the review code reads. */
export function toExtracted(g: PlayedGame): ExtractedGame {
  const other = g.color === 'w' ? 'b' : 'w';
  const rating = { [g.color]: g.rating, [other]: g.opponentRating } as Record<PieceColor, number>;
  const drawn = g.outcome === 'drawn';
  return {
    id: g.id,
    url: g.url,
    pgn: g.pgn,
    white: { username: g.white, rating: rating.w, color: 'w' },
    black: { username: g.black, rating: rating.b, color: 'b' },
    result: drawn ? '1/2-1/2' : (g.outcome === 'won') === (g.color === 'w') ? '1-0' : '0-1',
    timeControl: g.timeControl,
    timeClass: g.timeClass,
    userColor: g.color,
    isFinished: true,
    source: 'pub-api',
  };
}

export class PlayerNotFound extends Error {}

/** The months ("2026/12") that hold games from the last `days` days, newest first. */
export function monthsBack(days: number, now: Date): string[] {
  const from = new Date(now.getTime() - days * 86_400_000);
  const out: string[] = [];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const first = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1);
  while (d.getTime() >= first) {
    out.push(`${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    d.setUTCMonth(d.getUTCMonth() - 1);
  }
  return out;
}

/** Months already loaded on this page. A finished month never changes; the current one can. */
const loaded = new Map<string, { at: number; games: PlayedGame[] }>();

async function loadMonth(username: string, month: string, current: boolean, signal?: AbortSignal): Promise<PlayedGame[]> {
  const key = `${username.toLowerCase()}/${month}`;
  const hit = loaded.get(key);
  if (hit && (!current || Date.now() - hit.at < 60_000)) return hit.games;
  const res = await fetch(`${API}/${encodeURIComponent(username.toLowerCase())}/games/${month}`, { signal });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Chess.com answered ${res.status}`);
  const data = (await res.json()) as { games?: PublicGame[] };
  const games = (data.games ?? []).map((g) => toPlayedGame(g, username)).filter((g): g is PlayedGame => g !== null);
  loaded.set(key, { at: Date.now(), games });
  return games;
}

/**
 * The player's games from the last `days` days, newest first, from Chess.com's public game list.
 * One month at a time, as Chess.com asks. `onMonth` gets what has loaded so far.
 */
export async function loadGames(
  username: string,
  days: number,
  onMonth?: (games: PlayedGame[]) => void,
  signal?: AbortSignal,
): Promise<PlayedGame[]> {
  const player = await fetch(`${API}/${encodeURIComponent(username.toLowerCase())}`, { signal });
  if (player.status === 404) throw new PlayerNotFound(username);
  if (!player.ok) throw new Error(`Chess.com answered ${player.status}`);
  const now = new Date();
  const since = now.getTime() - days * 86_400_000;
  let games: PlayedGame[] = [];
  for (const [i, month] of monthsBack(days, now).entries()) {
    const found = await loadMonth(username, month, i === 0, signal);
    games = [...games, ...found.filter((g) => g.endedAt >= since)].sort((a, b) => b.endedAt - a.endedAt);
    onMonth?.(games);
  }
  return games;
}

export interface ExplorerMove {
  san: string;
  wdl: [number, number, number];
}

const wdlIndex: Record<Outcome, number> = { won: 0, drawn: 1, lost: 2 };

/**
 * What was played after `line` in these games, and how each move scored for the player. Games that
 * reached the same position by another move order count too, once indexPositions() has seen them.
 */
export function explore(games: PlayedGame[], line: string[]): ExplorerMove[] {
  const target = line.length > 0 ? keyAfter(line) : null;
  const moves = new Map<string, ExplorerMove>();
  for (const g of games) {
    let ply = line.every((san, i) => g.sans[i] === san) ? line.length : -1;
    if (ply < 0 && target) ply = (keyed.get(g)?.indexOf(target) ?? -1) + 1 || -1;
    const next = ply >= 0 ? g.sans[ply] : undefined;
    if (!next) continue;
    const m = moves.get(next) ?? { san: next, wdl: [0, 0, 0] };
    m.wdl[wdlIndex[g.outcome]]++;
    moves.set(next, m);
  }
  const total = (m: ExplorerMove) => m.wdl[0] + m.wdl[1] + m.wdl[2];
  return [...moves.values()].sort((a, b) => total(b) - total(a));
}

/** Other move orders are looked for in the first 12 moves of the newest 1000 games. */
const KEYED_PLIES = 24;
const KEYED_GAMES = 1000;
const keyed = new WeakMap<PlayedGame, string[]>();

/** Position after each of the first plies, without the move counters. */
function positionKeys(g: PlayedGame): string[] {
  const keys: string[] = [];
  const chess = new Chess();
  try {
    for (const san of g.sans.slice(0, KEYED_PLIES)) {
      chess.move(san);
      keys.push(normalizeFenKey(chess.fen()));
    }
  } catch {
    // An unreadable move ends the line there
  }
  return keys;
}

/** Replaying games is slow, so it's done a few at a time to keep the page responsive. */
export async function indexPositions(games: PlayedGame[], signal?: AbortSignal): Promise<void> {
  const todo = games.slice(0, KEYED_GAMES).filter((g) => !keyed.has(g));
  for (let i = 0; i < todo.length && !signal?.aborted; i += 5) {
    for (const g of todo.slice(i, i + 5)) keyed.set(g, positionKeys(g));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function keyAfter(line: string[]): string {
  const chess = new Chess();
  for (const san of line) chess.move(san);
  return normalizeFenKey(chess.fen());
}
