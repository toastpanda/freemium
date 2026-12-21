import { Chess } from 'chess.js';
import createStockfish from 'stockfish';
import { describe, expect, it } from 'vitest';
import { buildGameReview, convertUciLineToSan, extractFensFromPgn } from '@/analysis/review-builder';
import { parseUciInfoLine, sideToMoveFromFen } from '@/engine/uci-parser';
import { CLASSIFICATION_ORDER } from '@/shared/constants';
import type { EngineLine, ExtractedGame, PositionEval } from '@/shared/types';

const OPERA_GAME: ExtractedGame = {
  id: 'opera-game-1858',
  white: { username: 'Paul Morphy', rating: 2700, title: 'GM', color: 'w' },
  black: { username: 'Duke Karl / Count Isouard', rating: 1950, color: 'b' },
  result: '1-0',
  isFinished: true,
  source: 'manual',
  pgn: `[Event "Opera Game"]
[Site "Paris"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
};

async function createEngine() {
  let listener: ((line: string) => void) | null = null;
  const sf = createStockfish('lite-single', (line) => listener?.(line));

  const waitFor = (cmd: string, pred: (l: string) => boolean) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        listener = null;
        reject(new Error(`Timeout waiting after "${cmd}"`));
      }, 10000);
      listener = (l) => {
        if (pred(l)) {
          clearTimeout(timer);
          listener = null;
          resolve();
        }
      };
      sf.processCommand(cmd);
    });

  await waitFor('uci', (l) => l === 'uciok');
  sf.processCommand('setoption name Hash value 32');
  sf.processCommand('setoption name MultiPV value 2');
  await waitFor('isready', (l) => l === 'readyok');

  const evaluateFen = async (fen: string, depth: number): Promise<PositionEval> => {
    const chess = new Chess(fen);
    const sideToMove = sideToMoveFromFen(fen);
    if (chess.isGameOver()) {
      const score = chess.isCheckmate()
        ? { type: 'mate' as const, value: sideToMove === 'w' ? -1 : 1 }
        : { type: 'cp' as const, value: 0 };
      return {
        fen,
        depth,
        source: 'stockfish',
        lines: [{ multipv: 1, depth, score, pvUci: [], pvSan: [] }],
      };
    }

    const linesMap = new Map<number, EngineLine>();
    let highestDepth = 0;

    return new Promise<PositionEval>((resolve, reject) => {
      const timer = setTimeout(() => {
        listener = null;
        reject(new Error(`Stockfish timed out evaluating FEN: ${fen}`));
      }, 10000);

      listener = (line) => {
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
            }
          }
        } else if (line.startsWith('bestmove')) {
          clearTimeout(timer);
          listener = null;
          const lines = Array.from(linesMap.values())
            .sort((a, b) => a.multipv - b.multipv)
            .map((l) => ({ ...l, pvSan: convertUciLineToSan(fen, l.pvUci, 6) }));
          resolve({ fen, depth: highestDepth, source: 'stockfish', lines });
        }
      };

      sf.processCommand(`position fen ${fen}`);
      sf.processCommand(`go depth ${depth}`);
    });
  };

  return { sf, evaluateFen };
}

describe('Stockfish 19 WASM end-to-end', () => {
  it(
    'analyzes Paul Morphy Opera Game end-to-end with real Stockfish 19 lite-single WASM',
    async () => {
      const { fens } = extractFensFromPgn(OPERA_GAME.pgn);
      const { sf, evaluateFen } = await createEngine();
      try {
        const depth = 8;
        const evals: PositionEval[] = [];
        for (const fen of fens) {
          evals.push(await evaluateFen(fen, depth));
        }

        const report = buildGameReview(OPERA_GAME, evals, depth);
        expect(report.moves).toHaveLength(33);
        expect(report.opening?.eco).toBe('C41');
        expect(report.whiteAccuracy).toBeGreaterThan(report.blackAccuracy);
        expect(report.whiteAccuracy).toBeGreaterThan(80);

        const lastMove = report.moves[report.moves.length - 1];
        expect(lastMove.san).toBe('Rd8#');
        expect(lastMove.evalAfter).toEqual({ type: 'mate', value: 1 });
        expect(lastMove.motifs.some((m) => m.kind === 'checkmate')).toBe(true);

        for (const m of report.moves) {
          expect(CLASSIFICATION_ORDER).toContain(m.classification);
          expect(m.localCoachHeadline.length).toBeGreaterThan(3);
          expect(m.localCoachComment.length).toBeGreaterThan(8);
        }
      } finally {
        sf.terminate();
      }
    },
    30000,
  );
});
