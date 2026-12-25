import React from 'react';
import type { PieceSymbol } from 'chess.js';
import type { PlayerInfo } from '@/shared/types';
import { ChessPiece } from '@/ui/assets/pieces';
import { Icon } from './Icons';

export interface PlayerBarProps {
  player: PlayerInfo;
  capturedPieces: PieceSymbol[];
  materialAdvantage: number;
  /** Clock reading from the PGN (%clk) at the current position, if any. */
  clock?: string;
  /** Highlight the clock when it's this player's turn at the current position. */
  isToMove?: boolean;
}

const CAPTURE_ORDER: PieceSymbol[] = ['p', 'n', 'b', 'r', 'q'];

function formatClock(raw: string): string {
  // "0:02:58.4" → "2:58" ;  "1:05:02" → "1:05:02" ; "0:00:08.3" → "0:08.3"
  const parts = raw.split(':').map((p) => p.trim());
  let h = 0;
  let m = 0;
  let s = 0;
  if (parts.length === 3) {
    h = Number(parts[0]);
    m = Number(parts[1]);
    s = Number(parts[2]);
  } else if (parts.length === 2) {
    m = Number(parts[0]);
    s = Number(parts[1]);
  } else {
    return raw;
  }
  const whole = Math.floor(s);
  const ss = String(whole).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  if (m === 0 && s < 10) return `0:${s.toFixed(1).padStart(4, '0')}`;
  return `${m}:${ss}`;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  player,
  capturedPieces,
  materialAdvantage,
  clock,
  isToMove = false,
}) => {
  // Group captured pieces by type so they overlap like Chess.com's compact captured row.
  const groups = CAPTURE_ORDER.map((t) => ({ type: t, count: capturedPieces.filter((p) => p === t).length })).filter(
    (g) => g.count > 0,
  );

  return (
    <div className="or-player-bar">
      <div className="or-player-avatar" aria-hidden="true">
        {player.avatarUrl ? (
          <img src={player.avatarUrl} alt="" referrerPolicy="no-referrer" />
        ) : (
          <svg viewBox="0 0 40 40" width="40" height="40">
            <rect width="40" height="40" fill={player.color === 'w' ? '#d9d6d1' : '#5d5a57'} />
            <circle cx="20" cy="15" r="7.5" fill={player.color === 'w' ? '#9e9b97' : '#8b8885'} />
            <path d="M6 40c1.5-9 7.5-13.5 14-13.5S32.5 31 34 40z" fill={player.color === 'w' ? '#9e9b97' : '#8b8885'} />
          </svg>
        )}
      </div>
      <div className="or-player-meta">
        <div className="or-player-name-row">
          {player.title && <span className="or-player-title">{player.title}</span>}
          <span className="or-player-name">{player.username}</span>
          {player.rating ? <span className="or-player-rating">({player.rating})</span> : null}
          {player.flag && (
            <span
              className="or-player-flag"
              role="img"
              aria-label={player.flag.country ?? 'Country flag'}
              title={player.flag.country}
              style={{
                backgroundImage: player.flag.image,
                backgroundPosition: player.flag.position,
                backgroundSize: player.flag.size,
                width: player.flag.width,
                height: player.flag.height,
              }}
            />
          )}
        </div>
        <div className="or-captured-row">
          {groups.map((g) => (
            <span key={g.type} className={`or-captured-group is-${player.color === 'w' ? 'b' : 'w'}`}>
              {Array.from({ length: g.count }, (_, i) => (
                <span key={i} className="or-captured-piece">
                  <ChessPiece color="w" type={g.type} figurine outline={player.color === 'w'} />
                </span>
              ))}
            </span>
          ))}
          {materialAdvantage > 0 && <span className="or-material-diff">+{materialAdvantage}</span>}
        </div>
      </div>
      {clock && (
        <div className={`or-clock${isToMove ? ' is-active' : ''}`}>
          {isToMove && <Icon name="clock" size={24} />}
          <span>{formatClock(clock)}</span>
        </div>
      )}
    </div>
  );
};
