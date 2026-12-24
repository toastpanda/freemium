import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ExtensionEngineClient } from '@/engine/engine-client';
import type { ExtractedGame, LiveBoardTheme, ResolvedBoardThemeId } from '@/shared/types';
import { areUpsellsHidden } from './upsells';
import { PuzzleSource } from '@/puzzles/source';
import { PuzzleWorkspace, type PuzzleEntry } from '@/ui/PuzzleWorkspace';
import { ReviewWorkspace } from '@/ui/ReviewWorkspace';
import { StatsWorkspace, type StatsPage } from '@/ui/StatsWorkspace';
import puzzlesCss from '@/ui/styles/puzzles.css?inline';
import statsCss from '@/ui/styles/stats.css?inline';
import tokensCss from '@/ui/styles/tokens.css?inline';
import reviewCss from '@/ui/styles/review.css?inline';

const HOST_ID = 'openreview-shadow-host';

interface SavedStyle {
  el: HTMLElement;
  prop: 'display' | 'visibility';
  value: string;
}

let activeRoot: Root | null = null;
let activeClient: ExtensionEngineClient | null = null;
let hiddenElements: SavedStyle[] = [];
let layoutCleanup: (() => void) | null = null;
let hideCellsTimer: number | null = null;

function findChessComGameArea(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('#board-layout-main') ??
    document.querySelector<HTMLElement>('.board-layout-main')
  );
}

function findChessComSidebar(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('#board-layout-sidebar') ??
    document.querySelector<HTMLElement>('.board-layout-sidebar')
  );
}

function findChessComAdColumn(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('#board-layout-ad') ??
    document.querySelector<HTMLElement>('.board-layout-ad')
  );
}

const AD_CONTENT = 'iframe, img, ins, video, embed, object';

/** Right edge of the ad actually shown in the column (it can be narrower than the column). */
function adContentRight(ad: HTMLElement): number | null {
  let right: number | null = null;
  for (const el of ad.querySelectorAll<HTMLElement>(AD_CONTENT)) {
    const r = el.getBoundingClientRect();
    if (r.width * r.height > 2500) right = Math.max(right ?? -Infinity, r.right);
  }
  return right;
}

/**
 * Chess.com keeps the ad column's width reserved even when an ad blocker empties it.
 * Only an empty column may be used; a visible ad is never covered.
 */
function isAdColumnEmpty(ad: HTMLElement): boolean {
  for (const el of ad.querySelectorAll<HTMLElement>(AD_CONTENT)) {
    const r = el.getBoundingClientRect();
    // Size only: blockers use display:none, while visibility may be our own (see place()).
    if (r.width * r.height > 2500) return false;
  }
  return true;
}

export function isOpenReviewMounted(): boolean {
  return Boolean(document.getElementById(HOST_ID));
}

export function unmountOpenReview(): void {
  if (hideCellsTimer !== null) window.clearTimeout(hideCellsTimer);
  hideCellsTimer = null;
  activeRoot?.unmount();
  activeRoot = null;
  activeClient?.dispose();
  activeClient = null;

  layoutCleanup?.();
  layoutCleanup = null;
  document.getElementById(HOST_ID)?.remove();

  for (const saved of hiddenElements) {
    saved.el.style[saved.prop] = saved.value;
  }
  hiddenElements = [];
}

/** Opens the review of one finished game. */
export function mountOpenReviewInPlace(
  game: ExtractedGame,
  detectedTheme: ResolvedBoardThemeId,
  liveTheme: LiveBoardTheme = {},
): void {
  mountInPlace((client) =>
    React.createElement(ReviewWorkspace, {
      game,
      engineClient: client,
      detectedBoardTheme: detectedTheme,
      liveTheme,
      onClose: () => unmountOpenReview(),
      mode: 'extension',
    }),
  );
}

/** Kept between openings, so bands already loaded stay loaded. */
const puzzleSource = new PuzzleSource();

/** Opens the puzzles in place of Chess.com's puzzle board. */
export function mountPuzzlesInPlace(
  entry: PuzzleEntry,
  detectedTheme: ResolvedBoardThemeId,
  liveTheme: LiveBoardTheme = {},
): void {
  mountInPlace((client) =>
    React.createElement(PuzzleWorkspace, {
      entry,
      source: puzzleSource,
      engineClient: client,
      detectedBoardTheme: detectedTheme,
      liveTheme,
      onClose: () => unmountOpenReview(),
      mode: 'extension',
    }),
  );
}

