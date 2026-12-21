import React, { useMemo, useRef, useState } from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import { evalToWhiteWinPercent, formatEval } from '@/analysis/win-probability';
import type { EvalScore, GameOverLabel, MoveClassification } from '@/shared/types';
import { KEY_CLASSES } from '@/ui/review-highlights';

export interface EvalGraphPoint {
  ply: number;
  score: EvalScore;
  san?: string;
  classification?: MoveClassification;
  /** Marked with a dot: the same moves the list marks and Next and K stop on. */
  marked?: boolean;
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
    if (points.length === 0) return [];
    const denom = Math.max(1, (totalPlies ?? points[points.length - 1].ply) || points.length - 1);
    return points.map((pt) => {
      const winPct = evalToWhiteWinPercent(pt.score);
      const x = (pt.ply / denom) * WIDTH;
      // Keep a 2px margin so a fully winning line is still visible.
      const y = 2 + (1 - winPct / 100) * (h - 4);
      return { x, y, pt };
    });
  }, [points, h, totalPlies]);

  const linePath = useMemo(
    () => coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' '),
    [coords],
  );
  const areaPath = useMemo(() => {
    if (coords.length === 0) return '';
    const lastX = coords[coords.length - 1].x;
    return `${linePath} L${lastX.toFixed(1)},${h} L0,${h} Z`;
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
        <line x1={0} y1={h / 2} x2={WIDTH} y2={h / 2} stroke="rgba(128,128,128,0.55)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {activeCoord && (
          <line
            x1={activeCoord.x}
            y1={0}
            x2={activeCoord.x}
            y2={h}
            stroke="rgba(129,182,76,0.95)"
            strokeWidth={2}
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
        if (!c.pt.classification) return null;
        const meta = CLASSIFICATION_META[c.pt.classification];
        if (!c.pt.marked) return null;
        const isActive = c.pt.ply === currentPly;
        return (
          <span
            key={c.pt.ply}
            className={`or-graph-dot${isActive ? ' is-active' : ''}${KEY_CLASSES.has(c.pt.classification) ? '' : ' is-minor'}`}
            style={{ left: `${(c.x / WIDTH) * 100}%`, top: c.y, background: meta.color }}
          />
        );
      })}

      {hoverCoord && interactive && (
        <div
          className="or-graph-tooltip"
          style={{ left: `clamp(48px, ${tooltipLeftPct}%, calc(100% - 48px))` }}
        >
          {hoverCoord.pt.ply === 0
            ? `Start ${formatEval(hoverCoord.pt.score)}`
            : (() => {
                const moveTag = `${Math.ceil(hoverCoord.pt.ply / 2)}${hoverCoord.pt.ply % 2 === 1 ? '.' : '...'} ${hoverCoord.pt.san ?? ''}`;
                const meta = hoverCoord.pt.classification
                  ? CLASSIFICATION_META[hoverCoord.pt.classification]
                  : null;
                const clsPart = meta && hoverCoord.pt.marked ? ` · ${meta.label}` : '';
                return `${moveTag}${clsPart}  ${hoverCoord.pt.gameOver ?? formatEval(hoverCoord.pt.score)}`;
              })()}
        </div>
      )}
    </div>
  );
};
