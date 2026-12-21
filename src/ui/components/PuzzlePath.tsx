import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

const W = 340;
const STEP = 50;
/** Levels drawn below and above the one you're on. */
const BEHIND = 3;
const AHEAD = 16;

const tileX = (level: number) => W / 2 + Math.sin(level * 0.75) * 88;

function Tree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx="0" cy="2" rx="22" ry="7" fill="rgba(0,0,0,0.18)" />
      <rect x="-4" y="-18" width="8" height="20" rx="2" fill="#7a5230" />
      <path d="M0-74l22 34H11l15 24h-52l15-24h-11z" fill="#4f8f3a" />
      <path d="M0-74l22 34H11l15 24H0z" fill="#5fa547" />
    </g>
  );
}

function Pond({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="0" rx="42" ry="22" fill="#3f7a35" />
      <ellipse cx="0" cy="-2" rx="36" ry="18" fill="#3a9bd1" />
      <path d="M-22-6q8-5 16 0M2 4q8-5 16 0" fill="none" stroke="#9ad4f0" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="-8" cy="6" rx="8" ry="4" fill="#6cb34e" />
    </g>
  );
}

function Rook({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx="0" cy="2" rx="24" ry="8" fill="rgba(0,0,0,0.18)" />
      <path d="M-17 0l4-34h26l4 34z" fill="#b9b4a8" />
      <path d="M0 0v-34h13l4 34z" fill="#d3cec2" />
      <path d="M-18-34v-16h8v6h6v-6h8v6h6v-6h8v16z" fill="#d3cec2" />
      <path d="M-5 0v-10a5 5 0 0 1 10 0V0z" fill="#6d5a44" />
    </g>
  );
}

function Flowers({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[
        [-14, 0, '#f6d757'],
        [0, 7, '#ffffff'],
        [12, -3, '#f08a8a'],
      ].map(([dx, dy, c]) => (
        <g key={String(dx)}>
          <circle cx={Number(dx)} cy={Number(dy)} r="4" fill={String(c)} />
          <circle cx={Number(dx)} cy={Number(dy)} r="1.5" fill="#8a6a20" />
        </g>
      ))}
    </g>
  );
}

function Pawn() {
  return (
    <g>
      <ellipse cx="0" cy="0" rx="15" ry="6" fill="#4d8a2f" />
      <path d="M-13-2c1-9 7-9 8-20h10c1 11 7 11 8 20q-13 7-26 0z" fill="#81b64c" />
      <ellipse cx="0" cy="-22" rx="9" ry="3.5" fill="#95cc5e" />
      <circle cx="0" cy="-32" r="9" fill="#81b64c" />
      <circle cx="-3" cy="-35" r="3" fill="#b4e07f" />
    </g>
  );
}

function scenery(level: number, y: number): React.ReactNode {
  // Beside the path, on whichever side is free.
  const left = tileX(level) > W / 2;
  const x = left ? 52 : W - 52;
  switch (level % 8) {
    case 1:
      return <Tree x={x} y={y + 20} />;
    case 3:
      return <Flowers x={x} y={y} />;
    case 4:
      return <Pond x={x} y={y} />;
    case 5:
      return <Tree x={x} y={y + 10} s={0.8} />;
    case 7:
      return <Rook x={x} y={y + 10} />;
    default:
      return null;
  }
}

/** A winding path of levels, drawn for OpenReview. Opens with your level near the bottom. */
export const PuzzlePath: React.FC<{
  level: number;
  /** The level last shown here: if you've climbed since, the pawn hops up from it. */
  from?: number;
  onShown?: () => void;
}> = ({ level, from = level, onShown }) => {
  // Fixed when the path opens, so marking it as shown doesn't cut the hop short.
  const [start] = useState(Math.max(from, level - BEHIND));
  const climbed = start < level;
  useEffect(() => onShown?.(), [level, onShown]);
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [level]);

  const first = Math.max(1, level - BEHIND);
  const last = level + AHEAD;
  const height = (last - first + 1) * STEP + 50;
  const levels = Array.from({ length: last - first + 1 }, (_, i) => last - i); // far ones first
  const yOf = (n: number) => height - 40 - (n - first) * STEP;

  return (
    <div className="or-pz-path" ref={scroller} role="img" aria-label={`You are on level ${level}`}>
      <svg viewBox={`0 0 ${W} ${height}`} aria-hidden="true">
        {levels.map((n) => (
          <React.Fragment key={`s${n}`}>{scenery(n, yOf(n))}</React.Fragment>
        ))}
        {levels.map((n) => {
          const done = n < level;
          const here = n === level;
          const [top, side, text] = done
            ? ['#81b64c', '#4d8a2f', '#ffffff']
            : n % 2
              ? ['#f0d9a4', '#a87b46', '#5d4325']
              : ['#c9925a', '#7d5430', '#ffffff'];
          return (
            <g key={n} transform={`translate(${tileX(n)} ${yOf(n)})`}>
              <path d="M-31 0v10a31 17 0 0 0 62 0V0z" fill={side} />
              <ellipse cx="0" cy="0" rx="31" ry="17" fill={top} />
              <ellipse cx="0" cy="-1" rx="25" ry="12.5" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1.5" />
              {done && (
                <path
                  className={climbed && n >= start ? 'or-pz-tick-in' : undefined}
                  d="M-9 0l6.5 6L10-6" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              )}
              {here && (
                <g
                  className={climbed ? 'or-pz-hop' : undefined}
                  style={
                    {
                      '--dx': `${tileX(start) - tileX(n)}px`,
                      '--dy': `${yOf(start) - yOf(n)}px`,
                    } as React.CSSProperties
                  }
                >
                  <Pawn />
                </g>
              )}
              {!done && !here && (
                <text x="0" y="6" textAnchor="middle" fontSize="17" fontWeight="800" fill={text}>
                  {n}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
