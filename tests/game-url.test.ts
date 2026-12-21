// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { checkGameFinishedStatus } from '@/chesscom/fair-play';
import { isReviewablePath, isReviewableUrl, parseChessComGameUrl } from '@/chesscom/game-url';

describe('Chess.com game addresses', () => {
  it('reads the game id from every form in use', () => {
    const live = { type: 'live', id: '188829881332' };
    expect(parseChessComGameUrl('https://www.chess.com/game/live/188829881332')).toEqual(live);
    expect(parseChessComGameUrl('https://www.chess.com/live/game/188829881332?move=0')).toEqual(live);
    expect(parseChessComGameUrl('https://www.chess.com/analysis/game/live/188829881332?tab=review')).toEqual(live);
    expect(parseChessComGameUrl('https://www.chess.com/game/188829881332')).toEqual(live);
    expect(parseChessComGameUrl('https://www.chess.com/daily/game/42')).toEqual({ type: 'daily', id: '42' });
    expect(parseChessComGameUrl('https://www.chess.com/play/online')).toBeNull();
    expect(parseChessComGameUrl('https://example.com/chess.com/game/live/1')).toBeNull();
  });

  it('knows which pages can hold a finished game', () => {
    for (const p of ['/live/game/1', '/game/live/1', '/daily/game/1', '/game/1', '/analysis', '/play/computer']) {
      expect(isReviewablePath(p)).toBe(true);
    }
    for (const p of ['/', '/home', '/live', '/puzzles', '/games']) expect(isReviewablePath(p)).toBe(false);
    expect(isReviewableUrl('https://notchess.com/game/live/1')).toBe(false);
  });

  it('still refuses a /live/game/ page without proof that the game is over', () => {
    const doc = new DOMParser().parseFromString('<!doctype html><body><div id="board-layout-sidebar"></div></body>', 'text/html');
    expect(checkGameFinishedStatus('https://www.chess.com/live/game/1', doc).isFinished).toBe(false);
  });
});
