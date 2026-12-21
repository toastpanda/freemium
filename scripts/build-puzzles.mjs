/**
 * Builds public/puzzles/ from the Lichess puzzle database (CC0, https://database.lichess.org/#puzzles).
 *
 *   node scripts/build-puzzles.mjs path/to/lichess_db_puzzle.csv.zst [total]
 *
 * Keeps well-tested puzzles only (stable rating, liked by the people who solved them) and spreads
 * them over the rating bands. The choice depends only on the input file, so it is repeatable.
 */
import { closeSync, mkdirSync, openSync, readdirSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { BAND_SIZE, MAX_BAND, MIN_BAND, bandOf, packPuzzle } from '../src/puzzles/puzzle.ts';
import { themeCode } from '../src/puzzles/themes.ts';

const [input, totalArg] = process.argv.slice(2);
if (!input) {
  console.error('Usage: node scripts/build-puzzles.mjs lichess_db_puzzle.csv.zst [total]');
  process.exit(1);
}
const total = Number(totalArg) || 100000;
const bandCount = (MAX_BAND - MIN_BAND) / BAND_SIZE + 1;
const outDir = new URL('../public/puzzles/', import.meta.url);

/** Rare motifs would vanish in an even sample; let them in first. */
const COMMON = new Set(['mate', 'middlegame', 'endgame', 'opening', 'kingsideAttack', 'sacrifice', 'fork', 'mateIn1', 'mateIn2']);

/**
 * Lichess packs with pzstd: independent frames, each after a 12-byte skippable frame holding its
 * size. Node's decompressor stops at those, so walk them ourselves.
 */
function* readLines(path) {
  const fd = openSync(path, 'r');
  const head = Buffer.alloc(12);
  const decoder = new TextDecoder();
  let rest = '';
  while (readSync(fd, head, 0, 12, null) === 12) {
    if (head.readUInt32LE(0) !== 0x184d2a50) throw new Error('Not a pzstd file');
    const frame = Buffer.alloc(head.readUInt32LE(8));
    if (readSync(fd, frame, 0, frame.length, null) !== frame.length) throw new Error('The file is cut short');
    const lines = (rest + decoder.decode(zstdDecompressSync(frame), { stream: true })).split('\n');
    rest = lines.pop();
    yield* lines;
  }
  if (rest) yield rest;
  closeSync(fd);
}

const bands = new Map();
let read = 0;
for (const line of readLines(input)) {
  if (read++ === 0) continue; // header
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',');
  const r = Number(rating);
  const extreme = r < 700 || r >= 2500; // few puzzles out here, so ask a little less of them
  if (Number(deviation) > (extreme ? 110 : 85)) continue;
  if (Number(popularity) < (extreme ? 80 : 90)) continue;
  if (Number(plays) < (extreme ? 100 : 500)) continue;
  const kept = themes.split(' ').filter((t) => themeCode(t) !== null);
  const band = bandOf(r);
  if (!bands.has(band)) bands.set(band, []);
  bands.get(band).push({
    id,
    themes: kept,
    line: packPuzzle({ id, fen, moves: moves.split(' '), rating: r, themes: kept }),
    score: Number(popularity) + Math.min(10, Math.log10(Number(plays))) * 2,
  });
}

// Share the total: small bands give everything, the rest split what's left.
const order = [...bands.entries()].sort((a, b) => a[1].length - b[1].length);
let left = total;
let bandsLeft = order.length;
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
let written = 0;
for (const [band, pool] of order) {
  const quota = Math.min(pool.length, Math.floor(left / bandsLeft));
  left -= quota;
  bandsLeft -= 1;
  pool.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const chosen = new Set();
  const perTheme = new Map();
  for (const p of pool) {
    if (chosen.size >= quota) break;
    if (p.themes.some((t) => !COMMON.has(t) && (perTheme.get(t) ?? 0) < 60)) {
      chosen.add(p);
      for (const t of p.themes) perTheme.set(t, (perTheme.get(t) ?? 0) + 1);
    }
  }
  for (const p of pool) {
    if (chosen.size >= quota) break;
    chosen.add(p);
  }
  // Sorted lines compress better, and the order doesn't matter: puzzles are picked at random.
  writeFileSync(new URL(`${band}.txt`, outDir), [...chosen].map((p) => p.line).sort().join('\n'));
  written += chosen.size;
}
console.log(`${read - 1} read, ${written} kept in ${readdirSync(outDir).length} of ${bandCount} bands`);
