import React, { useEffect, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import type { GameReviewReport, MoveClassification, PieceColor, PlayerInfo } from '@/shared/types';
import { ClassificationBadge } from '@/ui/assets/badges';
import { CoachBubble } from './CoachBubble';
import { EvalGraph, type EvalGraphPoint } from './EvalGraph';
import { Icon } from './Icons';

export interface SummaryViewProps {
  report: GameReviewReport;
  evalPoints: EvalGraphPoint[];
  currentPly: number;
  onSelectPly: (ply: number, scrubbing?: boolean) => void;
  onScrub?: (ply: number) => void;
  /** Jumps to the next move of this classification (optionally only one colour), cycling. */
  onJumpToClassification: (classification: MoveClassification, color?: PieceColor) => void;
}

const PHASE_LABELS: Record<'opening' | 'middlegame' | 'endgame', string> = {
  opening: 'Opening',
  middlegame: 'Middlegame',
  endgame: 'Endgame',
};

/** Chess.com's report order (Book now sits right under Great). */
export const SUMMARY_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'book',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const SummaryAvatar: React.FC<{ player: PlayerInfo; winner?: boolean }> = ({ player, winner }) => (
  <div className="or-sum-player">
    <span className="or-sum-player-name" title={player.username}>
      {player.username}
    </span>
    <div className={`or-sum-avatar ${player.color === 'w' ? 'is-white' : 'is-black'}${winner ? ' is-winner' : ''}`}>
      {player.avatarUrl ? (
        <img src={player.avatarUrl} alt="" referrerPolicy="no-referrer" />
      ) : (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <rect width="40" height="40" fill={player.color === 'w' ? '#d9d6d1' : '#5d5a57'} />
          <circle cx="20" cy="15" r="7.5" fill={player.color === 'w' ? '#9e9b97' : '#8b8885'} />
          <path d="M6 40c1.5-9 7.5-13.5 14-13.5S32.5 31 34 40z" fill={player.color === 'w' ? '#9e9b97' : '#8b8885'} />
        </svg>
      )}
    </div>
  </div>
);

const animatedReports = new Set<number>();

/** Rows shown when the table is collapsed. */
const COLLAPSED_ROWS = new Set<MoveClassification>(['brilliant', 'great', 'best', 'mistake', 'miss', 'blunder']);
/** Chess.com opens the full table; the choice is remembered for the session. */
let tableExpanded = true;

export const SummaryView: React.FC<SummaryViewProps> = ({
  report,
  evalPoints,
  currentPly,
  onSelectPly,
  onScrub,
  onJumpToClassification,
}) => {
  const [displayWhite, setDisplayWhite] = useState(report.whiteAccuracy);
  const [displayBlack, setDisplayBlack] = useState(report.blackAccuracy);
  const [expanded, setExpanded] = useState(tableExpanded);
  const toggleExpanded = () => {
    tableExpanded = !expanded;
    setExpanded(tableExpanded);
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || animatedReports.has(report.analyzedAt)) {
      setDisplayWhite(report.whiteAccuracy);
      setDisplayBlack(report.blackAccuracy);
      return;
    }
    animatedReports.add(report.analyzedAt);
    const start = performance.now();
    const duration = 420;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setDisplayWhite(report.whiteAccuracy * eased);
      setDisplayBlack(report.blackAccuracy * eased);
      if (t < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [report.analyzedAt, report.whiteAccuracy, report.blackAccuracy]);

  return (
    <div className="or-summary">
      <CoachBubble
        mode="summary"
        summaryText={report.localSummary}
      />

      <EvalGraph points={evalPoints} currentPly={currentPly} onSelectPly={onSelectPly} onScrub={onScrub} />

      <div className="or-sum-grid" role="table" aria-label="Game review summary">
        <div className="or-sum-row is-players" role="row">
          <span className="or-sum-label">Players</span>
          <span className="or-sum-cell is-w">
            <SummaryAvatar player={report.game.white} winner={report.game.result === '1-0'} />
          </span>
          <span />
          <span className="or-sum-cell is-b">
            <SummaryAvatar player={report.game.black} winner={report.game.result === '0-1'} />
          </span>
        </div>

        <div className="or-sum-row is-accuracy" role="row">
          <span className="or-sum-label">Accuracy</span>
          <span className="or-sum-cell is-w">
            <span className="or-score-box is-white">{displayWhite.toFixed(1)}</span>
          </span>
          <span />
          <span className="or-sum-cell is-b">
            <span className="or-score-box is-black">{displayBlack.toFixed(1)}</span>
          </span>
        </div>

        <div className="or-sum-divider" />

        {SUMMARY_ORDER.filter((cls) => expanded || COLLAPSED_ROWS.has(cls)).map((cls) => {
          const meta = CLASSIFICATION_META[cls];
          const wCount = report.counts.w[cls];
          const bCount = report.counts.b[cls];
          const any = wCount + bCount > 0;
          return (
            <div key={cls} className={`or-sum-row is-class${any ? '' : ' is-empty'}`} role="row">
              <button
                type="button"
                className="or-sum-label is-button"
                disabled={!any}
                onClick={() => onJumpToClassification(cls)}
                title={any ? `Go to next ${meta.label.toLowerCase()} move` : undefined}
              >
                {meta.label}
              </button>
              <button
                type="button"
                className="or-sum-count"
                style={{ color: meta.color }}
                disabled={wCount === 0}
                onClick={() => onJumpToClassification(cls, 'w')}
                title={wCount > 0 ? `Cycle through White's ${meta.label.toLowerCase()} moves` : undefined}
              >
                {wCount}
              </button>
              <span className="or-sum-icon">
                <ClassificationBadge classification={cls} size={28} />
              </span>
              <button
                type="button"
                className="or-sum-count"
                style={{ color: meta.color }}
                disabled={bCount === 0}
                onClick={() => onJumpToClassification(cls, 'b')}
                title={bCount > 0 ? `Cycle through Black's ${meta.label.toLowerCase()} moves` : undefined}
              >
                {bCount}
              </button>
            </div>
          );
        })}

        <button
          type="button"
          className="or-sum-expand"
          aria-expanded={expanded}
          aria-label={expanded ? 'Show fewer move types' : 'Show all move types'}
          title={expanded ? 'Show fewer' : 'Show all'}
          onClick={toggleExpanded}
        >
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={22} />
        </button>

        <div className="or-sum-divider" />

        <div className="or-sum-row is-rating" role="row">
          <span className="or-sum-label">Game Rating</span>
          <span className="or-sum-cell is-w">
            <span className="or-score-box is-white is-small">{report.whiteEstimatedRating}</span>
          </span>
          <span />
          <span className="or-sum-cell is-b">
            <span className="or-score-box is-black is-small">{report.blackEstimatedRating}</span>
          </span>
        </div>

        {report.phases.length > 0 && <div className="or-sum-divider" />}

        {report.phases.map((p) => (
          <div key={p.phase} className="or-sum-row is-phase" role="row">
            <span className="or-sum-label">{PHASE_LABELS[p.phase]}</span>
            <span className="or-sum-cell is-w">
              {p.whiteGrade ? (
                <button
                  type="button"
                  className="or-phase-btn"
                  onClick={() => onSelectPly(Math.max(1, p.startPly))}
                  title={`${PHASE_LABELS[p.phase]}: ${CLASSIFICATION_META[p.whiteGrade].label}`}
                >
                  <ClassificationBadge classification={p.whiteGrade} size={28} />
                </button>
              ) : (
                <span className="or-phase-empty" />
              )}
            </span>
            <span />
            <span className="or-sum-cell is-b">
              {p.blackGrade ? (
                <button
                  type="button"
                  className="or-phase-btn"
                  onClick={() => onSelectPly(Math.max(1, p.startPly))}
                  title={`${PHASE_LABELS[p.phase]}: ${CLASSIFICATION_META[p.blackGrade].label}`}
                >
                  <ClassificationBadge classification={p.blackGrade} size={28} />
                </button>
              ) : (
                <span className="or-phase-empty" />
              )}
            </span>
          </div>
        ))}
      </div>

      <p className="or-sum-footnote">
        Analyzed with {report.engineLabel ?? 'Stockfish 19'} · depth {report.depth}
      </p>
    </div>
  );
};
