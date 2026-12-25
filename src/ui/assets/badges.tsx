import React from 'react';
import { CLASSIFICATION_META } from '@/shared/constants';
import type { MoveClassification } from '@/shared/types';

export interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: number;
  className?: string;
}

/*
 * All glyphs are drawn as vector paths (no font rendering) inside a 32×32 box so they stay crisp
 * and identical on every OS from 14 px move-list icons to 40 px board badges.
 */

const STAR = 'M16 6.6l2.85 5.85 6.4.9-4.65 4.5 1.1 6.38L16 21.2l-5.7 3.03 1.1-6.38-4.65-4.5 6.4-.9z';
export const SKILL_GOLD = '#e3aa24';

function Exclaim({ cx, scale = 1 }: { cx: number; scale?: number }) {
  return (
    <g transform={`translate(${cx} 16) scale(${scale}) translate(${-cx} -16)`}>
      <rect x={cx - 1.7} y={7.6} width={3.4} height={11} rx={1.7} />
      <circle cx={cx} cy={23} r={2} />
    </g>
  );
}

function Question({ cx, scale = 1 }: { cx: number; scale?: number }) {
  return (
    <g transform={`translate(${cx} 16) scale(${scale}) translate(${-cx} -16)`}>
      <path
        d={`M${cx - 3.7} 11.9a3.8 3.8 0 1 1 5.5 3.4c-1.35.72-1.8 1.55-1.8 3.15v.55`}
        fill="none"
        stroke="currentColor"
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={cx} cy={23.1} r={2} />
    </g>
  );
}

function Glyph({ classification }: { classification: MoveClassification }) {
  switch (classification) {
    case 'brilliant':
      return (
        <>
          <Exclaim cx={12.2} />
          <Exclaim cx={19.8} />
        </>
      );
    case 'great':
      return <Exclaim cx={16} />;
    case 'tricky':
      return (
        <>
          <Exclaim cx={10.8} scale={0.9} />
          <Question cx={20} scale={0.9} />
        </>
      );
    case 'best':
      return <path d={STAR} />;
    case 'excellent':
      return (
        <g>
          <rect x={8.4} y={14.6} width={3.6} height={9.6} rx={1} />
          <path d="M13.4 14.7l3.55-6.1c1.25-.25 2.35.65 2.2 1.95l-.55 3.05h4.4c1.25 0 2.1 1.15 1.75 2.3l-1.75 6.2c-.25.85-1.02 1.4-1.9 1.4H13.4z" />
        </g>
      );
    case 'good':
      return (
        <path
          d="M10.2 16.6l3.9 3.9 7.7-8"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'book':
      return (
        <g>
          <path d="M8.2 10.4c2.9-.4 5.6.3 7.1 1.7v11.6c-1.6-1.2-4.2-1.75-7.1-1.4z" />
          <path d="M23.8 10.4c-2.9-.4-5.6.3-7.1 1.7v11.6c1.6-1.2 4.2-1.75 7.1-1.4z" />
        </g>
      );
    case 'inaccuracy':
      return (
        <>
          <Question cx={12.4} scale={0.9} />
          <Exclaim cx={21.2} scale={0.9} />
        </>
      );
    case 'mistake':
      return <Question cx={16.6} />;
    case 'miss':
      return (
        <path
          d="M11 11l10 10M21 11L11 21"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.6}
          strokeLinecap="round"
        />
      );
    case 'blunder':
      return (
        <>
          <Question cx={11.9} scale={0.88} />
          <Question cx={21.1} scale={0.88} />
        </>
      );
  }
}

/** Circular classification badge in Chess.com's classification palette. */
export const ClassificationBadge: React.FC<ClassificationBadgeProps> = ({
  classification,
  size = 22,
  className,
}) => {
  const meta = CLASSIFICATION_META[classification];
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={meta.label}
      style={{ flexShrink: 0, display: 'block' }}
    >
      <circle cx="16" cy="16.6" r="15.2" fill="rgba(0,0,0,0.22)" />
      <circle cx="16" cy="16" r="15" fill={meta.color} />
      <path d="M3.2 13.5A13 13 0 0 1 28.8 13.5 15 9 0 0 0 3.2 13.5z" fill="rgba(255,255,255,0.14)" />
      {/* soft glyph shadow */}
      <g fill="rgba(0,0,0,0.2)" color="rgba(0,0,0,0.2)" transform="translate(0 0.9)">
        <Glyph classification={classification} />
      </g>
      <g fill="#ffffff" color="#ffffff">
        <Glyph classification={classification} />
      </g>
    </svg>
  );
};

/** A move that gives a Skill point: Chess.com's gold star. */
export const SkillBadge: React.FC<{ size?: number; className?: string }> = ({ size = 22, className }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} className={className} role="img" aria-label="Skill point" style={{ flexShrink: 0, display: 'block' }}>
    <circle cx="16" cy="16.6" r="15.2" fill="rgba(0,0,0,0.22)" />
    <circle cx="16" cy="16" r="15" fill={SKILL_GOLD} />
    <path d="M3.2 13.5A13 13 0 0 1 28.8 13.5 15 9 0 0 0 3.2 13.5z" fill="rgba(255,255,255,0.14)" />
    <path fill="rgba(0,0,0,0.2)" transform="translate(0 0.9)" d={STAR} />
    <path fill="#ffffff" d={STAR} />
  </svg>
);

/** Puzzle verdict: a green tick or a red cross in a circle. */
export const VerdictIcon: React.FC<{ kind: 'correct' | 'incorrect'; size?: number; className?: string }> = ({
  kind,
  size = 22,
  className,
}) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true" style={{ display: 'block', flexShrink: 0 }}>
    <circle cx="16" cy="16" r="16" fill={kind === 'correct' ? '#81b64c' : '#ff7769'} />
    <path
      d={kind === 'correct' ? 'M9 16.6l4.8 4.8L23.2 11.4' : 'M10.8 10.8l10.4 10.4M21.2 10.8L10.8 21.2'}
      fill="none"
      stroke="#ffffff"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
