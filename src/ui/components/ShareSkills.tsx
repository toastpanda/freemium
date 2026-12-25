import React, { useEffect, useRef, useState } from 'react';
import type { GameReviewReport } from '@/shared/types';
import { Icon } from './Icons';

/** The row under Chess.com's transport: Skills opens its menu, Share copies the game or position. */
export const ShareSkills: React.FC<{
  report: GameReviewReport;
  fen: string;
  /** Left out when Skills are switched off. */
  onOpenSkills?: () => void;
}> = ({ report, fen, onOpenSkills }) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !e.composedPath().includes(rootRef.current)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(null), 1600);
    return () => window.clearTimeout(t);
  }, [copied]);

  const copy = (key: string, text: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => setCopied(key))
      .catch(() => setCopied(`${key}-failed`));
  };

  const label = (key: string, idle: string, done: string) =>
    copied === key ? done : copied === `${key}-failed` ? "Couldn't copy" : idle;

  return (
    <div className="or-footer-extras" ref={rootRef}>
      {open && (
        <div className="or-footer-pop is-menu" role="menu" aria-label="Share">
          {report.game.url && (
            <button type="button" role="menuitem" onClick={() => copy('link', report.game.url!)}>
              <Icon name="copy" size={18} />
              {label('link', 'Copy game link', 'Link copied')}
            </button>
          )}
          <button type="button" role="menuitem" onClick={() => copy('pgn', report.game.pgn)}>
            <Icon name="copy" size={18} />
            {label('pgn', 'Copy PGN', 'PGN copied')}
          </button>
          <button type="button" role="menuitem" onClick={() => copy('fen', fen)}>
            <Icon name="copy" size={18} />
            {label('fen', 'Copy position (FEN)', 'Position copied')}
          </button>
        </div>
      )}
      <div className="or-footer-secondary">
        {onOpenSkills && (
          <button type="button" className="or-footer-link" onClick={onOpenSkills}>
            <Icon name="star" size={22} />
            Skills
          </button>
        )}
        <button type="button" className="or-footer-link" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon name="share" size={20} />
          Share
        </button>
      </div>
    </div>
  );
};
