import type { Ending, Outcome, PlayedGame } from './games';

/** Won, drawn, lost. */
export type Wdl = [number, number, number];

const INDEX: Record<Outcome, number> = { won: 0, drawn: 1, lost: 2 };

export const totalOf = (r: Wdl): number => r[0] + r[1] + r[2];

export function countResults(games: PlayedGame[]): Wdl {
  const out: Wdl = [0, 0, 0];
  for (const g of games) out[INDEX[g.outcome]]++;
  return out;
}

export interface ResultRow {
  name: string;
  wdl: Wdl;
}

/** Results grouped by `keyOf`, biggest group first; `order` fixes the rows and their order instead. */
export function groupResults(
  games: PlayedGame[],
  keyOf: (g: PlayedGame) => string,
  order?: readonly string[],
): ResultRow[] {
  const groups = new Map<string, PlayedGame[]>();
  for (const g of games) {
    const key = keyOf(g);
    groups.set(key, [...(groups.get(key) ?? []), g]);
  }
  const rows = [...groups].map(([name, list]) => ({ name, wdl: countResults(list) }));
  if (order) return order.flatMap((name) => rows.find((r) => r.name === name) ?? []);
  return rows.sort((a, b) => totalOf(b.wdl) - totalOf(a.wdl) || a.name.localeCompare(b.name));
}

export const DAY_PARTS = ['Morning', 'Afternoon', 'Evening', 'Night'] as const;

/** By the clock where the player is now. */
export function dayPart(endedAt: number): (typeof DAY_PARTS)[number] {
  const h = new Date(endedAt).getHours();
  return h < 5 || h >= 23 ? 'Night' : h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening';
}

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export function weekday(endedAt: number): (typeof WEEKDAYS)[number] {
  return WEEKDAYS[(new Date(endedAt).getDay() + 6) % 7];
}

export const OPPONENT_GROUPS = ['100+ above you', 'Around your rating', '100+ below you'] as const;

export function opponentGroup(g: PlayedGame): (typeof OPPONENT_GROUPS)[number] {
  const diff = g.opponentRating - g.rating;
  return diff >= 100 ? OPPONENT_GROUPS[0] : diff <= -100 ? OPPONENT_GROUPS[2] : OPPONENT_GROUPS[1];
}

/** Share of games that ended each way, in percent, biggest first. */
export function endingShares(games: PlayedGame[]): Array<{ name: Ending; count: number; percent: number }> {
  const counts = new Map<Ending, number>();
  for (const g of games) counts.set(g.ending, (counts.get(g.ending) ?? 0) + 1);
  return [...counts]
    .map(([name, count]) => ({ name, count, percent: (100 * count) / games.length }))
    .sort((a, b) => b.count - a.count);
}

/* ---- Numbers that need Stockfish ---- */

export const TACTICS = ['Mate in one', 'Mate in two or three', 'Free pieces', 'Forks', 'Pins and skewers'] as const;
export type Tactic = (typeof TACTICS)[number];

export interface CheckedGame {
  id: string;
  accuracy: number;
  /** Null when the game never got there, or was all book moves. */
  phases: { opening: number | null; middlegame: number | null; endgame: number | null };
  /** Per tactic: [taken, chances]. */
  tactics: Partial<Record<Tactic, [number, number]>>;
}

export interface TrendPoint {
  from: number;
  to: number;
  games: number;
  accuracy: number;
}

const average = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/** Accuracy over time in at most `points` steps of about as many games each, oldest first. */
export function accuracyTrend(games: PlayedGame[], checked: Map<string, CheckedGame>, points = 12): TrendPoint[] {
  const list = games.filter((g) => checked.has(g.id)).sort((a, b) => a.endedAt - b.endedAt);
  const steps = Math.min(points, list.length);
  return Array.from({ length: steps }, (_, i) => {
    const part = list.slice(Math.round((i * list.length) / steps), Math.round(((i + 1) * list.length) / steps));
    return {
      from: part[0].endedAt,
      to: part[part.length - 1].endedAt,
      games: part.length,
      accuracy: average(part.map((g) => checked.get(g.id)!.accuracy)),
    };
  });
}

export function averageAccuracy(checked: CheckedGame[]): number | null {
  return checked.length > 0 ? average(checked.map((c) => c.accuracy)) : null;
}

export function phaseAccuracy(checked: CheckedGame[]): Array<{ name: string; percent: number; games: number }> {
  return (['opening', 'middlegame', 'endgame'] as const).flatMap((phase) => {
    const values = checked.map((c) => c.phases[phase]).filter((v): v is number => v !== null);
    const name = phase[0].toUpperCase() + phase.slice(1);
    return values.length > 0 ? [{ name, percent: average(values), games: values.length }] : [];
  });
}

export function tacticShares(checked: CheckedGame[]): Array<{ name: Tactic; percent: number; taken: number; chances: number }> {
  return TACTICS.flatMap((name) => {
    let taken = 0;
    let chances = 0;
    for (const c of checked) {
      const [t, n] = c.tactics[name] ?? [0, 0];
      taken += t;
      chances += n;
    }
    return chances > 0 ? [{ name, taken, chances, percent: (100 * taken) / chances }] : [];
  });
}
