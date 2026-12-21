import type {
  AnalysisProgressPayload,
  EngineVariantPreference,
  PortFromClientMessage,
  PortToClientMessage,
  PositionEval,
  RemoteEngineConfig,
  RemoteEngineTestResult,
  RuntimeRequestMessage,
} from '@/shared/types';
import { fetchLichessCloudEval } from './lichess-cloud';
import { evaluatePositionRemote, testRemoteEngine } from './remote-engine';
import { STOCKFISH_FULL_JS_PATH, STOCKFISH_JS_PATH } from './stockfish-asset';
import { StockfishPool } from './stockfish-pool';

export interface AnalyzeGameRequest {
  fens: string[];
  depth: number;
  multipv: number;
  workerCount: number;
  useLichessCloud: boolean;
  playedMovesUci?: string[];
  engineVariant?: EngineVariantPreference;
  remoteEngine?: RemoteEngineConfig;
  onProgress: (payload: AnalysisProgressPayload) => void;
  signal?: AbortSignal;
}

export interface LiveEvalOptions {
  engineVariant?: EngineVariantPreference;
  remoteEngine?: RemoteEngineConfig;
}

export interface EngineClient {
  analyzeGame(req: AnalyzeGameRequest): Promise<PositionEval[]>;
  startLiveEval(
    fen: string,
    depth: number,
    multipv: number,
    onUpdate: (evaluation: PositionEval) => void,
    options?: LiveEvalOptions,
  ): () => void;
  testRemoteEngine(config: RemoteEngineConfig): Promise<RemoteEngineTestResult>;
  dispose(): void;
}

/**
 * Extension content-script client: communicates with the MV3 Background Service Worker
 * (which owns the Offscreen Stockfish Document and proxies Lichess / Remote Engine).
 */
export class ExtensionEngineClient implements EngineClient {
  private port: chrome.runtime.Port | null = null;
  private reqCounter = 0;
  /** Tells this tab's requests apart from other tabs' in the shared engine host. */
  private readonly clientId = Math.random().toString(36).slice(2, 10);

  private getPort(): chrome.runtime.Port {
    if (!this.port) {
      const port = chrome.runtime.connect({ name: 'openreview-analysis' });
      this.port = port;
      port.onDisconnect.addListener(() => {
        void chrome.runtime.lastError; // read it, so Chrome doesn't log it as unchecked
        if (this.port === port) this.port = null;
      });
    }
    return this.port;
  }

  private nextId(prefix: string): string {
    return `${prefix}-${this.clientId}-${++this.reqCounter}`;
  }

  analyzeGame(req: AnalyzeGameRequest): Promise<PositionEval[]> {
    const requestId = this.nextId('game');

    return new Promise<PositionEval[]>((resolve, reject) => {
      const port = this.getPort(); // throws (so rejects) once the extension has been reloaded
      const cleanup = () => {
        port.onMessage.removeListener(onMessage);
        port.onDisconnect.removeListener(onDisconnect);
        req.signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        const cancelMsg: PortFromClientMessage = { type: 'CANCEL_ANALYSIS', requestId };
        try {
          port.postMessage(cancelMsg);
        } catch {
          // Port already gone: nothing left to cancel
        }
        cleanup();
        reject(new DOMException('Analysis aborted', 'AbortError'));
      };

      // The service worker restarted or the extension was reloaded: no answer will ever come.
      const onDisconnect = () => {
        cleanup();
        reject(new Error('Lost connection to the Stockfish worker.'));
      };

      const onMessage = (msg: PortToClientMessage) => {
        if (msg.type === 'ANALYSIS_PROGRESS' && msg.payload.requestId === requestId) {
          req.onProgress(msg.payload);
        } else if (msg.type === 'ANALYSIS_COMPLETE' && msg.requestId === requestId) {
          cleanup();
          resolve(msg.evals);
        } else if (msg.type === 'ANALYSIS_ERROR' && msg.requestId === requestId) {
          cleanup();
          reject(new Error(msg.error));
        }
      };

      port.onMessage.addListener(onMessage);
      port.onDisconnect.addListener(onDisconnect);
      req.signal?.addEventListener('abort', onAbort);

      const startMsg: PortFromClientMessage = {
        type: 'START_GAME_ANALYSIS',
        requestId,
        fens: req.fens,
        depth: req.depth,
        multipv: req.multipv,
        workerCount: req.workerCount,
        useLichessCloud: req.useLichessCloud,
        playedMovesUci: req.playedMovesUci,
        engineVariant: req.engineVariant,
        remoteEngine: req.remoteEngine,
      };
      port.postMessage(startMsg);
    });
  }

