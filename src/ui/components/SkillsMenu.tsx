import React, { useEffect, useRef, useState } from 'react';
import { SKILL_BY_ID, SKILL_CATEGORIES } from '@/skills/catalog';
import { isMastered, isUnlocked, menuOrder, pointsIn } from '@/skills/progress';
import type { SkillCategory, SkillId, SkillProgress } from '@/skills/types';
import type { ResolvedBoardThemeId } from '@/shared/types';
import { ARROW_BEST, ChessBoard } from './ChessBoard';
import { Icon } from './Icons';
import { SkillMeter } from './SkillStrip';

let lastTab: SkillCategory = 'fundamentals';

/** The Skills menu: slides up over the panel, from under the coach's buttons. */
export const SkillsMenu: React.FC<{
  progress: SkillProgress;
  onOpenSkill: (id: SkillId) => void;
  onClose: () => void;
}> = ({ progress, onOpenSkill, onClose }) => {
  const [tab, setTab] = useState<SkillCategory>(lastTab);
  const [leaving, setLeaving] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(onClose, 160);
    return () => window.clearTimeout(t);
  }, [leaving, onClose]);
  const choose = (id: SkillCategory, el: HTMLElement) => {
    lastTab = id;
    setTab(id);
    el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    listRef.current?.scrollTo({ top: 0 });
  };
  return (
    <section
      className={`or-skills-sheet${leaving ? ' is-leaving' : ''}`}
      role="dialog"
      aria-label="Skills"
    >
      <header>
        <h2>Skills</h2>
        <button type="button" className="or-icon-btn" onClick={() => setLeaving(true)} aria-label="Close Skills">
          <Icon name="close" size={20} />
        </button>
      </header>
      <div className="or-tabs" role="tablist">
        {SKILL_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={tab === c.id}
            className={tab === c.id ? 'is-on' : ''}
            onClick={(e) => choose(c.id, e.currentTarget)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="or-skills-list" ref={listRef}>
        {menuOrder(tab, progress).map((s) => (
          <button
            key={s.id}
            type="button"
            className={`or-skill-row${isMastered(s.id, progress) ? ' is-mastered' : isUnlocked(s.id, progress) ? '' : ' is-locked'}`}
            onClick={() => onOpenSkill(s.id)}
          >
            <SkillMeter skill={s} points={pointsIn(s.id, progress)} />
          </button>
        ))}
      </div>
    </section>
  );
};

/** One Skill's info card: an example on the board, what it is and why it matters. */
export const SkillCard: React.FC<{
  id: SkillId;
  themeId: ResolvedBoardThemeId;
  boardImageUrl?: string;
  onClose: () => void;
}> = ({ id, themeId, boardImageUrl, onClose }) => {
  const skill = SKILL_BY_ID[id];
  const { fen, move } = skill.example;
  const flipped = fen.split(' ')[1] === 'b';
  const doneRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => doneRef.current?.focus({ preventScroll: true }), []);
  const files = flipped ? 'hgfedcba' : 'abcdefgh';
  const ranks = flipped ? '12345678' : '87654321';
  return (
    <div className="or-modal-backdrop" onClick={onClose}>
      <div className="or-skill-card" role="dialog" aria-modal="true" aria-label={skill.name} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="or-icon-btn or-skill-card-x" onClick={onClose} aria-label="Close">
          <Icon name="close" size={20} />
        </button>
        <div className="or-skill-board">
          <span className="or-skill-ranks" aria-hidden="true">{[...ranks].map((r) => <i key={r}>{r}</i>)}</span>
          <ChessBoard
            fen={fen}
            flipped={flipped}
            themeId={themeId}
            boardImageUrl={boardImageUrl}
            interactive={false}
            arrows={[{ from: move.slice(0, 2), to: move.slice(2, 4), ...ARROW_BEST }]}
          />
          <span className="or-skill-files" aria-hidden="true">{[...files].map((f) => <i key={f}>{f}</i>)}</span>
        </div>
        <h2>{skill.name}</h2>
        <p>{skill.description}</p>
        <button type="button" className="or-btn-primary is-xl" ref={doneRef} onClick={onClose}>
          Got it!
        </button>
      </div>
    </div>
  );
};
