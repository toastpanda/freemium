import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StockfishWorker } from '@/engine/stockfish-worker';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const BEST: Record<string, string> = { [START]: 'e2e4', [AFTER_E4]: 'e7e5' };

/**
 * Behaves like Stockfish where it matters here: `isready` is answered at once even mid-search,
 * while a stopped search still sends its last `info` and `bestmove` a little later.
 */
class FakeStockfish {
  onmessage: ((ev: { data: string }) => void) | null = null;
  private fen = START;
  private emit(line: string, delay = 0) {
    setTimeout(() => this.onmessage?.({ data: line }), delay);
  }
  postMessage(cmd: string) {
    if (cmd === 'uci') this.emit('uciok');
    else if (cmd === 'isready') this.emit('readyok');
    else if (cmd.startsWith('position fen ')) this.fen = cmd.slice('position fen '.length);
    else if (cmd.startsWith('go')) {
      const move = BEST[this.fen];
      this.emit(`info depth 10 multipv 1 score cp 20 pv ${move}`, 25);
      this.emit(`bestmove ${move}`, 30);
    }
  }
  terminate() {}
}

describe('StockfishWorker resync after an aborted search', () => {
  const original = (globalThis as { Worker?: unknown }).Worker;
  beforeEach(() => {
    (globalThis as { Worker?: unknown }).Worker = FakeStockfish;
  });
  afterEach(() => {
    (globalThis as { Worker?: unknown }).Worker = original;
  });

  it("never reports the previous position's lines as the next position's result", async () => {
    const sf = new StockfishWorker('fake.js');
    const first = new AbortController();
    const aborted = sf.evaluatePosition(START, { depth: 10, multipv: 1, signal: first.signal });
    await new Promise((r) => setTimeout(r, 5));
    first.abort();
    await expect(aborted).rejects.toThrow();

    const next = await sf.evaluatePosition(AFTER_E4, { depth: 10, multipv: 1 });
    expect(next.fen).toBe(AFTER_E4);
    expect(next.lines[0].pvUci[0]).toBe('e7e5');
    expect(next.lines[0].pvSan[0]).toBe('e5');
  });
});
