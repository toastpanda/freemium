import React, { useMemo, useRef, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import { evalToWhiteWinPercent, formatEval } from '@/analysis/win-probability';
import type { EvalScore, GameOverLabel, MoveClassification } from '@/shared/types';
import { SKILL_GOLD } from '@/ui/assets/badges';

export interface EvalGraphPoint {
  ply: number;
  score: EvalScore;
  san?: string;
  classification?: MoveClassification;
  /** Marked with a dot: the same moves the list marks and Next and K stop on. */
  marked?: boolean;
  /** Gives a Skill point: the dot is gold. */
  skill?: boolean;
  gameOver?: GameOverLabel;
}

export interface EvalGraphProps {
  points: EvalGraphPoint[];
  currentPly: number;
  /** `scrubbing` is true while the pointer is dragged across the graph. */
  onSelectPly: (ply: number, scrubbing?: boolean) => void;
  /** Fired when a drag moves onto a new ply (used for the scrub tick sound). */
  onScrub?: (ply: number) => void;
  height?: number;
  /** Total plies expected; lets the live loading preview grow from left to right. */
  totalPlies?: number;
  interactive?: boolean;
}

const WIDTH = 600;

type Point = { x: number; y: number };

/** A smooth curve through every point that never swings past one (monotone cubic), like Chess.com's. */
function smoothPath(pts: Point[]): string {
  if (pts.length === 0) return '';
  const n = (v: number) => v.toFixed(1);
  const slope = (i: number) => (pts[i + 1].y - pts[i].y) / (pts[i + 1].x - pts[i].x || 1);
  const tangent = (i: number): number => {
    if (i === 0 || i === pts.length - 1) return pts.length > 1 ? slope(i === 0 ? 0 : i - 1) : 0;
    const [a, b] = [slope(i - 1), slope(i)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  let d = `M${n(pts[0].x)},${n(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p, q] = [pts[i], pts[i + 1]];
    const third = (q.x - p.x) / 3;
    d += `C${n(p.x + third)},${n(p.y + tangent(i) * third)} ${n(q.x - third)},${n(q.y - tangent(i + 1) * third)} ${n(q.x)},${n(q.y)}`;
  }
  return d;
}

/** Win-probability area chart: white area = White's share, with key-moment dots. */
export const EvalGraph: React.FC<EvalGraphProps> = ({
  points,
  currentPly,
  onSelectPly,
  onScrub,
  height = 80,
  totalPlies,
  interactive = true,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const draggingRef = useRef(false);
  const h = height;

  const coords = useMemo(() => {
    // The first move sits on the left edge and the last on the right; the start isn't a point of its own.
    const played = points.length > 1 ? points.filter((pt) => pt.ply > 0) : points;
    if (played.length === 0) return [];
    const denom = Math.max(1, (totalPlies ?? played[played.length - 1].ply) - 1);
    return played.map((pt) => {
      const winPct = evalToWhiteWinPercent(pt.score);
      const x = (Math.max(0, pt.ply - 1) / denom) * WIDTH;
      // Keep a 2px margin so a fully winning line is still visible.
      const y = 2 + (1 - winPct / 100) * (h - 4);
      return { x, y, pt };
    });
  }, [points, h, totalPlies]);

  const linePath = useMemo(() => smoothPath(coords), [coords]);
  const areaPath = useMemo(() => {
    if (coords.length === 0) return '';
    const lastX = coords[coords.length - 1].x;
    return `${linePath} L${lastX.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`;
  }, [coords, linePath, h]);

  const idxFromEvent = (e: React.PointerEvent<SVGSVGElement>): number | null => {
    if (coords.length === 0) return null;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * WIDTH;
    let best = 0;
    for (let i = 1; i < coords.length; i++) {
      if (Math.abs(coords[i].x - relX) < Math.abs(coords[best].x - relX)) best = i;
    }
    return best;
  };

  const updateHover = (idx: number | null) => {
    if (idx !== hoverIdx) {
      setHoverIdx(idx);
      if (idx !== null && draggingRef.current) onScrub?.(coords[idx].pt.ply);
    }
  };

  const colorOf = (pt: EvalGraphPoint) =>
    pt.skill ? SKILL_GOLD : pt.classification ? CLASSIFICATION_META[pt.classification].color : '#8b8987';
  const activeCoord = coords.find((c) => c.pt.ply === currentPly);
  const hoverCoord = hoverIdx !== null ? coords[hoverIdx] : null;
  const tooltipLeftPct = hoverCoord ? (hoverCoord.x / WIDTH) * 100 : 0;

  return (
    <div className={`or-eval-graph${interactive ? '' : ' is-static'}`} style={{ height: h }}>
      <svg
        viewBox={`0 0 ${WIDTH} ${h}`}
        preserveAspectRatio="none"
        width="100%"
        height={h}
        onPointerDown={(e) => {
          if (!interactive) return;
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const idx = idxFromEvent(e);
          if (idx !== null) {
            setHoverIdx(idx);
            onSelectPly(coords[idx].pt.ply);
          }
        }}
        onPointerMove={(e) => {
          if (!interactive) return;
          const idx = idxFromEvent(e);
          updateHover(idx);
          if (draggingRef.current && idx !== null) onSelectPly(coords[idx].pt.ply, true);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerLeave={() => {
          if (!draggingRef.current) setHoverIdx(null);
        }}
      >
        <rect width={WIDTH} height={h} fill="#403d39" />
        <path d={areaPath} fill="#ffffff" />
        <line x1={0} y1={h / 2} x2={WIDTH} y2={h / 2} stroke="rgba(139,137,135,0.6)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        {activeCoord && (
          <line
            x1={activeCoord.x}
            y1={0}
            x2={activeCoord.x}
            y2={h}
            stroke={colorOf(activeCoord.pt)}
            strokeWidth={3}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {hoverCoord && (
          <line
            x1={hoverCoord.x}
            y1={0}
            x2={hoverCoord.x}
            y2={h}
            stroke="rgba(150,150,150,0.75)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {/* Key-moment dots as HTML so they stay round under the stretched SVG. */}
      {coords.map((c) => {
        const isActive = c.pt.ply === currentPly && c.pt.ply > 0;
        if (!c.pt.marked && !isActive) return null;
        return (
          <span
            key={c.pt.ply}
            className={`or-graph-dot${isActive ? ' is-active' : ''}`}
            style={{ left: `${(c.x / WIDTH) * 100}%`, top: Math.max(4, Math.min(h - 4, c.y)), background: colorOf(c.pt) }}
          />
        );
      })}

      {hoverCoord && interactive && (
        <div
          className="or-graph-tooltip"
          style={{ left: `clamp(48px, ${tooltipLeftPct}%, calc(100% - 48px))` }}
        >
          {(() => {
            const moveTag = `${Math.ceil(hoverCoord.pt.ply / 2)}${hoverCoord.pt.ply % 2 === 1 ? '.' : '...'} ${hoverCoord.pt.san ?? ''}`;
            const meta = hoverCoord.pt.classification ? CLASSIFICATION_META[hoverCoord.pt.classification] : null;
            const clsPart = meta && hoverCoord.pt.marked ? ` · ${meta.label}` : '';
            return `${moveTag}${clsPart}  ${hoverCoord.pt.gameOver ?? formatEval(hoverCoord.pt.score)}`;
          })()}
        </div>
      )}
    </div>
  );
};
