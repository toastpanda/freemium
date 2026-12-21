import { convertUciLineToSan } from '@/analysis/review-builder';
import { formatEval } from '@/analysis/win-probability';
import { REMOTE_ENGINE_PRESETS } from '@/shared/constants';
import type {
  EngineLine,
  EvalScore,
  PositionEval,
  RemoteEngineConfig,
  RemoteEngineTestResult,
} from '@/shared/types';
import { normalizeScoreToWhite, sideToMoveFromFen } from './uci-parser';

function isValidUci(tok: string): boolean {
  return /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(tok);
}

function extractUciList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((x) => (typeof x === 'string' ? x.trim().toLowerCase() : ''))
      .filter(isValidUci);
  }
  if (typeof raw === 'string') {
    return raw
      .trim()
      .split(/\s+/)
      .map((t) => t.toLowerCase())
      .filter(isValidUci);
  }
  return [];
}

function parseScoreFromLoose(obj: Record<string, unknown>, sideToMove: 'w' | 'b', alreadyWhite = true): EvalScore | null {
  if (typeof obj.mate === 'number' && Number.isFinite(obj.mate) && obj.mate !== 0) {
    const score: EvalScore = { type: 'mate', value: Math.round(obj.mate) };
    return alreadyWhite ? score : normalizeScoreToWhite(score, sideToMove);
  }
  if (typeof obj.cp === 'number' && Number.isFinite(obj.cp)) {
    const score: EvalScore = { type: 'cp', value: Math.round(obj.cp) };
    return alreadyWhite ? score : normalizeScoreToWhite(score, sideToMove);
  }
  if (typeof obj.centipawns === 'number' && Number.isFinite(obj.centipawns)) {
    const score: EvalScore = { type: 'cp', value: Math.round(obj.centipawns) };
    return alreadyWhite ? score : normalizeScoreToWhite(score, sideToMove);
  }
  if (typeof obj.centipawns === 'string' && /^-?\d+$/.test(obj.centipawns.trim())) {
    const score: EvalScore = { type: 'cp', value: Number.parseInt(obj.centipawns.trim(), 10) };
    return alreadyWhite ? score : normalizeScoreToWhite(score, sideToMove);
  }
  if (typeof obj.eval === 'number' && Number.isFinite(obj.eval)) {
    const score: EvalScore = { type: 'cp', value: Math.round(obj.eval * 100) };
    return alreadyWhite ? score : normalizeScoreToWhite(score, sideToMove);
  }
  if (typeof obj.evaluation === 'number' && Number.isFinite(obj.evaluation)) {
    const score: EvalScore = { type: 'cp', value: Math.round(obj.evaluation * 100) };
    return alreadyWhite ? score : normalizeScoreToWhite(score, sideToMove);
  }
  return null;
}

function resolveEndpointUrl(config: RemoteEngineConfig): string {
  const customUrl = config.url.trim();
  if (config.preset === 'custom') return customUrl;
  const presetMeta = REMOTE_ENGINE_PRESETS.find((p) => p.id === config.preset);
  return customUrl || presetMeta?.defaultUrl || '';
}

function parseGenericCustomResponse(
  data: unknown,
  fen: string,
  depth: number,
  multipv: number,
): PositionEval | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const sideToMove = sideToMoveFromFen(fen);
  const alreadyWhite = obj.perspective !== 'stm';
  const reportedDepth =
    typeof obj.depth === 'number' && Number.isFinite(obj.depth) ? Math.round(obj.depth) : depth;

  // Format A: { lines: [{ score | cp | mate | eval, pv | moves | pvUci, depth?, multipv? }] }
  if (Array.isArray(obj.lines) && obj.lines.length > 0) {
    const lines: EngineLine[] = [];
    for (let i = 0; i < Math.min(obj.lines.length, multipv); i++) {
      const item = obj.lines[i];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      let score: EvalScore | null = null;
      if (rec.score && typeof rec.score === 'object') {
        const sc = rec.score as Record<string, unknown>;
        if ((sc.type === 'cp' || sc.type === 'mate') && typeof sc.value === 'number') {
          score = alreadyWhite
            ? { type: sc.type, value: Math.round(sc.value) }
            : normalizeScoreToWhite({ type: sc.type, value: Math.round(sc.value) }, sideToMove);
        }
      }
      if (!score) score = parseScoreFromLoose(rec, sideToMove, alreadyWhite);
      if (!score) continue;
      const pvUci = extractUciList(rec.pvUci ?? rec.pv ?? rec.moves ?? rec.continuationArr ?? rec.continuation);
      lines.push({
        multipv: typeof rec.multipv === 'number' ? rec.multipv : i + 1,
        depth: typeof rec.depth === 'number' ? Math.round(rec.depth) : reportedDepth,
        score,
        pvUci,
        pvSan: convertUciLineToSan(fen, pvUci, 8),
      });
    }
    if (lines.length > 0) {
      return { fen, depth: reportedDepth, source: 'stockfish', lines };
    }
  }

  // Format B: flat object ({ cp | mate | centipawns | eval, bestmove | move, pv | continuationArr | continuation })
  const score = parseScoreFromLoose(obj, sideToMove, alreadyWhite);
  if (!score) return null;
  let pvUci = extractUciList(obj.pvUci ?? obj.pv ?? obj.continuationArr ?? obj.continuation ?? obj.moves);
  if (pvUci.length === 0 && typeof obj.bestmove === 'string') {
    pvUci = extractUciList(obj.bestmove.replace(/^bestmove\s+/i, '').split(/\s+/)[0]);
  }
  if (pvUci.length === 0 && typeof obj.move === 'string') {
    pvUci = extractUciList(obj.move);
  }
  if (pvUci.length === 0) return null;

  return {
    fen,
    depth: reportedDepth,
    source: 'stockfish',
    lines: [
      {
        multipv: 1,
        depth: reportedDepth,
        score,
        pvUci,
        pvSan: convertUciLineToSan(fen, pvUci, 8),
      },
    ],
  };
}

