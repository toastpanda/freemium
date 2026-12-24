import { fetchLichessCloudEval } from '@/engine/lichess-cloud';
import { evaluatePositionRemote, testRemoteEngine } from '@/engine/remote-engine';
import { loadSettings, watchSettings } from '@/storage/settings';
import type {
  OpenReviewSettings,
  PortFromClientMessage,
  PortToClientMessage,
  RuntimeRequestMessage,
} from '@/shared/types';

/** Ad requests from Chess.com pages are blocked while the switch for it is on (public/rules/ads.json). */
async function applyAdBlocking(settings: Pick<OpenReviewSettings, 'hideUpsells'>): Promise<void> {
  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets(
      settings.hideUpsells ? { enableRulesetIds: ['ads'] } : { disableRulesetIds: ['ads'] },
    );
  } catch (err) {
    console.warn('Freemium: could not switch ad blocking', err);
  }
}
void loadSettings().then(applyAdBlocking);
watchSettings((settings) => void applyAdBlocking(settings));

let creatingOffscreen: Promise<void> | null = null;
const requestToPort = new Map<string, chrome.runtime.Port>();

async function waitForOffscreenReady(): Promise<void> {
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'OFFSCREEN_PING',
      } satisfies RuntimeRequestMessage)) as { ok?: boolean } | undefined;
      if (res?.ok) return;
    } catch {
      // Offscreen module is still initializing
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Offscreen Stockfish host did not respond in time.');
}

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL('offscreen.html');
  const existing = await chrome.offscreen.hasDocument?.();
  if (!existing) {
    if (!creatingOffscreen) {
      creatingOffscreen = chrome.offscreen
        .createDocument({
          url: offscreenUrl,
          reasons: [chrome.offscreen.Reason.WORKERS],
          justification: 'Run local Stockfish WASM workers for free in-page Chess.com Game Review.',
        })
        .finally(() => {
          creatingOffscreen = null;
        });
    }
    await creatingOffscreen;
  }
  await waitForOffscreenReady();
}

function postToPort(requestId: string, message: PortToClientMessage) {
  const port = requestToPort.get(requestId);
  if (!port) return;
  try {
    port.postMessage(message);
  } catch {
    requestToPort.delete(requestId);
  }
}

/**
 * While games are being analyzed, checks that the offscreen engine host is still there. If it
 * crashed (or Chrome closed it), its reviews fail with an error instead of loading forever.
 */
const activeGames = new Set<string>();
let hostWatch: ReturnType<typeof setInterval> | null = null;

function endGame(requestId: string): void {
  activeGames.delete(requestId);
  if (activeGames.size === 0 && hostWatch !== null) {
    clearInterval(hostWatch);
    hostWatch = null;
  }
}

