import React, { useEffect, useRef, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import type { ExtractedGame } from '@/shared/types';
import { ClassificationBadge } from '@/ui/assets/badges';
import { CoachSays } from './CoachBubble';
import { SUMMARY_ORDER, SummaryAvatar, SummaryRow } from './SummaryView';

export interface LoadingOverlayProps {
  completed: number;
  total: number;
  depth: number;
  phase?: 'evaluating' | 'refining';
  game?: ExtractedGame;
  showAvatar: boolean;
  onChooseCoach: () => void;
}

/** Something to read while the engine works, as Chess.com's coach does. */
const FACTS = [
  'A knight in one corner needs at least six moves to reach the opposite corner.',
  'After one move by each side, there are already 400 possible positions on the board.',
  'Fool’s Mate is the fastest possible checkmate: Black mates on their second move.',
  '“Checkmate” comes from the Persian “shāh māt”: the king is helpless.',
  'Stockfish is free and open source, improved by volunteers all over the world.',
  'In 1997 Deep Blue became the first computer to beat a reigning world champion in a match.',
  'The en passant rule arrived along with the pawn’s two-square first move.',
];

/**
 * Eases a 0..1 progress value toward its latest target at the pace the target has been moving,
 * so bursty engine updates read as one continuous fill instead of steps.
 */
function useSmoothProgress(target: number): number {
  const [shown, setShown] = useState(target);
  const st = useRef({ shown: target, target, rate: 0, lastTarget: target, lastAt: 0 });

  useEffect(() => {
    const s = st.current;
    const now = performance.now();
    if (target < s.target) {
      // A new run (or a reset): jump back rather than animate backwards.
      s.shown = target;
      s.rate = 0;
      setShown(target);
    } else if (target > s.target && s.lastAt > 0) {
      const r = (target - s.lastTarget) / Math.max(16, now - s.lastAt);
      s.rate = s.rate > 0 ? s.rate * 0.7 + r * 0.3 : r;
    }
    s.target = target;
    s.lastTarget = target;
    s.lastAt = now;
  }, [target]);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const s = st.current;
      const dt = Math.min(64, now - prev);
      prev = now;
      const gap = s.target - s.shown;
      if (gap > 0.0001) {
        // Steady at the measured pace; catch up gently if a burst left us behind.
        const v = reduced ? Infinity : Math.max(s.rate * 0.9, gap / 600, 0.00002);
        s.shown = Math.min(s.target, s.shown + v * dt);
        setShown(s.shown);
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return shown;
}

const VERTICAL = Array.from({ length: 19 }, (_, i) => i);
const HORIZONTAL = Array.from({ length: 5 }, (_, i) => i);

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({
  completed,
  total,
  depth,
  phase = 'evaluating',
  game,
  showAvatar,
  onChooseCoach,
}) => {
  // While the engine warms up (before the first result) creep to a few percent, as Chess.com does.
  const [warm, setWarm] = useState(0);
  useEffect(() => {
    if (completed > 0) return;
    const t = window.setInterval(() => setWarm((w) => Math.min(4, w + 0.25)), 250);
    return () => window.clearInterval(t);
  }, [completed]);

  const pctTarget = (() => {
    if (total <= 0) return warm;
    const ratio = Math.min(1, Math.max(0, completed / total));
    if (phase === 'refining') return 88 + ratio * 12;
    if (total <= 2) return Math.max(warm, ratio * 100);
    return Math.max(warm, ratio * 88);
  })();
  const pct = useSmoothProgress(pctTarget / 100) * 100;

  const [fact, setFact] = useState(() => Math.floor(Math.random() * FACTS.length));
  useEffect(() => {
    const t = window.setInterval(() => setFact((i) => (i + 1) % FACTS.length), 6500);
    return () => window.clearInterval(t);
  }, []);

  return (
    <div className="or-loading">
      <CoachSays text={FACTS[fact]} expression="thinking" showAvatar={showAvatar} onChooseCoach={onChooseCoach} />

      <div>
        <div
          className="or-load-grid"
          role="progressbar"
          aria-label="Analyzing the game"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          {VERTICAL.map((i) => (
            <i key={`v${i}`} className="is-v" style={{ left: `${((i + 1) / 20) * 100}%`, animationDelay: `${i * 20}ms` }} />
          ))}
          {HORIZONTAL.map((i) => (
            <i key={`h${i}`} className="is-h" style={{ top: `${((i + 1) / 6) * 100}%` }} />
          ))}
          <span className="or-load-bar" style={{ width: `${pct.toFixed(2)}%` }} />
          <span className="or-load-pct">{Math.round(pct)}%</span>
        </div>
        <p className="or-load-depth">Depth {depth}</p>
      </div>

      {game && <SkeletonReport game={game} />}
    </div>
  );
};

/** The report's own layout with placeholders (memoised: the bar re-renders every frame). */
const SkeletonReport = React.memo(({ game }: { game: ExtractedGame }) => (
  <div className="or-sum-table" aria-hidden="true">
    <SummaryRow
      kind="players"
      label="Players"
      white={<SummaryAvatar player={game.white} winner={game.result === '1-0'} />}
      black={<SummaryAvatar player={game.black} winner={game.result === '0-1'} />}
    />
    <SummaryRow
      kind="score"
      label="Accuracy"
      white={<span className="or-score-box is-white is-skel" />}
      black={<span className="or-score-box is-black is-skel" />}
    />
    <hr className="or-sum-divider" />
    {SUMMARY_ORDER.map((cls) => (
      <SummaryRow
        key={cls}
        kind="class"
        label={CLASSIFICATION_META[cls].label}
        white={<span className="or-sum-none">–</span>}
        icon={<ClassificationBadge classification={cls} size={24} />}
        black={<span className="or-sum-none">–</span>}
      />
    ))}
  </div>
));
