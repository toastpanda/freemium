import React from 'react';
import { COACHES, chessComCoachUrl, resolveCoachAssetUrl } from '@/ui/assets/coach-avatar';
import { Icon } from './Icons';

export const CoachGrid: React.FC<{ value: string; onPick: (id: string) => void }> = ({ value, onPick }) => (
  <div className="or-coach-grid" role="radiogroup" aria-label="Coach">
    {COACHES.map((c) => (
      <button
        key={c.id}
        type="button"
        role="radio"
        aria-checked={value === c.id}
        className={`or-coach-tile${value === c.id ? ' is-selected' : ''}${c.id === 'knight' ? ' is-knight' : ''}`}
        onClick={() => onPick(c.id)}
      >
        <span className="or-coach-tile-img">
          <img
            src={c.id === 'knight' ? resolveCoachAssetUrl('neutral-224.webp') : chessComCoachUrl(c.id)}
            alt=""
            draggable={false}
            onError={(e) => e.currentTarget.closest('.or-coach-tile')?.classList.add('is-unavailable')}
          />
        </span>
        <span className="or-coach-tile-name">{c.name}</span>
      </button>
    ))}
  </div>
);

/** "Choose Your Coach", opened by clicking the coach. A pick applies straight away. */
export const CoachPicker: React.FC<{ value: string; onPick: (id: string) => void; onClose: () => void }> = ({
  value,
  onPick,
  onClose,
}) => (
  <div className="or-modal-backdrop" onClick={onClose}>
    <div className="or-modal" role="dialog" aria-modal="true" aria-label="Choose your coach" onClick={(e) => e.stopPropagation()}>
      <div className="or-modal-title">
        <span>Choose Your Coach</span>
        <button type="button" className="or-icon-btn" onClick={onClose} aria-label="Close">
          <Icon name="close" size={18} />
        </button>
      </div>
      <CoachGrid
        value={value}
        onPick={(id) => {
          onPick(id);
          onClose();
        }}
      />
    </div>
  </div>
);
