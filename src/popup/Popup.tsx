import React, { useEffect, useState } from 'react';
import { listFavoriteReviews, listRecentReviews } from '@/storage/review-cache';
import { loadSettings, saveSettings } from '@/storage/settings';
import type {
  CachedReviewSummary,
  OpenReviewSettings,
  RuntimeRequestMessage,
} from '@/shared/types';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import { isPuzzleUrl, isReviewableUrl } from '@/chesscom/game-url';
import { Icon } from '@/ui/components/Icons';

/** Store builds (`npm run build:store`) ship without the developer playground page. */
const SHOW_PLAYGROUND = import.meta.env.VITE_OPENREVIEW_STORE !== '1';

const VERSION =
  typeof chrome !== 'undefined' && chrome.runtime?.getManifest ? chrome.runtime.getManifest().version : '0.4.2';

export const Popup: React.FC = () => {
  const [recent, setRecent] = useState<CachedReviewSummary[]>([]);
  const [favorites, setFavorites] = useState<CachedReviewSummary[]>([]);
  const [settings, setSettings] = useState<OpenReviewSettings>(DEFAULT_SETTINGS);
  const [statusText, setStatusText] = useState<string>('Ready on Chess.com game pages.');
  const [activeTabUrl, setActiveTabUrl] = useState<string>('');

  useEffect(() => {
    void listRecentReviews(8).then(setRecent);
    void listFavoriteReviews().then(setFavorites);
    void loadSettings().then(setSettings);

    if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs[0]?.url ?? '';
        setActiveTabUrl(url);
        if (isReviewableUrl(url)) {
          setStatusText('Chess.com game page detected.');
        } else {
          setStatusText(SHOW_PLAYGROUND
              ? 'Open a finished Chess.com game, or try the Playground.'
              : 'Open a finished game on Chess.com to review it.');
        }
      });
    }
  }, []);

  const isOnChessCom = isReviewableUrl(activeTabUrl);

  const handleLaunch = () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) return;
      chrome.tabs.sendMessage(
        tabId,
        { type: 'OPEN_REVIEW_FROM_POPUP' } satisfies RuntimeRequestMessage,
        () => {
          if (chrome.runtime.lastError) {
            setStatusText('Reload the Chess.com tab once, then try again.');
          } else {
            window.close();
          }
        },
      );
    });
  };

  // On a puzzle page, open right there; anywhere else use a new tab, so a game is never left.
  const handlePuzzles = () => {
    const openTab = () => {
      void chrome.tabs.create({ url: 'https://www.chess.com/puzzles#openreview-puzzles' });
      window.close();
    };
    if (!isPuzzleUrl(activeTabUrl)) {
      openTab();
      return;
    }
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId) return;
      chrome.tabs.sendMessage(tabId, { type: 'OPEN_PUZZLES_FROM_POPUP' } satisfies RuntimeRequestMessage, () => {
        if (chrome.runtime.lastError) openTab();
        else window.close();
      });
    });
  };

  const handleOpenPlayground = () => {
    void chrome.runtime.sendMessage({ type: 'OPEN_PLAYGROUND' } satisfies RuntimeRequestMessage);
    window.close();
  };

  const toggleAutoOpen = () => {
    void saveSettings({ autoOpenReview: !settings.autoOpenReview }).then(setSettings);
  };

  const renderReview = (item: CachedReviewSummary) => {
    const inner = (
      <>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>
            {item.whiteUsername} vs {item.blackUsername}
          </span>
          <span style={{ color: '#a4d96c' }}>d{item.depth}</span>
        </div>
        <div style={{ color: '#a3a09d', fontSize: 11 }}>
          {item.whiteAccuracy.toFixed(1)}% vs {item.blackAccuracy.toFixed(1)}% · {item.result}
          {item.openingName ? ` · ${item.openingName}` : ''}
        </div>
      </>
    );
    return item.url ? (
      <button
        key={`${item.gameKey}-${item.depth}`}
        type="button"
        className="or-popup-card"
        onClick={() => {
          void chrome.tabs.create({ url: item.url });
          window.close();
        }}
        style={{
          textAlign: 'left',
          color: 'inherit',
          background: '#21201d',
          borderRadius: 6,
          padding: '6px 8px',
          border: '1px solid rgba(255,255,255,0.06)',
          fontSize: 11.5,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          cursor: 'pointer',
        }}
      >
        {inner}
      </button>
    ) : (
      <div
        key={`${item.gameKey}-${item.depth}`}
        style={{
          background: '#21201d',
          borderRadius: 6,
          padding: '6px 8px',
          border: '1px solid rgba(255,255,255,0.06)',
          fontSize: 11.5,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        {inner}
      </div>
    );
  };

  return (
    <div
      style={{
        width: '100%',
        boxSizing: 'border-box',
        background: '#302e2b',
        color: '#f1f1f1',
        padding: 14,
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="reviewMag" size={32} />
          <div>
            <div style={{ fontSize: 15, fontWeight: 900, lineHeight: 1.1 }}>OpenReview</div>
            <div style={{ fontSize: 10.5, color: '#a3a09d', fontWeight: 600 }}>
              Free Game Review and Puzzles
            </div>
          </div>
        </div>
        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            padding: '2px 7px',
            borderRadius: 99,
            background: 'rgba(129, 182, 76, 0.2)',
            color: '#a4d96c',
          }}
        >
          v{VERSION}
        </span>
      </div>

      <div
        style={{
          fontSize: 12,
          color: '#bababa',
          background: '#21201d',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 6,
          padding: '8px 10px',
        }}
      >
        {statusText}
      </div>

      <button
        type="button"
        className="or-popup-cta"
        disabled={!isOnChessCom}
        onClick={handleLaunch}
        style={{
          border: 'none',
          borderRadius: 10,
          minHeight: 48,
          padding: '4px 16px',
          fontWeight: 700,
          fontSize: 16,
          textShadow: '0 1px 1px rgba(0,0,0,0.2)',
          color: '#fff',
          cursor: isOnChessCom ? 'pointer' : 'not-allowed',
          opacity: isOnChessCom ? 1 : 0.45,
          // The same soft top-lit green as the review's own primary button (review.css).
          background:
            'linear-gradient(180deg,#93c558 0%,#80b54e 10%,#76ad4b 30%,#6fa84a 50%,#68a249 70%,#5e9847 90%,#548943 100%)',
          boxShadow:
            'inset 0 1px 0 0 #9fd05e, inset 0 -1px 0 0 #45753c, 0 1px 3px 0 rgba(0,0,0,0.25), 0 2px 8px 0 rgba(0,0,0,0.12)',
        }}
      >
        Open Review on This Page
      </button>

      <button
        type="button"
        onClick={handlePuzzles}
        style={{
          border: 'none',
          borderRadius: 10,
          minHeight: 44,
          fontWeight: 700,
          fontSize: 15,
          color: 'rgba(255,255,255,0.9)',
          cursor: 'pointer',
          background: 'linear-gradient(180deg,rgba(255,255,255,0.12) 0%,rgba(255,255,255,0.06) 100%)',
          boxShadow: 'inset 0 1px 0 0 rgba(255,255,255,0.17), 0 1px 3px 0 rgba(0,0,0,0.3)',
        }}
      >
        Free Puzzles
      </button>

      {SHOW_PLAYGROUND && (
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={handleOpenPlayground}
            style={{
              flex: 1,
              border: 'none',
              borderRadius: 10,
              background: 'rgba(255,255,255,0.1)',
              color: 'rgba(255,255,255,0.85)',
              padding: '7px 10px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Open Playground
          </button>
        </div>
      )}

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 12,
          color: '#bababa',
          cursor: 'pointer',
        }}
      >
        <span>Auto-open on finished games</span>
        <input type="checkbox" checked={settings.autoOpenReview} onChange={toggleAutoOpen} />
      </label>

      <div
        style={{
          fontSize: 11,
          color: '#a3a09d',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0 2px',
        }}
      >
        <span>
          Engine:{' '}
          {settings.remoteEngineEnabled
            ? settings.remoteEnginePreset
            : settings.engineVariant === 'lite'
              ? 'SF19 Lite'
              : 'SF19 Auto'}{' '}
          · d{settings.analysisDepth} · {settings.workerCount}T
        </span>
        <span>{settings.autoPlaySpeed === 'smart' ? 'Smart play' : settings.autoPlaySpeed}</span>
      </div>

      {favorites.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              color: '#a3a09d',
              textTransform: 'uppercase',
            }}
          >
            Favorites
          </div>
          {favorites.slice(0, 4).map(renderReview)}
        </div>
      )}

      {recent.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 800,
              color: '#a3a09d',
              textTransform: 'uppercase',
            }}
          >
            Recent Reviews
          </div>
          {recent.slice(0, 4).map(renderReview)}
        </div>
      )}
    </div>
  );
};
