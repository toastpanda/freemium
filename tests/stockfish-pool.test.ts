import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { searchLimitsForDepth, StockfishPool } from '@/engine/stockfish-pool';
import { defaultWorkerCount, effectiveWorkerCount } from '@/engine/worker-count';

let crashesLeft = 0;
let goCommands: string[] = [];

/** Answers like an engine whose score depends on what is left in its hash table. */
class FakeStockfish {
  onmessage: ((ev: { data: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  private fen = '';
  private hash = 0;
  private stopped: (() => void) | null = null;
  private emit(line: string) {
    setTimeout(() => this.onmessage?.({ data: line }), 0);
  }
  postMessage(cmd: string) {
    if (cmd === 'uci') this.emit('uciok');
    else if (cmd === 'isready') this.emit('readyok');
    else if (cmd === 'ucinewgame') this.hash = 0;
    else if (cmd === 'stop') this.stopped?.();
    else if (cmd.startsWith('position fen ')) this.fen = cmd.slice(13);
    else if (cmd.startsWith('go')) {
      goCommands.push(cmd);
      if (crashesLeft > 0) {
        crashesLeft--;
        setTimeout(() => this.onerror?.({ message: 'unreachable', preventDefault() {} }), 0);
        return;
      }
      for (const ch of this.fen) this.hash = (this.hash * 31 + ch.charCodeAt(0)) % 9973;
      const chess = new Chess(this.fen);
      const uci = chess.moves({ verbose: true })[0].lan;
      const reply = () => {
        this.emit(`info depth 16 multipv 1 score cp ${this.hash % 60} pv ${uci}`);
        this.emit(`bestmove ${uci}`);
      };
      // The delay varies, so workers finish in a different order every time.
      const timer = setTimeout(reply, Math.random() * 6);
      this.stopped = () => {
        clearTimeout(timer);
        this.stopped = null;
        reply();
      };
    }
  }
  terminate() {}
}

const chess = new Chess();
const fens = [chess.fen()];
const played: string[] = [];
for (const san of 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2 Re8'.split(' ')) {
  played.push(chess.move(san).lan);
  fens.push(chess.fen());
}
const analyse = (workerCount: number) =>
  new StockfishPool('fake.js').analyzeGamePositions(fens, {
    playedMovesUci: played,
    depth: 16,
    multipv: 1,
    workerCount,
    useLichessCloud: false,
    engineVariant: 'lite',
    onProgress: () => {},
  });

describe('StockfishPool', () => {
  const original = (globalThis as { Worker?: unknown }).Worker;
  beforeEach(() => {
    (globalThis as { Worker?: unknown }).Worker = FakeStockfish;
    crashesLeft = 0;
    goCommands = [];
  });
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = original;
  });

  it('gives the same evaluations however many workers share the game', async () => {
    const scores = async (n: number) => (await analyse(n)).map((e) => e.lines[0].score);
    const one = await scores(1);
    expect(one).toHaveLength(fens.length);
    expect(await scores(3)).toEqual(one);
    expect(await scores(6)).toEqual(one);
  });

  it('limits searches by nodes, with time only as a safety net', async () => {
    await analyse(2);
    expect(goCommands.length).toBeGreaterThan(0);
    for (const go of goCommands) {
      expect(go).toMatch(/nodes \d+/);
      expect(Number(/movetime (\d+)/.exec(go)?.[1] ?? Infinity)).toBeGreaterThanOrEqual(8_000);
    }
    // Morphy's 15.Bxd7+ needs about 285k nodes at the default depth.
    expect(searchLimitsForDepth(16).nodes).toBeGreaterThanOrEqual(300_000);
  });

  it('replaces a crashed worker and still finishes the game with the same result', async () => {
    const clean = (await analyse(2)).map((e) => e.lines[0].score);
    crashesLeft = 1;
    expect((await analyse(2)).map((e) => e.lines[0].score)).toEqual(clean);
  });
});

describe('worker counts', () => {
  it('uses spare threads by default and caps the full network', () => {
    expect(defaultWorkerCount(12)).toBe(6);
    expect(defaultWorkerCount(8)).toBe(4);
    expect(effectiveWorkerCount(6, 'full', 12)).toBe(4);
    expect(effectiveWorkerCount(6, 'full', 8)).toBe(3);
    expect(effectiveWorkerCount(8, 'lite', 4)).toBe(4);
  });
});
