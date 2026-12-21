// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractCurrentChessComGame } from '@/chesscom/extractor';

const bar = (id: string, name: string, flag = '') =>
  `<div id="${id}"><span class="cc-user-username-component">${name}</span>${flag}</div>`;
const FLAG =
  '<div class="cc-country-flag-component country-us" aria-label="United States" style="width:20px;height:14px;background-image:url(https://www.chess.com/flags.png);background-position:-40px 0px;background-size:400px"></div>';

describe('player flags', () => {
  it("reads the page's own flag for the right player and leaves the other without one", async () => {
    document.body.innerHTML =
      bar('board-layout-player-top', 'Rival') +
      bar('board-layout-player-bottom', 'Me', FLAG) +
      `<wc-simple-move-list><span class="main-line-ply">e4</span><span class="main-line-ply">e5</span></wc-simple-move-list>`;
    const g = await extractCurrentChessComGame('https://www.chess.com/play/computer', document);
    expect(g?.white.username).toBe('Me');
    expect(g?.white.flag).toMatchObject({ country: 'United States', width: '20px', height: '14px' });
    expect(g?.white.flag?.image).toContain('flags.png');
    expect(g?.black.flag).toBeUndefined();
  });
});
