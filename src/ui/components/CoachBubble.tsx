import React, { useEffect, useRef, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import { formatEval } from '@/analysis/win-probability';
import type {
  EvalScore,
  GameOverLabel,
  MoveClassification,
  MoveReview,
} from '@/shared/types';
import { ClassificationBadge, SkillBadge } from '@/ui/assets/badges';
import { FigurineSan } from '@/ui/assets/pieces';
import {
  CoachAvatar,
  expressionForClassification,
  type CoachExpression,
} from '@/ui/assets/coach-avatar';
import { Icon } from './Icons';

/** What the bubble says instead of the move: a lesson, a line on the board, or a mastered Skill. */
export interface BubbleNote {
  /** Text before the move ("Trying "), the move itself, and text after it (" is best"). */
  before?: string;
  san?: string;
  after?: string;
  badge?: MoveClassification;
  /** Leads with the gold star instead of a move rating. */
  star?: boolean;
  text: string;
  score?: EvalScore | null;
  gameOver?: GameOverLabel | null;
}

/** A button of the action row that can be switched on. */
export interface BubbleAction {
  active: boolean;
  onToggle: () => void;
}

export interface MoveBubbleProps {
  move: MoveReview | null;
  /** Replaces the move's own rating, score and text. */
  note?: BubbleNote | null;
  /** This move gives a Skill point. */
  earnsSkill?: boolean;
  showAvatar: boolean;
  onChooseCoach?: () => void;
  /** Plays out what the move leads to. */
  explain?: BubbleAction | null;
  /** Shows the best move. */
  best?: BubbleAction | null;
  onStartRetry?: () => void;
  retry?: {
    status: 'prompt' | 'checking' | 'correct' | 'wrong';
    text: string;
    hintShown: boolean;
    onHint?: () => void;
    onStop: () => void;
  } | null;
  /** Your own moves are on the board: the row is a single green Resume. */
  onResume?: (() => void) | null;
  onNext: () => void;
  nextDisabled: boolean;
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

const EvalBox: React.FC<{ score: EvalScore | null; gameOver?: GameOverLabel | null }> = ({ score, gameOver }) => {
  const blackBetter = gameOver ? gameOver === '0-1' : !!score && score.value < 0;
  return (
    <span className={`or-bubble-eval${blackBetter ? ' is-black' : ''}`}>
      {gameOver ?? (score ? formatEval(score, 2) : '…')}
    </span>
  );
};

/** Avatar and white bubble, with the bubble's tail between them. */
const CoachRow: React.FC<{
  expression: CoachExpression;
  thinking?: boolean;
  showAvatar?: boolean;
  onChooseCoach?: () => void;
  /** Starts the bubble in this colour, then lets it fade to white. */
  flash?: string;
  bubbleRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}> = ({ expression, thinking, showAvatar = true, onChooseCoach, flash, bubbleRef, children }) => (
  <div
    className={`or-coach-row${showAvatar ? '' : ' is-bare'}${flash ? ' is-flash' : ''}`}
    style={flash ? ({ '--or-flash': flash } as React.CSSProperties) : undefined}
  >
    {showAvatar &&
      (onChooseCoach ? (
        <button type="button" className="or-coach-pick" onClick={onChooseCoach} title="Choose your coach" aria-label="Choose your coach">
          <CoachAvatar expression={expression} thinking={thinking} size={80} />
        </button>
      ) : (
        <CoachAvatar expression={expression} thinking={thinking} size={80} />
      ))}
    <div className="or-bubble-box">
      {showAvatar && (
        <svg className="or-bubble-tail" viewBox="0 0 15 24" width="15" height="24" aria-hidden="true">
          <path d="M15 0v24C12 19 7 16.4 1 16.2c-1.2 0-1.3-1.2-.3-1.7C7 12 12.4 7.6 13.2 0z" fill="currentColor" />
        </svg>
      )}
      <div className="or-speech-bubble" ref={bubbleRef}>
        {children}
      </div>
    </div>
  </div>
);

const reducedMotion = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Types its text out once. The full text holds its place from the start, so nothing moves. */
const Typewriter: React.FC<{ text: string; play: boolean }> = ({ text, play }) => {
  const [shown, setShown] = useState(play && !reducedMotion() ? 0 : text.length);
  useEffect(() => {
    if (shown >= text.length) return;
    const t = window.setTimeout(() => setShown((n) => n + 1), 22);
    return () => window.clearTimeout(t);
  }, [shown, text]);
  if (shown >= text.length) return <CoachProse text={text} />;
  return (
    <>
      {text.slice(0, shown)}
      <span className="or-type-rest" aria-hidden="true">
        {text.slice(shown)}
      </span>
    </>
  );
};

/** The coach on the report and while the engine works: a line of text, no buttons. */
export const CoachSays: React.FC<{
  text: string;
  /** Types the text out when it first appears. */
  typed?: boolean;
  expression?: CoachExpression;
  showAvatar?: boolean;
  onChooseCoach?: () => void;
}> = ({ text, typed = false, expression = 'neutral', showAvatar, onChooseCoach }) => (
  <div className="or-coach is-intro">
    <CoachRow expression={expression} showAvatar={showAvatar} onChooseCoach={onChooseCoach}>
      <div className="or-bubble-body">
        <Typewriter key={text} text={text} play={typed} />
      </div>
    </CoachRow>
  </div>
);

const FLASHES: Partial<Record<MoveClassification, string>> = {
  brilliant: CLASSIFICATION_META.brilliant.color,
  great: CLASSIFICATION_META.great.color,
};

export const MoveBubble: React.FC<MoveBubbleProps> = ({
  move,
  note,
  earnsSkill = false,
  showAvatar,
  onChooseCoach,
  explain,
  best,
  onStartRetry,
  retry,
  onResume,
  onNext,
  nextDisabled,
}) => {
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const shownNote = retry ? null : note;
  const key = retry
    ? 'retry'
    : shownNote
      ? `note-${shownNote.before ?? ''}${shownNote.san ?? ''}${shownNote.after ?? ''}`
      : `move-${move?.ply ?? 0}`;

  useEffect(() => {
    bubbleRef.current?.scrollTo({ top: 0 });
  }, [key]);

  const expression: CoachExpression = retry
    ? retry.status === 'correct'
      ? 'happy'
      : retry.status === 'wrong'
        ? 'concerned'
        : 'thinking'
    : shownNote
      ? shownNote.star
        ? 'excited'
        : shownNote.badge
          ? expressionForClassification(shownNote.badge)
          : 'thinking'
      : !move || move.isForced
        ? 'neutral'
        : expressionForClassification(move.classification);

  const flash = !retry && !shownNote && !earnsSkill && move ? FLASHES[move.classification] : undefined;

  return (
    <>
      <div className="or-coach">
        <CoachRow
          key={flash ? key : 'coach'}
          expression={expression}
          thinking={retry?.status === 'checking'}
          showAvatar={showAvatar}
          onChooseCoach={onChooseCoach}
          flash={flash}
          bubbleRef={bubbleRef}
        >
          <div key={key} className="or-bubble-content">
            {shownNote ? (
              <div className="or-bubble-headline">
                {shownNote.star ? (
                  <SkillBadge size={24} />
                ) : (
                  shownNote.badge && <ClassificationBadge classification={shownNote.badge} size={24} />
                )}
                <span className="or-bubble-headline-text">
                  {shownNote.before}
                  {shownNote.san && <FigurineSan san={shownNote.san} />}
                  {shownNote.after}
                </span>
                {(shownNote.score !== undefined || shownNote.gameOver) && (
                  <EvalBox score={shownNote.score ?? null} gameOver={shownNote.gameOver} />
                )}
              </div>
            ) : move ? (
              <div className="or-bubble-headline">
                {earnsSkill && !retry ? (
                  <SkillBadge size={24} />
                ) : (
                  <ClassificationBadge classification={move.classification} size={24} />
                )}
                <span className="or-bubble-headline-text">
                  {earnsSkill && !retry ? (
                    <>
                      <FigurineSan san={move.san} /> earns a Skill Point
                    </>
                  ) : (
                    move.localCoachHeadline
                  )}
                </span>
                <EvalBox score={move.evalAfter} gameOver={move.gameOver} />
              </div>
            ) : (
              <div className="or-bubble-headline">
                <span className="or-bubble-headline-text">Starting position</span>
              </div>
            )}

            <div className={`or-bubble-body${retry ? ` or-retry-msg is-${retry.status}` : ''}`}>
              <CoachProse text={retry ? retry.text : shownNote ? shownNote.text : (move?.localCoachComment ?? 'Press Next to see the moves that mattered.')} />
            </div>
          </div>
        </CoachRow>
      </div>

      <div className="or-review-actions">
        {onResume && !retry ? (
          <button type="button" className="or-action-btn is-next" onClick={onResume} title="Back to the game (Esc)">
            <Icon name="play" size={18} />
            Resume
          </button>
        ) : (
          <>
            {retry ? (
              <>
                {retry.status !== 'correct' && retry.onHint && (
                  <button
                    type="button"
                    className={`or-action-btn${retry.hintShown ? ' is-on' : ''}`}
                    onClick={retry.onHint}
                    title="Show which piece to move"
                  >
                    <Icon name="bulbPlain" size={20} />
                    Hint
                  </button>
                )}
                <button type="button" className="or-action-btn" onClick={retry.onStop} title="Stop retrying (R)">
                  <Icon name="close" size={16} />
                  {retry.status === 'correct' ? 'Done' : 'Stop'}
                </button>
              </>
            ) : (
              <>
                {explain && (
                  <button
                    type="button"
                    className={`or-action-btn${explain.active ? ' is-on' : ''}`}
                    aria-pressed={explain.active}
                    onClick={explain.onToggle}
                    title={explain.active ? 'Back to the game (E)' : 'Play out what this move leads to (E)'}
                  >
                    <Icon name="bulbPlain" size={20} />
                    {explain.active ? 'Hide' : 'Explain'}
                  </button>
                )}
                {best && (
                  <button
                    type="button"
                    className={`or-action-btn${best.active ? ' is-on' : ''}`}
                    aria-pressed={best.active}
                    onClick={best.onToggle}
                    title={best.active ? 'Back to the game (M)' : 'Show the best move (M)'}
                  >
                    <Icon name="starCircle" size={20} />
                    Best
                  </button>
                )}
                {onStartRetry && (
                  <button type="button" className="or-action-btn" onClick={onStartRetry} title="Find a better move on the board (R)">
                    <Icon name="retry" size={18} />
                    Retry
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              className="or-action-btn is-next"
              onClick={onNext}
              disabled={nextDisabled}
              title="Next key move (K)"
            >
              <Icon name="arrowRight" size={20} />
              Next
            </button>
          </>
        )}
      </div>
    </>
  );
};
