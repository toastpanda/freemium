// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { closeUpsellPopup, findUpsellPopup, isPaymentPath, setUpsellsHidden } from '@/chesscom/upsells';

/** Trimmed from the popup on a locked bot, Dec 2026. */
const POPUP = `<div data-v-app=""><dialog class="cc-modal-component modal-trial-component" data-cy="modal-trial" open>
  <div class="cc-modal-dialog"><button aria-label="Close" class="cc-close-button-component_4559263" data-cy="modal-close"></button>
  <div class="modal-trial-modal"><h3 class="upgrade-modal-limit">Bot Locked</h3><div class="trial-slideshow-component"></div></div></div></dialog></div>`;
const shown = (sel: string) => getComputedStyle(document.querySelector(sel)!).display !== 'none';

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('upgrade popups', () => {
  it('closes one with its own button, once', () => {
    document.body.innerHTML = POPUP;
    let clicks = 0;
    document.querySelector('[data-cy="modal-close"]')!.addEventListener('click', () => clicks++);
    expect(closeUpsellPopup(document)).toBe(true);
    expect(closeUpsellPopup(document)).toBe(false);
    expect(clicks).toBe(1);
    expect(shown('dialog')).toBe(false);
  });

  it('finds a paywall inside an ordinary popup', () => {
    document.body.innerHTML = '<dialog class="cc-modal-component"><div class="long-form-paywall-paywall"></div></dialog>';
    expect(findUpsellPopup(document)?.tagName).toBe('DIALOG');
  });

  it('leaves other popups alone, and the end-of-game one even with an offer in it', () => {
    document.body.innerHTML = '<dialog class="cc-modal-component"><a href="/membership">Compare plans</a>Delete game?</dialog>';
    expect(findUpsellPopup(document)).toBeNull();
    document.body.innerHTML =
      '<div class="board-modal-container-container"><div class="cc-modal-component game-over-modal-content"><div class="trial-slideshow-component"></div></div></div>';
    expect(findUpsellPopup(document)).toBeNull();
  });
});

describe('ads and upgrade buttons', () => {
  it('hides them, and puts them back', () => {
    document.body.innerHTML = `<div id="board-layout-ad">ad</div>
      <a id="buy" class="cc-button-component" href="https://www.chess.com/membership?c=x">Go Premium</a>
      <a id="noads" class="ad-upgrade-link-monetization-button" href="/no-ads?c=no_ads">Remove Ads</a>
      <p><a id="text" href="/membership">members</a></p><a id="play" class="cc-button-component" href="/play">Play</a>`;
    setUpsellsHidden(document, true);
    expect(['#board-layout-ad', '#buy', '#noads', '#text', '#play'].map(shown)).toEqual([false, false, false, true, true]);
    setUpsellsHidden(document, false);
    expect(shown('#buy')).toBe(true);
  });

  it('stays off pages about paying', () => {
    for (const p of ['/membership', '/de/membership', '/no-ads', '/settings/membership']) expect(isPaymentPath(p)).toBe(true);
    for (const p of ['/', '/play/computer', '/member/someone', '/news/view/membership-news']) expect(isPaymentPath(p)).toBe(false);
  });
});
