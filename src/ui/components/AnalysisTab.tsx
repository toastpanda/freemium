import React, { useState } from 'react';
import { gameOverLabel } from '@/analysis/terminal';
import { formatEval } from '@/analysis/win-probability';
import type { PositionEval, VariationState } from '@/shared/types';
import { FigurineSan } from '@/ui/assets/pieces';
import { Icon } from './Icons';

export interface AnalysisTabProps {
  fen: string;
  pgn: string;
  annotatedPgn?: string;
  engineLabel: string;
  liveEval: PositionEval | null;
  liveEvalStalled: boolean;
  variation: VariationState | null;
  onPlayPvLine: (uciMoves: string[]) => void;
  onStepVariation: (delta: number) => void;
  onJumpVariationCursor: (cursor: number) => void;
  onResetToGame: () => void;
  onFlip?: () => void;
  resetLabel?: string;
}

function prefixForFen(fen: string, plyOffset: number): string {
  const parts = fen.split(' ');
  const startMoveNo = Number(parts[5]) || 1;
  const startWhite = parts[1] !== 'b';
  const totalHalf = (startMoveNo - 1) * 2 + (startWhite ? 0 : 1) + plyOffset;
  const moveNo = Math.floor(totalHalf / 2) + 1;
  const isWhite = totalHalf % 2 === 0;
  if (isWhite) return `${moveNo}.`;
  return plyOffset === 0 ? `${moveNo}...` : '';
}

export const AnalysisTab: React.FC<AnalysisTabProps> = ({
  fen,
  pgn,
  annotatedPgn,
  engineLabel,
  liveEval,
  liveEvalStalled,
  variation,
  onPlayPvLine,
  onStepVariation,
  onJumpVariationCursor,
  onResetToGame,
  onFlip,
  resetLabel = 'Back to game',
}) => {
  const [copied, setCopied] = useState<'fen' | 'pgn' | 'review' | null>(null);

  const matchingEval = liveEval && liveEval.fen === fen ? liveEval : null;

  const copyText = (kind: 'fen' | 'pgn' | 'review', value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(kind);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  return (
    <div className="or-analysis">
      <div className="or-analysis-head">
        <span className="or-analysis-engine">{engineLabel}</span>
        <span className="or-analysis-depth">
          {matchingEval ? `depth ${matchingEval.depth}` : 'searching…'}
        </span>
      </div>

      <div className="or-pv-list">
        {!matchingEval || matchingEval.lines.length === 0 ? (
          <div className="or-pv-empty">
            {liveEvalStalled
              ? 'Stockfish is still starting up. If lines don’t appear, try switching tabs or reloading the page.'
              : 'Calculating the top engine lines…'}
          </div>
        ) : (
          matchingEval.lines.map((line) => {
            const pos = line.score.type === 'mate' ? line.score.value > 0 : line.score.value >= 0;
            const moves = (line.pvSan.length > 0 ? line.pvSan : line.pvUci).slice(0, 10);
            const ucis = line.pvUci.slice(0, 10);
            if (moves.length === 0) {
              return (
                <div key={line.multipv} className="or-pv-terminal">
                  <span className={`or-eval-pill ${pos ? 'is-white' : 'is-black'}`}>
                    {gameOverLabel(fen) ?? formatEval(line.score)}
                  </span>
                  <span>The game is over in this position.</span>
                </div>
              );
            }
            return (
              <div key={line.multipv} className="or-pv-line-row">
                <span className={`or-eval-pill ${pos ? 'is-white' : 'is-black'}`}>
                  {formatEval(line.score)}
                </span>
                <div className="or-pv-moves-wrap">
                  {moves.map((mv, idx) => {
                    const pfx = prefixForFen(fen, idx);
                    return (
                      <button
                        key={`${line.multipv}-${idx}`}
                        type="button"
                        className="or-pv-move-chip"
                        onClick={() => onPlayPvLine(ucis.slice(0, idx + 1))}
                        title={`Play up to ${mv}`}
                      >
                        {pfx ? <span className="or-var-num">{pfx}</span> : null}
                        <FigurineSan san={mv} />
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {variation && (
        <div className="or-variation-card is-compact">
          <div className="or-variation-head">
            <span className="or-variation-title">
              <Icon name={variation.source === 'best-line' ? 'star' : 'analysis'} size={14} />
              Exploring variation
            </span>
            <div className="or-variation-controls">
              <button
                type="button"
                className="or-var-step-btn"
                title="Previous variation move (←)"
                aria-label="Previous variation move"
                onClick={() => onStepVariation(-1)}
              >
                <Icon name="chevronLeft" size={14} />
              </button>
              <button
                type="button"
                className="or-var-step-btn"
                title="Next variation move (→)"
                aria-label="Next variation move"
                disabled={variation.cursor >= variation.steps.length - 1}
                onClick={() => onStepVariation(1)}
              >
                <Icon name="chevronRight" size={14} />
              </button>
              <button type="button" className="or-link-btn" onClick={onResetToGame}>
                {resetLabel}
              </button>
            </div>
          </div>

          {variation.steps.length > 0 && (
            <div className="or-var-crumbs" role="list">
              {variation.steps.map((step, i) => {
                const pfx = prefixForFen(variation.baseFen, i);
                return (
                  <button
                    key={`${step.uci}-${i}`}
                    type="button"
                    className={`or-var-chip${i === variation.cursor ? ' is-active' : ''}`}
                    onClick={() => onJumpVariationCursor(i)}
                  >
                    {pfx ? <span className="or-var-num">{pfx}</span> : null}
                    <FigurineSan san={step.san} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <p className="or-analysis-hint">
        Move pieces or click any move above to test possibilities. Right-click a square to mark it, or right-click and drag to draw an arrow (hold Shift, Ctrl or Alt for other colors).
      </p>

      <div className="or-analysis-actions">
        <button type="button" className="or-ghost-btn" onClick={() => copyText('fen', fen)}>
          <Icon name="copy" size={18} />
          {copied === 'fen' ? 'FEN copied' : 'Copy FEN'}
        </button>
        <button type="button" className="or-ghost-btn" onClick={() => copyText('pgn', pgn)}>
          <Icon name="copy" size={18} />
          {copied === 'pgn' ? 'PGN copied' : 'Copy PGN'}
        </button>
        {annotatedPgn && (
          <button
            type="button"
            className="or-ghost-btn"
            onClick={() => copyText('review', annotatedPgn)}
            title="Copy PGN with Stockfish evals, clocks, and best-move comments"
          >
            <Icon name="copy" size={18} />
            {copied === 'review' ? 'Copied!' : 'Review PGN'}
          </button>
        )}
        {onFlip && (
          <button type="button" className="or-ghost-btn" onClick={onFlip} title="Flip board (F)">
            <Icon name="flip" size={18} />
            Flip
          </button>
        )}
      </div>
    </div>
  );
};
