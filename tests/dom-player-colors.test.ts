// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractCurrentChessComGame } from '@/chesscom/extractor';

const bar = (id: string, name: string, clock = '') =>
  `<div id="${id}"><div class="player-row-component"><span class="cc-user-username-component cc-user-username-white">${name}</span>${clock}</div></div>`;
const moves = `<wc-simple-move-list>${['e4', 'c5', 'Nf3', 'd6'].map((m) => `<span class="main-line-ply">${m}</span>`).join('')}</wc-simple-move-list>`;
const doc = (html: string) => new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');

describe('DOM fallback player colours', () => {
  it('ignores the username text-colour class (both bars carry "username-white") and uses board orientation', async () => {
    const d = doc(`${bar('board-layout-player-top', 'Grook')}${bar('board-layout-player-bottom', 'Guest')}<wc-chess-board class="board"></wc-chess-board>${moves}`);
    const g = await extractCurrentChessComGame('https://www.chess.com/play/computer', d);
    expect(g?.white.username).toBe('Guest');
    expect(g?.black.username).toBe('Grook');
  });

  it('reads colours from the clocks when present, even on a flipped board', async () => {
    const d = doc(
      `${bar('board-layout-player-top', 'Hikaru', '<div class="clock-component clock-top clock-white"></div>')}` +
        `${bar('board-layout-player-bottom', 'Opponent', '<div class="clock-component clock-bottom clock-black"></div>')}` +
        `<wc-chess-board class="board"></wc-chess-board>${moves}`,
    );
    const g = await extractCurrentChessComGame('https://www.chess.com/play/computer', d);
    expect(g?.white.username).toBe('Hikaru');
    expect(g?.black.username).toBe('Opponent');
  });
});
