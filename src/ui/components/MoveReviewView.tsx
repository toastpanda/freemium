import React, { useEffect, useMemo, useRef } from 'react';
import { gameOverLabel } from '@/analysis/terminal';
import { explainLineMove } from '@/coach/local-coach';
import { CLASSIFICATION_META } from '@/shared/constants';
import type {
  GameReviewReport,
  MoveReview,
  OpenReviewSettings,
  PositionEval,
  ReportCardArea,
  Takeaway,
  VariationState,
} from '@/shared/types';
import { SKILL_BY_ID } from '@/skills/catalog';
import type { SkillId } from '@/skills/types';
import { ClassificationBadge, SKILL_GOLD, SkillBadge } from '@/ui/assets/badges';
import { FigurineSan } from '@/ui/assets/pieces';
import { halfMoveIndex, lastBookPly } from '@/ui/review-highlights';
import { MoveBubble, type BubbleNote } from './CoachBubble';
import { EvalGraph, type EvalGraphPoint } from './EvalGraph';
import { Icon, type IconName } from './Icons';
import { SkillStrip } from './SkillStrip';

/** The Skill on show for the current move. */
export interface SkillMoment {
  ply: number;
  skill: SkillId;
  points: number;
  earning: boolean;
}

export interface MoveReviewViewProps {
  report: GameReviewReport;
  settings: OpenReviewSettings;
  evalPoints: EvalGraphPoint[];
  currentPly: number;
  activeMove: MoveReview | null;
  /** Marked in the list; the same moves Next stops on. */
  highlights: ReadonlySet<number>;
  /** Moves that give (or just gave) a Skill point. */
  skillPlies: ReadonlySet<number>;
  skillMoment: SkillMoment | null;
  /** Said by the coach instead of the move: a lesson, or a mastered Skill. */
  note: BubbleNote | null;
  takeaway: Takeaway | null;
  variation: VariationState | null;
  /** The Best button is taking the played move back; its line isn't on the board yet. */
  isRetracting?: boolean;
  /** Explain is showing where the move leads. */
  explaining: boolean;
  liveEval: PositionEval | null;
  retryState: {
    active: boolean;
    status: 'prompt' | 'checking' | 'correct' | 'wrong';
    message?: string;
    hintSquare?: string;
  };
  onSelectPly: (ply: number, scrubbing?: boolean) => void;
  onScrub?: (ply: number) => void;
  onChooseCoach: () => void;
  onExplain: () => void;
  onToggleBest: () => void;
  onToggleRetry: () => void;
  onShowRetryHint: () => void;
  onJumpVariationCursor: (cursor: number) => void;
  onResetToMainline: () => void;
  onNext: () => void;
  nextDisabled: boolean;
  onSelectTakeaway: (takeaway: Takeaway) => void;
  onSkillTakeoff: () => void;
  onSkillLanded: () => void;
  skillOrigin: () => { x: number; y: number } | null;
  onOpenSkill: (id: SkillId) => void;
  /** "← Highlights" at the end of the list: back to the report. */
  onShowReport: () => void;
  /** "New 3 min" at the end of the list (Chess.com only). */
  onNewGame?: () => void;
}

