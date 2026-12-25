import { clamp } from './win-probability';

/*
 * Game Rating, matching how Chess.com describes it: your move quality compared with what is
 * expected at your rating, with some restraint on noisy single games.
 *
 * Typical accuracy rises almost evenly with rating in Chess.com's published accuracies (320 public
 * games, 640 player-games): about 67 at 300, 73 at 1200, 79 at 2000 and 85 at 2800.
 *
 * For rated players, the swing around the player's own rating uses a softer slope (24 Elo per
 * accuracy point, smoothly bounded with tanh at ±520) plus short-game
 * dampening. Errors are already in the accuracy, so they aren't counted a second time.
 *
 * For unrated players (guests, pasted PGNs), a calibrated piecewise-linear anchor curve replaces
 * the old OLS linear fit that inflated mid-range accuracies into ~1500+ ratings.
 */
const EXPECTED_BASE = 64;
const EXPECTED_PER_ELO = 0.0077;
const ELO_PER_POINT = 24;
const MAX_DELTA = 520;
const ELO_PER_POINT_UP = 19;
const MAX_DELTA_UP = 420;
const MIN_RATING = 100;
const MAX_RATING = 3500;

const UNRATED_ANCHORS: ReadonlyArray<[acc: number, rating: number]> = [
  [0, 100],
  [40, 250],
  [50, 400],
  [60, 600],
  [70, 900],
  [75, 1100],
  [80, 1350],
  [85, 1700],
  [90, 2050],
  [95, 2400],
  [98, 2650],
  [100, 2850],
];

/** Typical accuracy (0–100) for a player of this rating. */
export function expectedAccuracy(rating: number): number {
  return EXPECTED_BASE + EXPECTED_PER_ELO * Math.max(0, rating);
}

/**
 * Calibrated piecewise-linear accuracy-to-rating curve for unrated players (guests / pasted PGNs).
 */
function ratingFromAccuracyAlone(accuracy: number): number {
  const acc = clamp(accuracy, 0, 100);
  for (let i = 1; i < UNRATED_ANCHORS.length; i++) {
    const [x0, y0] = UNRATED_ANCHORS[i - 1];
    const [x1, y1] = UNRATED_ANCHORS[i];
    if (acc <= x1) {
      const t = (acc - x0) / Math.max(1e-6, x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return UNRATED_ANCHORS[UNRATED_ANCHORS.length - 1][1];
}

/** How far an unrated player's estimate leans toward a known opponent rating. */
const OPPONENT_PULL = 0.2;

const usable = (r?: number): r is number =>
  typeof r === 'number' && Number.isFinite(r) && r >= MIN_RATING && r <= 3600;

export interface GameRatingContext {
  playerRating?: number;
  opponentRating?: number;
  moveCount?: number;
}

/**
 * Chess.com-style Game Rating for one player in one game, rounded to the nearest 50.
 * The player's own rating is the anchor. Unrated players (a guest against a bot, a pasted PGN)
 * get a calibrated accuracy-only estimate, nudged slightly toward the opponent's rating when known.
 */
export function estimateGameRating(
  accuracy: number,
  context: GameRatingContext = {},
): number {
  const acc = clamp(accuracy, 0, 100);
  const { playerRating, opponentRating, moveCount } = context;

  let estimate: number;
  if (usable(playerRating)) {
    const diff = acc - expectedAccuracy(playerRating);
    // Playing above your level is credited more cautiously than playing below it: one clean
    // game (often against a collapsing opponent) shouldn't read as a much higher rating.
    const perPoint = diff > 0 ? ELO_PER_POINT_UP : ELO_PER_POINT;
    const cap = diff > 0 ? MAX_DELTA_UP : MAX_DELTA;
    const rawDelta = perPoint * diff;
    let delta = cap * Math.tanh(rawDelta / cap);
    if (moveCount && moveCount < 14 && delta > 0) {
      delta *= 0.5 + 0.5 * (moveCount / 14);
    }
    estimate = playerRating + delta;
  } else {
    estimate = ratingFromAccuracyAlone(acc);
    if (usable(opponentRating)) {
      estimate = (1 - OPPONENT_PULL) * estimate + OPPONENT_PULL * opponentRating;
    }
  }

  return clamp(Math.round(estimate / 50) * 50, MIN_RATING, MAX_RATING);
}
