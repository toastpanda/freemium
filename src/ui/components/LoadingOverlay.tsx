import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import type { ExtractedGame } from '@/shared/types';
import { CoachAvatar } from '@/ui/assets/coach-avatar';
import { EvalGraph, type EvalGraphPoint } from './EvalGraph';
import { SUMMARY_ORDER, SummaryAvatar } from './SummaryView';

export interface LoadingOverlayProps {
  completed: number;
  total: number;
  depth: number;
  workerCount: number;
  engineLabel?: string;
  phase?: 'evaluating' | 'refining';
  previewPoints: EvalGraphPoint[];
  game?: ExtractedGame;
  onCancel: () => void;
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

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({
  completed,
  total,
  depth,
  workerCount,
  engineLabel = 'Stockfish 19',
  phase = 'evaluating',
  previewPoints,
  game,
  onCancel,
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
  const shownPct = useSmoothProgress(pctTarget / 100) * 100;
  const pct = Math.round(shownPct);

  // The graph uncovers in step with the percentage. Every evaluated move is drawn (gaps are
  // bridged until the workers fill them), so the fill never waits on one slow position.
  const totalPlies = Math.max(1, total - 1);
  const prefix = useMemo(() => [...previewPoints].sort((a, b) => a.ply - b.ply), [previewPoints]);
  const reveal = Math.min(1, total <= 2 ? shownPct / 100 : shownPct / 88);

  // Built once per data change, so the 60 fps reveal only restyles a wrapper.
  const graph = useMemo(
    () => (
      <EvalGraph
        points={prefix.length > 0 ? prefix : [{ ply: 0, score: { type: 'cp', value: 0 } }]}
        currentPly={-1}
        onSelectPly={() => {}}
        totalPlies={totalPlies}
        interactive={false}
      />
    ),
    [prefix, totalPlies],
  );

  const [factIndex, setFactIndex] = useState(-1);
  useEffect(() => {
    const t = window.setInterval(() => setFactIndex((i) => (i + 1) % FACTS.length), 6500);
    return () => window.clearInterval(t);
  }, []);
  const message =
    factIndex < 0 ? `${engineLabel} is reviewing every move of your game.` : FACTS[factIndex];

  return (
    <div className="or-loading">
      <div className="or-coach">
        <div className="or-coach-row">
          <CoachAvatar expression="thinking" size={56} />
          <div className="or-speech-bubble">
            <div key={message} className="or-bubble-body or-bubble-content">
              {message}
            </div>
          </div>
        </div>
      </div>

      <div
        className="or-loading-graph"
        role="progressbar"
        aria-label="Analyzing the game"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="or-loading-reveal" style={{ clipPath: `inset(0 ${(100 - reveal * 100).toFixed(2)}% 0 0)` }}>
          {graph}
        </div>
        <span className="or-loading-pct">{pct}%</span>
      </div>

      {game && <SkeletonReport game={game} />}

      <p className="or-loading-meta">
        <span>
          {phase === 'refining' ? 'Double-checking critical moves' : `${completed} of ${total || '…'} positions`}
          {' · '}
          {engineLabel}, depth {depth}, {workerCount} {workerCount === 1 ? 'worker' : 'workers'}
        </span>
        <button type="button" className="or-link-btn" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </div>
  );
};

/** The report's own layout with placeholders (memoised: the reveal re-renders every frame). */
const SkeletonReport = React.memo(({ game }: { game: ExtractedGame }) => (
        <div className="or-sum-grid" aria-hidden="true">
          <div className="or-sum-row is-players">
            <span className="or-sum-label">Players</span>
            <span className="or-sum-cell is-w">
              <SummaryAvatar player={game.white} winner={game.result === '1-0'} />
            </span>
            <span />
            <span className="or-sum-cell is-b">
              <SummaryAvatar player={game.black} winner={game.result === '0-1'} />
            </span>
          </div>
          <div className="or-sum-row is-accuracy">
            <span className="or-sum-label">Accuracy</span>
            <span className="or-sum-cell is-w">
              <span className="or-skel-box" />
            </span>
            <span />
            <span className="or-sum-cell is-b">
              <span className="or-skel-box is-black" />
            </span>
          </div>
          <div className="or-sum-divider" />
          {SUMMARY_ORDER.map((cls) => {
            const meta = CLASSIFICATION_META[cls];
            return (
              <div key={cls} className="or-sum-row is-class">
                <span className="or-sum-label">{meta.label}</span>
                <span className="or-sum-count" style={{ color: meta.color }}>
                  0
                </span>
                <span className="or-sum-icon">
                  <span className="or-skel-dot" style={{ background: meta.color }} />
                </span>
                <span className="or-sum-count" style={{ color: meta.color }}>
                  0
                </span>
              </div>
            );
          })}
        </div>
));