function watchGame(requestId: string): void {
  activeGames.add(requestId);
  hostWatch ??= setInterval(() => {
    void waitForOffscreenReady().catch(() => {
      for (const id of [...activeGames]) {
        postToPort(id, {
          type: 'ANALYSIS_ERROR',
          requestId: id,
          error: 'The Stockfish worker stopped unexpectedly.',
        });
        requestToPort.delete(id);
        endGame(id);
      }
    });
  }, 10_000);
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'openreview-analysis') return;

  const ownedRequestIds = new Set<string>();

  port.onDisconnect.addListener(() => {
    for (const reqId of ownedRequestIds) {
      requestToPort.delete(reqId);
      endGame(reqId);
      for (const type of ['OFFSCREEN_CANCEL_ANALYSIS', 'OFFSCREEN_STOP_LIVE_EVAL'] as const) {
        void chrome.runtime
          .sendMessage({ type, requestId: reqId } satisfies RuntimeRequestMessage)
          .catch(() => {});
      }
    }
    ownedRequestIds.clear();
  });

  port.onMessage.addListener((msg: PortFromClientMessage) => {
    if (msg.type === 'START_GAME_ANALYSIS') {
      ownedRequestIds.add(msg.requestId);
      requestToPort.set(msg.requestId, port);
      void ensureOffscreenDocument()
        .then(() =>
          chrome.runtime.sendMessage({
            type: 'OFFSCREEN_START_GAME_ANALYSIS',
            requestId: msg.requestId,
            fens: msg.fens,
            depth: msg.depth,
            multipv: msg.multipv,
            workerCount: msg.workerCount,
            useLichessCloud: msg.useLichessCloud,
            playedMovesUci: msg.playedMovesUci,
            engineVariant: msg.engineVariant,
            remoteEngine: msg.remoteEngine,
          } satisfies RuntimeRequestMessage),
        )
        .then(() => {
          if (requestToPort.has(msg.requestId)) watchGame(msg.requestId);
        })
        .catch((err) => {
          postToPort(msg.requestId, {
            type: 'ANALYSIS_ERROR',
            requestId: msg.requestId,
            error: err instanceof Error ? err.message : 'Failed to launch Stockfish engine host.',
          });
        });
    } else if (msg.type === 'CANCEL_ANALYSIS') {
      endGame(msg.requestId);
      ownedRequestIds.delete(msg.requestId);
      requestToPort.delete(msg.requestId);
      void chrome.runtime
        .sendMessage({
          type: 'OFFSCREEN_CANCEL_ANALYSIS',
          requestId: msg.requestId,
        } satisfies RuntimeRequestMessage)
        .catch(() => {});
    } else if (msg.type === 'START_LIVE_EVAL') {
      ownedRequestIds.add(msg.requestId);
      requestToPort.set(msg.requestId, port);
      void ensureOffscreenDocument()
        .then(() =>
          chrome.runtime.sendMessage({
            type: 'OFFSCREEN_START_LIVE_EVAL',
            requestId: msg.requestId,
            fen: msg.fen,
            depth: msg.depth,
            multipv: msg.multipv,
            engineVariant: msg.engineVariant,
            remoteEngine: msg.remoteEngine,
          } satisfies RuntimeRequestMessage),
        )
        .catch(() => {});
    } else if (msg.type === 'STOP_LIVE_EVAL') {
      ownedRequestIds.delete(msg.requestId);
      requestToPort.delete(msg.requestId);
      void chrome.runtime
        .sendMessage({
          type: 'OFFSCREEN_STOP_LIVE_EVAL',
          requestId: msg.requestId,
        } satisfies RuntimeRequestMessage)
        .catch(() => {});
    }
  });
});

chrome.runtime.onMessage.addListener((message: RuntimeRequestMessage, _sender, sendResponse) => {
  if (message.type === 'OFFSCREEN_ANALYSIS_PROGRESS') {
    postToPort(message.payload.requestId, {
      type: 'ANALYSIS_PROGRESS',
      payload: message.payload,
    });
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'OFFSCREEN_ANALYSIS_COMPLETE') {
    endGame(message.requestId);
    postToPort(message.requestId, {
      type: 'ANALYSIS_COMPLETE',
      requestId: message.requestId,
      evals: message.evals,
    });
    requestToPort.delete(message.requestId);
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'OFFSCREEN_ANALYSIS_ERROR') {
    endGame(message.requestId);
    postToPort(message.requestId, {
      type: 'ANALYSIS_ERROR',
      requestId: message.requestId,
      error: message.error,
    });
    requestToPort.delete(message.requestId);
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'OFFSCREEN_LIVE_EVAL_UPDATE') {
    postToPort(message.requestId, {
      type: 'LIVE_EVAL_UPDATE',
      requestId: message.requestId,
      evaluation: message.evaluation,
    });
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'FETCH_CHESSCOM_GAME') {
    void (async () => {
      try {
        const res = await fetch(message.url, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          sendResponse({ ok: false, error: `HTTP ${res.status}` });
          return;
        }
        const data = await res.json();
        sendResponse({ ok: true, data });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Fetch error',
        });
      }
    })();
    return true;
  }

  if (message.type === 'LOAD_PUZZLES') {
    void fetch(chrome.runtime.getURL(`puzzles/${Number(message.band)}.txt`))
      .then((r) => r.text())
      .then((text) => sendResponse({ ok: true, text }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'FETCH_LICHESS_CLOUD') {
    void fetchLichessCloudEval(message.fen, message.multiPv).then((data) => {
      sendResponse({ ok: true, data });
    });
    return true;
  }

  if (message.type === 'TEST_REMOTE_ENGINE') {
    void testRemoteEngine(message.config).then((result) => {
      sendResponse(result);
    });
    return true;
  }

  if (message.type === 'REMOTE_ENGINE_EVAL') {
    void evaluatePositionRemote(message.fen, message.depth, message.multipv, message.config).then(
      (data) => {
        sendResponse({ ok: Boolean(data), data });
      },
    );
    return true;
  }

  if (message.type === 'OPEN_PLAYGROUND' && import.meta.env.VITE_OPENREVIEW_STORE !== '1') {
    void chrome.tabs.create({ url: chrome.runtime.getURL('playground.html') });
    sendResponse({ ok: true });
    return false;
  }

  return false;
});
