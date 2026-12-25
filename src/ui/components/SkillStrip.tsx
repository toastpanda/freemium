import React, { useEffect, useRef, useState } from 'react';
import type { SkillDefinition } from '@/skills/types';
import { SkillIcon } from '@/ui/assets/skill-icons';

/** Name, count and bar: one Skill as the strip and the menu show it. */
export const SkillMeter: React.FC<{
  skill: SkillDefinition;
  points: number;
  /** Counts up from here, rolling the number over. */
  from?: number;
  children?: React.ReactNode;
}> = ({ skill, points, from, children }) => {
  const mastered = points >= skill.target;
  return (
    <>
      <span className="or-skill-iconbox">
        <SkillIcon id={skill.id} />
        {children}
      </span>
      <span className="or-skill-body">
        <span className="or-skill-line">
          <span className="or-skill-name">{skill.name}</span>
          {mastered && from === undefined ? (
            <span className="or-skill-count is-mastered">Mastered</span>
          ) : (
            <span className="or-skill-count">
              <span className="or-skill-roll">
                {from !== undefined && from !== points && <span key={`o${from}`} className="is-out">{from}</span>}
                <span key={points} className={from !== undefined && from !== points ? 'is-in' : ''}>{points}</span>
              </span>
              {` / ${skill.target}`}
            </span>
          )}
        </span>
        <span className="or-skill-bar" role="progressbar" aria-valuemin={0} aria-valuemax={skill.target} aria-valuenow={points} aria-label={skill.name}>
          <span style={{ width: `${(points / skill.target) * 100}%` }} />
        </span>
      </span>
    </>
  );
};

export interface SkillStripProps {
  skill: SkillDefinition;
  /** Points once this move's own point is in. */
  points: number;
  /** The point is being earned now: it flies in from the board. */
  earning: boolean;
  /** Where the point starts, in client pixels. */
  origin: () => { x: number; y: number } | null;
  /** The point leaves the board. */
  onTakeoff: () => void;
  /** The point has landed. */
  onLanded: () => void;
  onOpen: () => void;
}

const FLIGHT_DELAY = 420;
const FLIGHT_MS = 520;

/** The Skill of the move on the board, between the moves and the graph. */
export const SkillStrip: React.FC<SkillStripProps> = ({ skill, points, earning, origin, onTakeoff, onLanded, onOpen }) => {
  const rootRef = useRef<HTMLButtonElement | null>(null);
  const [landed, setLanded] = useState(!earning);
  const landedRef = useRef(onLanded);
  landedRef.current = onLanded;
  const takeoffRef = useRef(onTakeoff);
  takeoffRef.current = onTakeoff;
  const originRef = useRef(origin);
  originRef.current = origin;

  useEffect(() => {
    if (!earning) return;
    let dot: HTMLElement | null = null;
    const land = () => {
      dot?.remove();
      dot = null;
      setLanded(true);
      landedRef.current();
    };
    const timer = window.setTimeout(() => {
      takeoffRef.current();
      const root = rootRef.current;
      const stage = root?.closest<HTMLElement>('.or-workspace');
      const icon = root?.querySelector<HTMLElement>('.or-skill-iconbox');
      const from = originRef.current();
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!root || !stage || !icon || !from || still) {
        land();
        return;
      }
      const box = stage.getBoundingClientRect();
      const target = icon.getBoundingClientRect();
      const x0 = from.x - box.left;
      const y0 = from.y - box.top;
      const x1 = target.left + target.width / 2 - box.left;
      const y1 = target.top + target.height / 2 - box.top;
      dot = document.createElement('i');
      dot.className = 'or-skill-point';
      stage.appendChild(dot);
      const at = (x: number, y: number, k: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${k})`;
      const flight = dot.animate(
        [
          { transform: at(x0, y0, 0.2), opacity: 0 },
          { transform: at(x0, y0 - 14, 1.25), opacity: 1, offset: 0.22, easing: 'cubic-bezier(.5,0,.6,1)' },
          { transform: at((x0 + x1) / 2, Math.min(y0, y1) + Math.abs(y1 - y0) * 0.3, 1), opacity: 1, offset: 0.62 },
          { transform: at(x1, y1, 0.7), opacity: 1 },
        ],
        { duration: FLIGHT_MS, fill: 'both' },
      );
      flight.onfinish = land;
    }, FLIGHT_DELAY);
    return () => {
      window.clearTimeout(timer);
      dot?.remove();
    };
  }, [earning]);

  return (
    <button type="button" className={`or-skill-strip${earning && landed ? ' is-landed' : ''}`} ref={rootRef} onClick={onOpen} title={`About ${skill.name}`}>
      <SkillMeter skill={skill} points={landed ? points : points - 1} from={earning ? points - 1 : undefined}>
        {earning && landed && <span className="or-skill-pulse" />}
      </SkillMeter>
    </button>
  );
};
