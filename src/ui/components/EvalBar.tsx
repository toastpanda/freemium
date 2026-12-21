import React from 'react';
import { evalToBarPercent, formatEval } from '@/analysis/win-probability';
import type { EvalScore, GameOverLabel } from '@/shared/types';

export interface EvalBarProps {
  score: EvalScore;
  flipped: boolean;
  /** The game is over in this position: the bar shows the result instead of a score. */
  gameOver?: GameOverLabel | null;
}

/** Vertical evaluation bar: 30 px, white #fff over #403d39, score printed on the leading side. */
export const EvalBar: React.FC<EvalBarProps> = ({ score, flipped, gameOver }) => {
  const whitePct = gameOver
    ? { '1-0': 100, '0-1': 0, '½-½': 50 }[gameOver]
    : evalToBarPercent(score);
  const whiteAdvantage = gameOver
    ? gameOver !== '0-1'
    : score.type === 'mate'
      ? score.value > 0
      : score.value >= 0;
  // Chess.com prints the magnitude only; the side of the bar tells you who is better.
  const label = gameOver ?? formatEval(score, 1).replace(/^[+-]/, '');

  // White fills from White's edge of the board.
  const whiteStyle: React.CSSProperties = flipped
    ? { top: 0, height: `${whitePct}%` }
    : { bottom: 0, height: `${whitePct}%` };
  const whiteAtBottom = !flipped;
  const labelAtBottom = whiteAdvantage ? whiteAtBottom : !whiteAtBottom;

  return (
    <div className="or-eval-bar" role="img" aria-label={gameOver ? `Game over, ${gameOver}` : `Evaluation ${formatEval(score, 1)}`}>
      <div className="or-eval-fill-white" style={whiteStyle} />
      <div className="or-eval-tick" />
      <span
        className={`or-eval-label ${whiteAdvantage ? 'on-white' : 'on-black'} ${labelAtBottom ? 'at-bottom' : 'at-top'}`}
      >
        {label}
      </span>
    </div>
  );
};
