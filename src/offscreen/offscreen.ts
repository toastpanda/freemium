import { fetchLichessCloudEval } from '@/engine/lichess-cloud';
import { evaluatePositionRemote } from '@/engine/remote-engine';
import { STOCKFISH_FULL_JS_PATH, STOCKFISH_JS_PATH } from '@/engine/stockfish-asset';
import { StockfishPool } from '@/engine/stockfish-pool';
import type { RuntimeRequestMessage } from '@/shared/types';

const pool = new StockfishPool((variant) =>
  chrome.runtime.getURL(
    variant === 'full' && STOCKFISH_FULL_JS_PATH ? STOCKFISH_FULL_JS_PATH : STOCKFISH_JS_PATH,
  ),
);
const activeJobs = new Map<string, AbortController>();

function postToBackground(message: RuntimeRequestMessage): void {
  void chrome.runtime.sendMessage(message).catch(() => {});
}

chrome.runtime.onMessage.addListener((message: RuntimeRequestMessage, _sender, sendResponse) => {
  if (message.type === 'OFFSCREEN_PING') {
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'OFFSCREEN_START_GAME_ANALYSIS') {
    const {
      requestId,
      fens,
      depth,
      multipv,
      workerCount,
      useLichessCloud,
      playedMovesUci,
      engineVariant,
      remoteEngine,
    } = message;
    activeJobs.get(requestId)?.abort();
    const controller = new AbortController();
    activeJobs.set(requestId, controller);

    sendResponse({ ok: true });

    void pool
      .analyzeGamePositions(fens, {
        depth,
        multipv,
        workerCount,
        useLichessCloud,
        playedMovesUci,
        engineVariant,
        remoteEngine,
        cloudEvalFn: (fen, mpv, timeoutMs) => fetchLichessCloudEval(fen, mpv, timeoutMs),
        remoteEvalFn: (fen, d, mpv, cfg) => evaluatePositionRemote(fen, d, mpv, cfg),
        onProgress: ({ completed, total, ply, evaluation, phase }) => {
          postToBackground({
            type: 'OFFSCREEN_ANALYSIS_PROGRESS',
            payload: { requestId, completed, total, ply, evaluation, phase },
          });
        },
        signal: controller.signal,
      })
      .then((evals) => {
        if (!controller.signal.aborted) {
          postToBackground({
            type: 'OFFSCREEN_ANALYSIS_COMPLETE',
            requestId,
            evals,
          });
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        postToBackground({
          type: 'OFFSCREEN_ANALYSIS_ERROR',
          requestId,
          error: err instanceof Error ? err.message : 'Stockfish analysis failed.',
        });
      })
      .finally(() => {
        activeJobs.delete(requestId);
      });
    return false;
  }

  if (message.type === 'OFFSCREEN_CANCEL_ANALYSIS') {
    activeJobs.get(message.requestId)?.abort();
    activeJobs.delete(message.requestId);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'OFFSCREEN_START_LIVE_EVAL') {
    const { requestId, fen, depth, multipv, engineVariant, remoteEngine } = message;
    sendResponse({ ok: true });
    void pool
      .analyzeLivePosition(
        requestId,
        fen,
        depth,
        multipv,
        (evaluation) => {
          postToBackground({
            type: 'OFFSCREEN_LIVE_EVAL_UPDATE',
            requestId,
            evaluation,
          });
        },
        {
          engineVariant,
          remoteEngine,
          remoteEvalFn: (f, d, mpv, cfg) => evaluatePositionRemote(f, d, mpv, cfg),
        },
      )
      .catch(() => {});
    return false;
  }

  if (message.type === 'OFFSCREEN_STOP_LIVE_EVAL') {
    pool.stopLiveAnalysis(message.requestId);
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
