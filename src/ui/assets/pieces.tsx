import React, { createContext, useContext, useId, useState, useSyncExternalStore } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { PieceColor } from '@/shared/types';

/**
 * Piece rendering.
 *
 * 1. On chess.com the workspace receives the user's *live* piece-set URL (read from the page's own
 *    board, never bundled) through `PieceSetContext`, so pieces are exactly the set they play with.
 * 2. When that can't be read (e.g. in the playground), Chess.com's standard Neo set is loaded from
 *    its own image server at runtime. It isn't bundled either.
 * 3. Offline, or if an image fails to load, Freemium draws its bundled set:
 *    silhouettes from Colin M.L. Burnett's open chess set (CC BY-SA 3.0 / GPLv2+, see README credits)
 *    restyled with Neo-like soft vertical shading, warm off-white / charcoal fills and a rounded
 *    outline weight that reads well from 13 px (captured pieces) up to 120 px squares.
 */
export const PieceSetContext = createContext<string | null>(null);

/** Chess.com's standard pieces, on its own image server (linked, never bundled). */
export const NEO_PIECE_BASE = 'https://images.chesscomfiles.com/chess-themes/pieces/neo/150/';

/**
 * Move-list icons and captured pieces are flat silhouettes of the Neo pieces, drawn with a CSS mask.
 * A mask that fails to load would leave nothing at all, so it's used only once a probe has loaded.
 */
const maskUrl = (type: PieceSymbol) => `${NEO_PIECE_BASE}w${type}.png?mask`;
let masksReady = false;
let probing = false;
const maskListeners = new Set<() => void>();
function subscribeMasks(listener: () => void): () => void {
  maskListeners.add(listener);
  if (!probing && typeof Image !== 'undefined') {
    probing = true;
    const load = (type: PieceSymbol) =>
      new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous'; // masks are fetched with CORS, so the probe must be too
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Piece image unavailable'));
        img.src = maskUrl(type);
      });
    Promise.all((['p', 'n', 'b', 'r', 'q', 'k'] as const).map(load)).then(
      () => {
        masksReady = true;
        maskListeners.forEach((l) => l());
      },
      () => {
        // Offline: the bundled silhouettes stay
      },
    );
  }
  return () => maskListeners.delete(listener);
}

/** A flat, single-colour piece: the Neo shape when it's available, else the bundled one. */
const FlatPiece: React.FC<{ type: PieceSymbol; className?: string }> = ({ type, className }) => {
  const base = useContext(PieceSetContext);
  const ready = useSyncExternalStore(subscribeMasks, () => masksReady, () => false);
  if (!base || !ready) return <BundledPiece color="w" type={type} className={className} figurine />;
  const mask = `url("${maskUrl(type)}") center / contain no-repeat`;
  return (
    <span
      className={`or-piece-mask${className ? ` ${className}` : ''}`}
      aria-hidden="true"
      style={{ mask, WebkitMask: mask }}
    />
  );
};

export interface ChessPieceProps {
  color: PieceColor;
  type: PieceSymbol;
  className?: string;
  /** Ignore the live chess.com set (used for move-list figurines). */
  forceBundled?: boolean;
  /** Flat single-colour silhouette (figurine style), uses currentColor. */
  figurine?: boolean;
  /** With `figurine`: only the outline, the way Chess.com writes Black's pieces. */
  outline?: boolean;
}

interface Palette {
  top: string;
  bottom: string;
  stroke: string;
  detail: string;
  highlight: string;
  width?: number;
}

const WHITE: Palette = {
  top: '#ffffff',
  bottom: '#d9d5cc',
  stroke: '#312e2b',
  detail: '#312e2b',
  highlight: 'rgba(255,255,255,0.9)',
};

const BLACK: Palette = {
  top: '#6b6865',
  bottom: '#3a3734',
  stroke: '#1e1c1a',
  detail: '#d6d3cc',
  highlight: 'rgba(255,255,255,0.18)',
};

