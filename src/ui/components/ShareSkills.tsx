import React, { useEffect, useRef, useState } from 'react';
import type { GameReviewReport, PieceColor } from '@/shared/types';
import { Icon } from './Icons';

type Panel = 'skills' | 'share' | null;

const PHASE_LABEL = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' } as const;

function fmt(acc: number | null | undefined): string {
  return acc == null ? '–' : acc.toFixed(1);
}

function tally(report: GameReviewReport, color: PieceColor) {
  const moves = report.moves.filter((m) => m.color === color && m.classification !== 'book');
  const count = (...cls: string[]) => moves.filter((m) => cls.includes(m.classification)).length;
  return {
    found: count('brilliant', 'great'),
    missed: count('miss'),
    errors: count('mistake', 'blunder'),
  };
}

/**
 * The row under Chess.com's transport: Skills (how each side played each part of the game) and
 * Share (copy the game's link, PGN or the board position).
 */
export const ShareSkills: React.FC<{ report: GameReviewReport; fen: string }> = ({ report, fen }) => {
  const [panel, setPanel] = useState<Panel>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!panel) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !e.composedPath().includes(rootRef.current)) setPanel(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [panel]);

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

  const { white, black } = report.game;
  const tallies = { w: tally(report, 'w'), b: tally(report, 'b') };

  return (
    <div className="or-footer-extras" ref={rootRef}>
      {panel === 'skills' && (
        <div className="or-footer-pop" role="dialog" aria-label="Skills">
          <div className="or-skills-grid">
            <span />
            <span className="or-skills-name" title={white.username}>
              {white.username}
            </span>
            <span className="or-skills-name" title={black.username}>
              {black.username}
            </span>
            {report.phases.map((p) => (
              <React.Fragment key={p.phase}>
                <span className="or-skills-label">{PHASE_LABEL[p.phase]}</span>
                <span className="or-skills-val">{fmt(p.whiteAccuracy)}</span>
                <span className="or-skills-val">{fmt(p.blackAccuracy)}</span>
              </React.Fragment>
            ))}
            <span className="or-skills-label">Tactics found</span>
            <span className="or-skills-val">{tallies.w.found}</span>
            <span className="or-skills-val">{tallies.b.found}</span>
            <span className="or-skills-label">Missed wins</span>
            <span className="or-skills-val">{tallies.w.missed}</span>
            <span className="or-skills-val">{tallies.b.missed}</span>
            <span className="or-skills-label">Mistakes &amp; blunders</span>
            <span className="or-skills-val">{tallies.w.errors}</span>
            <span className="or-skills-val">{tallies.b.errors}</span>
          </div>
          <p className="or-skills-note">Accuracy in each phase, book moves left out.</p>
        </div>
      )}
      {panel === 'share' && (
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
        <button
          type="button"
          className={`or-footer-link${panel === 'skills' ? ' is-on' : ''}`}
          aria-expanded={panel === 'skills'}
          onClick={() => setPanel((p) => (p === 'skills' ? null : 'skills'))}
        >
          <Icon name="star" size={18} />
          Skills
        </button>
        <button
          type="button"
          className={`or-footer-link${panel === 'share' ? ' is-on' : ''}`}
          aria-expanded={panel === 'share'}
          onClick={() => setPanel((p) => (p === 'share' ? null : 'share'))}
        >
          <Icon name="share" size={18} />
          Share
        </button>
      </div>
    </div>
  );
};
