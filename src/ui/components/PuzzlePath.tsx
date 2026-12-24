import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { PieceSymbol } from 'chess.js';
import { rankFor } from '@/puzzles/levels';
import { ChessPiece } from '@/ui/assets/pieces';
import { LANDS, Landmark, scenery, type Land } from '@/ui/components/PathScenery';

const W = 400;
const STEP = 66;
/** Levels drawn below and above the one you're on. */
const BEHIND = 8;
const AHEAD = 16;
/** Levels in each land, and until your piece is promoted. */
const LAND = 10;

const roadX = (level: number) => W / 2 + Math.sin(level * 0.72) * 92;
const landOf = (level: number): Land => LANDS[Math.floor(Math.max(0, level) / LAND) % LANDS.length];

const landmarkX = (level: number) => (roadX(level) > W / 2 ? 64 : W - 64);

/** A fixed "random" number from 0 to 1, so the same tree always stands in the same place. */
const chance = (n: number, salt: number) => {
  const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The edge of a hill: a wavy line right across, closed off below. */
function hill(y: number, seed: number, bottom: number): string {
  const [a, b, c] = [0, 1, 2].map((i) => (chance(seed, i) - 0.5) * 34);
  return `M0 ${y + a}C${W * 0.2} ${y - 22 + b} ${W * 0.35} ${y + 24 + c} ${W * 0.55} ${y + b / 2}S${W * 0.85} ${y - 20 + a} ${W} ${y + c}V${bottom}H0z`;
}

/** A point on the road, `shift` to the side of its middle. */
function roadPoint(n: number, yOf: (n: number) => number, shift = 0): [number, number] {
  const dx = Math.cos(n * 0.72) * 0.72 * 92; // sideways from the way the road is heading
  const length = Math.hypot(dx, STEP);
  return [roadX(n) + (shift * STEP) / length, yOf(n) + (shift * dx) / length];
}

const line = (points: Array<[number, number]>) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;

/** The middle of the road between two levels. */
function road(from: number, to: number, yOf: (n: number) => number): string {
  const steps = Math.max(1, Math.round((to - from) * 10));
  return line(Array.from({ length: steps + 1 }, (_, i) => roadPoint(from + ((to - from) * i) / steps, yOf)));
}

/** Every other square of a two-wide strip of chessboard laid along the road. */
function darkSquares(from: number, to: number, yOf: (n: number) => number): string {
  let path = '';
  let n = from;
  for (let row = 0; n < to; row++) {
    const next = n + 15 / Math.hypot(Math.cos(n * 0.72) * 0.72 * 92, STEP);
    const [inner, outer] = row % 2 ? [0, 15] : [-15, 0];
    path += `${line([
      roadPoint(n, yOf, inner),
      roadPoint(n, yOf, outer),
      roadPoint(next, yOf, outer),
      roadPoint(next, yOf, inner),
    ])}Z`;
    n = next;
  }
  return path;
}

function Squares({ from, to, yOf, light, dark }: { from: number; to: number; yOf: (n: number) => number; light: string; dark: string }) {
  return (
    <>
      <path d={road(from, to, yOf)} fill="none" stroke={light} strokeWidth="30" />
      <path d={darkSquares(from, to, yOf)} fill={dark} />
    </>
  );
}

function Piece({ type, size }: { type: PieceSymbol; size: number }) {
  return (
    <>
      <ellipse cx="4" cy="1" rx={size * 0.32} ry={size * 0.11} fill="rgba(0,0,0,0.3)" />
      <foreignObject x={-size / 2} y={-size * 0.9} width={size} height={size}>
        <ChessPiece color="w" type={type} />
      </foreignObject>
    </>
  );
}

/** Where trees and the rest stand: beside the road, clear of it, the landmarks and each other. */
function plant(first: number, last: number, yOf: (n: number) => number) {
  const taken: Array<{ x: number; y: number; r: number }> = [];
  for (let n = LAND; n <= last; n += LAND) {
    taken.push({ x: landmarkX(n), y: yOf(n) + 12, r: 62 });
  }
  const spots = [];
  // Always counted from level 1, so the scenery doesn't change as you climb
  for (let at = 0.75; at <= last + 0.5; at += 0.25) {
    for (const side of [-1, 1]) {
      const seed = at * 2 + side * 0.31;
      const edge = roadX(at) + side * 52;
      const room = side < 0 ? edge : W - edge;
      if (room < 24) continue;
      const big = room > 64 && chance(seed, 6) > 0.35;
      const r = big ? 34 : 21;
      const x = edge + side * (r * 0.7 + Math.max(0, room - r * 1.5) * chance(seed, 1));
      const y = yOf(at) + 10;
      // Tall things must not hide the levels behind them
      const [tall, wide] = big ? [96, 58] : [66, 44];
      if ([0, 1, 2].some((up) => {
        const n = Math.ceil(at) + up;
        return y - yOf(n) < tall && Math.abs(x - roadX(n)) < wide;
      })) continue;
      if (taken.some((t) => Math.hypot(t.x - x, (t.y - y) * 1.15) < t.r + r)) continue;
      taken.push({ x, y, r });
      spots.push({ seed, at, x, y, big, level: Math.max(first, Math.ceil(at - 0.4)) });
    }
  }
  return spots.filter((s) => s.at > first - 2).sort((a, b) => a.y - b.y);
}

/** A round stone to stand on. */
function Stone({ r, top, side, rim }: { r: number; top: string; side: string; rim: string }) {
  const ry = r * 0.56;
  return (
    <>
      <ellipse cx="3" cy="15" rx={r + 5} ry={ry + 3} fill="rgba(0,0,0,0.22)" />
      <path d={`M${-r} 0v10a${r} ${ry} 0 0 0 ${2 * r} 0V0z`} fill={side} />
      <ellipse rx={r} ry={ry} fill={rim} />
      <ellipse cy="1.5" rx={r - 4} ry={ry - 3} fill={top} />
    </>
  );
}

/**
 * The road you climb, one level at a time. It's a strip of chessboard that turns green up to where
 * you are; every ten levels it reaches a new land, where your piece is promoted.
 */
export const PuzzlePath: React.FC<{
  level: number;
  /** How far you are towards the next level, 0 to 1. */
  progress?: number;
  /** The level last shown here: if you've climbed since, the piece hops up from it. */
  from?: number;
  onShown?: () => void;
  onPlay?: () => void;
}> = ({ level, progress = 0, from = level, onShown, onPlay }) => {
  // Fixed when the path opens, so marking it as shown doesn't cut the hop short.
  const [start] = useState(Math.max(from, level - 3));
  const climbed = start < level;
  useEffect(() => onShown?.(), [level, onShown]);
  const clip = `or-path-${useId().replace(/\W/g, '')}`;

  const first = Math.max(1, level - BEHIND);
  const last = level + AHEAD;
  const height = (last - first) * STEP + 170;
  const yOf = (n: number) => height - 100 - (n - first) * STEP;
  const levels = Array.from({ length: last - first + 1 }, (_, i) => last - i); // far ones first

  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    // Your piece a bit below the middle, so most of what you see is still to come
    const place = () => {
      el.scrollTop = (yOf(level) * el.clientWidth) / W - el.clientHeight * 0.7;
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yOf follows from level
  }, [level]);

  const reached = yOf(level + Math.min(0.96, progress));
  const roadStart = first === 1 ? 1 : first - 2;

  const standing = plant(first, last, yOf);

  return (
    <div className="or-pz-path" ref={scroller} role="img" aria-label={`You are on level ${level}`}>
      <svg viewBox={`0 0 ${W} ${height}`} aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <rect
              className={climbed ? 'or-pz-road-in' : undefined}
              style={{ '--dy': `${yOf(start) - reached}px` } as React.CSSProperties}
              x="0"
              y={reached}
              width={W}
              height={height}
            />
          </clipPath>
        </defs>

        {/* Hills, far to near, each with a lit edge */}
        <rect width={W} height={height} fill={landOf(last + 2).ground[0]} />
        {Array.from({ length: Math.ceil((last - first + 4) / 2) }, (_, i) => last + 2 - i * 2)
          .flatMap((n) => {
            const even = n % 2 ? n - 1 : n;
            return even < first - 2 ? [] : [even];
          })
          .map((n) => {
            const { ground, edge } = landOf(n);
            const y = yOf(n) - STEP * 1.45;
            return (
              <g key={`h${n}`}>
                <path d={hill(y, n, height)} fill={edge} />
                <path d={hill(y + 4, n, height)} fill={ground[(n / 2) % 2]} />
              </g>
            );
          })}

        {/* The road */}
        <path d={road(roadStart, last + 1, yOf)} transform="translate(3 9)" fill="none" stroke="rgba(0,0,0,0.2)" strokeWidth="40" />
        <path d={road(roadStart, last + 1, yOf)} transform="translate(0 5)" fill="none" stroke="#8d7a5f" strokeWidth="36" />
        <path d={road(roadStart, last + 1, yOf)} fill="none" stroke="#b9a583" strokeWidth="36" />
        <Squares from={roadStart} to={last + 1} yOf={yOf} light="#efe4cb" dark="#d3bf9b" />
        <g clipPath={`url(#${clip})`}>
          <path d={road(roadStart, level + 1, yOf)} transform="translate(0 5)" fill="none" stroke="#43602f" strokeWidth="36" />
          <path d={road(roadStart, level + 1, yOf)} fill="none" stroke="#55793a" strokeWidth="36" />
          <Squares from={roadStart} to={level + 1} yOf={yOf} light="#ebecd0" dark="#739552" />
        </g>

        {/* Everything standing, far to near */}
        {levels.map((n) => {
          const land = landOf(n);
          const big = n % LAND === 0;
          const here = n === level;
          const done = n < level;
          const r = big ? 38 : here ? 34 : 27;
          return (
            <g key={n}>
              {standing
                .filter((s) => s.level === n)
                .map((s) => (
                  <g key={s.seed} transform={`translate(${s.x} ${s.y})`}>
                    {scenery(landOf(s.at), chance(s.seed, 3), s.big, 0.85 + chance(s.seed, 4) * 0.3)}
                  </g>
                ))}
              {big && (
                <g transform={`translate(${landmarkX(n)} ${yOf(n) + 12})`}>
                  <Landmark land={land} />
                </g>
              )}
              <g transform={`translate(${roadX(n)} ${yOf(n)})`}>
                {here && <ellipse className="or-pz-here" cy="4" rx={r + 9} ry={r * 0.56 + 9} fill="none" stroke="#ffffff" strokeWidth="4" />}
                <Stone
                  r={r}
                  {...(done
                    ? { top: '#81b64c', side: '#4a7330', rim: '#a3d160' }
                    : here || big
                      ? { top: '#f7c631', side: '#a87413', rim: '#ffe48a' }
                      : { top: '#faf5e8', side: '#a08a69', rim: '#ffffff' })}
                />
                {done && (
                  <path
                    className={climbed && n >= start ? 'or-pz-tick-in' : undefined}
                    d="M-9 1l6.5 6L10-5"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {!done && !here && !big && (
                  <text y="8" textAnchor="middle" fontSize="19" fontWeight="800" fill="#6f5c40">
                    {n}
                  </text>
                )}
                {/* The piece you become there */}
                {big && !done && !here && (
                  <>
                    <g transform="translate(0 6)">
                      <Piece type={rankFor(n)} size={58} />
                    </g>
                    <text y="25" textAnchor="middle" fontSize="15" fontWeight="800" fill="#ffffff" stroke="#7a5410" strokeWidth="4" paintOrder="stroke">
                      {n}
                    </text>
                  </>
                )}
                {here && (
                  <g
                    className={climbed ? 'or-pz-hop' : undefined}
                    style={{ '--dx': `${roadX(start) - roadX(n)}px`, '--dy': `${yOf(start) - yOf(n)}px` } as React.CSSProperties}
                  >
                    <g transform="translate(0 7)">
                      <Piece type={rankFor(n)} size={68} />
                    </g>
                  </g>
                )}
                {here && onPlay && (
                  <ellipse className="or-pz-play" cy="-14" rx={r + 6} ry="46" fill="transparent" onClick={onPlay}>
                    <title>Solve Puzzles</title>
                  </ellipse>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
