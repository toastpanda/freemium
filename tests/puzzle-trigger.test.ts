// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://www.chess.com/puzzles" }
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cc = (kind: string, size = 'xx-large') =>
  `cc-button-component_08ae8e4 cc-button-${kind}_08ae8e4 cc-button-${size}_08ae8e4`;
// All trimmed from the real pages (Dec 2026).
const HUB = `<div id="board-layout-sidebar"><div class="main-menu-bottom-nav"><div class="bottom-nav-buttons">
  <button class="${cc('secondary')}" aria-label="Expand Puzzles Menu"></button>
  <button class="${cc('primary')}" aria-label="Solve Puzzles"><span>Solve Puzzles</span></button></div></div></div>`;
const RUSH = `<div id="board-layout-sidebar">
  <div class="sidebar-start-tabs"><button id="tab-play" class="cc-tab-item-component">Play</button></div>
  <button class="${cc('secondary')}">3 min</button>
  <div class="cta"><button class="${cc('primary')}">Sign Up to Play</button></div></div>`;
const RATED = `<div id="board-layout-sidebar"><div class="rated-sidebar-footer-component">
  <div class="primary-control-buttons-component"><button class="${cc('secondary', 'large')} cc-button-disabled_08ae8e4" disabled>Hint</button></div>
  <div class="action-tray-component"></div></div></div>`;
const GAME = `<div id="board-layout-sidebar"><button aria-label="Resign"></button><button class="${cc('primary')}">Play</button></div>`;

async function open(path: string, html: string) {
  history.replaceState(null, '', path);
  document.body.innerHTML = html;
  await import('@/content/index');
  await vi.advanceTimersByTimeAsync(400);
  return document.getElementById('openreview-puzzles-trigger');
}

describe('Free Puzzles button', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
    (globalThis as { chrome?: unknown }).chrome = { runtime: { onMessage: { addListener: () => {} } } };
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete (globalThis as { chrome?: unknown }).chrome;
  });

  it('sits under Solve Puzzles on the front page', async () => {
    const btn = await open('/puzzles', HUB);
    expect(btn?.textContent).toMatch(/^Free Puzzles/);
    // Its own colour, so it can't be taken for one of Chess.com's.
    expect(btn?.style.background).toContain('gradient');
    expect(btn?.previousElementSibling?.className).toBe('bottom-nav-buttons');
    expect(btn?.className).toBe(cc('secondary'));
  });
  it('sits under the big green button on the Rush page, not in the tabs', async () => {
    const btn = await open('/puzzles/rush', RUSH);
    expect(btn?.textContent).toMatch(/^Free Puzzle Rush/);
    expect(btn?.previousElementSibling?.textContent).toBe('Sign Up to Play');
  });
  it('sits under the Hint row while solving, and is never disabled along with it', async () => {
    const btn = await open('/puzzles/rated', RATED);
    expect(btn?.previousElementSibling?.className).toBe('primary-control-buttons-component');
    expect(btn?.className).not.toContain('disabled');
  });
  it('stays away from every other page', async () => {
    expect(await open('/play/online', GAME)).toBeNull();
  });
});
