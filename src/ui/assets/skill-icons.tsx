import React from 'react';
import type { PieceSymbol } from 'chess.js';
import type { PieceColor } from '@/shared/types';
import type { SkillId } from '@/skills/types';
import { ChessPiece } from './pieces';

/*
 * Skill icons: original drawings around the user's own pieces, on a 56-unit square. `back` sits
 * behind the pieces and `front` over them.
 */
const GREEN = '#81b64c';
const DEEP = '#5d9948';
const GREY = '#6b6966';
const GOLD = '#e3aa24';
const RED = '#e55b4a';
const TEAL = '#26c2a3';
const BLUE = '#5c9ace';
const LIGHT = '#ebecd0';
const DARK = '#739552';

type Piece = [color: PieceColor, type: PieceSymbol, x: number, y: number, size: number, turn?: number];
interface Drawing {
  back?: React.ReactNode;
  pieces?: Piece[];
  front?: React.ReactNode;
}

const line = (d: string, color: string, width = 4) => (
  <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
);
const shape = (d: string, color: string) => <path d={d} fill={color} />;
const disc = (color: string, r = 24) => <circle cx="28" cy="30" r={r} fill={color} />;
/** A row of board squares. */
const tiles = (y: number, h = 9, n = 4) =>
  Array.from({ length: n }, (_, i) => (
    <rect key={i} x={4 + (48 / n) * i} y={y} width={48 / n} height={h} fill={i % 2 ? DARK : LIGHT} />
  ));
const chevrons = (color: string) => (
  <>
    {line('M14 20L28 8l14 12', color, 6)}
    {line('M14 34L28 22l14 12', color, 6)}
  </>
);
const bolt = (x: number, y: number, k = 1) => (
  <path transform={`translate(${x} ${y}) scale(${k})`} d="M11 0L0 15h8L5 27 18 10h-8l4-10z" fill={GOLD} stroke="#262421" strokeWidth="1.6" strokeLinejoin="round" />
);
const lane = (
  <>
    <rect x="16" y="3" width="24" height="50" rx="3" fill={DARK} />
    <rect x="16" y="3" width="24" height="12.5" fill={LIGHT} opacity="0.55" />
    <rect x="16" y="28" width="24" height="12.5" fill={LIGHT} opacity="0.55" />
  </>
);
const shield = (color: string) => shape('M28 3l21 7v16c0 13-8.5 22-21 27C15.5 48 7 39 7 26V10z', color);
const burst = (color: string) =>
  shape('M28 2l6 8 9-4 1 10 10 1-4 9 8 6-8 6 4 9-10 1-1 10-9-4-6 8-6-8-9 4-1-10-10-1 4-9-8-6 8-6-4-9 10-1 1-10 9 4z', color);
const mark = (text: string, color: string) => (
  <>
    <circle cx="43" cy="13" r="11" fill={color} stroke="#262421" strokeWidth="2" />
    <text x="43" y="18.5" textAnchor="middle" fontSize="15" fontWeight="900" fill="#fff" fontFamily="inherit">
      {text}
    </text>
  </>
);

