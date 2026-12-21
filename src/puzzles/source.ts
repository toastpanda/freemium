import type { RuntimeRequestMessage } from '@/shared/types';
import { BAND_SIZE, MAX_BAND, MIN_BAND, bandOf, unpackShard, type Puzzle } from './puzzle';

/** Loads one packed band file. In the extension the background worker reads it for us. */
async function loadBandText(band: number): Promise<string> {
  const inExtension = typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
  if (inExtension) {
    const res = (await chrome.runtime.sendMessage({
      type: 'LOAD_PUZZLES',
      band,
    } satisfies RuntimeRequestMessage)) as { ok: boolean; text?: string } | undefined;
    if (!res?.ok || !res.text) throw new Error('Puzzles could not be loaded.');
    return res.text;
  }
  const res = await fetch(`/puzzles/${band}.txt`);
  if (!res.ok) throw new Error('Puzzles could not be loaded.');
  return res.text();
}

export interface PickRequest {
  /** Aim for this rating… */
  rating: number;
  /** …and never leave this range, if given. */
  range?: [number, number];
  /** Any of these themes (empty = all). */
  themes?: string[];
  /** Ids to avoid while there is anything else. */
  seen?: ReadonlySet<string>;
}

export class PuzzleSource {
  private readonly bands = new Map<number, Promise<Puzzle[]>>();

  constructor(
    private readonly load: (band: number) => Promise<string> = loadBandText,
    private readonly random: () => number = Math.random,
  ) {}

  band(band: number): Promise<Puzzle[]> {
    let hit = this.bands.get(band);
    if (!hit) {
      hit = this.load(band).then(unpackShard);
      // A failed load must not stick, or puzzles would stay broken until a reload.
      hit.catch(() => this.bands.delete(band));
      this.bands.set(band, hit);
    }
    return hit;
  }

  async byId(id: string, rating: number): Promise<Puzzle | null> {
    return (await this.band(bandOf(rating))).find((p) => p.id === id) ?? null;
  }

  /**
   * A random unseen puzzle near the wanted rating, looking further away only when nothing fits
   * closer. When everything has been seen, old puzzles come round again. Null if none match at all.
   */
  async pick(req: PickRequest): Promise<Puzzle | null> {
    const [lo, hi] = req.range ?? [0, 9999];
    const target = Math.max(lo, Math.min(hi, req.rating));
    const themes = req.themes ?? [];
    const fits = (p: Puzzle) =>
      p.rating >= lo && p.rating <= hi && (themes.length === 0 || p.themes.some((x) => themes.includes(x)));

    const loaded: Puzzle[] = [];
    const home = bandOf(target);
    const span = (MAX_BAND - MIN_BAND) / BAND_SIZE;
    let repeat: Puzzle[] = [];
    for (let away = 0; away <= span; away++) {
      const near = away === 0 ? [home] : [home - away * BAND_SIZE, home + away * BAND_SIZE];
      const wanted = near.filter(
        (b) =>
          b >= MIN_BAND &&
          b <= MAX_BAND &&
          (b === bandOf(lo) || b === bandOf(hi) || (b + BAND_SIZE > lo && b <= hi)),
      );
      for (const list of await Promise.all(wanted.map((b) => this.band(b)))) loaded.push(...list.filter(fits));
      // Always look one band either side first, so a target near an edge isn't one-sided.
      if (away === 0) continue;
      const fresh = loaded.filter((p) => !req.seen?.has(p.id));
      if (fresh.length > 0) return this.near(fresh, target);
      repeat = loaded;
    }
    return repeat.length > 0 ? this.near(repeat, target) : null;
  }

  /** Random among the closest: everything within 60 points, or the 25 nearest if that's too few. */
  private near(list: Puzzle[], target: number): Puzzle {
    const close = list.filter((p) => Math.abs(p.rating - target) <= 60);
    const pool =
      close.length >= 25
        ? close
        : [...list].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 25);
    return pool[Math.floor(this.random() * pool.length)];
  }
}
