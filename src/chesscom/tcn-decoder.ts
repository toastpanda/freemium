import { Chess } from 'chess.js';

const TCN_CHARS =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const PROMOTION_PIECES = ['q', 'n', 'r', 'b', 'k', 'p'] as const;
const FILES = 'abcdefgh';

export interface DecodedTcnMove {
  from: string;
  to: string;
  promotion?: 'q' | 'n' | 'r' | 'b';
}

function indexToSquare(index: number): string {
  const file = index % 8;
  const rank = Math.floor(index / 8) + 1;
  return `${FILES[file]}${rank}`;
}

/**
 * Decodes Chess.com's compact TCN (Two-Character Notation) `moveList` string
 * into UCI `{ from, to, promotion }` move descriptors.
 */
export function decodeTcn(moveList: string): DecodedTcnMove[] {
  const moves: DecodedTcnMove[] = [];
  if (!moveList || typeof moveList !== 'string') return moves;

  for (let i = 0; i + 1 < moveList.length; i += 2) {
    const fromIdx = TCN_CHARS.indexOf(moveList[i]);
    const toRaw = TCN_CHARS.indexOf(moveList[i + 1]);
    if (fromIdx < 0 || fromIdx > 63 || toRaw < 0) {
      throw new Error(`Invalid TCN move pair "${moveList.slice(i, i + 2)}" at offset ${i}`);
    }

    if (toRaw <= 63) {
      moves.push({
        from: indexToSquare(fromIdx),
        to: indexToSquare(toRaw),
      });
    } else {
      // Promotion encoding (offset 64..75): q, n, r, b across file deltas (-1, 0, +1)
      const promoPiece = PROMOTION_PIECES[Math.floor((toRaw - 64) / 3)] ?? 'q';
      const fileDelta = ((toRaw - 1) % 3) - 1;
      const toIdx = fromIdx + (fromIdx < 16 ? -8 : 8) + fileDelta;
      if (toIdx < 0 || toIdx > 63) {
        throw new Error(`Invalid TCN promotion target index ${toIdx} at offset ${i}`);
      }
      const promotion =
        promoPiece === 'q' || promoPiece === 'n' || promoPiece === 'r' || promoPiece === 'b'
          ? promoPiece
          : 'q';
      moves.push({
        from: indexToSquare(fromIdx),
        to: indexToSquare(toIdx),
        promotion,
      });
    }
  }

  return moves;
}

/**
 * Decodes a Chess.com TCN moveList and validates every move with `chess.js`,
 * returning SAN moves and a clean PGN string.
 */
export function decodeTcnToPgn(
  moveList: string,
  headers?: Record<string, string>,
  initialFen?: string,
): { sans: string[]; pgn: string } {
  const decoded = decodeTcn(moveList);
  const chess = initialFen ? new Chess(initialFen) : new Chess();

  if (headers) {
    for (const [k, v] of Object.entries(headers)) {
      if (v) chess.setHeader(k, v);
    }
  }
  if (initialFen) {
    chess.setHeader('SetUp', '1');
    chess.setHeader('FEN', initialFen);
  }

  const sans: string[] = [];
  for (const m of decoded) {
    const res = chess.move({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
    });
    if (!res) {
      throw new Error(`Illegal decoded TCN move: ${m.from}${m.to}${m.promotion ?? ''}`);
    }
    sans.push(res.san);
  }

  return { sans, pgn: chess.pgn() };
}