/** Opens Insights or Openings over the whole page, beside Chess.com's menu. */
export function mountStatsPage(
  page: StatsPage,
  detectedTheme: ResolvedBoardThemeId,
  liveTheme: LiveBoardTheme = {},
  signedInAs?: string,
): void {
  unmountOpenReview();
  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText = `position:fixed;inset:0;z-index:60;box-sizing:border-box;background:${liveTheme.bgColor ?? '#302e2b'};--or-ws-height:100%;`;
  const place = () => {
    const nav = document.querySelector('.board-layout-nav, #sidebar-main-menu')?.getBoundingClientRect();
    // A menu down the left side on wide windows; on narrow ones, a bar along the top.
    const beside = nav && nav.width > 0 && nav.height > window.innerHeight / 2 && nav.right < window.innerWidth / 2;
    const above = nav && !beside && nav.height > 0 && nav.top <= 0 && nav.bottom < 100;
    host.style.left = `${beside ? Math.round(nav.right) : 0}px`;
    host.style.top = `${above ? Math.round(nav.bottom) : 0}px`;
  };
  place();
  window.addEventListener('resize', place);
  const recheck = window.setInterval(place, 1500);
  // The page underneath must not scroll along
  const { overflow } = document.documentElement.style;
  document.documentElement.style.overflow = 'hidden';
  layoutCleanup = () => {
    window.removeEventListener('resize', place);
    window.clearInterval(recheck);
    document.documentElement.style.overflow = overflow;
  };
  renderInto(host, (client) =>
    React.createElement(StatsWorkspace, {
      page,
      engineClient: client,
      detectedBoardTheme: detectedTheme,
      liveTheme,
      signedInAs,
      onOpen: (next) => mountStatsPage(next, detectedTheme, liveTheme, signedInAs),
      onClose: () => unmountOpenReview(),
    }),
  );
}

/**
 * Mounts a Shadow-DOM-isolated workspace directly inside Chess.com's layout alongside its left
 * navigation rail — no redirect, URL untouched, 1-click restore.
 */