function renderGlyph(type: PieceSymbol, fill: string, p: Palette, isBlack: boolean): React.ReactNode {
  const base = {
    stroke: p.stroke,
    strokeWidth: p.width ?? 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (type) {
    case 'p':
      return (
        <path
          {...base}
          fill={fill}
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03C15.41 27.09 11 31.58 11 39.5h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
        />
      );
    case 'n':
      return (
        <g {...base}>
          <path fill={fill} d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path
            fill={fill}
            d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3"
          />
          <circle cx="9" cy="25.5" r="0.6" fill={p.detail} stroke={p.detail} />
          <ellipse
            cx="14.5"
            cy="15.5"
            rx="0.6"
            ry="1.6"
            transform="rotate(30 14.5 15.5)"
            fill={p.detail}
            stroke={p.detail}
          />
          {isBlack && (
            <path
              stroke="none"
              fill={p.detail}
              d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z"
            />
          )}
        </g>
      );
    case 'b':
      return (
        <g {...base}>
          <g fill={fill} strokeLinecap="butt">
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
          </g>
          <path
            fill="none"
            stroke={p.detail}
            strokeLinejoin="miter"
            d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"
          />
        </g>
      );
    case 'r':
      return (
        <g {...base} fill={fill}>
          <path strokeLinecap="butt" d="M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path strokeLinecap="butt" strokeLinejoin="miter" d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path fill="none" stroke={p.detail} strokeLinejoin="miter" d="M11 14h23" />
          {isBlack && (
            <path
              fill="none"
              stroke={p.detail}
              strokeWidth="1"
              strokeLinejoin="miter"
              d="M12 35.5h21M13 31.5h19M14 29.5h17M14 16.5h17"
            />
          )}
        </g>
      );
    case 'q':
      return (
        <g {...base} fill={fill}>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1 2.5-1 2.5-1.5 1.5 0 2.5 0 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <path fill="none" stroke={p.detail} d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" />
          <circle cx="6" cy="12" r="2" />
          <circle cx="14" cy="9" r="2" />
          <circle cx="22.5" cy="8" r="2" />
          <circle cx="31" cy="9" r="2" />
          <circle cx="39" cy="12" r="2" />
        </g>
      );
    case 'k':
      return (
        <g {...base}>
          <path fill="none" strokeLinejoin="miter" d="M22.5 11.63V6M20 8h5" />
          <path
            fill={fill}
            strokeLinecap="butt"
            strokeLinejoin="miter"
            d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
          />
          <path
            fill={fill}
            d="M12.5 37c5.5 3.5 14.5 3.5 20 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 6 10.5 6 10.5v7"
          />
          <path
            fill="none"
            stroke={p.detail}
            d="M12.5 30c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0"
          />
        </g>
      );
  }
}

/** Bundled vector piece (also used for figurines and captured-piece rows). */
const BundledPiece: React.FC<ChessPieceProps> = ({ color, type, className, figurine, outline }) => {
  const uid = useId().replace(/:/g, '');
  const isBlack = color === 'b';
  const palette = isBlack ? BLACK : WHITE;

  if (figurine && outline) {
    // Filled with the panel's own colour, so the lines behind each part stay hidden.
    const line: Palette = {
      top: 'none', bottom: 'none', stroke: 'currentColor', detail: 'currentColor', highlight: 'transparent', width: 2.7,
    };
    return (
      <svg viewBox="0 0 45 45" className={className} width="100%" height="100%" aria-hidden="true">
        {renderGlyph(type, 'var(--or-figurine-fill, #262421)', line, false)}
      </svg>
    );
  }
  if (figurine) {
    const flat: Palette = {
      top: 'currentColor',
      bottom: 'currentColor',
      stroke: 'currentColor',
      detail: 'var(--or-figurine-detail, #262421)',
      highlight: 'transparent',
    };
    return (
      <svg viewBox="0 0 45 45" className={className} width="100%" height="100%" aria-hidden="true">
        {renderGlyph(type, 'currentColor', flat, false)}
      </svg>
    );
  }

  const gradId = `or-pg-${uid}`;
  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      width="100%"
      height="100%"
      role="img"
      aria-label={`${isBlack ? 'Black' : 'White'} ${PIECE_NAMES[type]}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="100%" stopColor={palette.bottom} />
        </linearGradient>
      </defs>
      {renderGlyph(type, `url(#${gradId})`, palette, isBlack)}
    </svg>
  );
};

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

export const ChessPiece: React.FC<ChessPieceProps> = (props) => {
  const liveBase = useContext(PieceSetContext);
  const [failedBase, setFailedBase] = useState<string | null>(null);
  if (props.figurine && props.outline) return <BundledPiece {...props} />;
  if (props.figurine) return <FlatPiece type={props.type} className={props.className} />;
  if (liveBase && liveBase !== failedBase && !props.forceBundled) {
    return (
      <img
        src={`${liveBase}${props.color}${props.type}.png`}
        className={props.className}
        alt={`${props.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[props.type]}`}
        draggable={false}
        onError={() => setFailedBase(liveBase)}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    );
  }
  return <BundledPiece {...props} />;
};

/** Inline figurine for SAN text, e.g. ♘f3 rendered as a crisp vector glyph. */
export const Figurine: React.FC<{ type: PieceSymbol; outline?: boolean }> = ({ type, outline }) => (
  <span className="or-figurine" aria-label={PIECE_NAMES[type]}>
    {outline ? <BundledPiece color="b" type={type} figurine outline /> : <FlatPiece type={type} />}
  </span>
);

/**
 * Splits SAN into an optional leading figurine + the remaining text.
 * "Nf3" → { piece: 'n', rest: 'f3' };  "exd5" → { piece: null, rest: 'exd5' };
 * "e8=Q" → { piece: null, rest: 'e8=', promo: 'q' }
 */
export function splitSanForFigurine(san: string): {
  piece: PieceSymbol | null;
  rest: string;
  promo: PieceSymbol | null;
  suffix: string;
} {
  let piece: PieceSymbol | null = null;
  let rest = san;
  if (/^[NBRQK]/.test(san)) {
    piece = san[0].toLowerCase() as PieceSymbol;
    rest = san.slice(1);
  }
  let promo: PieceSymbol | null = null;
  let suffix = '';
  const promoMatch = rest.match(/=([NBRQ])([+#]?)$/);
  if (promoMatch) {
    promo = promoMatch[1].toLowerCase() as PieceSymbol;
    suffix = promoMatch[2];
    rest = rest.slice(0, rest.length - promoMatch[0].length + 1);
  }
  return { piece, rest, promo, suffix };
}

/** SAN with figurines — the standard way Chess.com shows moves in lists. */
export const FigurineSan: React.FC<{ san: string; outline?: boolean }> = ({ san, outline }) => {
  if (san.startsWith('O-O')) return <span className="or-san">{san}</span>;
  const { piece, rest, promo, suffix } = splitSanForFigurine(san);
  return (
    <span className="or-san">
      {piece && <Figurine type={piece} outline={outline} />}
      {rest}
      {promo && <Figurine type={promo} outline={outline} />}
      {suffix}
    </span>
  );
};
