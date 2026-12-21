export type RushMode = '3min' | '5min' | 'survival';

export const RUSH_MODES: Array<{ id: RushMode; label: string; seconds: number | null }> = [
  { id: '3min', label: '3 min', seconds: 180 },
  { id: '5min', label: '5 min', seconds: 300 },
  { id: 'survival', label: 'Survival', seconds: null },
];

/** Three misses end a rush. */
export const RUSH_STRIKES = 3;

/** Rating of the nth puzzle (from 0): starts easy, then climbs steadily. */
export function rushRating(index: number): number {
  return Math.min(2900, 450 + index * 40);
}

export function localDay(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
