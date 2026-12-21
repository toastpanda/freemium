import type { EngineLine, EvalScore, PieceColor, PositionEval } from '@/shared/types';
import { sideToMoveFromFen } from '@/engine/uci-parser';
import { evalToPlayerWinPercent } from './win-probability';

/** Win-% difference below which two searches are considered to agree. */
const NOISE = 3;

/** A position's score seen from one move earlier: a mate takes the mating side one move longer. */
function parentScore(score: EvalScore, mover: PieceColor): EvalScore {
  if (score.type !== 'mate') return { ...score };
  const moverMates = mover === 'w' ? score.value > 0 : score.value < 0;
  if (!moverMates) return { ...score };
  return { type: 'mate', value: score.value + (score.value > 0 ? 1 : -1) };
}

/**
 * Makes neighbouring evaluations agree. A position is worth what its best move leads to, but each
 * position is searched on its own, so the search after a move sometimes sees what the one before it
 * missed. Taken at face value, the engine's own best move then looks like a blunder (or a move
 * looks better than "the best move"). Working back from the end of the game, the later search,
 * which sees one move deeper, corrects the earlier one.
 */
export function reconcileEvals(evals: PositionEval[], playedUci: string[]): PositionEval[] {
  const out = evals.slice();
  for (let i = Math.min(out.length - 2, playedUci.length - 1); i >= 0; i--) {
    const before = out[i];
    const afterTop = out[i + 1]?.lines[0];
    const top = before?.lines[0];
    if (!top || !afterTop || top.pvUci.length === 0) continue;
    // A deep cloud evaluation outranks a local search of the next position.
    if (before.source === 'lichess-cloud' && out[i + 1].source !== 'lichess-cloud') continue;

    const mover = sideToMoveFromFen(before.fen);
    const win = (s: EvalScore) => evalToPlayerWinPercent(s, mover);
    const played = playedUci[i];
    const playedLine: EngineLine = {
      multipv: 1,
      depth: Math.max(top.depth, afterTop.depth),
      score: parentScore(afterTop.score, mover),
      pvUci: [played, ...afterTop.pvUci],
      pvSan: [],
    };
    const afterWin = win(playedLine.score);

    if (top.pvUci[0] === played) {
      if (Math.abs(win(top.score) - afterWin) < NOISE) continue;
      const second = before.lines[1];
      // The best move turned out worse than the runner-up: the runner-up is the best move.
      out[i] =
        second && win(second.score) - afterWin >= NOISE
          ? { ...before, lines: [{ ...second, multipv: 1 }, { ...playedLine, multipv: 2 }] }
          : { ...before, lines: [playedLine, ...before.lines.slice(1)] };
    } else if (afterWin - win(top.score) >= NOISE) {
      out[i] = { ...before, lines: [playedLine, { ...top, multipv: 2 }] };
    }
  }
  return out;
}
