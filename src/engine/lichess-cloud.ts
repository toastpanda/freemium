import { convertUciLineToSan } from '@/analysis/review-builder';
import type { EngineLine, EvalScore, PositionEval } from '@/shared/types';

interface LichessCloudResponse {
  fen?: string;
  depth?: number;
  pvs?: Array<{
    moves?: string;
    cp?: number;
    mate?: number;
  }>;
}

/**
 * Fetches cached deep evaluations from Lichess Cloud Eval (already White-perspective).
 * Returns `null` silently on 404, 429, timeout, or network failure so local Stockfish always takes over.
 */
export async function fetchLichessCloudEval(
  fen: string,
  multiPv = 2,
  timeoutMs = 3500,
): Promise<PositionEval | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LichessCloudResponse;
    if (!data?.pvs || data.pvs.length === 0) return null;

    const lines: EngineLine[] = data.pvs.slice(0, multiPv).map((pv, idx) => {
      const score: EvalScore =
        typeof pv.mate === 'number'
          ? { type: 'mate', value: pv.mate }
          : { type: 'cp', value: pv.cp ?? 0 };
      const pvUci = (pv.moves ?? '').trim().split(/\s+/).filter(Boolean);
      return {
        multipv: idx + 1,
        depth: data.depth ?? 20,
        score,
        pvUci,
        pvSan: convertUciLineToSan(fen, pvUci, 8),
      };
    });

    return {
      fen,
      depth: data.depth ?? 20,
      source: 'lichess-cloud',
      lines,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
