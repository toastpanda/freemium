/** Elo for puzzles: solving one rated above you is worth more, and solving quickly adds a bonus. */
export interface RatingInput {
  user: number;
  puzzle: number;
  solved: boolean;
  seconds: number;
  /** Your moves in the solution. */
  yourMoves: number;
  /** Rated puzzles finished before this one: a new rating moves faster until it settles. */
  played: number;
}

export const MIN_RATING = 100;
export const MAX_RATING = 3300;

/** Full bonus up to this many seconds, fading to none at four times as long. */
export function targetSeconds(yourMoves: number): number {
  return 10 + 10 * yourMoves;
}

export function speedBonus(seconds: number, yourMoves: number): number {
  const target = targetSeconds(yourMoves);
  return Math.max(0, Math.min(1, 1 - (seconds - target) / (3 * target)));
}

export function ratingChange(input: RatingInput): number {
  const { user, puzzle, solved, seconds, yourMoves, played } = input;
  const k = played < 10 ? 60 : played < 30 ? 36 : 22;
  const expected = 1 / (1 + 10 ** ((puzzle - user) / 400));
  const raw = solved
    ? Math.max(1, Math.round(k * (1 - expected) * (0.6 + 0.4 * speedBonus(seconds, yourMoves))))
    : -Math.max(1, Math.round(k * expected * 0.8));
  return Math.max(MIN_RATING, Math.min(MAX_RATING, user + raw)) - user;
}
