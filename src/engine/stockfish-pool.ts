import { effectiveWorkerCount } from '@/engine/worker-count';
import { Chess } from 'chess.js';
import { isPieceSacrifice } from '@/analysis/tactics';
import { evalToPlayerWinPercent } from '@/analysis/win-probability';
import type { EngineVariantPreference, PositionEval, RemoteEngineConfig } from '@/shared/types';
import { StockfishWorker } from './stockfish-worker';

export type ResolvedEngineVariant = 'full' | 'lite';
export type WorkerUrlResolver = string | ((variant: ResolvedEngineVariant) => string);

export interface PoolAnalysisOptions {
  depth: number;
  multipv: number;
  workerCount: number;
  useLichessCloud: boolean;
  playedMovesUci?: string[];
  engineVariant?: EngineVariantPreference;
  remoteEngine?: RemoteEngineConfig;
  cloudEvalFn?: (fen: string, multiPv: number, timeoutMs?: number) => Promise<PositionEval | null>;
  remoteEvalFn?: (
    fen: string,
    depth: number,
    multipv: number,
    config: RemoteEngineConfig,
  ) => Promise<PositionEval | null>;
  onProgress: (info: {
    completed: number;
    total: number;
    ply: number;
    evaluation: PositionEval;
    phase?: 'evaluating' | 'refining';
  }) => void;
  signal?: AbortSignal;
}

/**
 * Search limits per depth. The node cap is what bounds a search: unlike a time cap it stops at the
 * same place on every run, however busy the machine is. (The old 360 ms cap at depth 16 cut
 * Morphy's 15. Bxd7+ off before Stockfish saw the mate, and made labels flip between runs.)
 * `safetyMs` only guards against a hung or extremely slow machine.
 */
export function searchLimitsForDepth(depth: number): { nodes: number; safetyMs: number } {
  if (depth <= 14) return { nodes: 300_000, safetyMs: 8_000 };
  if (depth <= 16) return { nodes: 400_000, safetyMs: 12_000 };
  if (depth <= 18) return { nodes: 1_000_000, safetyMs: 20_000 };
  if (depth <= 20) return { nodes: 2_500_000, safetyMs: 40_000 };
  return { nodes: 5_000_000, safetyMs: 60_000 };
}

/**
 * Positions are searched in fixed chunks, last ply first, each starting from a cleared hash table.
 * The chunk layout never depends on the worker count or on which worker is free, so neither do
 * the results.
 */
const CHUNK_PLIES = 8;
/** Opening plies that Lichess may already have evaluated. */
const CLOUD_PLIES = 24;

function offersPieceSacrifice(fen: string, playedUci?: string): boolean {
  if (!playedUci || playedUci.length < 4) return false;
  try {
    const before = new Chess(fen);
    const after = new Chess(fen);
    const mv = after.move({
      from: playedUci.slice(0, 2),
      to: playedUci.slice(2, 4),
      promotion: playedUci[4],
    });
    return isPieceSacrifice(before, after, mv);
  } catch {
    return false;
  }
}

function mergePass2Lines(base: PositionEval, refined: PositionEval): PositionEval {
  const baseTop = base.lines.find((l) => l.multipv === 1) ?? base.lines[0];
  const refTop = refined.lines.find((l) => l.multipv === 1) ?? refined.lines[0];
  const refSecond = refined.lines.find((l) => l.multipv === 2);

  // Preserve Pass 1's deeper top line while attaching Pass 2's 2nd best alternative
  if (baseTop && refTop && baseTop.depth > refTop.depth) {
    const merged = [baseTop];
    if (refSecond && refSecond.pvUci[0] !== baseTop.pvUci[0]) {
      merged.push(refSecond);
    } else if (refTop.pvUci[0] !== baseTop.pvUci[0]) {
      merged.push({ ...refTop, multipv: 2 });
    }
    return {
      ...base,
      lines: merged,
    };
  }
  return refined;
}

interface LiveSlot {
  worker: StockfishWorker;
  requestId: string;
  abort: AbortController;
}

/** Live engines kept at once; a third tab takes over the one unused for longest. */
const MAX_LIVE_SLOTS = 2;

/** Request ids look like `live-<client>-<n>`; everything before the counter names the owner. */
const liveOwner = (requestId: string) => requestId.replace(/-\d+$/, '');

