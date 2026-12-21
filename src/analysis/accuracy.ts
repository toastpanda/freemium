import { clamp } from './win-probability';

/**
 * Converts a single move's winning-percentage loss into a CAPS-style move accuracy in [0, 100].
 * The 0.04354 decay is the best match to Chess.com's own accuracies over 157 public games
 * (docs/PLAN.md §3.2). A steeper 0.0485 was tried and read ~1.6 points low on average, which also
 * dragged every Game Rating below the player's real rating.
 */
export function computeMoveAccuracy(winPercentLoss: number): number {
  const loss = Math.max(0, winPercentLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return clamp(Math.round(raw * 10) / 10, 0, 100);
}

/**
 * Aggregates per-move accuracies for a player using a blend of volatility-weighted mean
 * and harmonic mean, closely matching Chess.com/Lichess CAPS2 behavior.
 * Already-decided garbage-time moves (<=4% or >=96% win chance with >=95 accuracy) are
 * down-weighted so trivial cleanup moves do not inflate the final percentage.
 */
export function computeGameAccuracy(moveAccuracies: number[], winPercents: number[]): number {
  if (moveAccuracies.length === 0) return 0;
  if (moveAccuracies.length === 1) return clamp(Math.round(moveAccuracies[0] * 10) / 10, 0, 100);

  const windowSize = clamp(Math.floor(moveAccuracies.length / 10), 2, 8);
  let weightedSum = 0;
  let totalWeight = 0;
  let harmonicDenom = 0;
  let harmonicWeightSum = 0;

  for (let i = 0; i < moveAccuracies.length; i++) {
    const start = Math.max(0, i - Math.floor(windowSize / 2));
    const end = Math.min(winPercents.length, start + windowSize);
    const slice = winPercents.slice(start, end);

    let stdDev = 0;
    if (slice.length > 1) {
      const mean = slice.reduce((acc, v) => acc + v, 0) / slice.length;
      const variance = slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / slice.length;
      stdDev = Math.sqrt(variance);
    }

    const acc = clamp(moveAccuracies[i], 0.1, 100);
    const winBefore = winPercents[i] ?? 50;
    const isGarbageTime = (winBefore <= 4 || winBefore >= 96) && acc >= 95;
    const weight = isGarbageTime ? 0.25 : clamp(stdDev, 0.5, 12);

    weightedSum += acc * weight;
    totalWeight += weight;
    const hWeight = isGarbageTime ? 0.25 : 1;
    harmonicDenom += hWeight / Math.max(acc, 5);
    harmonicWeightSum += hWeight;
  }

  const volatilityWeightedMean = totalWeight > 0 ? weightedSum / totalWeight : 0;
  const harmonicMean = harmonicWeightSum / Math.max(harmonicDenom, 1e-6);
  const blended = (volatilityWeightedMean + harmonicMean) / 2;
  return clamp(Math.round(blended * 10) / 10, 0, 100);
}
