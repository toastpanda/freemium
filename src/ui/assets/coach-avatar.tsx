import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import type { MoveClassification } from '@/shared/types';

export type CoachExpression =
  | 'neutral'
  | 'happy'
  | 'excited'
  | 'thinking'
  | 'concerned'
  | 'shocked'
  | 'reading';

export interface CoachAvatarProps {
  expression?: CoachExpression;
  thinking?: boolean;
  size?: number;
}

const INK = '#2a2826';

/**
 * Coaches. "knight" is OpenReview's own animated mascot (bundled). The others are Chess.com's
 * Game Review coaches, loaded at runtime from Chess.com's coach CDN while you're on Chess.com
 * (never bundled); they're still images.
 */
export const COACHES: Array<{ id: string; name: string }> = [
  { id: 'knight', name: 'Knight' },
  { id: 'david', name: 'David' },
  { id: 'nadia', name: 'Nadia' },
  { id: 'sloane', name: 'Sloane' },
  { id: 'magnus', name: 'Magnus' },
  { id: 'levy', name: 'Levy' },
  { id: 'calvin', name: 'Calvin' },
  { id: 'anna', name: 'Anna' },
  { id: 'ruben', name: 'Ruben' },
  { id: 'judit', name: 'Judit' },
  { id: 'drwolf', name: 'Dr. Wolf' },
  { id: 'mittens', name: 'Mittens' },
  { id: 'hikaru', name: 'Hikaru' },
  { id: 'canty', name: 'Canty' },
  { id: 'dante', name: 'Dante' },
  { id: 'mae', name: 'Mae' },
  { id: 'ben', name: 'Ben' },
  { id: 'tania', name: 'Tania' },
  { id: 'danya', name: 'Danya' },
];

export function chessComCoachUrl(id: string): string {
  return `https://assets-coaches.chess.com/image/coach${id}.png`;
}

/** The selected coach id ("knight" = OpenReview's animated mascot). */
export const CoachContext = createContext<string>('knight');

/** Maps a move classification to the coach's matching expression sprite. */
export function expressionForClassification(
  classification?: MoveClassification | null,
): CoachExpression {
  switch (classification) {
    case 'brilliant':
    case 'great':
      return 'excited';
    case 'best':
    case 'excellent':
    case 'good':
      return 'happy';
    case 'book':
      return 'reading';
    case 'inaccuracy':
    case 'mistake':
      return 'concerned';
    case 'blunder':
    case 'miss':
      return 'shocked';
    default:
      return 'neutral';
  }
}

/**
 * Resolves a coach sprite path for both content scripts on chess.com (`chrome.runtime.getURL`)
 * and the standalone playground (`./coach/...`).
 */
export function resolveCoachAssetUrl(filename: string): string {
  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.getURL === 'function') {
    try {
      return chrome.runtime.getURL(`coach/${filename}`);
    } catch {
      // Extension context may be invalidated after an update; fall back to relative URL.
    }
  }
  return `./coach/${filename}`;
}

/**
 * Fallback inline SVG coach mascot (also used if a sprite image fails to load).
 * Knight geometry derives from the cburnett set (CC BY-SA 3.0 / GPLv2+), see README.
 */
const FallbackCoachSvg: React.FC<{ size: number }> = ({ size }) => {
  const uid = useId().replace(/:/g, '');
  const bg = `or-coach-bg-${uid}`;
  const body = `or-coach-body-${uid}`;
  const clip = `or-coach-clip-${uid}`;
  const shadow = `or-coach-sh-${uid}`;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label="Coach">
      <defs>
        <radialGradient id={bg} cx="0.35" cy="0.25" r="0.9">
          <stop offset="0" stopColor="#7fb0e0" />
          <stop offset="1" stopColor="#2c5d8f" />
        </radialGradient>
        <linearGradient id={body} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d9d4ca" />
        </linearGradient>
        <clipPath id={clip}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
        <filter id={shadow} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="1.2" dy="1.6" stdDeviation="1.2" floodColor="#0b2540" floodOpacity="0.45" />
        </filter>
      </defs>
      <circle cx="32" cy="32" r="32" fill={`url(#${bg})`} />
      <g clipPath={`url(#${clip})`}>
        <ellipse cx="32" cy="66" rx="30" ry="10" fill="#1d4570" opacity="0.55" />
        <g transform="translate(4.5 6.5) scale(1.36)" filter={`url(#${shadow})`}>
          <g stroke={INK} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" fill={`url(#${body})`}>
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3" />
          </g>
          <path d="M25 11.2c5 1.4 9.6 5.3 11.1 13.5" fill="none" stroke="#c9c2b5" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="9" cy="25.6" r="0.75" fill={INK} />
          <ellipse cx="15.3" cy="16.8" rx="1.75" ry="2.05" fill={INK} />
          <circle cx="14.7" cy="16.1" r="0.6" fill="#fff" />
          <path d="M13 13.6c1.2-.7 2.9-.8 4.2-.1" fill="none" stroke={INK} strokeWidth="0.9" strokeLinecap="round" />
          <path d="M8.8 28.6c1.4 1 3.2 1 4.5-.2" fill="none" stroke={INK} strokeWidth="0.85" strokeLinecap="round" />
          <path d="M16.6 30.8c4 2.9 12.4 3.3 20.6 0" fill="none" stroke="#d64541" strokeWidth="2" strokeLinecap="round" />
          <path d="M25.6 33.2l.3 1.6" stroke="#d64541" strokeWidth="1.2" strokeLinecap="round" />
          <g transform="translate(26.4 36.6) rotate(-8)">
            <path
              d="M-3 -2.4h6.6v2.6h-3.2a2.9 2.9 0 1 1 -3.4 -2.6z"
              fill="#eef1f4"
              stroke={INK}
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
            <circle cx="-1.2" cy="0.6" r="0.75" fill={INK} />
          </g>
        </g>
      </g>
    </svg>
  );
};

