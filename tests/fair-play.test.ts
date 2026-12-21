// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { checkGameFinishedStatus, isGameInProgress } from '@/chesscom/fair-play';

function makeDoc(html: string): Document {
  return new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
}

describe('fair-play guard', () => {
  it('blocks active live games even when global left nav (#sb) has New Game and Game Review links', () => {
    const doc = makeDoc(`
      <nav id="sb">
        <a href="/play">New Game</a>
        <a href="/analysis">Game Review</a>
      </nav>
      <div id="board-layout-sidebar">
        <div class="live-game-buttons-component">
          <button type="button">Resign</button>
          <button type="button">Draw</button>
        </div>
      </div>
    `);
    const result = checkGameFinishedStatus('https://www.chess.com/game/live/12345', doc);
    expect(result.isFinished).toBe(false);
  });

  it('allows finished live games with game-over modal', () => {
    const doc = makeDoc(`
      <div class="game-over-modal-content">
        <div class="game-over-header-component">White Won</div>
      </div>
    `);
    const result = checkGameFinishedStatus('https://www.chess.com/game/live/12345', doc);
    expect(result.isFinished).toBe(true);
  });

  it('allows finished live games with result row in move list', () => {
    const doc = makeDoc(`
      <div id="board-layout-sidebar">
        <div class="result-row">1-0</div>
      </div>
    `);
    const result = checkGameFinishedStatus('https://www.chess.com/game/live/12345', doc);
    expect(result.isFinished).toBe(true);
  });

  it('always allows analysis URLs', () => {
    const doc = makeDoc('');
    const result = checkGameFinishedStatus('https://www.chess.com/analysis/game/live/12345', doc);
    expect(result.isFinished).toBe(true);
  });

  it('blocks a game whose Resign button is icon-only (aria-label), as Chess.com renders it now', () => {
    const doc = makeDoc(`
      <div id="board-layout-sidebar">
        <button aria-label="Openings"></button>
        <button aria-label="Resign"><span class="icon"></span></button>
        <button aria-label="Undo"></button>
      </div>
    `);
    expect(checkGameFinishedStatus('https://www.chess.com/play/computer', doc).isFinished).toBe(false);
    expect(isGameInProgress(doc)).toBe(true);
  });

  it('does not treat the permanent "New Game" tab as a finished game (bot picker, no game yet)', () => {
    const doc = makeDoc(`
      <div id="board-layout-sidebar">
        <button>New Game</button><button>Games</button>
        <button>Play</button>
      </div>
    `);
    expect(checkGameFinishedStatus('https://www.chess.com/play/computer', doc).isFinished).toBe(false);
    expect(checkGameFinishedStatus('https://www.chess.com/play/online', doc).isFinished).toBe(false);
  });

  it('blocks a running /play/online game even with New Game tab and post-game-looking nav links', () => {
    const doc = makeDoc(`
      <nav id="sb"><a href="/review">Game Review</a></nav>
      <div id="board-layout-sidebar">
        <button>New Game</button>
        <button title="Offer Draw"></button><button data-cy="resign"></button>
      </div>
    `);
    expect(checkGameFinishedStatus('https://www.chess.com/play/online', doc).isFinished).toBe(false);
  });

  it('allows a finished /play/online game with the logged-in game-over popup', () => {
    const doc = makeDoc(`
      <div class="board-modal-container-container"><div class="game-over-modal-shell-content">
        <div class="game-over-modal-title-component"><span>Black Won</span></div>
        <div class="game-over-modal-shell-buttons">
          <a class="cc-button-primary game-over-primary-cta-game-over-primary-cta" href="/analysis/game/live/123?tab=review">Game Review</a>
          <div class="game-over-secondary-actions-row-component"><button>New 10 min</button><button>Rematch</button></div>
        </div>
      </div></div>
      <div id="board-layout-sidebar"><button>New Game</button></div>
    `);
    expect(checkGameFinishedStatus('https://www.chess.com/play/online', doc).isFinished).toBe(true);
  });

  it('allows a finished game from post-game sidebar controls once the popup is closed', () => {
    const doc = makeDoc(`
      <div id="board-layout-sidebar"><button>New 10 min</button><button>Rematch</button></div>
    `);
    expect(checkGameFinishedStatus('https://www.chess.com/play/online', doc).isFinished).toBe(true);
  });

  it('refuses aborted games', () => {
    const doc = makeDoc(`
      <div class="game-over-modal-shell-content">
        <div class="game-over-modal-title-component"><span>Game Aborted</span></div>
      </div>
    `);
    expect(checkGameFinishedStatus('https://www.chess.com/play/computer', doc).isFinished).toBe(false);
  });
});