/**
 * Coordinates a parallel pool of single-threaded Stockfish WASM workers (Lite or Full NNUE)
 * plus a dedicated live-analysis worker slot for interactive Analysis / variation browsing.
 *
 * Game analysis uses:
 * - Lichess Cloud lookups for the opening (tolerating 1 transposition miss),
 * - Optional remote/custom Stockfish HTTP API with automatic local fallback,
 * - Pass 1 (MultiPV=1) over fixed chunks, node-capped, so every run gives the same evaluations,
 * - Pass 2 (selective MultiPV=2, and deeper where pass 1 contradicts itself or sees a big error).
 */
export class StockfishPool {
  private poolWorkers: StockfishWorker[] = [];
  private poolUrl = '';
  private gameQueue: Promise<unknown> = Promise.resolve();
  /** Live-analysis engines by owner (tab), least recently used first. */
  private liveSlots = new Map<string, LiveSlot>();
  private readonly urlResolver: (variant: ResolvedEngineVariant) => string;

  constructor(resolveWorkerUrl: WorkerUrlResolver) {
    this.urlResolver =
      typeof resolveWorkerUrl === 'function' ? resolveWorkerUrl : () => resolveWorkerUrl;
  }

  private resolveTargetVariant(pref: EngineVariantPreference = 'auto'): ResolvedEngineVariant {
    if (pref === 'lite') return 'lite';
    if (pref === 'full') return 'full';
    // 'auto': prefer full if the resolver gives a distinct URL from lite
    const fullUrl = this.urlResolver('full');
    const liteUrl = this.urlResolver('lite');
    return fullUrl !== liteUrl ? 'full' : 'lite';
  }

  private ensurePoolSize(targetCount: number, variant: ResolvedEngineVariant): StockfishWorker[] {
    const desiredUrl = this.urlResolver(variant);
    if (this.poolUrl && this.poolUrl !== desiredUrl) {
      for (const w of this.poolWorkers) w.terminate();
      this.poolWorkers = [];
    }
    this.poolUrl = desiredUrl;
    this.poolWorkers = this.poolWorkers.filter((w) => !w.isDead);

    const count = effectiveWorkerCount(targetCount, variant);

    while (this.poolWorkers.length < count) {
      this.poolWorkers.push(new StockfishWorker(desiredUrl, 48));
    }
    while (this.poolWorkers.length > count) {
      const extra = this.poolWorkers.pop();
      extra?.terminate();
    }
    return this.poolWorkers;
  }

  /**
   * Analyzes one game at a time: the offscreen document serves every tab, and two reviews sharing
   * the workers would disturb each other's hash tables (and could resize the pool mid-search).
   */
  analyzeGamePositions(fens: string[], options: PoolAnalysisOptions): Promise<PositionEval[]> {
    const run = this.gameQueue
      .catch(() => {})
      .then(() => {
        if (options.signal?.aborted) throw new DOMException('Analysis aborted', 'AbortError');
        return this.runGameAnalysis(fens, options);
      });
    this.gameQueue = run;
    return run;
  }