/** Clock seconds remaining from "h:mm:ss.s". */
function clockToSeconds(raw?: string): number | null {
  if (!raw) return null;
  const parts = raw.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Base time and increment in seconds, from a PGN time control such as "180+2". */
export function parseTimeControl(raw?: string): { base: number; increment: number } | null {
  const m = /^(\d+)(?:\+(\d+))?$/.exec(raw ?? '');
  return m ? { base: Number(m[1]), increment: Number(m[2] ?? 0) } : null;
}

/** "10:00", "1:30:00". */
export function clockText(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = String(secs % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "3 min", "3 | 2", "30 sec". */
export function timeControlName(raw?: string): string | null {
  const tc = parseTimeControl(raw);
  if (!tc) return null;
  if (tc.base < 60) return `${tc.base} sec${tc.increment ? ` | ${tc.increment}` : ''}`;
  const min = tc.base / 60;
  return tc.increment ? `${min} | ${tc.increment}` : `${min} min`;
}

function spentLabel(secs: number | undefined): string {
  if (secs === undefined) return '';
  if (secs < 60) return `${secs.toFixed(1)}s`;
  return `${Math.floor(secs / 60)}m ${String(Math.round(secs % 60)).padStart(2, '0')}s`;
}

/** Seconds spent on every move, by ply. */
export function timeSpent(moves: MoveReview[], timeControl?: string): Map<number, number> {
  const tc = parseTimeControl(timeControl);
  const last: Record<string, number | null> = { w: tc?.base ?? null, b: tc?.base ?? null };
  const spent = new Map<number, number>();
  for (const m of moves) {
    const now = clockToSeconds(m.clock);
    const before = last[m.color];
    if (now !== null && before !== null) spent.set(m.ply, Math.max(0, before - now + (tc?.increment ?? 0)));
    last[m.color] = now;
  }
  return spent;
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

export const AREA_ICONS: Record<ReportCardArea, IconName> = {
  opening: 'book',
  tactics: 'bolt',
  strategy: 'solution',
  endgame: 'timer',
};

export const MoveReviewView: React.FC<MoveReviewViewProps> = ({
  report,
  settings,
  evalPoints,
  currentPly,
  activeMove,
  highlights,
  skillPlies,
  skillMoment,
  note,
  takeaway,
  variation,
  isRetracting = false,
  explaining,
  liveEval,
  retryState,
  onSelectPly,
  onScrub,
  onChooseCoach,
  onExplain,
  onToggleBest,
  onToggleRetry,
  onShowRetryHint,
  onJumpVariationCursor,
  onResetToMainline,
  onNext,
  nextDisabled,
  onSelectTakeaway,
  onSkillTakeoff,
  onSkillLanded,
  skillOrigin,
  onOpenSkill,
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
  }, [currentPly, variation?.cursor, variation?.steps.length, skillMoment?.ply]);

  const pairs = useMemo(() => {
    const out: Array<{ moveNumber: number; white?: MoveReview; black?: MoveReview }> = [];
    for (const m of report.moves) {
      const last = out[out.length - 1];
      if (m.color === 'w') out.push({ moveNumber: m.moveNumber, white: m });
      else if (last && last.moveNumber === m.moveNumber && !last.black) last.black = m;
      else out.push({ moveNumber: m.moveNumber, black: m });
    }
    return out;
  }, [report.moves]);

  const spent = useMemo(
    () => (settings.showMoveTimes ? timeSpent(report.moves, report.game.timeControl) : null),
    [settings.showMoveTimes, report],
  );
  const bookPly = lastBookPly(report.moves);

  // The bubble follows the line on the board, not the game move it branched from.
  const lineNote = useMemo<BubbleNote | null>(() => {
    if (!variation || isRetracting || variation.cursor < 0) return null;
    const step = variation.steps[variation.cursor];
    if (!step) return null;
    const live = liveEval?.fen === step.fen ? (liveEval.lines[0]?.score ?? null) : null;
    const before = variation.steps[variation.cursor - 1];
    const why = explainLineMove(
      before?.fen ?? variation.baseFen,
      step.uci,
      before
        ? { to: before.to, captured: before.san.includes('x') }
        : variation.source === 'explain' && activeMove && variation.baseFen === activeMove.fenAfter
          ? { to: activeMove.to, captured: activeMove.san.includes('x') }
          : undefined,
    );
    const gameOver = gameOverLabel(step.fen);
    if (variation.source !== 'user') {
      const bestFirst = variation.cursor === 0 && variation.baseFen === activeMove?.fenBefore;
      // The whole line shares one evaluation: the one the review gave its first position.
      const known = variation.baseFen === activeMove?.fenBefore ? activeMove.evalBefore : (activeMove?.evalAfter ?? null);
      return {
        san: step.san,
        after: bestFirst ? ' is best' : '',
        badge: bestFirst ? 'best' : undefined,
        text: why || (bestFirst ? 'This was the strongest move here.' : 'This keeps the line going.'),
        score: live ?? known,
        gameOver,
      };
    }
    const answer = liveEval?.fen === step.fen ? liveEval.lines[0]?.pvSan[0] : undefined;
    return {
      san: step.san,
      text: [why, answer ? `The best answer is ${answer}.` : ''].filter(Boolean).join(' ') || 'Let’s see where this goes.',
      score: live,
      gameOver,
    };
  }, [variation, isRetracting, liveEval, activeMove]);

  const hasBetter =
    !!activeMove &&
    activeMove.classification !== 'book' &&
    !['best', 'brilliant', 'great'].includes(activeMove.classification) &&
    !activeMove.isForced &&
    activeMove.bestMoveUci !== activeMove.uci &&
    activeMove.bestLineUci.length > 0;
  const canExplain =
    !!activeMove &&
    !activeMove.gameOver &&
    ((activeMove.replyUci?.length ?? 0) > 0 || (activeMove.classification === 'miss' && activeMove.bestLineUci.length > 0));

  // A side line is listed inside the move list, after the move it branches from.
  const startHalf = halfMoveIndex(report.moves[0]?.fenBefore ?? '');
  const branchPly =
    variation && variation.steps.length > 0 ? halfMoveIndex(variation.baseFen) - startHalf + 1 : null;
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
            className={`or-var-move${isActive ? ' is-active' : ''}`}
            onClick={() => onJumpVariationCursor(i)}
          >
            {prefix ? <span className="or-var-num">{prefix}</span> : null}
            <FigurineSan san={step.san} outline={step.fen.split(' ')[1] === 'w'} />
          </button>
        );
      })}
    </div>
  );

  const renderMove = (m: MoveReview | undefined, side: 'white' | 'black') => {
    if (!m) return null;
    const isActive = currentPly === m.ply && !variation;
    const skill = skillPlies.has(m.ply);
    const marked = skill || highlights.has(m.ply);
    const meta = CLASSIFICATION_META[m.classification];
    return (
      <span className={`or-move-node is-${side}`}>
        <span className="or-move-badge-slot">
          {skill ? <SkillBadge size={18} /> : marked && <ClassificationBadge classification={m.classification} size={18} />}
        </span>
        <button
          ref={isActive ? activeBtnRef : null}
          type="button"
          className={`or-move-btn${isActive ? ' is-active' : ''}`}
          style={marked ? { color: skill ? SKILL_GOLD : meta.color } : undefined}
          onClick={() => onSelectPly(m.ply)}
          title={m.ply === bookPly && m.opening ? m.opening.name : meta.label}
        >
          <FigurineSan san={m.san} outline={m.color === 'b'} />
        </button>
      </span>
    );
  };

  const row = (key: string, n: number, dark: boolean, white: React.ReactNode, black: React.ReactNode, times?: React.ReactNode) => (
    <div key={key} className={`or-move-row${dark ? ' is-dark' : ''}`}>
      <span className="or-move-num">{n}.</span>
      {white}
      {black}
      {times}
    </div>
  );
  const dots = (side: 'white' | 'black') => (
    <span className={`or-move-node is-${side}`}>
      <span className="or-move-ellipsis">…</span>
    </span>
  );

  const name = timeControlName(report.game.timeControl);

  return (
    <div className="or-move-review">
      <MoveBubble
        move={activeMove}
        note={note ?? lineNote}
        earnsSkill={!!activeMove && skillPlies.has(activeMove.ply)}
        showAvatar={settings.showCoachAvatar}
        onChooseCoach={onChooseCoach}
        explain={canExplain ? { active: explaining, onToggle: onExplain } : null}
        best={hasBetter ? { active: variation?.source === 'best-line', onToggle: onToggleBest } : null}
        onStartRetry={
          activeMove && !variation && hasBetter && CLASSIFICATION_META[activeMove.classification].isRetryable ? onToggleRetry : undefined
        }
        retry={
          retryState.active
            ? {
                status: retryState.status,
                text: retryState.message ?? '',
                hintShown: Boolean(retryState.hintSquare),
                onHint: activeMove && activeMove.bestMoveUci.length >= 2 ? onShowRetryHint : undefined,
                onStop: onToggleRetry,
              }
            : null
        }
        onResume={variation?.source === 'user' ? onResetToMainline : null}
        onNext={onNext}
        nextDisabled={nextDisabled}
      />

      <div className="or-move-list" ref={listRef}>
        {pairs.map((pair, i) => {
          const dark = i % 2 === 1;
          const key = String(pair.moveNumber);
          const times = spent && (
            <span className="or-move-times">
              <span>{spentLabel(pair.white && spent.get(pair.white.ply))}</span>
              <span>{spentLabel(pair.black && spent.get(pair.black.ply))}</span>
            </span>
          );
          if (branchPly !== null && pair.white?.ply === branchPly) {
            // "11. Bxf6 …", the side line, then "11. … Qxf6", as on Chess.com.
            return (
              <React.Fragment key={key}>
                {row(`${key}w`, pair.moveNumber, dark, renderMove(pair.white, 'white'), dots('black'))}
                {inlineLine}
                {pair.black && row(`${key}b`, pair.moveNumber, dark, dots('white'), renderMove(pair.black, 'black'))}
              </React.Fragment>
            );
          }
          return (
            <React.Fragment key={key}>
              {row(key, pair.moveNumber, dark, renderMove(pair.white, 'white'), renderMove(pair.black, 'black'), times)}
              {branchPly !== null && pair.black?.ply === branchPly && inlineLine}
            </React.Fragment>
          );
        })}
        {branchPly !== null && branchPly > report.moves.length && inlineLine}
        {report.game.result !== '*' && <div className="or-move-result">{report.game.result.replace(/1\/2/g, '½')}</div>}
        {report.takeaways.length > 0 && (
          <div className="or-takeaways" role="list" aria-label="Takeaways">
            {report.takeaways.map((t) => (
              <button
                key={t.area}
                type="button"
                className={`or-takeaway${takeaway?.area === t.area ? ' is-on' : ''}`}
                onClick={() => onSelectTakeaway(t)}
              >
                <Icon name={AREA_ICONS[t.area]} size={20} />
                {t.title}
              </button>
            ))}
          </div>
        )}
        <div className="or-move-end-actions">
          <button type="button" className="or-action-btn" onClick={onShowReport}>
            <Icon name="arrowLeft" size={20} />
            Highlights
          </button>
          {onNewGame && (
            <button type="button" className="or-action-btn" onClick={onNewGame}>
              {name ? `New ${name}` : 'New Game'}
            </button>
          )}
        </div>
      </div>

      <div className={`or-skill-slot${skillMoment ? ' is-open' : ''}`}>
        {skillMoment && (
          <SkillStrip
            key={`${skillMoment.ply}-${skillMoment.skill}`}
            skill={SKILL_BY_ID[skillMoment.skill]}
            points={skillMoment.points}
            earning={skillMoment.earning}
            origin={skillOrigin}
            onTakeoff={onSkillTakeoff}
            onLanded={onSkillLanded}
            onOpen={() => onOpenSkill(skillMoment.skill)}
          />
        )}
      </div>

      <div className="or-move-graph">
        <EvalGraph points={evalPoints} currentPly={currentPly} onSelectPly={onSelectPly} onScrub={onScrub} height={80} />
      </div>
    </div>
  );
};
