import React, { useEffect, useMemo, useRef } from 'react';
import { gameOverLabel } from '@/analysis/terminal';
import { formatEval } from '@/analysis/win-probability';
import { explainLineMove } from '@/coach/local-coach';
import { CLASSIFICATION_META } from '@/shared/constants';
import type {
  GameReviewReport,
  MoveReview,
  PositionEval,
  VariationState,
} from '@/shared/types';
import { ClassificationBadge } from '@/ui/assets/badges';
import { FigurineSan } from '@/ui/assets/pieces';
import { CoachBubble, type LineNote, type StartNote } from './CoachBubble';
import { EvalGraph, type EvalGraphPoint } from './EvalGraph';
import { Icon } from './Icons';
import { halfMoveIndex, isBadgedMove, KEY_CLASSES, lastBookPly } from '@/ui/review-highlights';

export interface MoveReviewViewProps {
  report: GameReviewReport;
  evalPoints: EvalGraphPoint[];
  currentPly: number;
  activeMove: MoveReview | null;
  variation: VariationState | null;
  /** The Best button is taking the played move back; its line isn't on the board yet. */
  isRetracting?: boolean;
  liveEval: PositionEval | null;
  liveEvalStalled: boolean;
  /** Show each move's remaining clock (Settings; off by default like Chess.com). */
  showMoveTimes: boolean;
  retryState: {
    active: boolean;
    status: 'prompt' | 'checking' | 'correct' | 'wrong';
    message?: string;
    hintSquare?: string;
  };
  onSelectPly: (ply: number, scrubbing?: boolean) => void;
  onScrub?: (ply: number) => void;
  onToggleShowMoves: () => void;
  onExploreAlternatives: () => void;
  onToggleRetry: () => void;
  onShowRetryHint: () => void;
  onJumpVariationCursor: (cursor: number) => void;
  onPlayVariationLine: (uciMoves: string[]) => void;
  onResetToMainline: () => void;
  onNext: () => void;
  nextDisabled: boolean;
  /** "← Highlights" at the end of the list: back to the report. */
  onShowReport: () => void;
  /** "New game" at the end of the list (Chess.com only). */
  onNewGame?: () => void;
}

