import React, { useEffect, useState } from 'react';
import { listFavoriteReviews, listRecentReviews } from '@/storage/review-cache';
import { loadSettings, saveSettings } from '@/storage/settings';
import type {
  CachedReviewSummary,
  OpenReviewSettings,
  RuntimeRequestMessage,
} from '@/shared/types';
import { DEFAULT_SETTINGS, REVIEW_HASH } from '@/shared/constants';
import { isPuzzleUrl, isReviewableUrl } from '@/chesscom/game-url';
import { FeatureIcon } from '@/ui/components/FeatureIcon';
import { Icon } from '@/ui/components/Icons';

/** Store builds (`npm run build:store`) ship without the developer playground page. */
const SHOW_PLAYGROUND = import.meta.env.VITE_OPENREVIEW_STORE !== '1';

const VERSION =
  typeof chrome !== 'undefined' && chrome.runtime?.getManifest ? chrome.runtime.getManifest().version : '0.5.0';

const ROW_BUTTON: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minHeight: 44,
  padding: '0 12px',
  border: '1px solid transparent',
  borderRadius: 8,
  background: 'rgba(255,255,255,0.08)',
  color: 'rgba(255,255,255,0.92)',
  fontFamily: 'inherit',
  fontWeight: 700,
  fontSize: 15,
  textAlign: 'left',
  cursor: 'pointer',
};

const GREEN_BUTTON: React.CSSProperties = {
  border: 'none',
  borderRadius: 10,
  minHeight: 48,
  padding: '4px 16px',
  fontFamily: 'inherit',
  fontWeight: 700,
  fontSize: 16,
  textShadow: '0 1px 1px rgba(0,0,0,0.2)',
  color: '#fff',
  cursor: 'pointer',
  // The same soft top-lit green as the review's own primary button (review.css).
  background:
    'linear-gradient(180deg,#93c558 0%,#80b54e 10%,#76ad4b 30%,#6fa84a 50%,#68a249 70%,#5e9847 90%,#548943 100%)',
  boxShadow:
    'inset 0 1px 0 0 #9fd05e, inset 0 -1px 0 0 #45753c, 0 1px 3px 0 rgba(0,0,0,0.25), 0 2px 8px 0 rgba(0,0,0,0.12)',
};

export const Popup: React.FC = () => {
  const [recent, setRecent] = useState<CachedReviewSummary[]>([]);
  const [favorites, setFavorites] = useState<CachedReviewSummary[]>([]);
  const [settings, setSettings] = useState<OpenReviewSettings>(DEFAULT_SETTINGS);
  const [statusText, setStatusText] = useState<string>('');
  const [activeTabUrl, setActiveTabUrl] = useState<string>('');

  useEffect(() => {
    void listRecentReviews(8).then(setRecent);
    void listFavoriteReviews().then(setFavorites);
    void loadSettings().then(setSettings);

    if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs[0]?.url ?? '';
        setActiveTabUrl(url);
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
      void chrome.tabs.create({ url: 'https://www.chess.com/puzzles#freemium-puzzles' });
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

  // On a Chess.com page without a game, open right there; anywhere else use a new tab.
  const handleStats = (page: 'insights' | 'openings') => {
    const openTab = () => {
      void chrome.tabs.create({ url: `https://www.chess.com/analysis#freemium-${page}` });
      window.close();
    };
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      if (!tabId || !/^https:\/\/www\.chess\.com\//.test(tabs[0]?.url ?? '')) return openTab();
      chrome.tabs.sendMessage(
        tabId,
        { type: 'OPEN_STATS_FROM_POPUP', page } satisfies RuntimeRequestMessage,
        (res?: { ok: boolean; playing: boolean }) => {
          if (chrome.runtime.lastError) openTab();
          else if (res?.playing) setStatusText('Finish your game first. Freemium stays off during games.');
          else if (!res?.ok) openTab();
          else window.close();
        },
      );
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
          void chrome.tabs.create({ url: `${item.url?.split('#')[0]}${REVIEW_HASH}` });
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
            <div style={{ fontSize: 15, fontWeight: 900, lineHeight: 1.1 }}>Freemium</div>
            <div style={{ fontSize: 10.5, color: '#a3a09d', fontWeight: 600 }}>
              Free review, puzzles and insights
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

      {isOnChessCom ? (
        <button type="button" className="or-popup-cta" onClick={handleLaunch} style={GREEN_BUTTON}>
          Review this game
        </button>
      ) : (
        <div style={{ fontSize: 13, lineHeight: '18px', color: '#c3c1be' }}>
          To review a game, open it on Chess.com once it’s finished.
        </div>
      )}
      {statusText && (
        <div role="status" style={{ fontSize: 12, lineHeight: '17px', color: '#f7c631' }}>
          {statusText}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <button type="button" className="or-popup-card" onClick={handlePuzzles} style={ROW_BUTTON}>
          <FeatureIcon name="puzzle-piece" size={24} />
          Puzzles
        </button>
        <button type="button" className="or-popup-card" onClick={() => handleStats('insights')} style={ROW_BUTTON}>
          <FeatureIcon name="rating-stats" size={24} />
          Insights
        </button>
        <button type="button" className="or-popup-card" onClick={() => handleStats('openings')} style={ROW_BUTTON}>
          <FeatureIcon name="book-open-knight" size={24} />
          Openings
        </button>
        {SHOW_PLAYGROUND && (
          <button type="button" className="or-popup-card" onClick={handleOpenPlayground} style={ROW_BUTTON}>
            <Icon name="reviewMag" size={24} />
            Review a pasted game
          </button>
        )}
      </div>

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
        <span>Open the review when a game ends</span>
        <input type="checkbox" checked={settings.autoOpenReview} onChange={toggleAutoOpen} />
      </label>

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
        <span>Block ads and upgrade popups</span>
        <input
          type="checkbox"
          checked={settings.hideUpsells}
          onChange={() => void saveSettings({ hideUpsells: !settings.hideUpsells }).then(setSettings)}
        />
      </label>

      {favorites.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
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
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            Recent reviews
          </div>
          {recent.slice(0, 4).map(renderReview)}
        </div>
      )}
    </div>
  );
};
