import React, { useState } from 'react';
import { STOCKFISH_HAS_FULL } from '@/engine/stockfish-asset';
import {
  BOARD_THEMES,
  REMOTE_ENGINE_PRESETS,
} from '@/shared/constants';
import { clearReviewCache } from '@/storage/review-cache';
import type {
  EngineVariantPreference,
  OpenReviewSettings,
  RemoteEngineConfig,
  RemoteEnginePreset,
  RemoteEngineTestResult,
} from '@/shared/types';
import { playChessSound, setSoundVolume } from '@/ui/audio/sound';
import { CoachGrid } from './CoachPicker';
import { Icon, type IconName } from './Icons';

export interface SettingsModalProps {
  settings: OpenReviewSettings;
  testRemoteEngine?: (config: RemoteEngineConfig) => Promise<RemoteEngineTestResult>;
  /** Rejects with a readable message if it couldn't save. */
  onSave: (patch: Partial<OpenReviewSettings>) => Promise<void>;
  onClose: () => void;
  /** Re-run the engine on this game, ignoring the cached review. */
  onReanalyze?: (next: OpenReviewSettings) => void;
}

type Tab = 'engine' | 'interface' | 'board' | 'keys';
const TABS: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'engine', label: 'Engine', icon: 'analysis' },
  { id: 'interface', label: 'Interface', icon: 'gear' },
  { id: 'board', label: 'Board', icon: 'games' },
  { id: 'keys', label: 'Shortcuts', icon: 'bolt' },
];
let lastTab: Tab = 'interface';

type BooleanSetting = {
  [K in keyof OpenReviewSettings]: OpenReviewSettings[K] extends boolean ? K : never;
}[keyof OpenReviewSettings];

const SHORTCUTS = [
  ['← →', 'Previous and next move'],
  ['↑ ↓', 'First and last move'],
  ['K', 'Next key move (Shift for the previous one)'],
  ['E', 'Explain'],
  ['M', 'Best'],
  ['R', 'Retry'],
  ['B', 'Show or hide the arrows'],
  ['Space', 'Play or pause'],
  ['F', 'Flip the board'],
] as const;

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  testRemoteEngine,
  onSave,
  onClose,
  onReanalyze,
}) => {
  const [tab, setTab] = useState<Tab>(lastTab);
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

  /** One row of the window: the label on the left, its control on the right. */
  const toggle = (label: string, key: BooleanSetting) => (
    <label className="or-set-row">
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        className="or-switch"
        checked={draft[key]}
        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.checked }))}
      />
    </label>
  );
  const select = <K extends keyof OpenReviewSettings>(
    label: string,
    key: K,
    options: ReadonlyArray<readonly [OpenReviewSettings[K], string]>,
  ) => (
    <div className="or-set-row">
      <label htmlFor={`or-set-${key}`}>{label}</label>
      <select
        id={`or-set-${key}`}
        value={String(draft[key])}
        onChange={(e) => {
          const picked = options.find(([v]) => String(v) === e.target.value);
          if (picked) setDraft((d) => ({ ...d, [key]: picked[0] }));
        }}
      >
        {options.map(([v, text]) => (
          <option key={String(v)} value={String(v)}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="or-modal-backdrop" onClick={handleCancel}>
      <div
        className="or-modal or-settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="or-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="or-modal-title">
          <span id="or-settings-title">Settings</span>
          <button type="button" className="or-icon-btn" onClick={handleCancel} aria-label="Close settings">
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="or-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? 'is-on' : ''}
              onClick={() => {
                lastTab = t.id;
                setTab(t.id);
              }}
            >
              <Icon name={t.icon} size={18} />
              {t.label}
            </button>
          ))}
        </div>

        <div className="or-settings-body">
        {tab === 'engine' && (
          <>
            {select('Depth', 'analysisDepth', [
              [14, '14, fast'],
              [16, '16, balanced'],
              [18, '18, strong'],
              [20, '20, deep'],
              [22, '22, deepest'],
            ])}
            {select('Engines at once', 'workerCount', [1, 2, 3, 4, 6, 8].map((n) => [n as OpenReviewSettings['workerCount'], String(n)] as const))}
            <div className="or-set-row">
              <label htmlFor="or-engine-variant">Stockfish engine</label>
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
            </div>
              {!STOCKFISH_HAS_FULL && (
                <div className="or-field-help">
                  This build includes Stockfish Lite. For stronger analysis, install the Full download of Freemium or turn on a remote engine below.
                </div>
              )}

            {toggle('Use Lichess Cloud Eval for openings', 'useLichessCloud')}

            {/* Optional Remote Stockfish API */}
            {toggle('Use Remote Stockfish API (falls back to local)', 'remoteEngineEnabled')}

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
            <div className="or-settings-actions">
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
                  Analyze this game again
                </button>
              )}
              <button type="button" className="or-btn-secondary is-compact" onClick={() => void handleClearCache()}>
                {cacheMsg ?? 'Clear saved reviews'}
              </button>
            </div>
          </>
        )}

        {tab === 'interface' && (
          <>
            {select('Show Arrows', 'reviewArrows', [
              ['coach', 'Coach’s Arrows'],
              ['best', 'Best Move'],
              ['both', 'Coach’s Arrows + Best Move'],
              ['off', 'Off'],
            ])}
            {select('Highlight Key Moves For', 'highlightFor', [
              ['both', 'Both Players'],
              ['me', 'Me'],
              ['opponent', 'My Opponent'],
            ])}
            {toggle('Show Move Classification On Board', 'showBoardBadge')}
            {toggle('Autoplay Explain', 'autoplayLines')}
            {select('Delay Between Moves', 'lineDelay', [
              [500, '0.5 seconds'],
              [1000, '1 second'],
              [1500, '1.5 seconds'],
              [2000, '2 seconds'],
              [3000, '3 seconds'],
            ])}
            {toggle('Show Coach Avatar', 'showCoachAvatar')}
            {toggle('Skills', 'skills')}
            {toggle('Show Time Spent On Move', 'showMoveTimes')}
            {toggle('Show Evaluation Bar', 'showEvalBar')}
            {select('Auto-Play Speed', 'autoPlaySpeed', [
              ['smart', 'Slower on key moves'],
              ['fast', 'Fast'],
              ['steady', 'Steady'],
            ])}
            {toggle('Open The Review When A Game Ends', 'autoOpenReview')}
            {toggle('Block Ads And Upgrade Popups', 'hideUpsells')}
          </>
        )}

        {tab === 'board' && (
          <>
            {select('Pieces', 'pieceSet', [
              ['auto', 'Same as Chess.com'],
              ['bundled', 'Freemium'],
            ])}
            {select('Board', 'boardTheme', [
              ['auto', 'Same as Chess.com'],
              ...Object.values(BOARD_THEMES).map((t) => [t.id, t.name] as const),
            ])}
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
            <div className="or-section-label">Coach</div>
            <CoachGrid value={draft.coach} onPick={(coach) => setDraft((d) => ({ ...d, coach }))} />
          </>
        )}

        {tab === 'keys' &&
          SHORTCUTS.map(([keys, what]) => (
            <div key={keys} className="or-set-row">
              <span>{what}</span>
              <kbd className="or-kbd">{keys}</kbd>
            </div>
          ))}
        </div>

        {saveError && <div className="or-bubble-error" role="alert">{saveError}</div>}
        <div className="or-settings-foot">
          <button type="button" className="or-btn-secondary is-compact" onClick={handleCancel}>
            Cancel
          </button>
          <button type="button" className="or-btn-primary is-compact" onClick={() => void save().then((ok) => ok && onClose())}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