function mountInPlace(render: (client: ExtensionEngineClient) => React.ReactElement): void {
  unmountOpenReview();

  let boardMain = findChessComGameArea();
  let sidebar = findChessComSidebar();

  const hide = (el: HTMLElement, prop: SavedStyle['prop'], value: string) => {
    // Remember the original only once, or a second hide would "restore" to hidden.
    if (!hiddenElements.some((h) => h.el === el && h.prop === prop)) {
      hiddenElements.push({ el, prop, value: el.style[prop] });
    }
    el.style[prop] = value;
  };

  hiddenElements = [];
  // Chess.com sizes its layout grid from the board itself, so keep both cells laid out
  // (visibility, not display) and pin the review over exactly the space they occupy.
  // The left nav and header stay where they are; so does the ad column unless it's empty.
  // Hide them once the review has faded in on top (a crossfade, not a blink to an empty page).
  const hideChessComCells = () => {
    if (boardMain?.isConnected) hide(boardMain, 'visibility', 'hidden');
    if (sidebar?.isConnected) hide(sidebar, 'visibility', 'hidden');
  };
  hideCellsTimer = window.setTimeout(() => {
    hideCellsTimer = null;
    hideChessComCells();
  }, 170);

  // Also close Chess.com's blocking game-over modal if open so user sees Freemium immediately
  const modalBackdrop = document.querySelector<HTMLElement>('.board-modal-container-container');
  if (modalBackdrop) hide(modalBackdrop, 'display', 'none');

  const host = document.createElement('div');
  host.id = HOST_ID;

  if (boardMain) {
    host.style.cssText =
      'position:fixed;z-index:50;display:flex;background:transparent;--or-ws-pad:0px;--or-ws-height:100%;box-sizing:border-box;overflow-y:auto;';
    let adColumn = findChessComAdColumn();
    let adVisibility = adColumn?.style.visibility ?? '';
    let adEmptySince: number | null = null;
    let adShift = 0;
    let adTransform = adColumn?.style.transform ?? '';
    let adWidth = adColumn?.style.width ?? '';
    let adNarrowed: number | null = null;
    let adNaturalWidth = 0;
    let ro: ResizeObserver | null = null;
    // Chess.com sometimes re-renders its layout (new board/sidebar nodes) while the
    // review is open. Follow the new nodes, and hide them, instead of pinning to detached ones.
    const adopt = (): boolean => {
      if (boardMain?.isConnected && (!sidebar || sidebar.isConnected)) return true;
      const nextMain = findChessComGameArea();
      if (!nextMain) return false;
      boardMain = nextMain;
      sidebar = findChessComSidebar();
      hide(boardMain, 'visibility', 'hidden');
      if (sidebar) hide(sidebar, 'visibility', 'hidden');
      if (ro) {
        ro.disconnect();
        ro.observe(boardMain);
        if (sidebar) ro.observe(sidebar);
        if (adColumn) ro.observe(adColumn);
      }
      return true;
    };
    const place = () => {
      if (!adopt() || !boardMain) return;
      if (adColumn && !adColumn.isConnected) {
        adColumn = findChessComAdColumn();
        adVisibility = adColumn?.style.visibility ?? '';
        adTransform = adColumn?.style.transform ?? '';
        adWidth = adColumn?.style.width ?? '';
        adNarrowed = null;
        adShift = 0;
        if (adColumn) ro?.observe(adColumn);
      }
      const a = boardMain.getBoundingClientRect();
      const b = sidebar?.getBoundingClientRect();
      const left = a.left;
      let right = b && b.width > 0 ? Math.max(a.right, b.right) : a.right;
      // An ad column emptied by an ad blocker is dead space: let the review use it.
      const adBox = adColumn?.isConnected ? adColumn.getBoundingClientRect() : null;
      // Measure where the column sits without our own shift (see below).
      const ad = adBox ? new DOMRect(adBox.left - adShift, adBox.top, adBox.width, adBox.height) : null;
      const empty = Boolean(
        adColumn && ad && ad.width > 0 && ad.left >= right - 1 && isAdColumnEmpty(adColumn),
      );
      // Ads can arrive a few seconds after the page loads. Only take the column once it has
      // stayed empty (or the page is old enough that a blocker is the likely reason), so the
      // review doesn't widen and then snap back when an ad appears.
      const now = performance.now();
      if (!empty) adEmptySince = null;
      else if (adEmptySince === null) adEmptySince = now;
      const useAdColumn =
        empty && adEmptySince !== null && (now - adEmptySince >= 3000 || adEmptySince > 8000);
      let shift = 0;
      let narrow: number | null = null;
      // With the ads hidden the column is gone, and its room is free.
      if (adColumn && adBox?.width === 0 && areUpsellsHidden(document)) {
        right = Math.max(right, document.documentElement.clientWidth - 16);
      }
      if (adColumn && ad && useAdColumn) {
        right = Math.min(window.innerWidth, ad.right);
      } else if (adColumn && ad && ad.width > 0 && ad.left >= right - 1) {
        // A visible ad stays fully visible, but Chess.com leaves empty space to its right on wide
        // windows. Slide the ad column to the window's edge (same gap as before) and give the
        // review the room it frees up.
        // The ad itself can be narrower than its column: then the column's right part is empty
        // too, so narrow the column to the ad before sliding it.
        const contentRight = adContentRight(adColumn);
        const usedRight = contentRight !== null ? Math.min(ad.right, contentRight - adShift) : ad.right;
        const usedWidth = Math.max(0, Math.ceil(usedRight - ad.left));
        const gap = Math.max(8, ad.left - right);
        const viewportRight = document.documentElement.clientWidth;
        const room = Math.floor(viewportRight - gap - (ad.left + usedWidth));
        if (room > 24 && usedWidth > 0) {
          shift = room;
          if (adNarrowed === null) adNaturalWidth = ad.width;
          narrow = usedWidth < adNaturalWidth - 1 ? usedWidth : null;
          right = ad.left + shift - gap;
        }
      }
      if (adColumn && shift !== adShift) {
        adShift = shift;
        adColumn.style.transform = shift ? `translateX(${shift}px)` : adTransform;
      }
      if (adColumn) {
        adNarrowed = shift && narrow !== null ? narrow : null;
        const width = adNarrowed !== null ? `${adNarrowed}px` : adWidth;
        if (adColumn.style.width !== width) adColumn.style.width = width;
      }
      // Hide what's left in it (e.g. the "Remove Ads" bar) while the review sits on top.
      if (adColumn) adColumn.style.visibility = useAdColumn ? 'hidden' : adVisibility;
      const top = Math.max(0, Math.min(a.top, b?.top ?? a.top));
      // Mirror the top margin at the bottom, like Chess.com's own layout.
      const height = Math.max(320, window.innerHeight - top * 2);
      host.style.left = `${Math.round(left)}px`;
      host.style.top = `${Math.round(top)}px`;
      host.style.width = `${Math.round(right - left)}px`;
      host.style.height = `${Math.round(height)}px`;
    };
    place();
    ro = new ResizeObserver(place);
    ro.observe(boardMain);
    if (sidebar) ro.observe(sidebar);
    if (adColumn) ro.observe(adColumn);
    // Ads load (or get blocked) and Chess.com may re-render after the page settles;
    // re-check now and then.
    const recheckTimer = window.setInterval(place, 1500);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, { passive: true });
    layoutCleanup = () => {
      ro?.disconnect();
      window.clearInterval(recheckTimer);
      if (adColumn) {
        adColumn.style.visibility = adVisibility;
        adColumn.style.transform = adTransform;
        adColumn.style.width = adWidth;
      }
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place);
    };
  } else {
    // Unknown layout: fall back to a full-window overlay.
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#312e2b;--or-ws-pad:16px;';
  }
  renderInto(host, render);
}

function renderInto(host: HTMLElement, render: (client: ExtensionEngineClient) => React.ReactElement): void {
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = `${tokensCss}\n${reviewCss}\n${puzzlesCss}\n${statsCss}`;
  shadow.appendChild(styleEl);

  const appMount = document.createElement('div');
  appMount.className = 'or-root';
  appMount.style.cssText = 'width:100%;height:100%;background:transparent;';
  shadow.appendChild(appMount);

  const client = new ExtensionEngineClient();
  activeClient = client;

  const root = createRoot(appMount);
  activeRoot = root;

  root.render(render(client));
}
