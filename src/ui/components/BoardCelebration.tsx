import React from 'react';
import { rankFor } from '@/puzzles/levels';
import { ChessPiece, PIECE_NAMES } from '@/ui/assets/pieces';
import { FeatureIcon } from './FeatureIcon';

export interface Celebration {
  kind: 'level' | 'streak' | 'record';
  value: number;
}

/** How long it stays, including the fade out. The CSS uses the same time. */
export const CELEBRATION_MS = 2100;

/** Which streaks are worth stopping for. */
export const isStreakMilestone = (n: number) => n === 5 || (n >= 10 && n % 10 === 0);

/** Reaching a level that turns your piece into the next one. */
const isPromotion = (level: number) => rankFor(level) !== rankFor(level - 1);

const COLOURS = ['#81b64c', '#f7c631', '#26c2a3', '#5c8bb0', '#fa7b2d', '#ffffff'];
// Fixed spread, so every render of one celebration agrees.
const CONFETTI = Array.from({ length: 30 }, (_, i) => {
  const angle = (i / 30) * Math.PI * 2 + (i % 3) * 0.2;
  const reach = 24 + ((i * 7) % 5) * 5;
  return {
    '--x': `${Math.cos(angle) * reach}cqw`,
    '--y': `${Math.sin(angle) * reach - 8}cqw`,
    '--spin': `${(i % 2 ? 1 : -1) * (300 + i * 20)}deg`,
    background: COLOURS[i % COLOURS.length],
    animationDelay: `${260 + (i % 4) * 25}ms`,
  } as React.CSSProperties;
});

const TEXT: Record<Celebration['kind'], (n: number) => [string, string]> = {
  level: (n) => (isPromotion(n) ? [`You’re a ${PIECE_NAMES[rankFor(n)]}!`, `Level ${n}`] : [`Level ${n}`, 'Level up!']),
  streak: (n) => [`${n} in a row`, 'Streak!'],
  record: (n) => [String(n), 'New top score!'],
};

/** Shown over the board for a moment. Never blocks it: clicks go straight through. */
export const BoardCelebration: React.FC<{ celebration: Celebration }> = ({ celebration }) => {
  const [big, small] = TEXT[celebration.kind](celebration.value);
  return (
    <div className="or-pz-party" role="status">
      {CONFETTI.map((style, i) => (
        <i key={i} style={style} />
      ))}
      <div className="or-pz-party-icon">
        {celebration.kind === 'level' && isPromotion(celebration.value) ? (
          <ChessPiece color="w" type={rankFor(celebration.value)} />
        ) : celebration.kind === 'level' ? (
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <path d="M50 4l41 23v46L50 96 9 73V27z" fill="#4d8a2f" />
            <path d="M50 4l41 23v40L50 90 9 67V27z" fill="#81b64c" />
            <path d="M50 14l32 18v30L50 80 18 62V32z" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="3" />
            <text x="50" y="60" textAnchor="middle" fontSize="38" fontWeight="800" fill="#ffffff">
              {celebration.value}
            </text>
          </svg>
        ) : (
          <FeatureIcon name={celebration.kind === 'streak' ? 'streak' : 'puzzle-rush'} size={160} />
        )}
      </div>
      <div className="or-pz-party-text">
        <span>{small}</span>
        <strong>{big}</strong>
      </div>
    </div>
  );
};