/**
 * OpenReview's coach: an original illustrated ivory knight mascot with a red lanyard and whistle.
 * Falls back cleanly to the inline vector SVG if an image fails to load.
 */
export const CoachAvatar: React.FC<CoachAvatarProps> = ({
  expression = 'neutral',
  thinking = false,
  size = 54,
}) => {
  const coach = useContext(CoachContext);
  const [coachFailed, setCoachFailed] = useState<string | null>(null);
  const effectiveExpression: CoachExpression = thinking ? 'thinking' : expression;
  const [prevExpr, setPrevExpr] = useState<CoachExpression | null>(null);
  const [failedExprs, setFailedExprs] = useState<Record<string, true>>({});
  const lastExprRef = useRef<CoachExpression>(effectiveExpression);

  useEffect(() => {
    if (lastExprRef.current !== effectiveExpression) {
      setPrevExpr(lastExprRef.current);
      lastExprRef.current = effectiveExpression;
    }
  }, [effectiveExpression]);

  const showFallback = Boolean(failedExprs[effectiveExpression]);
  const url112 = resolveCoachAssetUrl(`${effectiveExpression}-112.webp`);
  const url224 = resolveCoachAssetUrl(`${effectiveExpression}-224.webp`);
  const prevUrl112 = prevExpr && !failedExprs[prevExpr] ? resolveCoachAssetUrl(`${prevExpr}-112.webp`) : null;
  const prevUrl224 = prevExpr && !failedExprs[prevExpr] ? resolveCoachAssetUrl(`${prevExpr}-224.webp`) : null;

  if (coach !== 'knight' && coachFailed !== coach) {
    return (
      <div
        className={`or-coach-avatar-wrap is-chesscom${thinking ? ' is-thinking' : ''}`}
        style={{ '--or-avatar-base': `${size}px` } as React.CSSProperties}
      >
        <img
          src={chessComCoachUrl(coach)}
          width={size}
          height={size}
          alt="Coach"
          draggable={false}
          decoding="async"
          className="or-coach-avatar-img"
          onError={() => setCoachFailed(coach)}
        />
      </div>
    );
  }

  return (
    <div
      className={`or-coach-avatar-wrap${thinking ? ' is-thinking' : ''}`}
      style={{ '--or-avatar-base': `${size}px` } as React.CSSProperties}
    >
      {showFallback ? (
        <FallbackCoachSvg size={size} />
      ) : (
        <>
          {prevExpr && prevExpr !== effectiveExpression && prevUrl112 && prevUrl224 && (
            <img
              src={prevUrl112}
              srcSet={`${prevUrl112} 1x, ${prevUrl224} 2x`}
              width={size}
              height={size}
              alt=""
              aria-hidden="true"
              draggable={false}
              className="or-coach-avatar-img is-prev"
            />
          )}
          <img
            key={effectiveExpression}
            src={url112}
            srcSet={`${url112} 1x, ${url224} 2x`}
            width={size}
            height={size}
            alt="Coach"
            draggable={false}
            decoding="async"
            className={`or-coach-avatar-img${prevExpr ? ' is-enter' : ''}`}
            onAnimationEnd={() => setPrevExpr(null)}
            onError={() => {
              setPrevExpr(null);
              setFailedExprs((prev) => ({ ...prev, [effectiveExpression]: true }));
            }}
          />
        </>
      )}
    </div>
  );
};