/** Clock seconds remaining from "h:mm:ss.s". */
function clockToSeconds(raw?: string): number | null {
  if (!raw) return null;
  const parts = raw.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function shortClock(raw?: string): string {
  const secs = clockToSeconds(raw);
  if (secs === null) return '';
  const m = Math.floor(secs / 60);
  const s = secs - m * 60;
  if (m >= 60) {
    return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(Math.floor(s)).padStart(2, '0')}`;
  }
  if (m === 0) return `${s.toFixed(1)}s`;
  return `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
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

export const MoveReviewView: React.FC<MoveReviewViewProps> = ({
  report,
  evalPoints,
  currentPly,
  activeMove,
  variation,
  isRetracting = false,
  liveEval,
  liveEvalStalled,
  showMoveTimes,
  retryState,
  onSelectPly,
  onScrub,
  onToggleShowMoves,
  onExploreAlternatives,
  onToggleRetry,
  onShowRetryHint,
  onJumpVariationCursor,
  onPlayVariationLine,
  onResetToMainline,
  onNext,
  nextDisabled,
  onShowReport,
  onNewGame,
}) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    const btn = activeBtnRef.current;
    if (!list || !btn) return;
    const lr = list.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    if (br.top < lr.top || br.bottom > lr.bottom) {
      list.scrollTo({
        top: list.scrollTop + (br.top - lr.top) - lr.height / 2 + br.height / 2,
        behavior: 'smooth',
      });
    }
  }, [currentPly, variation?.cursor, variation?.steps.length]);

  // Group moves into full-move pairs
  const pairs: Array<{
    moveNumber: number;
    white?: MoveReview;
    black?: MoveReview;
  }> = [];
  for (const m of report.moves) {
    if (m.color === 'w') {
      pairs.push({ moveNumber: m.moveNumber, white: m });
    } else {
      const last = pairs[pairs.length - 1];
      if (last && last.moveNumber === m.moveNumber && !last.black) last.black = m;
      else pairs.push({ moveNumber: m.moveNumber, black: m });
    }
  }

  const hasClocks = showMoveTimes && report.moves.some((m) => Boolean(m.clock));
  const showMovesActive = Boolean(
    variation && variation.source === 'best-line' && variation.anchorPly === currentPly,
  );

  const retryMessage = retryState.active
    ? {
        status: retryState.status,
        text: retryState.message || 'Find a better move on the board.',
      }
    : null;

  const currentStep = variation && variation.cursor >= 0 ? variation.steps[variation.cursor] : null;
  const variationFen = variation ? (currentStep ? currentStep.fen : variation.baseFen) : null;
  const matchingLiveEval =
    variationFen && liveEval && liveEval.fen === variationFen ? liveEval : null;

  const bookPly = lastBookPly(report.moves);
  const lineOver = variationFen ? gameOverLabel(variationFen) : null;

  const startNote: StartNote | null = activeMove
    ? null
    : {
        title: 'Starting position',
        text: `${report.opening ? `This game became a ${report.opening.name}. ` : ''}Press Next to go through the moves that mattered.`,
      };

  // The bubble follows the line on the board, not the game move it branched from.
  const lineNote = useMemo<LineNote | null>(() => {
    if (!variation || isRetracting) return null;
    const step = variation.cursor >= 0 ? variation.steps[variation.cursor] : null;
    const live = matchingLiveEval?.lines[0]?.score ?? null;
    if (!step) {
      return {
        before: 'What would you play?',
        text: 'Move a piece on the board, or pick one of the engine’s ideas below.',
        score: live,
      };
    }
    const fromFen = variation.cursor > 0 ? variation.steps[variation.cursor - 1].fen : variation.baseFen;
    const before = variation.steps[variation.cursor - 1];
    const why = explainLineMove(
      fromFen,
      step.uci,
      before ? { to: before.to, captured: before.san.includes('x') } : undefined,
    );
    const gameOver = gameOverLabel(step.fen);
    if (variation.source === 'best-line') {
      // The whole line shares the evaluation the review gave its first move.
      const known = live ?? activeMove?.evalBefore ?? null;
      return variation.cursor === 0
        ? {
            san: step.san,
            after: ' is best',
            badge: 'best',
            text: why || 'This was the strongest move in the position.',
            score: known,
            gameOver,
          }
        : {
            san: step.san,
            after: variation.cursor % 2 === 1 ? ' is the best reply' : ' comes next',
            text: why || 'Both sides keep playing the engine’s top moves.',
            score: known,
            gameOver,
          };
    }
    const answer = matchingLiveEval?.lines[0]?.pvSan[0];
    return {
      before: 'Trying ',
      san: step.san,
      text: [why, answer ? `The engine would answer with ${answer}.` : gameOver ? '' : 'Checking it with the engine…']
        .filter(Boolean)
        .join(' '),
      score: live,
      gameOver,
    };
  }, [variation, isRetracting, matchingLiveEval, activeMove]);

  // A side line is listed inside the move list, after the move it branches from.
  const startHalf = halfMoveIndex(report.moves[0]?.fenBefore ?? '');
  const branchPly =
    variation && variation.steps.length > 0
      ? halfMoveIndex(variation.baseFen) - startHalf + 1
      : null;
  const inlineLine = variation && branchPly !== null && (
    <div className="or-var-inline" role="list" aria-label="Side line">
      {variation.steps.map((step, i) => {
        const prefix = prefixForFen(variation.baseFen, i);
        const isActive = i === variation.cursor;
        return (
          <button
            key={`${step.uci}-${i}`}
            ref={isActive ? activeBtnRef : null}
            type="button"
            className={`or-var-move${isActive ? ' is-active' : ''}${
              i === 0 && variation.source === 'best-line' ? ' is-best' : ''
            }`}
            onClick={() => onJumpVariationCursor(i)}
          >
            {prefix ? <span className="or-var-num">{prefix}</span> : null}
            <FigurineSan san={step.san} />
          </button>
        );
      })}
    </div>
  );

  const renderMove = (m: MoveReview | undefined) => {
    if (!m) return <span className="or-move-cell" />;
    const isActive = currentPly === m.ply && !variation;
    const badged = isBadgedMove(report.moves, m.ply - 1, bookPly);
    // Only the big moments colour the move text, as on Chess.com.
    const tinted = badged && (KEY_CLASSES.has(m.classification) || m.classification === 'book');
    const meta = CLASSIFICATION_META[m.classification];
    return (
      <button
        ref={isActive ? activeBtnRef : null}
        type="button"
        className={`or-move-cell or-move-btn${isActive ? ' is-active' : ''}${tinted ? ' is-badged' : ''}`}
        style={tinted ? ({ '--or-move-color': meta.color } as React.CSSProperties) : undefined}
        onClick={() => onSelectPly(m.ply)}
        title={meta.label}
      >
        <span className="or-move-badge-slot">
          {badged && <ClassificationBadge classification={m.classification} size={16} />}
        </span>
        <FigurineSan san={m.san} />
      </button>
    );
  };

  return (
    <div className="or-move-review">
      <CoachBubble
        mode="move"
        move={activeMove}
        start={startNote}
        line={lineNote}
        showMovesActive={showMovesActive}
        retryActive={retryState.active}
        retryMessage={retryMessage}
        retryHintAvailable={Boolean(activeMove?.bestMoveUci && activeMove.bestMoveUci.length >= 2)}
        retryHintActive={Boolean(retryState.hintSquare)}
        onToggleShowMoves={onToggleShowMoves}
        onStartRetry={onToggleRetry}
        onShowRetryHint={onShowRetryHint}
        onNext={onNext}
        nextDisabled={nextDisabled}
        inVariation={Boolean(variation)}
        onResume={onResetToMainline}
        isLastBook={Boolean(activeMove && activeMove.ply === bookPly)}
      />

      {!retryState.active && variation && !isRetracting && (
        <div className="or-variation-card">
          <div className="or-variation-head">
            <span className="or-variation-title">
              {currentStep ? (
                <>
                  Ideas after <FigurineSan san={currentStep.san} />
                </>
              ) : (
                'Candidate moves'
              )}
            </span>
            <span className="or-variation-controls">
              {variation.source === 'best-line' && (
                <button
                  type="button"
                  className="or-link-btn"
                  onClick={onExploreAlternatives}
                  title="Go back before this move and try your own idea"
                >
                  Try your own move
                </button>
              )}
              {matchingLiveEval && <span className="or-poss-depth">depth {matchingLiveEval.depth}</span>}
            </span>
          </div>

            {!matchingLiveEval || matchingLiveEval.lines.length === 0 ? (
              <div className="or-poss-loading">
                {liveEvalStalled
                  ? 'The engine is still starting. This can take a few seconds.'
                  : lineOver
                    ? 'The game is over here.'
                    : 'Looking for the best continuations…'}
              </div>
            ) : (
              <div className="or-poss-list">
                {matchingLiveEval.lines.slice(0, 3).map((line) => {
                  const pos =
                    line.score.type === 'mate' ? line.score.value > 0 : line.score.value >= 0;
                  const ucis = line.pvUci.slice(0, 4);
                  const sans = (line.pvSan.length > 0 ? line.pvSan : line.pvUci).slice(0, 4);
                  if (ucis.length === 0) return null;
                  return (
                    <div key={line.multipv} className="or-poss-row">
                      <span className={`or-eval-pill ${pos ? 'is-white' : 'is-black'}`}>
                        {formatEval(line.score)}
                      </span>
                      <div className="or-poss-chips">
                        {sans.map((san, idx) => {
                          const pfx = variationFen ? prefixForFen(variationFen, idx) : '';
                          return (
                            <button
                              key={`${line.multipv}-${idx}`}
                              type="button"
                              className="or-poss-chip"
                              onClick={() => onPlayVariationLine(ucis.slice(0, idx + 1))}
                              title={`Play up to ${san}`}
                            >
                              {pfx ? <span className="or-var-num">{pfx}</span> : null}
                              <FigurineSan san={san} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
        </div>
      )}

      <div className="or-move-list" ref={listRef}>
        {pairs.length === 0 ? (
          <div className="or-move-empty">No moves in this game yet.</div>
        ) : (
          pairs.map((pair, i) => {
            const dark = i % 2 === 1 ? ' is-dark' : '';
            const splitsWhite = branchPly !== null && pair.white?.ply === branchPly;
            const afterBlack = branchPly !== null && pair.black?.ply === branchPly;
            if (splitsWhite) {
              // "11. Bxf6 …", the side line, then "11. … Qxf6", as on Chess.com.
              return (
                <React.Fragment key={pair.moveNumber}>
                  <div className={`or-move-row${dark}`}>
                    <span className="or-move-num">{pair.moveNumber}.</span>
                    {renderMove(pair.white)}
                    <span className="or-move-cell or-move-ellipsis">…</span>
                  </div>
                  {inlineLine}
                  {pair.black && (
                    <div className={`or-move-row${dark}`}>
                      <span className="or-move-num">{pair.moveNumber}.</span>
                      <span className="or-move-cell or-move-ellipsis">…</span>
                      {renderMove(pair.black)}
                    </div>
                  )}
                </React.Fragment>
              );
            }
            return (
              <React.Fragment key={pair.moveNumber}>
                <div className={`or-move-row${dark}`}>
                  <span className="or-move-num">{pair.moveNumber}.</span>
                  {renderMove(pair.white)}
                  {renderMove(pair.black)}
                  {hasClocks && (
                    <span className="or-move-clocks">
                      <span>{shortClock(pair.white?.clock)}</span>
                      <span>{shortClock(pair.black?.clock)}</span>
                    </span>
                  )}
                </div>
                {afterBlack && inlineLine}
              </React.Fragment>
            );
          })
        )}
        {branchPly !== null && branchPly > report.moves.length && inlineLine}
        {report.game.result && report.game.result !== '*' && (
          <div className="or-move-result">{report.game.result}</div>
        )}
        <div className="or-move-end-actions">
          <button type="button" className="or-btn-secondary is-compact" onClick={onShowReport}>
            <Icon name="arrowLeft" size={18} />
            Highlights
          </button>
          {onNewGame && (
            <button type="button" className="or-btn-secondary is-compact" onClick={onNewGame}>
              New game
            </button>
          )}
        </div>
      </div>
      <div className="or-move-graph">
        <EvalGraph
          points={evalPoints}
          currentPly={currentPly}
          onSelectPly={onSelectPly}
          onScrub={onScrub}
          height={64}
        />
      </div>
    </div>
  );
};