const DRAWINGS: Record<SkillId, Drawing> = {
  captures: {
    back: (
      <>
        <circle cx="28" cy="28" r="20" fill="none" stroke={RED} strokeWidth="4" />
        {line('M28 2v9M28 45v9M2 28h9M45 28h9', RED, 4)}
      </>
    ),
    pieces: [['b', 'n', 10, 10, 36]],
  },
  checks: { back: disc(GREY, 24), pieces: [['b', 'k', 5, 9, 42]], front: bolt(34, 2, 1) },
  castles: { back: line('M8 13h30M30 6l8 7-8 7', GREEN, 4.5), pieces: [['w', 'r', 0, 22, 34], ['w', 'k', 22, 20, 36]] },
  checkmates: { back: disc(RED, 24), pieces: [['b', 'k', 6, 12, 42, 78]] },
  'free-pieces': { pieces: [['b', 'b', 4, 10, 44]], front: mark('+', GREEN) },
  recaptures: {
    back: (
      <>
        {line('M47 20A21 21 0 0 0 10 22', GREEN, 6)}
        {line('M8 36a21 21 0 0 0 36 6', GREEN, 6)}
        {shape('M56 17l-7 14-11-11z', GREEN)}
      </>
    ),
    pieces: [['w', 'p', 6, 7, 44]],
  },
  'develops-pieces': { back: shape('M28 3l25 24v12L28 17 3 39V27z', GREY), pieces: [['w', 'b', 8, 13, 41]] },
  'pawns-in-center': { back: tiles(39), pieces: [['b', 'p', 1, 6, 34], ['b', 'p', 21, 6, 34]], front: shape('M28 50l7 6H21z', GOLD) },
  'strikes-at-center': {
    back: (
      <>
        <rect x="4" y="6" width="22" height="22" fill={LIGHT} />
        <rect x="26" y="6" width="22" height="22" fill={DARK} />
        <rect x="4" y="28" width="22" height="22" fill={DARK} />
        <rect x="26" y="28" width="22" height="22" fill={LIGHT} />
      </>
    ),
    front: (
      <>
        {line('M27 27L48 7', BLUE, 4)}
        {shape('M44 3l1 8 9 1-6 6-9-1-1-8z', GOLD)}
        <circle cx="26" cy="28" r="4" fill={RED} />
      </>
    ),
  },
  'connects-rooks': {
    pieces: [['b', 'r', -1, 1, 34], ['b', 'r', 23, 1, 34]],
    front: (
      <g transform="rotate(-38 28 41)" fill="none" stroke="#d4d2cf" strokeWidth="4.5">
        <rect x="9" y="35" width="20" height="12" rx="6" />
        <rect x="26" y="35" width="20" height="12" rx="6" />
      </g>
    ),
  },
  'completes-development': {
    back: (
      <>
        <rect x="6" y="7" width="44" height="47" rx="5" fill="#a9743f" />
        <rect x="11" y="13" width="34" height="36" rx="2" fill="#f1ede4" />
        <rect x="18" y="2" width="20" height="11" rx="4" fill={GREY} />
        {line('M18 31l8 8 13-16', GREEN, 6)}
      </>
    ),
  },
  fianchettos: { back: shape('M4 54L46 2l8 6L14 56z', GREEN), pieces: [['w', 'b', 1, 15, 40]] },
  forks: {
    back: (
      <>
        {line('M28 34L12 10M28 34L44 10', GOLD, 5)}
        <circle cx="11" cy="9" r="6" fill={RED} />
        <circle cx="45" cy="9" r="6" fill={RED} />
      </>
    ),
    pieces: [['w', 'n', 9, 17, 38]],
  },
  pins: {
    pieces: [['b', 'n', 2, 12, 43]],
    front: (
      <g transform="rotate(32 42 14)">
        {line('M42 20v15', '#d4d2cf', 3)}
        <path d="M34 2h16l-3 5v7l5 6H32l5-6V7z" fill={RED} stroke="#262421" strokeWidth="1.6" strokeLinejoin="round" />
      </g>
    ),
  },
  skewers: { pieces: [['b', 'k', -2, 9, 34], ['b', 'r', 21, 11, 34]], front: <>{line('M2 31h44', GOLD, 4)}{shape('M44 23l12 8-12 8z', GOLD)}</> },
  'discovered-attacks': {
    back: <>{shape('M30 40L56 14v26z', 'rgba(227,170,36,0.45)')}{line('M20 42h30M44 35l8 7-8 7', GOLD, 4.5)}</>,
    pieces: [['w', 'r', -3, 24, 32], ['w', 'n', 14, 0, 32]],
  },
  'removes-defenders': { back: shield(GREY), pieces: [['b', 'n', 9, 9, 36]], front: line('M12 46L46 8', RED, 5) },
  'traps-pieces': {
    pieces: [['b', 'b', 7, 7, 42]],
    front: <>{line('M8 5h40M8 53h40', '#bdbab6', 5)}{line('M12 6v46M28 6v46M44 6v46', '#bdbab6', 3)}</>,
  },
  'mate-threats': { back: shape('M28 3c2 0 3 1 4 3l21 40c2 4 0 7-4 7H7c-4 0-6-3-4-7L24 6c1-2 2-3 4-3z', GOLD), pieces: [['b', 'k', 10, 15, 36]] },
  'double-checks': { back: disc(GREY, 22), pieces: [['b', 'k', 8, 11, 40]], front: <>{bolt(1, 1, 0.9)}{bolt(38, 1, 0.9)}</> },
  'brilliant-sacrifice': { back: burst(TEAL), pieces: [['w', 'n', 10, 10, 36]] },
  'queen-sacrifice': { back: burst(TEAL), pieces: [['w', 'q', 9, 9, 38]] },
  'open-files': { back: lane, pieces: [['w', 'r', 10, 21, 36]], front: line('M28 20V6M21 12l7-7 7 7', GOLD, 4) },
  'defends-pieces': { back: shield(BLUE), pieces: [['w', 'p', 8, 7, 40]] },
  outposts: { back: tiles(43, 10), pieces: [['w', 'n', 2, 9, 38]], front: <>{line('M44 4v40', '#d4d2cf', 3)}{shape('M44 4l11 6-11 6z', GREEN)}</> },
  'good-trades': { back: <>{line('M6 10h34M33 3l8 7-8 7', GREEN, 4.5)}{line('M50 50H16M23 43l-8 7 8 7', RED, 4.5)}</>, pieces: [['w', 'n', 0, 13, 32], ['b', 'n', 25, 13, 32]] },
  'passed-pawns': { back: lane, pieces: [['w', 'p', 9, 20, 38]], front: line('M20 17l8-7 8 7', GOLD, 4.5) },
  'seventh-rank': { back: tiles(33, 18), pieces: [['w', 'r', 7, 7, 42]], front: mark('7', GREEN) },
  'active-king': { back: chevrons(GREEN), pieces: [['w', 'k', 8, 14, 41]] },
  promotions: { back: <>{line('M28 30V6M18 15L28 5l10 10', GOLD, 5)}</>, pieces: [['w', 'p', -2, 21, 34], ['w', 'q', 23, 19, 36]] },
  'queen-checkmate': { back: disc(DEEP, 25), pieces: [['w', 'q', -1, 11, 36], ['w', 'k', 21, 11, 36]] },
  'rook-checkmate': { back: disc(DEEP, 25), pieces: [['w', 'r', -1, 12, 35], ['w', 'k', 21, 11, 36]] },
  'king-pawn-endgames': { back: tiles(41, 11), pieces: [['w', 'k', -1, 5, 40], ['w', 'p', 25, 12, 32]] },
  'rook-endgames': { back: tiles(41, 11), pieces: [['w', 'r', 0, 9, 36], ['b', 'r', 21, 9, 36]] },
  'queen-endgames': { back: tiles(41, 11), pieces: [['w', 'q', -1, 8, 37], ['b', 'q', 20, 8, 37]] },
  'minor-endgames': { back: tiles(41, 11), pieces: [['w', 'n', 0, 9, 36], ['w', 'b', 22, 7, 37]] },
};

export const SkillIcon: React.FC<{ id: SkillId; size?: number }> = ({ id, size = 56 }) => {
  const { back, pieces = [], front } = DRAWINGS[id];
  return (
    <span className="or-skill-icon" style={{ width: size, height: size }} aria-hidden="true">
      {back && <svg viewBox="0 0 56 56">{back}</svg>}
      {pieces.map(([color, type, x, y, s, turn], i) => (
        <span
          key={i}
          style={{
            left: `${(x / 56) * 100}%`,
            top: `${(y / 56) * 100}%`,
            width: `${(s / 56) * 100}%`,
            transform: turn ? `rotate(${turn}deg)` : undefined,
          }}
        >
          <ChessPiece color={color} type={type} />
        </span>
      ))}
      {front && <svg viewBox="0 0 56 56">{front}</svg>}
    </span>
  );
};
