import React, { useEffect, useMemo, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import type { GameReviewReport, MoveClassification, PieceColor, PlayerInfo, ReportCardArea } from '@/shared/types';
import { ClassificationBadge, SkillBadge } from '@/ui/assets/badges';
import { CoachSays } from './CoachBubble';
import { EvalGraph, type EvalGraphPoint } from './EvalGraph';
import { Icon } from './Icons';

export interface SummaryViewProps {
  report: GameReviewReport;
  evalPoints: EvalGraphPoint[];
  currentPly: number;
  /** Skill points still to collect in this game, or null when it has none to give. */
  skillPoints: number | null;
  showAvatar: boolean;
  onChooseCoach: () => void;
  onSelectPly: (ply: number, scrubbing?: boolean) => void;
  onScrub?: (ply: number) => void;
  /** Jumps to the next move of this classification (optionally only one colour), cycling. */
  onJumpToClassification: (classification: MoveClassification, color?: PieceColor) => void;
}

const AREA_LABELS: Record<ReportCardArea, string> = {
  opening: 'Opening',
  tactics: 'Tactics',
  strategy: 'Strategy',
  endgame: 'Endgame',
};

/** Chess.com's report order. */
export const SUMMARY_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'tricky',
  'book',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

const POSITIVE: MoveClassification[] = SUMMARY_ORDER.slice(0, 7);

/** Rows that stay when the table is folded: the three best kinds of good move, and the real errors. */
export function foldedRows(count: (cls: MoveClassification) => number): Set<MoveClassification> {
  const byUse = [...POSITIVE.filter((c) => count(c) > 0), ...POSITIVE.filter((c) => count(c) === 0)];
  return new Set<MoveClassification>([...byUse.slice(0, 3), 'mistake', 'miss', 'blunder']);
}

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

/** Label, White's value, the icon between the players, Black's value. */
export const SummaryRow: React.FC<{
  kind: string;
  label: React.ReactNode;
  white?: React.ReactNode;
  icon?: React.ReactNode;
  black?: React.ReactNode;
}> = ({ kind, label, white, icon, black }) => (
  <div className={`or-sum-row is-${kind}`} role="row">
    {typeof label === 'string' ? <span className="or-sum-label">{label}</span> : label}
    <span className="or-sum-cell">{white}</span>
    <span className="or-sum-cell">{black}</span>
    {icon && <span className="or-sum-icon">{icon}</span>}
  </div>
);

const introduced = new Set<number>();
/** Chess.com opens the full table; the choice is remembered for the session. */
let tableExpanded = true;

export const SummaryView: React.FC<SummaryViewProps> = ({
  report,
  evalPoints,
  currentPly,
  skillPoints,
  showAvatar,
  onChooseCoach,
  onSelectPly,
  onScrub,
  onJumpToClassification,
}) => {
  const [first] = useState(() => !introduced.has(report.analyzedAt));
  useEffect(() => {
    introduced.add(report.analyzedAt);
  }, [report.analyzedAt]);

  const [expanded, setExpanded] = useState(tableExpanded);
  const toggleExpanded = () => {
    tableExpanded = !expanded;
    setExpanded(tableExpanded);
  };
  const folded = useMemo(() => foldedRows((c) => report.counts.w[c] + report.counts.b[c]), [report]);
  const grade = (cls: MoveClassification | null) =>
    cls ? <ClassificationBadge classification={cls} size={24} /> : <span className="or-sum-none">–</span>;

  return (
    <div className="or-summary">
      <CoachSays text={report.localSummary} typed={first} showAvatar={showAvatar} onChooseCoach={onChooseCoach} />

      <EvalGraph points={evalPoints} currentPly={-1} onSelectPly={onSelectPly} onScrub={onScrub} />

      <div className="or-sum-table" role="table" aria-label="Game review summary">
        <SummaryRow
          kind="players"
          label="Players"
          white={<SummaryAvatar player={report.game.white} winner={report.game.result === '1-0'} />}
          black={<SummaryAvatar player={report.game.black} winner={report.game.result === '0-1'} />}
        />
        <SummaryRow
          kind="score"
          label="Accuracy"
          white={<span className="or-score-box is-white">{report.whiteAccuracy.toFixed(1)}</span>}
          black={<span className="or-score-box is-black">{report.blackAccuracy.toFixed(1)}</span>}
        />

        {skillPoints !== null && (
          <>
            <hr className="or-sum-divider" />
            <SummaryRow
              kind="class"
              label="Skills"
              icon={<SkillBadge size={24} />}
              {...{ [report.game.userColor === 'b' ? 'black' : 'white']: <span className="or-sum-skill">+{skillPoints}</span> }}
            />
          </>
        )}
        <hr className="or-sum-divider" />

        {SUMMARY_ORDER.map((cls) => {
          const meta = CLASSIFICATION_META[cls];
          const counts = { w: report.counts.w[cls], b: report.counts.b[cls] };
          const any = counts.w + counts.b > 0;
          const visible = expanded || folded.has(cls);
          const count = (color: PieceColor) => (
            <button
              type="button"
              className="or-sum-count"
              style={{ color: meta.color }}
              disabled={counts[color] === 0 || !visible}
              onClick={() => onJumpToClassification(cls, color)}
              title={counts[color] > 0 ? `Go to ${color === 'w' ? 'White' : 'Black'}’s next ${meta.label.toLowerCase()} move` : undefined}
            >
              {counts[color]}
            </button>
          );
          return (
            <div key={cls} className={`or-sum-fold${visible ? '' : ' is-folded'}`} aria-hidden={!visible}>
              <div>
                <SummaryRow
                  kind="class"
                  label={
                    <button
                      type="button"
                      className="or-sum-label is-button"
                      disabled={!any || !visible}
                      onClick={() => onJumpToClassification(cls)}
                    >
                      {meta.label}
                    </button>
                  }
                  white={count('w')}
                  icon={<ClassificationBadge classification={cls} size={24} />}
                  black={count('b')}
                />
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className={`or-sum-expand${expanded ? ' is-open' : ''}`}
          aria-expanded={expanded}
          aria-label={expanded ? 'Show fewer move types' : 'Show all move types'}
          onClick={toggleExpanded}
        >
          <Icon name="chevronDown" size={20} />
        </button>

        <hr className="or-sum-divider" />

        <SummaryRow
          kind="score"
          label="Game Rating"
          white={<span className="or-score-box is-white">{report.whiteEstimatedRating}</span>}
          black={<span className="or-score-box is-black">{report.blackEstimatedRating}</span>}
        />
        {report.reportCard.map((row) => (
          <SummaryRow
            key={row.area}
            kind="grade"
            label={AREA_LABELS[row.area]}
            white={grade(row.whiteGrade)}
            black={grade(row.blackGrade)}
          />
        ))}
      </div>
    </div>
  );
};