  startLiveEval(
    fen: string,
    depth: number,
    multipv: number,
    onUpdate: (evaluation: PositionEval) => void,
    options?: LiveEvalOptions,
  ): () => void {
    const requestId = this.nextId('live');
    const onMessage = (msg: PortToClientMessage) => {
      if (msg.type === 'LIVE_EVAL_UPDATE' && msg.requestId === requestId) {
        onUpdate(msg.evaluation);
      }
    };
    const startMsg: PortFromClientMessage = {
      type: 'START_LIVE_EVAL',
      requestId,
      fen,
      depth,
      multipv,
      engineVariant: options?.engineVariant,
      remoteEngine: options?.remoteEngine,
    };

    let port: chrome.runtime.Port | null = null;
    let reconnects = 0;
    // If the service worker restarts mid-search, ask again once on a fresh connection.
    const onDisconnect = () => {
      port = null;
      if (reconnects++ === 0) start();
    };
    const start = () => {
      try {
        port = this.getPort();
        port.onMessage.addListener(onMessage);
        port.onDisconnect.addListener(onDisconnect);
        port.postMessage(startMsg);
      } catch {
        port = null; // Extension reloaded: the panel shows its "engine is waking up" note
      }
    };
    start();

    return () => {
      if (!port) {
        reconnects = Infinity;
        return;
      }
      port.onMessage.removeListener(onMessage);
      port.onDisconnect.removeListener(onDisconnect);
      try {
        const stopMsg: PortFromClientMessage = { type: 'STOP_LIVE_EVAL', requestId };
        port.postMessage(stopMsg);
      } catch {
        // Port may already be disconnected
      }
    };
  }

  async testRemoteEngine(config: RemoteEngineConfig): Promise<RemoteEngineTestResult> {
    const msg: RuntimeRequestMessage = { type: 'TEST_REMOTE_ENGINE', config };
    const response = (await chrome.runtime.sendMessage(msg)) as RemoteEngineTestResult | undefined;
    return response ?? { ok: false, error: 'No response from extension service worker.' };
  }

  dispose(): void {
    this.port?.disconnect();
    this.port = null;
  }
}

/**
 * Direct Web Worker client used by the standalone local Playground page.
 */
export class DirectWorkerEngineClient implements EngineClient {
  private pool: StockfishPool;
  private reqCounter = 0;

  constructor(workerScriptUrl?: string) {
    this.pool = new StockfishPool((variant) => {
      if (workerScriptUrl) return workerScriptUrl;
      return `./${variant === 'full' && STOCKFISH_FULL_JS_PATH ? STOCKFISH_FULL_JS_PATH : STOCKFISH_JS_PATH}`;
    });
  }

  async analyzeGame(req: AnalyzeGameRequest): Promise<PositionEval[]> {
    const requestId = `local-${Date.now()}-${++this.reqCounter}`;
    return this.pool.analyzeGamePositions(req.fens, {
      depth: req.depth,
      multipv: req.multipv,
      workerCount: req.workerCount,
      useLichessCloud: req.useLichessCloud,
      playedMovesUci: req.playedMovesUci,
      engineVariant: req.engineVariant,
      remoteEngine: req.remoteEngine,
      cloudEvalFn: (fen, multiPv, timeoutMs) => fetchLichessCloudEval(fen, multiPv, timeoutMs),
      remoteEvalFn: (fen, d, mpv, cfg) => evaluatePositionRemote(fen, d, mpv, cfg),
      onProgress: ({ completed, total, ply, evaluation, phase }) => {
        req.onProgress({ requestId, completed, total, ply, evaluation, phase });
      },
      signal: req.signal,
    });
  }

  startLiveEval(
    fen: string,
    depth: number,
    multipv: number,
    onUpdate: (evaluation: PositionEval) => void,
    options?: LiveEvalOptions,
  ): () => void {
    const requestId = `live-local-${++this.reqCounter}`;
    void this.pool.analyzeLivePosition(requestId, fen, depth, multipv, onUpdate, {
      engineVariant: options?.engineVariant,
      remoteEngine: options?.remoteEngine,
      remoteEvalFn: (f, d, mpv, cfg) => evaluatePositionRemote(f, d, mpv, cfg),
    }).catch(() => {}); // the panel notes when no evaluation arrives
    return () => {
      this.pool.stopLiveAnalysis(requestId);
    };
  }

  testRemoteEngine(config: RemoteEngineConfig): Promise<RemoteEngineTestResult> {
    return testRemoteEngine(config);
  }

  dispose(): void {
    this.pool.terminateAll();
  }
}
