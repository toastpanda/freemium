// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { findGameIdInPage } from '@/chesscom/extractor';

const doc = (html: string) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');

describe('findGameIdInPage (/play/online has no id in the URL)', () => {
  it('reads the id from the game-over popup "Game Review" link', () => {
    const d = doc(`<div class="board-modal-container-container"><a href="/analysis/game/live/190274799158?tab=review">Game Review</a></div>`);
    expect(findGameIdInPage(d)).toEqual({ type: 'live', id: '190274799158' });
  });

  it('ignores game links in the site navigation', () => {
    const d = doc(`<nav id="sb"><a href="/game/live/111">Recent</a></nav><div id="board-layout-sidebar"><button>Rematch</button></div>`);
    expect(findGameIdInPage(d)).toBeNull();
  });
});
