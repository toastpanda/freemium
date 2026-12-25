import React, { useEffect, useState } from 'react';
import { Icon } from './Icons';

export interface BoardControlsProps {
  soundEnabled: boolean;
  onSettings: () => void;
  onFlip: () => void;
  /** Left out where the panel's header has the sound button. */
  onToggleSound?: () => void;
}

/** Small controls on the board's right edge, as on Chess.com. */
export const BoardControls: React.FC<BoardControlsProps> = ({ soundEnabled, onSettings, onFlip, onToggleSound }) => {
  // Chess.com's maximize control: the board and panel go full screen.
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFullscreen = (e: React.MouseEvent<HTMLElement>) => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    const root = e.currentTarget.getRootNode();
    const target = root instanceof ShadowRoot ? (root.host as HTMLElement) : document.documentElement;
    void target.requestFullscreen?.().catch(() => undefined);
  };
  const soundLabel = soundEnabled ? 'Mute sounds' : 'Unmute sounds';
  const fullLabel = isFullscreen ? 'Exit full screen' : 'Full screen';

  return (
    <>
      <div className="or-board-controls" aria-label="Board controls">
        <button type="button" className="or-board-ctl is-always" title="Settings" aria-label="Settings" onClick={onSettings}>
          <Icon name="gear" size={18} />
        </button>
        <button type="button" className="or-board-ctl" title="Flip board (F)" aria-label="Flip board" onClick={onFlip}>
          <Icon name="flip" size={18} />
        </button>
        {onToggleSound && (
          <button type="button" className="or-board-ctl" title={soundLabel} aria-label={soundLabel} onClick={onToggleSound}>
            <Icon name={soundEnabled ? 'volume' : 'mute'} size={18} />
          </button>
        )}
      </div>
      <div className="or-board-controls is-bottom" aria-label="Board size">
        <button type="button" className="or-board-ctl" title={fullLabel} aria-label={fullLabel} onClick={toggleFullscreen}>
          <Icon name={isFullscreen ? 'collapse' : 'expand'} size={18} />
        </button>
      </div>
    </>
  );
};