  private async runGameAnalysis(
    fens: string[],
    options: PoolAnalysisOptions,
  ): Promise<PositionEval[]> {
    const total = fens.length;
    const results = new Array<PositionEval>(total);
    let completed = 0;

    if (total === 0) return results;

    const recordResult = (idx: number, evaluation: PositionEval) => {
      results[idx] = evaluation;
      completed++;
      options.onProgress({
        completed,
        total,
        ply: idx,
        evaluation,
        phase: 'evaluating',
      });
    };

    const variant = this.resolveTargetVariant(options.engineVariant);
    const workers = this.ensurePoolSize(options.workerCount, variant);
    const { nodes, safetyMs } = searchLimitsForDepth(options.depth);
    const checkAborted = () => {
      if (options.signal?.aborted) throw new DOMException('Analysis aborted', 'AbortError');
    };

    // 1. Opening positions from Lichess Cloud, in order (tolerates 1 miss for transpositions).
    const runCloudWalker = async () => {
      if (!options.useLichessCloud || !options.cloudEvalFn) return;
      const cloudLimit = Math.min(total, CLOUD_PLIES);
      let misses = 0;
      for (let i = 0; i < cloudLimit; i++) {
        if (options.signal?.aborted) return;
        const evalResult = await options
          .cloudEvalFn(fens[i], Math.max(options.multipv, 2), i === 0 ? 2500 : 1500)
          .catch(() => null);
        if (options.signal?.aborted) return;
        if (!evalResult || evalResult.depth < options.depth - 2) {
          // The start position is always in the cloud, so missing it means Lichess is unreachable.
          if (i === 0 || ++misses >= 2) return;
          continue;
        }
        misses = 0;
        recordResult(i, evalResult);
      }
    };
    const cloudDone = runCloudWalker();

    const remoteFn = options.remoteEngine?.enabled ? options.remoteEvalFn : undefined;
    const remoteSlots = options.remoteEngine?.preset === 'custom' ? 4 : 2;
    let remoteBusy = 0;

    const evaluate = async (
      worker: StockfishWorker,
      idx: number,
      depth: number,
      multipv: number,
      nodeBudget: number,
    ): Promise<PositionEval> =>
      worker.evaluatePosition(fens[idx], {
        depth,
        multipv,
        nodes: nodeBudget,
        movetimeMs: safetyMs,
        hashMb: 48,
        signal: options.signal,
      });

    let crashes = 0;
    /** Runs jobs on all workers; each job owns one worker, with a cleared hash, until it ends. */
    const runJobs = async (jobs: Array<(worker: StockfishWorker) => Promise<void>>) => {
      let next = 0;
      await Promise.all(
        workers.map(async (_, slot) => {
          while (next < jobs.length) {
            checkAborted();
            const job = jobs[next++];
            for (;;) {
              const worker = workers[slot];
              worker.newGame();
              try {
                await job(worker);
                break;
              } catch (err) {
                // A crashed engine is replaced and its job resumed; keep crashing and we give up.
                if (options.signal?.aborted || !worker.isDead || ++crashes > 2) throw err;
                workers[slot] = new StockfishWorker(worker.scriptUrl, 48);
              }
            }
          }
        }),
      );
      checkAborted();
    };

    // 2. Pass 1 (MultiPV 1): each chunk walks ply i+1 -> ply i, so the hash stays warm.
    const chunkStarts: number[] = [];
    for (let lo = 0; lo < total; lo += CHUNK_PLIES) chunkStarts.push(lo);
    // Opening chunks go last: they wait for the cloud, which usually leaves them little to do.
    const ordered = [
      ...chunkStarts.filter((lo) => lo >= CLOUD_PLIES),
      ...chunkStarts.filter((lo) => lo < CLOUD_PLIES).reverse(),
    ];
    await runJobs(
      ordered.map((lo) => async (worker) => {
        if (lo < CLOUD_PLIES) await cloudDone;
        for (let idx = Math.min(total, lo + CHUNK_PLIES) - 1; idx >= lo; idx--) {
          checkAborted();
          if (results[idx]) continue;
          if (remoteFn && options.remoteEngine && remoteBusy < remoteSlots) {
            remoteBusy++;
            const remote = await remoteFn(
              fens[idx],
              options.depth,
              options.multipv,
              options.remoteEngine,
            )
              .catch(() => null)
              .finally(() => {
                remoteBusy--;
              });
            checkAborted();
            if (remote) {
              recordResult(idx, remote);
              continue;
            }
          }
          recordResult(idx, await evaluate(worker, idx, options.depth, 1, nodes));
        }
      }),
    );

    // 3. Refining: a second line where the runner-up decides the label (Great / Brilliant / Miss),
    //    and a deeper look wherever the first pass contradicts itself or calls a big error.
    if (options.multipv >= 2 && total > 1) {
      const second = new Set<number>();
      const deeper = new Set<number>();
      for (let i = 0; i < total - 1; i++) {
        const topBefore = results[i]?.lines[0];
        const topAfter = results[i + 1]?.lines[0];
        if (!topBefore || !topAfter || topBefore.pvUci.length === 0) continue;

        const color = fens[i].split(' ')[1] === 'b' ? 'b' : 'w';
        const winBefore = evalToPlayerWinPercent(topBefore.score, color);
        const winAfter = evalToPlayerWinPercent(topAfter.score, color);
        const winLoss = Math.max(0, winBefore - winAfter);
        const playedUci = options.playedMovesUci?.[i];
        const isTop = Boolean(playedUci && playedUci === topBefore.pvUci[0]);
        const offersPiece = offersPieceSacrifice(fens[i], playedUci);

        // The engine's own move can't lose ground, and a move can't beat the best one: either way
        // one of the two searches missed something.
        const contradicts = (isTop && winLoss >= 3) || (!isTop && winAfter - winBefore >= 3);
        const bigError = winLoss >= 10;
        if (playedUci && (contradicts || bigError)) {
          if (results[i].source === 'stockfish') deeper.add(i);
          if (results[i + 1].source === 'stockfish' && topAfter.pvUci.length > 0) deeper.add(i + 1);
        }

        if (results[i].lines.length >= 2) continue; // already MultiPV (cloud or remote)
        if (
          (isTop && winAfter >= 35) ||
          (winBefore >= 60 && winLoss >= 10) ||
          offersPiece ||
          (!options.playedMovesUci && i >= 6 && i % 3 === 0)
        ) {
          second.add(i);
        }
      }

      const targets = Array.from(new Set([...second, ...deeper])).sort((a, b) => b - a);
      if (targets.length > 0) {
        let refinedDone = 0;
        const groups = new Map<number, number[]>();
        for (const idx of targets) {
          const key = Math.floor(idx / CHUNK_PLIES);
          groups.set(key, [...(groups.get(key) ?? []), idx]);
        }
        await runJobs(
          Array.from(groups.values()).map((group) => async (worker) => {
            for (const idx of group) {
              checkAborted();
              const deep = deeper.has(idx);
              const refined = await evaluate(
                worker,
                idx,
                options.depth + (deep ? 2 : 0),
                second.has(idx) ? 2 : 1,
                nodes * (deep ? 2 : 1),
              );
              results[idx] = mergePass2Lines(results[idx], refined);
              refinedDone++;
              options.onProgress({
                completed: refinedDone,
                total: targets.length,
                ply: idx,
                evaluation: results[idx],
                phase: 'refining',
              });
            }
          }),
        );
      }
    }

    if (options.signal?.aborted) {
      throw new DOMException('Analysis aborted', 'AbortError');
    }

    return results;
  }

