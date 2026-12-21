// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.chess.com/live/game/188829881332" }
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Trimmed from a real finished game page (Dec 2026).
const FINISHED = `
  <div id="board-layout-sidebar"><div class="game-tab-scrollable">
    <div class="main-line-row move-list-row result-row"><span class="game-result">1-0</span></div>
    <div class="game-review-buttons-component">
      <button class="cc-button-component_08ae8e4 cc-button-primary_08ae8e4 cc-button-xx-large_08ae8e4 cc-button-full_08ae8e4">Game Review</button>
    </div>
  </div></div>`;
const RUNNING = `
  <div id="board-layout-sidebar"><div class="live-game-buttons-component">
    <button aria-label="Resign"></button><button aria-label="Draw"></button>
  </div></div>`;

describe('Free Review button on a /live/game/ page', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    // The script watches the page for as long as it lives; one pass is enough here.
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: { onMessage: { addListener: () => {} } },
    };
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  it('sits right under Game Review once the game is over, in its size and as a secondary button', async () => {
    document.body.innerHTML = FINISHED;
    await import('@/content/index');
    await vi.advanceTimersByTimeAsync(400);
    const btn = document.getElementById('openreview-sidebar-trigger');
    expect(btn?.textContent).toContain('Free Review');
    expect(btn?.previousElementSibling?.textContent).toBe('Game Review');
    expect(btn?.className).toContain('cc-button-secondary_08ae8e4');
    expect(btn?.className).toContain('cc-button-xx-large_08ae8e4');
  });

  it('never appears while a game is running', async () => {
    document.body.innerHTML = RUNNING;
    await import('@/content/index');
    await vi.advanceTimersByTimeAsync(400);
    expect(document.getElementById('openreview-sidebar-trigger')).toBeNull();
  });
});
