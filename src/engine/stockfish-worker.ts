import { convertUciLineToSan } from '@/analysis/review-builder';
import { Chess } from 'chess.js';
import type { EngineLine, PositionEval } from '@/shared/types';
import { parseUciInfoLine, sideToMoveFromFen } from './uci-parser';

export interface EvaluateOptions {
  depth: number;
  multipv: number;
  /** Hard cap on searched nodes: reproducible, unlike a time cap. */
  nodes?: number;
  /** Wall-clock cap. For game analysis this is only a safety net. */
  movetimeMs?: number;
  hashMb?: number;
  onUpdate?: (partial: PositionEval) => void;
  signal?: AbortSignal;
}

/**
 * Manages a single Stockfish WASM Web Worker with serialized UCI execution,
 * clean stop/isready resynchronization, cancellation, and MultiPV White-normalized results.
 */
export class StockfishWorker {
  private worker: Worker;
  private readyPromise: Promise<void>;
  private currentMultiPv = 1;
  private currentHashMb = 48;
  private currentLineListener: ((line: string) => void) | null = null;
  private terminated = false;
  /** Set once the engine script fails (WASM out of memory, trap, blocked load). */
  private crashed: Error | null = null;
  /** Rejects whatever is waiting on the engine right now, if it crashes. */
  private onCrash: ((err: Error) => void) | null = null;
  private needsSync = false;
  private needsNewGame = false;
  /** True from `go` until that search's `bestmove`. */
  private searching = false;
  private queue: Promise<unknown> = Promise.resolve();

  readonly scriptUrl: string;

  constructor(workerScriptUrl: string, initialHashMb = 48) {
    this.scriptUrl = workerScriptUrl;
    this.currentHashMb = initialHashMb;
    this.worker = new Worker(workerScriptUrl);
    this.worker.onmessage = (ev: MessageEvent) => {
      const line = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
      if (line.startsWith('bestmove')) this.searching = false;
      this.currentLineListener?.(line);
    };
    // Without this a WASM crash (typically out of memory on the full net) would hang the review.
    this.worker.onerror = (ev: ErrorEvent) => {
      ev.preventDefault?.();
      this.fail(new Error(`Stockfish worker crashed${ev.message ? `: ${ev.message}` : '.'}`));
    };
    this.readyPromise = this.init();
    this.readyPromise.catch(() => {}); // surfaced by ensureReady
  }

  /** True once the engine has crashed or been terminated: it can't evaluate anything any more. */
  get isDead(): boolean {
    return this.terminated || this.crashed !== null;
  }

  private fail(err: Error): void {
    if (this.isDead) return;
    this.crashed = err;
    this.searching = false;
    this.currentLineListener = null;
    const reject = this.onCrash;
    this.onCrash = null;
    reject?.(err);
    this.worker.terminate();
  }

  private assertAlive(): void {
    if (this.crashed) throw this.crashed;
    if (this.terminated) throw new Error('Stockfish worker was terminated.');
  }

  /** Clears the hash table and search history before the next search, so it starts from scratch. */
  newGame(): void {
    this.needsNewGame = true;
  }

  private async init(): Promise<void> {
    await this.sendAndWait('uci', (l) => l === 'uciok');
    this.worker.postMessage(`setoption name Hash value ${this.currentHashMb}`);
    this.worker.postMessage(`setoption name MultiPV value ${this.currentMultiPv}`);
    await this.sendAndWait('isready', (l) => l === 'readyok');
  }

  private sendAndWait(command: string, predicate: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.isDead) {
        reject(this.crashed ?? new Error('Stockfish worker was terminated.'));
        return;
      }
      const timeout = setTimeout(() => {
        this.currentLineListener = null;
        this.onCrash = null;
        reject(new Error(`Stockfish timed out waiting after "${command}"`));
      }, 15000);
      this.onCrash = (err) => {
        clearTimeout(timeout);
        reject(err);
      };

