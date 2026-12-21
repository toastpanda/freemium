import React, { useEffect, useRef } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import { formatEval } from '@/analysis/win-probability';
import type {
  EvalScore,
  GameOverLabel,
  MoveClassification,
  MoveReview,
} from '@/shared/types';
import { ClassificationBadge } from '@/ui/assets/badges';
import { FigurineSan } from '@/ui/assets/pieces';
import {
  CoachAvatar,
  expressionForClassification,
  type CoachExpression,
} from '@/ui/assets/coach-avatar';
import { Icon } from './Icons';

/** The position before the first move: its own text, with Next ready to go. */
export interface StartNote {
  title: string;
  text: string;
}

/** What the bubble says while a side line is on the board. */
export interface LineNote {
  /** Text before the move ("Trying "), the move itself, and text after it (" is best"). */
  before?: string;
  san?: string;
  after?: string;
  badge?: MoveClassification;
  text: string;
  score: EvalScore | null;
  gameOver?: GameOverLabel | null;
}

export interface CoachBubbleProps {
  /** 'summary' is the report's overview; 'move' always has the action row with Next. */
  mode: 'summary' | 'move';
  move?: MoveReview | null;
  /** Move mode at the start of the game (no move yet). */
  start?: StartNote | null;
  /** Move mode while exploring a line: replaces the game move's headline, score and text. */
  line?: LineNote | null;
  /** Summary mode only. */
  summaryTitle?: string;
  summaryText?: string;
  showMovesActive?: boolean;
  retryActive?: boolean;
  /** Retry feedback replaces the body text while active. */
  retryMessage?: {
    status: 'prompt' | 'checking' | 'correct' | 'wrong';
    text: string;
  } | null;
  retryHintAvailable?: boolean;
  retryHintActive?: boolean;
  onToggleShowMoves?: () => void;
  onStartRetry?: () => void;
  onShowRetryHint?: () => void;
  /** Move mode: the green Next button that ends the action row, as on Chess.com. */
  onNext?: () => void;
  nextDisabled?: boolean;
  /** Exploring a side line: the row is a single green Resume, as on Chess.com. */
  inVariation?: boolean;
  onResume?: () => void;
  /** The last move of opening theory ("… is the last book move"). */
  isLastBook?: boolean;
}

/** "Nf3 is a mistake" → the move set in figurine notation, then the rest in plain text. */
function renderHeadline(headline: string, san: string): React.ReactNode {
  if (!headline.startsWith(san)) return headline;
  return (
    <>
      <FigurineSan san={san} />
      {headline.slice(san.length)}
    </>
  );
}

/**
 * Coach text with its moves in figurine notation, as Chess.com writes them. Only a piece letter
 * followed by a square counts, so ordinary words are left alone.
 */
export function CoachProse({ text }: { text: string }): React.ReactElement {
  const parts = text.split(/((?<![A-Za-z])[KQRBN][a-h]?[1-8]?x?[a-h][1-8][+#]?(?![a-z0-9])|(?<![A-Za-z])[a-h](?:x[a-h])?[18]=[QRBN][+#]?)/);
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <FigurineSan key={i} san={part} /> : part))}
    </>
  );
}

const EvalPill: React.FC<{ score: EvalScore | null; gameOver?: GameOverLabel | null }> = ({
  score,
  gameOver,
}) => {
  const whiteBetter = gameOver
    ? gameOver !== '0-1'
    : !score || (score.type === 'mate' ? score.value > 0 : score.value >= 0);
  return (
    <span className={`or-eval-pill ${whiteBetter ? 'is-white' : 'is-black'}`}>
      {gameOver ?? (score ? formatEval(score, 2) : '…')}
    </span>
  );
};