  /** Evaluates one position for a tab, replacing that tab's previous live search only. */
  async analyzeLivePosition(
    requestId: string,
    fen: string,
    depth: number,
    multipv: number,
    onUpdate: (evaluation: PositionEval) => void,
    options?: {
      engineVariant?: EngineVariantPreference;
      remoteEngine?: RemoteEngineConfig;
      remoteEvalFn?: (
        fen: string,
        depth: number,
        multipv: number,
        config: RemoteEngineConfig,
      ) => Promise<PositionEval | null>;
    },
  ): Promise<void> {
    const owner = liveOwner(requestId);
    const controller = new AbortController();
    const worker = this.claimLiveSlot(owner, requestId, controller, options?.engineVariant);

    // Optional instant remote lookup first (streams local Stockfish as fallback / deeper refinement)
    if (options?.remoteEngine?.enabled && options.remoteEvalFn) {
      void options.remoteEvalFn(fen, depth, multipv, options.remoteEngine).then((remote) => {
        if (remote && !controller.signal.aborted) {
          onUpdate(remote);
        }
      });
    }

    try {
      const finalEval = await worker.evaluatePosition(fen, {
        depth,
        multipv,
        hashMb: 64,
        onUpdate,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        onUpdate(finalEval);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      throw err;
    }
  }

  private claimLiveSlot(
    owner: string,
    requestId: string,
    abort: AbortController,
    preference?: EngineVariantPreference,
  ): StockfishWorker {
    const url = this.urlResolver(this.resolveTargetVariant(preference));
    const previous = this.liveSlots.get(owner);
    previous?.abort.abort();
    let worker = previous?.worker;
    if (worker && (worker.isDead || worker.scriptUrl !== url)) {
      worker.terminate();
      worker = undefined;
    }
    this.liveSlots.delete(owner);
    if (!worker && this.liveSlots.size >= MAX_LIVE_SLOTS) {
      const [oldestOwner, oldest] = this.liveSlots.entries().next().value!;
      oldest.abort.abort();
      this.liveSlots.delete(oldestOwner);
      if (oldest.worker.isDead || oldest.worker.scriptUrl !== url) oldest.worker.terminate();
      else worker = oldest.worker;
    }
    worker ??= new StockfishWorker(url, 64);
    this.liveSlots.set(owner, { worker, requestId, abort });
    return worker;
  }

  /** Stops the live search with this id; a no-op if its tab has already moved on to another. */
  stopLiveAnalysis(requestId: string): void {
    const slot = this.liveSlots.get(liveOwner(requestId));
    if (slot?.requestId === requestId) slot.abort.abort();
  }

  terminateAll(): void {
    for (const slot of this.liveSlots.values()) {
      slot.abort.abort();
      slot.worker.terminate();
    }
    this.liveSlots.clear();
    for (const w of this.poolWorkers) w.terminate();
    this.poolWorkers = [];
    this.poolUrl = '';
  }
}