      this.currentLineListener = (line) => {
        if (predicate(line)) {
          clearTimeout(timeout);
          this.currentLineListener = null;
          this.onCrash = null;
          resolve();
        }
      };
      this.worker.postMessage(command);
    });
  }

  /**
   * Stops any in-flight search and drains its stale output before the next search starts.
   * Waiting for `readyok` alone is not enough: Stockfish answers `isready` immediately, even
   * mid-search, so the old search's last `info` lines and `bestmove` can arrive afterwards and
   * be taken as the next position's result (seen live as old-position lines in "Possibilities").
   */
  private async syncEngine(): Promise<void> {
    if (this.isDead) return;
    if (this.searching) {
      await this.sendAndWait('stop', (l) => l.startsWith('bestmove'));
    } else {
      this.worker.postMessage('stop');
    }
    await this.sendAndWait('isready', (l) => l === 'readyok');
    this.needsSync = false;
  }

  async ensureReady(multipv: number, hashMb?: number): Promise<void> {
    this.assertAlive();
    await this.readyPromise;
    this.assertAlive();
    if (this.needsSync) {
      await this.syncEngine();
    }
    let changed = false;
    if (this.needsNewGame) {
      this.needsNewGame = false;
      this.worker.postMessage('ucinewgame');
      changed = true;
    }
    if (hashMb && hashMb !== this.currentHashMb) {
      this.currentHashMb = hashMb;
      this.worker.postMessage(`setoption name Hash value ${hashMb}`);
      changed = true;
    }
    if (this.currentMultiPv !== multipv) {
      this.currentMultiPv = multipv;
      this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
      changed = true;
    }
    if (changed) {
      await this.sendAndWait('isready', (l) => l === 'readyok');
    }
  }

  evaluatePosition(fen: string, options: EvaluateOptions): Promise<PositionEval> {
    const task = this.queue
      .catch(() => {})
      .then(() => this.runEvaluatePosition(fen, options));
    this.queue = task;
    return task;
  }

  private async runEvaluatePosition(fen: string, options: EvaluateOptions): Promise<PositionEval> {
    if (options.signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const turn = sideToMoveFromFen(fen);
      const score = chess.isCheckmate()
        ? { type: 'mate' as const, value: turn === 'w' ? -1 : 1 }
        : { type: 'cp' as const, value: 0 };
      return {
        fen,
        depth: options.depth,
        source: 'stockfish',
        lines: [{ multipv: 1, depth: options.depth, score, pvUci: [], pvSan: [] }],
      };
    }

    const legalCount = chess.moves().length;
    const isSingleMove = legalCount === 1;
    const targetMultiPv = isSingleMove ? 1 : options.multipv;
    const targetDepth = isSingleMove ? Math.min(options.depth, 12) : options.depth;

    await this.ensureReady(targetMultiPv, options.hashMb);
    if (options.signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    const sideToMove = sideToMoveFromFen(fen);
    const linesMap = new Map<number, EngineLine>();
    let highestDepth = 0;

    return new Promise<PositionEval>((resolve, reject) => {
      let settled = false;

      const finish = (evalResult: PositionEval) => {
        if (settled) return;
        settled = true;
        this.currentLineListener = null;
        this.onCrash = null;
        options.signal?.removeEventListener('abort', onAbort);
        resolve(evalResult);
      };

      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        this.currentLineListener = null;
        this.onCrash = null;
        options.signal?.removeEventListener('abort', onAbort);
        reject(err);
      };

      const buildSnapshot = (): PositionEval => {
        const sortedLines = Array.from(linesMap.values())
          .sort((a, b) => a.multipv - b.multipv)
          .map((l) => ({
            ...l,
            pvSan: convertUciLineToSan(fen, l.pvUci, 8),
          }));
        return {
          fen,
          depth: highestDepth,
          source: 'stockfish',
          lines: sortedLines,
        };
      };

      const onAbort = () => {
        this.needsSync = true;
        if (!this.isDead) {
          this.worker.postMessage('stop');
        }
        fail(new DOMException('Analysis aborted', 'AbortError'));
      };

      if (options.signal?.aborted) {
        onAbort();
        return;
      }
      options.signal?.addEventListener('abort', onAbort);
      this.onCrash = fail;

      this.currentLineListener = (line) => {
        if (line.startsWith('info ')) {
          const parsed = parseUciInfoLine(line, sideToMove);
          if (parsed && !parsed.isBound) {
            const prev = linesMap.get(parsed.multipv);
            if (!prev || parsed.depth >= prev.depth) {
              linesMap.set(parsed.multipv, {
                multipv: parsed.multipv,
                depth: parsed.depth,
                score: parsed.score,
                pvUci: parsed.pvUci,
                pvSan: [],
              });
              if (parsed.depth > highestDepth) highestDepth = parsed.depth;
              if (options.onUpdate) {
                options.onUpdate(buildSnapshot());
              }
            }
          }
        } else if (line.startsWith('bestmove')) {
          const snapshot = buildSnapshot();
          if (snapshot.lines.length === 0) {
            const parts = line.split(/\s+/);
            const bm = parts[1] && parts[1] !== '(none)' ? [parts[1]] : [];
            snapshot.lines.push({
              multipv: 1,
              depth: Math.max(highestDepth, 1),
              score: { type: 'cp', value: 0 },
              pvUci: bm,
              pvSan: convertUciLineToSan(fen, bm, 4),
            });
          }
          finish(snapshot);
        }
      };

      this.worker.postMessage(`position fen ${fen}`);
      this.searching = true;
      let goCmd = `go depth ${targetDepth}`;
      if (options.nodes) goCmd += ` nodes ${Math.round(options.nodes)}`;
      if (options.movetimeMs) goCmd += ` movetime ${Math.round(options.movetimeMs)}`;
      this.worker.postMessage(goCmd);
    });
  }

  stop(): void {
    this.needsSync = true;
    if (!this.isDead) {
      this.worker.postMessage('stop');
    }
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    this.currentLineListener = null;
    const reject = this.onCrash;
    this.onCrash = null;
    reject?.(new Error('Stockfish worker was terminated.'));
    this.worker.terminate();
  }
}
