import { Chess } from 'chess.js';
import type { GameOverLabel } from '@/shared/types';

/** What the eval bar and pills show instead of a number once the game is over, else null. */
export function gameOverLabel(fen: string): GameOverLabel | null {
  try {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
    if (chess.isDraw()) return '½-½';
  } catch {
    // Not a legal position
  }
  return null;
}
