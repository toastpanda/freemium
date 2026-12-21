import type { EvalScore, PieceColor } from '@/shared/types';

export interface ParsedUciInfo {
  depth: number;
  multipv: number;
  score: EvalScore;
  pvUci: string[];
  isBound: boolean;
}

/**
 * Extracts the side to move ('w' | 'b') from a FEN string.
 */
export function sideToMoveFromFen(fen: string): PieceColor {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

/**
 * Converts a Stockfish side-to-move score into White's perspective.
 * Stockfish ALWAYS reports scores relative to the side to move!
 */
export function normalizeScoreToWhite(score: EvalScore, sideToMove: PieceColor): EvalScore {
  if (sideToMove === 'w') return { ...score };
  // Avoid -0
  return { type: score.type, value: score.value === 0 ? 0 : -score.value };
}

/**
 * Parses a single UCI `info ...` line from Stockfish.
 * Returns `null` for non-eval info lines (e.g. `currmove`, `string`).
 */
export function parseUciInfoLine(line: string, sideToMove: PieceColor): ParsedUciInfo | null {
  if (!line.startsWith('info ')) return null;
  const tokens = line.trim().split(/\s+/);

  let depth = 0;
  let multipv = 1;
  let score: EvalScore | null = null;
  let isBound = false;
  let pvUci: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      depth = Number.parseInt(tokens[++i], 10);
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      multipv = Number.parseInt(tokens[++i], 10);
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[++i];
      const rawVal = Number.parseInt(tokens[++i], 10);
      if ((kind === 'cp' || kind === 'mate') && Number.isFinite(rawVal)) {
        score = normalizeScoreToWhite({ type: kind, value: rawVal }, sideToMove);
      }
      if (tokens[i + 1] === 'lowerbound' || tokens[i + 1] === 'upperbound') {
        isBound = true;
        i++;
      }
    } else if (tok === 'pv') {
      pvUci = tokens.slice(i + 1).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
      break;
    }
  }

  if (!score || depth <= 0) return null;
  return {
    depth,
    multipv: Number.isFinite(multipv) && multipv > 0 ? multipv : 1,
    score,
    pvUci,
    isBound,
  };
}
