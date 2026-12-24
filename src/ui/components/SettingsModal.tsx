import React, { useState } from 'react';
import { STOCKFISH_HAS_FULL } from '@/engine/stockfish-asset';
import {
  BOARD_THEMES,
  REMOTE_ENGINE_PRESETS,
} from '@/shared/constants';
import { clearReviewCache } from '@/storage/review-cache';
import type {
  AutoPlaySpeed,
  BoardThemeId,
  EngineVariantPreference,
  OpenReviewSettings,
  PieceSetPreference,
  RemoteEngineConfig,
  RemoteEnginePreset,
  RemoteEngineTestResult,
} from '@/shared/types';
import { playChessSound, setSoundVolume } from '@/ui/audio/sound';
import { COACHES, chessComCoachUrl, resolveCoachAssetUrl } from '@/ui/assets/coach-avatar';
import { Icon } from './Icons';

export interface SettingsModalProps {
  settings: OpenReviewSettings;
  testRemoteEngine?: (config: RemoteEngineConfig) => Promise<RemoteEngineTestResult>;
  /** Rejects with a readable message if it couldn't save. */
  onSave: (patch: Partial<OpenReviewSettings>) => Promise<void>;
  onClose: () => void;
  /** Re-run the engine on this game, ignoring the cached review. */
  onReanalyze?: (next: OpenReviewSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  testRemoteEngine,
  onSave,
  onClose,
  onReanalyze,
}) => {
  const [draft, setDraft] = useState<OpenReviewSettings>(settings);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [engineTestState, setEngineTestState] = useState<{
    status: 'idle' | 'testing' | 'ok' | 'err';
    msg?: string;
  }>({ status: 'idle' });
  const [cacheMsg, setCacheMsg] = useState<string | null>(null);

  const save = async (): Promise<boolean> => {
    try {
      await onSave(draft);
      return true;
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Couldn’t save the settings.');
      return false;
    }
  };

  const handleTestRemoteEngine = async () => {
    if (!testRemoteEngine) return;
    setEngineTestState({ status: 'testing' });
    const res = await testRemoteEngine({
      enabled: true,
      preset: draft.remoteEnginePreset,
      url: draft.remoteEngineUrl,
      apiKey: draft.remoteEngineApiKey,
    });
    if (res.ok) {
      setEngineTestState({
        status: 'ok',
        msg: `Connected! ${res.label ?? ''} → ${res.evalText ?? 'ok'}`,
      });
    } else {
      setEngineTestState({ status: 'err', msg: res.error ?? 'Could not reach engine.' });
    }
  };

  const handleCancel = () => {
    setSoundVolume(settings.soundVolume);
    onClose();
  };

  const handleClearCache = async () => {
    await clearReviewCache();
    setCacheMsg('Review cache cleared.');
    setTimeout(() => setCacheMsg(null), 2000);
  };

  const selectedRemotePreset = REMOTE_ENGINE_PRESETS.find(
    (p) => p.id === draft.remoteEnginePreset,
  );

  return (
    <div className="or-modal-backdrop" onClick={handleCancel}>
      <div
        className="or-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="or-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="or-modal-title">
          <span id="or-settings-title">Review settings</span>
          <button
            type="button"
            className="or-icon-btn"
            onClick={handleCancel}
            aria-label="Close settings"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* Engine settings */}
        <div className="or-section-label">Engine & Analysis</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="or-field">
            <label htmlFor="or-depth">Analysis Depth</label>
            <select
              id="or-depth"
              value={draft.analysisDepth}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  analysisDepth: Number(e.target.value) as 14 | 16 | 18 | 20 | 22,
                }))
              }
            >
              <option value={14}>14 · Fast</option>
              <option value={16}>16 · Balanced</option>
              <option value={18}>18 · Strong</option>
              <option value={20}>20 · Deep</option>
              <option value={22}>22 · Deepest</option>
            </select>
          </div>
          <div className="or-field">
            <label htmlFor="or-workers">Parallel Workers</label>
            <select
              id="or-workers"
              value={draft.workerCount}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  workerCount: Number(e.target.value) as 1 | 2 | 3 | 4 | 6 | 8,
                }))
              }
            >
              <option value={1}>1 Worker</option>
              <option value={2}>2 Workers</option>
              <option value={3}>3 Workers</option>
              <option value={4}>4 Workers</option>
              <option value={6}>6 Workers</option>
              <option value={8}>8 Workers</option>
            </select>
          </div>
        </div>

        <div className="or-field">
          <label htmlFor="or-engine-variant">Stockfish Engine</label>
          <select
            id="or-engine-variant"
            value={draft.engineVariant}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                engineVariant: e.target.value as EngineVariantPreference,
              }))
            }
          >
            <option value="auto">
              Auto ({STOCKFISH_HAS_FULL ? 'Full' : 'Lite'})
            </option>
            <option value="full" disabled={!STOCKFISH_HAS_FULL}>
              Stockfish 19 Full (strongest){STOCKFISH_HAS_FULL ? '' : ' — not in this build'}
            </option>
            <option value="lite">Stockfish 19 Lite (fast, low memory)</option>
          </select>
          {!STOCKFISH_HAS_FULL && (
            <div className="or-field-help">
              This build includes Stockfish Lite. For stronger analysis, install the Full download of Freemium or turn on a remote engine below.
            </div>
          )}
        </div>

        <label className="or-toggle-row">
          <span>Use Lichess Cloud Eval for openings</span>
          <input
            type="checkbox"
            checked={draft.useLichessCloud}
            onChange={(e) => setDraft((d) => ({ ...d, useLichessCloud: e.target.checked }))}
          />
        </label>

        {/* Optional Remote Stockfish API */}
        <label className="or-toggle-row">
          <span>Use Remote Stockfish API (falls back to local)</span>
          <input
            type="checkbox"
            checked={draft.remoteEngineEnabled}
            onChange={(e) => setDraft((d) => ({ ...d, remoteEngineEnabled: e.target.checked }))}
          />
        </label>

        {draft.remoteEngineEnabled && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div className="or-field">
              <label htmlFor="or-remote-preset">Remote Engine Preset</label>
              <select
                id="or-remote-preset"
                value={draft.remoteEnginePreset}
                onChange={(e) => {
                  const preset = e.target.value as RemoteEnginePreset;
                  const meta = REMOTE_ENGINE_PRESETS.find((p) => p.id === preset);
                  setDraft((d) => ({
                    ...d,
                    remoteEnginePreset: preset,
                    remoteEngineUrl: meta?.needsUrl ? d.remoteEngineUrl : '',
                  }));
                  setEngineTestState({ status: 'idle' });
                }}
              >
                {REMOTE_ENGINE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              {selectedRemotePreset && (
                <div className="or-field-help">{selectedRemotePreset.note}</div>
              )}
            </div>

            {selectedRemotePreset?.needsUrl && (
              <div className="or-field">
                <label htmlFor="or-remote-url">Endpoint URL</label>
                <input
                  id="or-remote-url"
                  type="text"
                  placeholder={selectedRemotePreset.defaultUrl}
                  value={draft.remoteEngineUrl}
                  onChange={(e) => setDraft((d) => ({ ...d, remoteEngineUrl: e.target.value }))}
                />
              </div>
            )}

            <div className="or-field">
              <label htmlFor="or-remote-key">API Key (optional · stored locally only)</label>
              <input
                id="or-remote-key"
                type="password"
                placeholder="Bearer token (if required)"
                value={draft.remoteEngineApiKey}
                onChange={(e) => setDraft((d) => ({ ...d, remoteEngineApiKey: e.target.value }))}
              />
            </div>

            {testRemoteEngine && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="or-btn-secondary is-compact"
                  disabled={
                    engineTestState.status === 'testing' ||
                    (selectedRemotePreset?.needsUrl && !draft.remoteEngineUrl.trim())
                  }
                  onClick={() => void handleTestRemoteEngine()}
                >
                  {engineTestState.status === 'testing' ? 'Testing...' : 'Test Engine'}
                </button>
                {engineTestState.msg && (
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: engineTestState.status === 'ok' ? '#a4d96c' : '#fca5a5',
                    }}
                  >
                    {engineTestState.msg}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="or-divider" />

        {/* Coach picker (Chess.com's "Choose Your Coach") */}
        <div className="or-section-label">Coach</div>
        <div className="or-coach-grid" role="radiogroup" aria-label="Coach">
          {COACHES.map((c) => {
            const selected = draft.coach === c.id;
            const src = c.id === 'knight' ? resolveCoachAssetUrl('neutral-224.webp') : chessComCoachUrl(c.id);
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`or-coach-tile${selected ? ' is-selected' : ''}${c.id === 'knight' ? ' is-knight' : ''}`}
                onClick={() => {
                  // Applies straight away, like Chess.com's coach picker (no Save needed).
                  setDraft((d) => ({ ...d, coach: c.id }));
                  onSave({ coach: c.id });
                }}
              >
                <span className="or-coach-tile-img">
                  <img
                    src={src}
                    alt=""
                    draggable={false}
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget.closest('.or-coach-tile') as HTMLElement | null)?.classList.add('is-unavailable');
                    }}
                  />
                </span>
                <span className="or-coach-tile-name">{c.name}</span>
                {c.id === 'knight' && <span className="or-coach-tile-tag">Animated</span>}
              </button>
            );
          })}
        </div>
        <p className="or-field-help">
          Only the Knight is animated: its face changes with each move. The other coaches are
          Chess.com&rsquo;s own and load from Chess.com, so they need an
          internet connection.
        </p>

        {/* Appearance & Behavior */}
        <div className="or-section-label">Board & Experience</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="or-field">
            <label htmlFor="or-theme">Board Theme</label>
            <select
              id="or-theme"
              value={draft.boardTheme}
              onChange={(e) =>
                setDraft((d) => ({ ...d, boardTheme: e.target.value as BoardThemeId }))
              }
            >
              <option value="auto">Auto-detect Chess.com</option>
              {Object.values(BOARD_THEMES).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="or-field">
            <label htmlFor="or-autoplay-speed">Auto-Play Pacing</label>
            <select
              id="or-autoplay-speed"
              value={draft.autoPlaySpeed}
              onChange={(e) =>
                setDraft((d) => ({ ...d, autoPlaySpeed: e.target.value as AutoPlaySpeed }))
              }
            >
              <option value="smart">Smart</option>
              <option value="fast">Fast</option>
              <option value="steady">Steady</option>
            </select>
          </div>
        </div>
        {draft.autoPlaySpeed === 'smart' && (
          <div className="or-field-help">
            Smart auto-play moves quickly through routine moves and pauses on the marked ones.
          </div>
        )}

        <div className="or-field">
          <label htmlFor="or-pieces">Pieces</label>
          <select
            id="or-pieces"
            value={draft.pieceSet}
            onChange={(e) =>
              setDraft((d) => ({ ...d, pieceSet: e.target.value as PieceSetPreference }))
            }
          >
            <option value="auto">Chess.com pieces (your own set)</option>
            <option value="bundled">Freemium pieces (built in)</option>
          </select>
        </div>

        <div className="or-volume-row">
          <button
            type="button"
            className="or-icon-btn"
            aria-pressed={!draft.soundEnabled}
            aria-label={draft.soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
            title={draft.soundEnabled ? 'Mute' : 'Unmute'}
            onClick={() => setDraft((d) => ({ ...d, soundEnabled: !d.soundEnabled }))}
          >
            <Icon name={draft.soundEnabled && draft.soundVolume > 0 ? 'volume' : 'mute'} size={20} />
          </button>
          <label htmlFor="or-volume" className="or-volume-label">
            Sound volume
          </label>
          <input
            id="or-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            disabled={!draft.soundEnabled}
            value={Math.round(draft.soundVolume * 100)}
            onChange={(e) => {
              const v = Number(e.target.value) / 100;
              setDraft((d) => ({ ...d, soundVolume: v }));
              setSoundVolume(v);
            }}
            onPointerUp={() => playChessSound('move', draft.soundEnabled)}
            onKeyUp={() => playChessSound('move', draft.soundEnabled)}
            style={{ ['--or-range-pct' as string]: `${Math.round(draft.soundVolume * 100)}%` }}
          />
          <span className="or-volume-value">{Math.round(draft.soundVolume * 100)}%</span>
        </div>
        <label className="or-toggle-row">
          <span>Show Evaluation Bar</span>
          <input
            type="checkbox"
            checked={draft.showEvalBar}
            onChange={(e) => setDraft((d) => ({ ...d, showEvalBar: e.target.checked }))}
          />
        </label>
        <label className="or-toggle-row">
          <span>Show clock times in the move list</span>
          <input
            type="checkbox"
            checked={draft.showMoveTimes}
            onChange={(e) => setDraft((d) => ({ ...d, showMoveTimes: e.target.checked }))}
          />
        </label>
        <label className="or-toggle-row">
          <span>Open the review when a game ends</span>
          <input
            type="checkbox"
            checked={draft.autoOpenReview}
            onChange={(e) => setDraft((d) => ({ ...d, autoOpenReview: e.target.checked }))}
          />
        </label>
        <label className="or-toggle-row">
          <span>Block Chess.com’s ads and upgrade popups</span>
          <input
            type="checkbox"
            checked={draft.hideUpsells}
            onChange={(e) => setDraft((d) => ({ ...d, hideUpsells: e.target.checked }))}
          />
        </label>

        <div className="or-divider" />

        <div className="or-section-label">Keyboard & Mouse Shortcuts</div>
        <div className="or-shortcuts-grid">
          <div className="or-shortcut-item">
            <kbd className="or-kbd">← / →</kbd>
            <span>Step moves / variation</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">Space</kbd>
            <span>Smart play / pause</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">K / ⇧K</kbd>
            <span>Next / previous highlighted move</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">M</kbd>
            <span>Best move & lines</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">B</kbd>
            <span>Show / hide the best-move arrow</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">R</kbd>
            <span>Retry mistake</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">F</kbd>
            <span>Flip board</span>
          </div>
          <div className="or-shortcut-item">
            <kbd className="or-kbd">Scroll</kbd>
            <span>Step moves on board</span>
          </div>
        </div>

        <div className="or-divider" />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {onReanalyze && (
            <button
              type="button"
              className="or-btn-secondary is-compact"
              onClick={() => {
                void save();
                onClose();
                onReanalyze(draft);
              }}
            >
              <Icon name="retry" size={16} />
              Re-analyze game
            </button>
          )}
          <button
            type="button"
            className="or-btn-secondary is-compact"
            onClick={() => void handleClearCache()}
          >
            {cacheMsg ?? 'Clear review cache'}
          </button>
        </div>

        <div className="or-divider" />

        {saveError && <div className="or-bubble-error" role="alert">{saveError}</div>}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="or-btn-secondary is-compact" onClick={handleCancel}>
              Cancel
            </button>
            <button
              type="button"
              className="or-btn-primary is-compact"
              onClick={() => void save().then((ok) => ok && onClose())}
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
