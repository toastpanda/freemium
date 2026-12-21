import React, { useState } from 'react';

export type FeatureIconName =
  | 'puzzle-piece'
  | 'puzzle-rush'
  | 'book-open-knight'
  | 'calendar-blank'
  | 'rating-stats'
  | 'streak';

/** Chess.com's own colour icons, loaded from its servers when needed (never bundled). */
const ICON_BASE = 'https://assets-ds.chess.com/color-icons/';
const REMOTE = new Set<FeatureIconName>(['puzzle-piece', 'puzzle-rush', 'book-open-knight', 'calendar-blank', 'rating-stats']);

const PIECE = 'M9 5h5.2a3.2 3.2 0 1 1 5.6 0H25v6.2a3.2 3.2 0 1 1 0 5.6V25H9v-7.4a3.4 3.4 0 1 0 0-5.2z';

/** Our own simple versions, for when those can't load. */
function Fallback({ name }: { name: FeatureIconName }) {
  switch (name) {
    case 'puzzle-piece':
      return <path d={PIECE} fill="#f2813a" />;
    case 'puzzle-rush':
      return (
        <>
          <path d="M2 28l7-13 3 3zM6 31l8-9 3 3z" fill="#e8552d" />
          <path d={PIECE} fill="#f7b733" transform="translate(5 -1) scale(0.9)" />
        </>
      );
    case 'book-open-knight':
      return (
        <>
          <path d="M3 7c5-1.5 9.5-1 13 1.5V28c-3.5-2.2-8-2.7-13-1.5z" fill="#f1efe9" />
          <path d="M29 7c-5-1.5-9.5-1-13 1.5V28c3.5-2.2 8-2.7 13-1.5z" fill="#d9d5cb" />
        </>
      );
    case 'calendar-blank':
      return (
        <>
          <rect x="4" y="6" width="24" height="22" rx="3" fill="#f1efe9" />
          <path d="M4 9a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v4H4z" fill="#81b64c" />
        </>
      );
    case 'rating-stats':
      return <path d="M4 19h6v9H4zM13 13h6v15h-6zM22 5h6v23h-6z" fill="#26a0da" />;
    case 'streak':
      return (
        <>
          <path d="M17 2c1 6 8 9 8 17a9 9 0 0 1-18 0c0-4 2-6 3-9 1.5 1 2.5 2.5 3 4 2.5-3 4-7 4-12z" fill="#fa7b2d" />
          <path d="M16 16c.5 3 4 4 4 7.5a4 4 0 0 1-8 0c0-3 3-4 4-7.5z" fill="#ffd34d" />
        </>
      );
  }
}

export const FeatureIcon: React.FC<{ name: FeatureIconName; size: number }> = ({ name, size }) => {
  const [failed, setFailed] = useState(false);
  if (REMOTE.has(name) && !failed) {
    return (
      <img
        src={`${ICON_BASE}${name}.svg`}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="or-feature-icon"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="or-feature-icon">
      <Fallback name={name} />
    </svg>
  );
};