function parseStockfishOnlineResponse(data: unknown, fen: string, depth: number): PositionEval | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  if (obj.success !== true) return null;

  let score: EvalScore | null = null;
  if (typeof obj.mate === 'number' && Number.isFinite(obj.mate) && obj.mate !== 0) {
    score = { type: 'mate', value: Math.round(obj.mate) };
  } else if (typeof obj.evaluation === 'number' && Number.isFinite(obj.evaluation)) {
    score = { type: 'cp', value: Math.round(obj.evaluation * 100) };
  }
  if (!score) return null;

  let pvUci = extractUciList(obj.continuation);
  if (pvUci.length === 0 && typeof obj.bestmove === 'string') {
    const m = obj.bestmove.match(/bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/i);
    if (m?.[1]) pvUci = [m[1].toLowerCase()];
  }
  if (pvUci.length === 0) return null;

  return {
    fen,
    depth: Math.min(depth, 15),
    source: 'stockfish',
    lines: [
      {
        multipv: 1,
        depth: Math.min(depth, 15),
        score,
        pvUci,
        pvSan: convertUciLineToSan(fen, pvUci, 8),
      },
    ],
  };
}

/**
 * Evaluates a single FEN against a configured remote/custom Stockfish HTTP API.
 * Strictly returns `null` on any network error, timeout, rate limit, or unexpected response
 * so local Stockfish takes over silently.
 */
export async function evaluatePositionRemote(
  fen: string,
  depth: number,
  multipv: number,
  config: RemoteEngineConfig,
  timeoutMs = 4500,
): Promise<PositionEval | null> {
  if (!config.enabled) return null;
  const endpoint = resolveEndpointUrl(config);
  if (!endpoint || !/^https?:\/\//i.test(endpoint)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }

    let res: Response;
    if (config.preset === 'stockfish-online') {
      const clampedDepth = Math.min(15, Math.max(1, depth));
      const url = `${endpoint}?fen=${encodeURIComponent(fen)}&depth=${clampedDepth}`;
      res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
      if (!res.ok) return null;
      const data = await res.json();
      return parseStockfishOnlineResponse(data, fen, clampedDepth);
    }

    headers['Content-Type'] = 'application/json';
    const body =
      config.preset === 'chess-api'
        ? {
            fen,
            depth: Math.min(18, Math.max(1, depth)),
            variants: Math.min(4, Math.max(1, multipv)),
            maxThinkingTime: 100,
          }
        : {
            fen,
            depth,
            multipv,
          };

    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return parseGenericCustomResponse(data, fen, depth, multipv);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function getRemoteEngineLabel(config: RemoteEngineConfig): string {
  if (config.preset === 'stockfish-online') return 'Stockfish.online API';
  if (config.preset === 'chess-api') return 'Chess-API (Stockfish 19)';
  return 'Custom Stockfish API';
}

export async function testRemoteEngine(config: RemoteEngineConfig): Promise<RemoteEngineTestResult> {
  const endpoint = resolveEndpointUrl(config);
  if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
    return { ok: false, error: 'Enter a valid http:// or https:// endpoint URL.' };
  }
  const testFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
  const result = await evaluatePositionRemote(
    testFen,
    12,
    1,
    { ...config, enabled: true },
    6000,
  );
  if (!result || !result.lines[0]) {
    return {
      ok: false,
      error: 'No valid evaluation returned. Check URL, API key, CORS, or server status.',
    };
  }
  return {
    ok: true,
    label: getRemoteEngineLabel(config),
    evalText: `${result.lines[0].pvSan[0] ?? result.lines[0].pvUci[0]} (${formatEval(result.lines[0].score)}, d${result.depth})`,
  };
}
