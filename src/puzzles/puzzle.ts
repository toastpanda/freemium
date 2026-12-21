import { themeCode, themeFromCode } from './themes.ts';

export interface Puzzle {
  id: string;
  /** Position before the opponent's move that sets the puzzle up. */
  fen: string;
  /** UCI moves; moves[0] is the opponent's, then you and the opponent alternate. */
  moves: string[];
  rating: number;
  themes: string[];
}

/** Puzzles are packed in one text file per 100 rating points: puzzles/400.txt … puzzles/2900.txt. */
export const MIN_BAND = 400;
export const MAX_BAND = 2900;
export const BAND_SIZE = 100;

export function bandOf(rating: number): number {
  const band = Math.floor(rating / BAND_SIZE) * BAND_SIZE;
  return Math.max(MIN_BAND, Math.min(MAX_BAND, band));
}

/** One puzzle per line: id,placement turn castling ep,moves,rating,themes. */
export function packPuzzle(p: Puzzle): string {
  const fen = p.fen.split(' ').slice(0, 4).join(' ');
  const themes = p.themes.map((id) => themeCode(id) ?? '').join('');
  return [p.id, fen, p.moves.join(' '), p.rating, themes].join(',');
}

export function unpackPuzzle(line: string): Puzzle | null {
  const [id, fen, moves, rating, ...rest] = line.split(',');
  if (!id || !fen || !moves || !rating) return null;
  return {
    id,
    fen: `${fen} 0 1`,
    moves: moves.split(' '),
    rating: Number(rating),
    themes: [...(rest[0] ?? '')].map(themeFromCode).filter((x): x is string => Boolean(x)),
  };
}

export function unpackShard(text: string): Puzzle[] {
  const out: Puzzle[] = [];
  for (const line of text.split('\n')) {
    const p = line ? unpackPuzzle(line) : null;
    if (p) out.push(p);
  }
  return out;
}