export const CoachBubble: React.FC<CoachBubbleProps> = ({
  mode,
  move = null,
  start,
  line,
  summaryTitle,
  summaryText,
  showMovesActive = false,
  retryActive = false,
  retryMessage,
  retryHintAvailable = false,
  retryHintActive = false,
  onToggleShowMoves,
  onStartRetry,
  onShowRetryHint,
  onNext,
  nextDisabled = false,
  inVariation = false,
  onResume,
  isLastBook = false,
}) => {
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bubbleRef.current?.scrollTo({ top: 0 });
  }, [move?.ply]);

  // ---- Summary mode -----------------------------------------------------------------------------
  if (mode === 'summary') {
    return (
      <div className="or-coach">
        <div className="or-coach-row">
          <CoachAvatar expression="neutral" size={56} />
          <div className="or-speech-bubble" ref={bubbleRef}>
            {summaryTitle && <div className="or-bubble-title">{summaryTitle}</div>}
            <div className="or-bubble-body">
              <CoachProse text={summaryText || 'Step through the game to see feedback on every move.'} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---- Move mode --------------------------------------------------------------------------------
  const meta = move ? CLASSIFICATION_META[move.classification] : null;
  const isBook = move?.classification === 'book';
  const topTier =
    !move ||
    move.classification === 'best' ||
    move.classification === 'brilliant' ||
    move.classification === 'great';
  const hasBetter =
    move !== null &&
    !isBook &&
    !topTier &&
    !move.isForced &&
    move.bestMoveUci !== move.uci &&
    move.bestMoveSan.length > 0;
  const canShowLine = move !== null && !isBook && move.bestLineSan.length > 0;
  const commentText = move ? move.localCoachComment : (start?.text ?? '');
  const showLine = Boolean(line) && !retryActive;
  const checkingRetry = retryActive && retryMessage?.status === 'checking';

  const bodyText = retryActive && retryMessage ? retryMessage.text : commentText;
  const moveExpression: CoachExpression =
    checkingRetry
      ? 'thinking'
      : retryActive && retryMessage
        ? retryMessage.status === 'correct'
          ? 'happy'
          : retryMessage.status === 'wrong'
            ? 'concerned'
            : 'thinking'
        : showLine
            ? line?.badge
              ? expressionForClassification(line.badge)
              : 'thinking'
            : !move || move.isForced
              ? 'neutral'
              : expressionForClassification(move.classification);

  return (
    <div className="or-coach">
      <div className="or-coach-row">
        <CoachAvatar expression={moveExpression} thinking={checkingRetry} size={56} />
        <div className="or-speech-bubble" ref={bubbleRef}>
          <div
            key={showLine ? `line-${line?.before ?? ''}${line?.san ?? ''}` : (move?.ply ?? 0)}
            className="or-bubble-content"
          >
            {showLine && line ? (
              <div className="or-bubble-headline">
                {line.badge && <ClassificationBadge classification={line.badge} size={22} />}
                <span className="or-bubble-headline-text">
                  {line.before}
                  {line.san && <FigurineSan san={line.san} />}
                  {line.after}
                </span>
                <EvalPill score={line.score} gameOver={line.gameOver} />
              </div>
            ) : move ? (
              <div className="or-bubble-headline">
                <ClassificationBadge classification={move.classification} size={22} />
                <span className="or-bubble-headline-text">
                  {renderHeadline(
                    isLastBook && isBook
                      ? `${move.san} is the last book move`
                      : move.localCoachHeadline,
                    move.san,
                  )}
                </span>
                <EvalPill score={move.evalAfter} gameOver={move.gameOver} />
              </div>
            ) : (
              <div className="or-bubble-headline">
                <span className="or-bubble-headline-text">{start?.title ?? 'Starting position'}</span>
              </div>
            )}

            {retryActive && retryMessage ? (
              <div className={`or-bubble-body or-retry-msg is-${retryMessage.status}`}>
                <CoachProse text={bodyText} />
              </div>
            ) : (
              <div className="or-bubble-body">
                <CoachProse text={showLine && line ? line.text : bodyText} />
              </div>
            )}
          </div>
        </div>
      </div>

      {inVariation && !retryActive && onResume ? (
        <div className="or-review-actions">
          <button
            type="button"
            className="or-action-btn is-next"
            onClick={onResume}
            title="Back to the game (Esc)"
          >
            <Icon name="play" size={18} />
            Resume
          </button>
        </div>
      ) : (
        <div className="or-review-actions">
          {retryActive ? (
            <>
              {retryMessage?.status !== 'correct' && retryHintAvailable && onShowRetryHint && (
                <button
                  type="button"
                  className={`or-action-btn${retryHintActive ? ' is-on' : ''}`}
                  onClick={onShowRetryHint}
                  title="Highlight which piece to move"
                >
                  <Icon name="star" size={18} />
                  {retryHintActive ? 'Shown' : 'Hint'}
                </button>
              )}
              {onStartRetry && (
                <button
                  type="button"
                  className="or-action-btn"
                  onClick={onStartRetry}
                  title="Stop retrying (R)"
                >
                  <Icon name="close" size={16} />
                  Stop
                </button>
              )}
            </>
          ) : (
            <>
              {hasBetter && canShowLine && onToggleShowMoves && (
                <button
                  type="button"
                  className={`or-action-btn${showMovesActive ? ' is-on' : ''}`}
                  onClick={onToggleShowMoves}
                  title="Show the best move and the next few moves (M)"
                >
                  <Icon name="starCircle" size={18} />
                  Best
                </button>
              )}
              {meta?.isRetryable && onStartRetry && (
                <button
                  type="button"
                  className="or-action-btn"
                  onClick={onStartRetry}
                  title="Find a better move on the board (R)"
                >
                  <Icon name="retry" size={17} />
                  Retry
                </button>
              )}
            </>
          )}
          {onNext && (
            <button
              type="button"
              className="or-action-btn is-next"
              onClick={onNext}
              disabled={nextDisabled}
              title="Next highlighted move (K)"
            >
              <Icon name="arrowRight" size={20} />
              Next
            </button>
          )}
        </div>
      )}
    </div>
  );
};
