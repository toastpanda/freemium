/** Levels are for fun: every finished puzzle earns points, and they never go down. */
export function pointsFor(o: { solved: boolean; assisted?: boolean; streak: number }): number {
  if (o.solved) return 10 + Math.min(5, Math.max(0, o.streak - 1));
  return o.assisted ? 5 : 2;
}

/** Points needed to go from `level` to the next: quick at first, then steady. */
export function levelCost(level: number): number {
  return Math.min(250, 30 + 15 * (level - 1));
}

export function levelFor(points: number): { level: number; into: number; cost: number } {
  let level = 1;
  let into = Math.max(0, points);
  while (into >= levelCost(level)) into -= levelCost(level++);
  return { level, into, cost: levelCost(level) };
}
