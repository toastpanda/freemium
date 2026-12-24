import React, { useState } from 'react';
import { totalOf, type ResultRow, type TrendPoint, type Wdl } from '@/insights/stats';

const NAMES = ['Won', 'Drawn', 'Lost'] as const;
const PARTS = ['is-won', 'is-drawn', 'is-lost'] as const;

/** One bar split into won, drawn and lost. A count too narrow to print is in the tooltip. */
export const ResultBar: React.FC<{ wdl: Wdl }> = ({ wdl }) => {
  const total = totalOf(wdl);
  const words = wdl.map((n, i) => `${n} ${NAMES[i].toLowerCase()}`).join(', ');
  if (total === 0) return <span className="or-wdl is-empty">No games</span>;
  return (
    <span className="or-wdl" role="img" aria-label={words} title={words}>
      {wdl.map((n, i) =>
        n > 0 ? (
          <i key={PARTS[i]} className={PARTS[i]} style={{ flexGrow: n }}>
            {n / total >= 0.09 ? n : ''}
          </i>
        ) : null,
      )}
    </span>
  );
};

export const ResultKey: React.FC = () => (
  <div className="or-wdl-key">
    {NAMES.map((name, i) => (
      <span key={name}>
        <i className={PARTS[i]} />
        {name}
      </span>
    ))}
  </div>
);

export const ResultRows: React.FC<{ rows: ResultRow[] }> = ({ rows }) => (
  <>
    <div className="or-stat-rows">
      {rows.map((r) => (
        <React.Fragment key={r.name}>
          <span title={r.name}>{r.name}</span>
          <ResultBar wdl={r.wdl} />
          <b>{Math.round((100 * r.wdl[0]) / Math.max(1, totalOf(r.wdl)))}% won</b>
        </React.Fragment>
      ))}
    </div>
    <ResultKey />
  </>
);

export const PercentBars: React.FC<{ rows: Array<{ name: string; percent: number; note?: string }> }> = ({ rows }) => (
  <div className="or-stat-bars">
    {rows.map((r) => (
      <div key={r.name}>
        <span>{r.name}</span>
        {r.note && <small>{r.note}</small>}
        <b>{Math.round(r.percent)}%</b>
        <span className="or-stat-track">
          <i style={{ width: `${r.percent}%` }} />
        </span>
      </div>
    ))}
  </div>
);

const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const span = (p: TrendPoint) => {
  const [a, b] = [DAY.format(p.from), DAY.format(p.to)];
  return a === b ? a : `${a} – ${b}`;
};

const W = 640;
const H = 210;
const LEFT = 44;
const TOP = 14;
const BOTTOM = 30;

/** Accuracy over time. Points sit at even steps, because each stands for about as many games. */
export const TrendChart: React.FC<{ points: TrendPoint[] }> = ({ points }) => {
  const [at, setAt] = useState<number | null>(null);
  const values = points.map((p) => p.accuracy);
  const step = Math.max(...values) - Math.min(...values) > 20 ? 10 : 5;
  const low = Math.max(0, Math.floor((Math.min(...values) - 1) / step) * step);
  const high = Math.min(100, Math.ceil((Math.max(...values) + 1) / step) * step);
  const ticks = Array.from({ length: (high - low) / step + 1 }, (_, i) => low + i * step);
  const x = (i: number) => LEFT + 14 + (i * (W - LEFT - 34)) / (points.length - 1);
  const y = (v: number) => TOP + ((high - v) / (high - low)) * (H - TOP - BOTTOM);
  const last = points.length - 1;
  const mark = at ?? last;

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - x(0)) / (x(last) - x(0))) * last);
    setAt(Math.max(0, Math.min(last, i)));
  };

  return (
    <div className="or-trend">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Accuracy over time: ${points.map((p) => `${span(p)}, ${Math.round(p.accuracy)}%`).join('; ')}`}
        onPointerMove={move}
        onPointerLeave={() => setAt(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={W} y1={y(t)} y2={y(t)} className="or-trend-grid" />
            <text x={0} y={y(t) + 5}>
              {t}%
            </text>
          </g>
        ))}
        <text x={x(0)} y={H - 6}>
          {DAY.format(points[0].from)}
        </text>
        {DAY.format(points[last].to) !== DAY.format(points[0].from) && (
          <text x={x(last)} y={H - 6} textAnchor="end">
            {DAY.format(points[last].to)}
          </text>
        )}
        {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} className="or-trend-cursor" />}
        <polyline points={points.map((p, i) => `${x(i)},${y(p.accuracy)}`).join(' ')} className="or-trend-line" />
        <circle cx={x(mark)} cy={y(points[mark].accuracy)} r={5} className="or-trend-dot" />
      </svg>
      {at !== null && (
        <div className="or-trend-tip" style={{ left: `${(100 * x(at)) / W}%`, top: `${(100 * y(points[at].accuracy)) / H}%` }}>
          <b>{points[at].accuracy.toFixed(1)}%</b>
          <span>
            {span(points[at])}, {points[at].games} {points[at].games === 1 ? 'game' : 'games'}
          </span>
        </div>
      )}
    </div>
  );
};
