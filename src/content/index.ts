import { detectLoggedInUsername, extractCurrentChessComGame } from '@/chesscom/extractor';
import { checkGameFinishedStatus, isGameInProgress } from '@/chesscom/fair-play';
import { isPuzzlePath, isReviewablePath } from '@/chesscom/game-url';
import { isOpenReviewMounted, mountOpenReviewInPlace, mountPuzzlesInPlace, mountStatsPage, unmountOpenReview } from '@/chesscom/mount';
import { detectChessComBoardTheme, detectChessComLiveTheme } from '@/chesscom/theme-detector';
import { REVIEW_HASH } from '@/shared/constants';
import { closeUpsellPopup, isPaymentPath, setUpsellsHidden } from '@/chesscom/upsells';
import { loadSettings, watchSettings } from '@/storage/settings';
import type { RuntimeRequestMessage } from '@/shared/types';
import type { PuzzleEntry } from '@/ui/PuzzleWorkspace';
import type { StatsPage } from '@/ui/StatsWorkspace';

const SIDEBAR_BTN_ID = 'openreview-sidebar-trigger';
const MODAL_BTN_ID = 'openreview-modal-trigger';
/** One id per place, because the menu and the bar under it can both be on screen. */
const PUZZLE_BTN_IDS = ['openreview-puzzles-trigger', 'openreview-puzzles-menu-trigger'] as const;
/** The popup opens this address when you're not on a puzzle page yet. */
const PUZZLES_HASH = '#freemium-puzzles';
/** Insights and Openings: our entries in Chess.com's left menu, which also work as addresses. */
const STATS_PAGES: Array<{ page: StatsPage; label: string; icon: string }> = [
  { page: 'insights', label: 'Insights', icon: 'rating-stats' },
  { page: 'openings', label: 'Openings', icon: 'book-open-knight' },
];
const statsHash = (page: StatsPage) => `#freemium-${page}`;
const OUR_IDS: string[] = [SIDEBAR_BTN_ID, MODAL_BTN_ID, ...PUZZLE_BTN_IDS];

/**
 * Chess.com rewrites the query string while a game page is open (e.g. `?move=0` when its
 * board moves), so only a pathname change means the user actually left this game.
 */
let lastPath = window.location.pathname;
let autoOpenedPath = '';
let launching = false;

function showInlineToast(message: string): void {
  const existing = document.getElementById('openreview-toast');
  existing?.remove();

  const toast = document.createElement('div');
  toast.id = 'openreview-toast';
  toast.textContent = message;
  toast.style.cssText =
    'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#262421;color:#f1f1f1;border:1px solid #3c3a37;border-radius:8px;padding:10px 16px;font:600 13px system-ui,-apple-system,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,0.45);z-index:2147483647;';
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3800);
}

const TRIGGER_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" style="width:1.15em;height:1.15em;flex:none" aria-hidden="true">' +
  '<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="#81b64c" stroke-width="2.6"/>' +
  '<path d="M15.5 15.5l5 5" stroke="#81b64c" stroke-width="3" stroke-linecap="round"/>' +
  '<path d="M10.5 6.9l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z" fill="#81b64c"/></svg>';

/**
 * A secondary button styled like Chess.com's own grey buttons, placed directly under its
 * green "Game Review" button so the two read as a pair.
 */
const FALLBACK_BG = 'linear-gradient(180deg,rgba(255,255,255,0.1) 0%,rgba(255,255,255,0.05) 100%)';
const FALLBACK_BG_HOVER = 'linear-gradient(180deg,rgba(255,255,255,0.16) 0%,rgba(255,255,255,0.09) 100%)';

/** Our own imitation of Chess.com's grey secondary button, used only if its classes don't apply. */
function applyFallbackLook(btn: HTMLButtonElement, size: 'large' | 'compact'): void {
  btn.dataset.orFallback = '1';
  btn.style.cssText += [
    '',
    'gap:8px',
    `height:${size === 'large' ? 48 : 40}px`,
    'padding:0 16px',
    'border:none',
    'border-radius:10px',
    'cursor:pointer',
    '-webkit-font-smoothing:antialiased',
    'font-family:"Chess Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
    `font-size:${size === 'large' ? 17 : 15}px`,
    'font-weight:700',
    'color:rgba(255,255,255,0.85)',
    `background:${FALLBACK_BG}`,
    'box-shadow:inset 0 -2px 0 rgba(0,0,0,0.2)',
  ].join(';');
  btn.addEventListener('mouseenter', () => {
    if (btn.dataset.orFallback) btn.style.background = FALLBACK_BG_HOVER;
  });
  btn.addEventListener('mouseleave', () => {
    if (btn.dataset.orFallback) btn.style.background = FALLBACK_BG;
  });
}

/**
 * Chess.com's design-system classes for one of its own buttons, turned into a "secondary" button
 * of the given size, so the trigger is styled by Chess.com's own CSS like a built-in button.
 * Class names carry a build hash (e.g. `cc-button-primary_08ae8e4`), so they are derived from a
 * live button on the page rather than hard-coded.
 */
function nativeSecondaryClasses(template: Element | null): string | null {
  if (!template) return null;
  const classes = [...template.classList].filter((c) => c.startsWith('cc-button-'));
  const component = classes.find((c) => /^cc-button-component(_|$)/.test(c));
  if (!component) return null;
  const hash = component.slice('cc-button-component'.length); // "" or "_08ae8e4"
  // Same size class as the button it sits beside (Game Review is often x-large / xx-large).
  const sizeClass = classes.find((c) => /^cc-button-(?:xx-large|x-large|large|medium|small)(_|$)/.test(c));
  return [component, `cc-button-secondary${hash}`, sizeClass ?? `cc-button-large${hash}`].join(' ');
}

/** Matches the trigger's text and height to the Chess.com button it's paired with. */
function matchTemplateMetrics(btn: HTMLElement, template: Element | null): void {
  if (!(template instanceof HTMLElement)) return;
  const t = getComputedStyle(template);
  const b = getComputedStyle(btn);
  if (t.fontSize && b.fontSize !== t.fontSize) btn.style.fontSize = t.fontSize;
  if (t.fontWeight && b.fontWeight !== t.fontWeight) btn.style.fontWeight = t.fontWeight;
  if (t.fontFamily && b.fontFamily !== t.fontFamily) btn.style.fontFamily = t.fontFamily;
  if (t.lineHeight && b.lineHeight !== t.lineHeight) btn.style.lineHeight = t.lineHeight;
  const h = template.getBoundingClientRect().height;
  if (h > 24 && Math.abs(btn.getBoundingClientRect().height - h) > 1) {
    btn.style.height = `${Math.round(h)}px`;
    btn.style.minHeight = `${Math.round(h)}px`;
  }
}

interface TriggerKind {
  label: string;
  title: string;
  icon: string;
  /** Small second line; also gives the button our own blue, so it can't pass for Chess.com's. */
  note?: string;
  onClick: () => void;
  onIntent?: () => void;
}

const REVIEW_TRIGGER: TriggerKind = {
  label: 'Free Review',
  title: 'Free, unlimited Game Review on your device with Stockfish (Freemium)',
  icon: TRIGGER_ICON,
  onClick: () => void launchOpenReview(),
  onIntent: () => prefetchGame(),
};

const PUZZLE_ICON =
  '<svg viewBox="0 0 32 32" width="22" height="22" style="width:1.3em;height:1.3em;flex:none" aria-hidden="true">' +
  '<path d="M9 5h5.2a3.2 3.2 0 1 1 5.6 0H25v6.2a3.2 3.2 0 1 1 0 5.6V25H9v-7.4a3.4 3.4 0 1 0 0-5.2z" fill="#ffffff"/></svg>';

const puzzleTrigger = (entry: PuzzleEntry): TriggerKind => ({
  label: entry === 'rush' ? 'Free Puzzle Rush' : 'Free Puzzles',
  note: 'Unlimited, by Freemium',
  title: 'Free, unlimited puzzles (Freemium)',
  icon: PUZZLE_ICON,
  onClick: () => launchPuzzles(entry),
});

/** Blue, where Chess.com's own buttons are green or grey. */
function applyOwnColour(btn: HTMLElement): void {
  const paint = (background: string) => btn.style.setProperty('background', background, 'important');
  const rest = 'linear-gradient(180deg,#2a80d2 0%,#2375c4 12%,#1b66ae 100%)';
  btn.style.setProperty('color', '#ffffff', 'important');
  btn.style.boxShadow = 'inset 0 1px 0 0 rgba(255,255,255,0.25),0 1px 3px 0 rgba(0,0,0,0.3)';
  paint(rest);
  btn.addEventListener('mouseenter', () => paint('linear-gradient(180deg,#3389da 0%,#2a7dcc 12%,#2170bc 100%)'));
  btn.addEventListener('mouseleave', () => paint(rest));
}

/** A trigger styled as a Chess.com secondary button. */
function createTriggerButton(
  id: string,
  kind: TriggerKind,
  size: 'large' | 'compact',
  template: Element | null = null,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.id = id;
  btn.type = 'button';
  btn.title = kind.title;
  btn.innerHTML = kind.note
    ? `${kind.icon}<span style="display:flex;flex-direction:column;align-items:flex-start;line-height:1.15"><span>${kind.label}</span>` +
      `<span style="font-size:12px;font-weight:600;line-height:16px">${kind.note}</span></span>`
    : `${kind.icon}<span>${kind.label}</span>`;
  btn.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:8px;box-sizing:border-box;';

  const native = nativeSecondaryClasses(template);
  if (native) {
    btn.className = native;
    // If Chess.com's stylesheet doesn't actually style these classes, use our imitation.
    requestAnimationFrame(() => {
      const cs = getComputedStyle(btn);
      const unstyled = cs.backgroundImage === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor);
      if (unstyled) applyFallbackLook(btn, size);
      matchTemplateMetrics(btn, template);
    });
  } else {
    applyFallbackLook(btn, size);
    requestAnimationFrame(() => matchTemplateMetrics(btn, template));
  }

  if (kind.note) applyOwnColour(btn);
  if (kind.onIntent) {
    btn.addEventListener('pointerenter', kind.onIntent);
    btn.addEventListener('focus', kind.onIntent);
  }
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    kind.onClick();
  });

  return btn;
}

function textOf(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function findControl(root: ParentNode, pattern: RegExp): HTMLElement | null {
  return (
    Array.from(root.querySelectorAll<HTMLElement>('a, button')).find(
      (el) => !OUR_IDS.includes(el.id) && pattern.test(textOf(el)),
    ) ?? null
  );
}

/**
 * Places the trigger next to `ref` ("after" or "before" it, as its sibling) so it joins
 * Chess.com's own button stack: same width as `ref`, and the stack's own gap for spacing
 * (or Chess.com's 8px when the container has no gap). Does nothing if already in place, so the
 * page's MutationObserver doesn't rebuild it on every DOM change.
 */
function placeTrigger(
  id: string,
  ref: HTMLElement,
  where: 'after' | 'before',
  template: Element | null,
  kind: TriggerKind = REVIEW_TRIGGER,
): void {
  const existing = document.getElementById(id);
  const inPlace =
    existing &&
    (where === 'after' ? existing.previousElementSibling === ref : existing.nextElementSibling === ref);
  if (inPlace) return;
  // Rebuild rather than move: an early fallback button may lack Chess.com's native classes.
  existing?.remove();

  const btn = createTriggerButton(id, kind, 'large', template);
  const parent = ref.parentElement;
  const ps = parent ? getComputedStyle(parent) : null;
  const stacked = ps ? /flex|grid/.test(ps.display) && !/row/.test(ps.flexDirection) : false;
  const hasGap = ps ? (parseFloat(ps.rowGap) || 0) > 0 : false;
  // Line up with the buttons: a padded row of them is wider than what's inside it.
  const rs = getComputedStyle(ref);
  const padding = ref.matches('a, button') ? 0 : (parseFloat(rs.paddingLeft) || 0) + (parseFloat(rs.paddingRight) || 0);
  const refWidth = ref.getBoundingClientRect().width - padding;
  const parentWidth = parent?.getBoundingClientRect().width ?? 0;

  btn.style.width = refWidth > 0 && Math.abs(refWidth - parentWidth) > 1 ? `${Math.round(refWidth)}px` : '100%';
  btn.style.alignSelf = getComputedStyle(ref).alignSelf;
  btn.style.flex = 'none';
  const gap = stacked && hasGap ? 0 : 8;
  btn.style.margin = where === 'after' ? `${gap}px auto 0` : `0 auto ${gap}px`;

  // Chess.com keeps its move list scrolled to the end, where "Game Review" sits. If it was
  // there already, stay pinned so the new button doesn't land just below the visible area.
  const scroller = scrollParentOf(ref);
  const atEnd = scroller ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 4 : false;
  ref.insertAdjacentElement(where === 'after' ? 'afterend' : 'beforebegin', btn);
  // Last thing in a scrolling list: leave room below it instead of sitting on the edge.
  if (scroller && where === 'after' && !btn.nextElementSibling && isLastInside(scroller, btn)) {
    btn.style.marginBottom = '16px';
  }
  if (scroller && atEnd) scroller.scrollTop = scroller.scrollHeight;
}

/** True if nothing follows `el` inside `container` (at any level). */
function isLastInside(container: HTMLElement, el: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node && node !== container; node = node.parentElement) {
    if (node.nextElementSibling) return false;
  }
  return true;
}

function scrollParentOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    // No overflow yet still counts: the new button may be what makes the list scroll.
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/** Chess.com's main game-over popup button: "Game Review" when logged in ("Sign Up" for guests). */
function findModalPrimaryButton(): HTMLElement | null {
  const modal = document.querySelector(
    '.board-modal-container-container, .game-over-modal-shell-content, .game-over-modal-content, .game-over-dialog-content, [class*="game-over-modal"]',
  );
  if (!modal) return null;
  return (
    findControl(modal, /^game review$/i) ??
    modal.querySelector<HTMLElement>('[class*="game-over-primary-cta"], .game-over-review-button-component a, .game-over-review-button-component button')
  );
}

/** Where the sidebar trigger goes, most specific first. */
function findSidebarSlot(): { ref: HTMLElement; where: 'after' | 'before'; template: Element | null } | null {
  const sidebar = document.querySelector<HTMLElement>('#board-layout-sidebar, .board-layout-sidebar');
  if (!sidebar) return null;

  // Finished game page: the block holding Chess.com's green "Game Review" under the move list.
  // Go inside the block, right under the green button: the block has side padding, so sizing
  // to the block itself would make the trigger wider than "Game Review".
  const reviewBlock = sidebar.querySelector<HTMLElement>('.game-review-buttons-component');
  if (reviewBlock) {
    const green = Array.from(reviewBlock.querySelectorAll<HTMLElement>('a, button')).find(
      (el) => el.id !== SIDEBAR_BTN_ID,
    );
    return { ref: green ?? reviewBlock, where: 'after', template: green ?? null };
  }

  // Post-game sidebar on /play/*: "Game Review" (or the guest "Create Account to View Analysis").
  const review = findControl(sidebar, /^(game review|create account to view analysis)$/i);
  if (review) return { ref: review, where: 'after', template: review };

  // Otherwise sit just above the post-game "New … | Rematch" row.
  const rematch = findControl(sidebar, /^rematch$/i);
  const row = rematch?.parentElement;
  if (row && row !== sidebar) return { ref: row, where: 'before', template: rematch };

  return null;
}

/**
 * Reading the game (moves, players, clocks) takes a few hundred ms. Start it when the pointer
 * reaches a trigger, so a click opens the review straight away.
 */
let prefetched: { href: string; at: number; game: ReturnType<typeof extractCurrentChessComGame> } | null =
  null;

function prefetchGame(): void {
  const href = window.location.href;
  if (prefetched && prefetched.href === href && performance.now() - prefetched.at < 15000) return;
  if (!checkGameFinishedStatus(href, document).isFinished) return;
  const game = extractCurrentChessComGame(href, document).catch(() => null);
  prefetched = { href, at: performance.now(), game };
}

function takePrefetchedGame(): ReturnType<typeof extractCurrentChessComGame> | null {
  const hit = prefetched;
  prefetched = null;
  if (!hit || hit.href !== window.location.href || performance.now() - hit.at > 15000) return null;
  return hit.game;
}

async function launchOpenReview(): Promise<void> {
  if (launching || isOpenReviewMounted()) return;
  launching = true;

  try {
    const status = checkGameFinishedStatus(window.location.href, document);
    if (!status.isFinished) {
      showInlineToast(`Freemium: ${status.reason}`);
      return;
    }

    // Usually ready already (prefetched on hover); only mention loading if it's actually slow.
    const slowTimer = window.setTimeout(() => showInlineToast('Loading game for Freemium...'), 600);
    const game = await (takePrefetchedGame() ?? extractCurrentChessComGame(window.location.href, document));
    window.clearTimeout(slowTimer);
    if (!game) {
      showInlineToast(
        'Freemium couldn’t read the moves from this page yet. Wait for the game to finish loading or reload the tab, then try again.',
      );
      return;
    }

    const theme = detectChessComBoardTheme(document);
    const liveTheme = detectChessComLiveTheme(document);
    mountOpenReviewInPlace(game, theme, liveTheme);
    document.getElementById('openreview-toast')?.remove();
  } catch {
    showInlineToast('Freemium couldn’t open on this page. Reload the tab and try again.');
  } finally {
    launching = false;
  }
}

function launchPuzzles(entry: PuzzleEntry): void {
  if (isOpenReviewMounted()) return;
  // A puzzle page never holds a running game, but the guard costs nothing.
  if (!isPuzzlePath(window.location.pathname) || isGameInProgress(document)) return;
  try {
    mountPuzzlesInPlace(entry, detectChessComBoardTheme(document), detectChessComLiveTheme(document));
  } catch {
    showInlineToast('Free Puzzles couldn’t open on this page. Reload the tab and try again.');
  }
}

/** Opens Insights or Openings, but never on top of a game that isn't known to be over. */
function launchStats(page: StatsPage): boolean {
  if (isGameInProgress(document)) {
    showInlineToast('A game is in progress. Freemium stays off during games for Fair Play.');
    return false;
  }
  const { href, pathname } = window.location;
  if (isReviewablePath(pathname) && !checkGameFinishedStatus(href, document).isFinished) return false;
  mountStatsPage(page, detectChessComBoardTheme(document), detectChessComLiveTheme(document), detectLoggedInUsername(document));
  return true;
}

/** Adds Insights and Openings to Chess.com's left menu, built like its own entries. */
function injectMenuLinks(): void {
  const menu = document.querySelector('#sidebar-main-menu');
  const model = menu?.querySelector<HTMLAnchorElement>('[data-pin] a.sidebar-link');
  if (!menu || !model || document.getElementById('openreview-menu-insights')) return;
  let after = menu.querySelector('[data-pin="train"]') ?? model.closest('[data-pin]')!;
  for (const { page, label, icon } of STATS_PAGES) {
    const item = document.createElement('div');
    item.id = `openreview-menu-${page}`;
    const wrapper = document.createElement('div');
    wrapper.className = model.parentElement?.className ?? '';
    const link = document.createElement('a');
    link.className = model.className;
    link.href = `https://www.chess.com/analysis${statsHash(page)}`;
    link.title = `${label} from your own games, free (Freemium)`;
    const img = document.createElement('img');
    img.className = model.querySelector('img')?.className ?? '';
    img.src = `https://assets-ds.chess.com/color-icons/${icon}.svg`;
    img.width = img.height = 24;
    img.alt = '';
    const text = document.createElement('span');
    text.className = model.querySelector('.sidebar-link-text')?.className ?? '';
    text.textContent = label;
    link.append(img, text);
    link.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      // On a page where a game may still be on, follow the link instead; during one, do nothing.
      if (launchStats(page) || isGameInProgress(document)) e.preventDefault();
    });
    wrapper.append(link);
    item.append(wrapper);
    after.after(item);
    after = item;
  }
}

/** Opens a page asked for in the address, or in place of Chess.com's own paid Insights. */
let insightsOpenedFor = '';
/** Chess.com greets first visits to a page with a popup, which would land on top of ours. */
let clearIntroUntil = 0;
function clearIntro(): void {
  if (performance.now() > clearIntroUntil || !isOpenReviewMounted()) return;
  const close = document.querySelector<HTMLElement>('dialog.cc-modal-component [class*="cc-close-button-component"]');
  // A popup that answers a click was asked for
  if (close && performance.now() - lastClickAt > 2500) close.click();
}
/** The address as it was opened: Chess.com's analysis page drops the part after # before we run. */
let openedHash = ((): string => {
  const entry = performance.getEntriesByType('navigation')[0];
  return entry?.name.match(/#freemium-\w+$/)?.[0] ?? '';
})();
function openStatsFromAddress(): void {
  const { hash, pathname, search } = window.location;
  const asked = STATS_PAGES.find(({ page }) => statsHash(page) === hash || statsHash(page) === openedHash);
  if (asked) {
    // The board carries the visitor's pieces and colours, so wait for it (it always comes on /analysis).
    if (/^\/analysis/.test(pathname) && !document.querySelector('wc-chess-board .piece, .board .piece') && performance.now() < 8000) {
      window.setTimeout(scheduleInject, 300);
      return;
    }
    openedHash = '';
    history.replaceState(history.state, '', pathname + search);
    if (launchStats(asked.page)) clearIntroUntil = performance.now() + 12000;
  } else if (/^\/insights(\/|$)/.test(pathname)) {
    if (hideUpsells && insightsOpenedFor !== pathname && launchStats('insights')) insightsOpenedFor = pathname;
  } else {
    insightsOpenedFor = '';
  }
}

/** Off until the settings have been read, so nothing flickers for someone who turned it off. */
let hideUpsells = false;

/** What to say when a popup is closed: only if it answered a click, or the button would seem dead. */
let lastClickAt = -Infinity;
document.addEventListener('click', (e) => e.isTrusted && (lastClickAt = performance.now()), true);

function tidyUpsells(): void {
  const on = hideUpsells && !isPaymentPath(window.location.pathname);
  setUpsellsHidden(document, on);
  if (!on || !closeUpsellPopup(document) || performance.now() - lastClickAt > 2500) return;
  const instead = isPuzzlePath(window.location.pathname)
    ? ' Free Puzzles has no limit.'
    : document.getElementById(SIDEBAR_BTN_ID) || document.getElementById(MODAL_BTN_ID)
      ? ' Free Review has no limit.'
      : '';
  showInlineToast(`That part of Chess.com is paid.${instead}`);
}

/** Puts Free Puzzles under Chess.com's own main button on each puzzle page. */
function injectPuzzleButtons(): void {
  const remove = (id: string) => document.getElementById(id)?.remove();
  const sidebar = isPuzzlePath(window.location.pathname)
    ? document.querySelector<HTMLElement>('#board-layout-sidebar, .board-layout-sidebar')
    : null;
  if (!sidebar) {
    PUZZLE_BTN_IDS.forEach(remove);
    return;
  }
  const [mainId, menuId] = PUZZLE_BTN_IDS;
  const path = window.location.pathname;
  const entry: PuzzleEntry = /\/rush/i.test(path) ? 'rush' : /\/(learning|custom)/i.test(path) ? 'custom' : 'menu';

  // The expanded Puzzles menu lists the modes; join it under "Solve Puzzles".
  const menuList = sidebar.querySelector<HTMLElement>('.bottom-nav-menu-container');
  const menuSolve = menuList && findControl(menuList, /^solve puzzles$/i);
  if (menuSolve) placeTrigger(menuId, menuSolve, 'after', menuSolve, puzzleTrigger('menu'));
  else remove(menuId);

  // The bar at the bottom: "Solve Puzzles" on the front page, the row of Hint / Retry / Next while
  // solving, and one big green button elsewhere. Go by its look there: its text varies ("Play",
  // "Sign Up to Play"), and "Play" is also a tab at the top of the Rush page.
  const row =
    sidebar.querySelector<HTMLElement>('.bottom-nav-buttons') ??
    sidebar.querySelector<HTMLElement>('.primary-control-buttons-component');
  const start = row
    ? null
    : (Array.from(sidebar.querySelectorAll<HTMLElement>('[class*="cc-button-primary"]'))
        .filter((el) => !OUR_IDS.includes(el.id))
        .pop() ?? null);
  const ref = row ?? start;
  const template = row
    ? Array.from(row.querySelectorAll<HTMLElement>('a, button')).find((el) => !OUR_IDS.includes(el.id)) ?? null
    : start;
  if (ref) placeTrigger(mainId, ref, 'after', template, puzzleTrigger(entry));
  else remove(mainId);

  if (window.location.hash === PUZZLES_HASH && sidebar.getBoundingClientRect().width > 0) {
    history.replaceState(history.state, '', window.location.pathname + window.location.search);
    launchPuzzles('menu');
  }
}

function injectTriggerButtons(): void {
  injectMenuLinks();
  clearIntro();
  if (isOpenReviewMounted()) return;
  openStatsFromAddress();
  if (isOpenReviewMounted()) return;
  injectPuzzleButtons();

  if (!isReviewablePath(window.location.pathname)) {
    document.getElementById(SIDEBAR_BTN_ID)?.remove();
    document.getElementById(MODAL_BTN_ID)?.remove();
    return;
  }

  const status = checkGameFinishedStatus(window.location.href, document);
  if (!status.isFinished) {
    document.getElementById(SIDEBAR_BTN_ID)?.remove();
    document.getElementById(MODAL_BTN_ID)?.remove();
    return;
  }

  // 1. Game-over popup: directly under its main green button, above "New … | Rematch".
  const primary = findModalPrimaryButton();
  if (primary) placeTrigger(MODAL_BTN_ID, primary, 'after', primary);
  else document.getElementById(MODAL_BTN_ID)?.remove();

  // 2. Sidebar: under Chess.com's own review button. If the page has no post-game block yet,
  //    there is no sidebar trigger (the popup and the toolbar button still open the review).
  const slot = findSidebarSlot();
  if (slot) placeTrigger(SIDEBAR_BTN_ID, slot.ref, slot.where, slot.template);
  else document.getElementById(SIDEBAR_BTN_ID)?.remove();

  // 3. Optional Auto-Open setting
  if (autoOpenedPath !== window.location.pathname) {
    void loadSettings().then((settings) => {
      const asked = openedHash === REVIEW_HASH || window.location.hash === REVIEW_HASH;
      if ((settings.autoOpenReview || asked) && autoOpenedPath !== window.location.pathname) {
        autoOpenedPath = window.location.pathname;
        if (asked) {
          openedHash = '';
          history.replaceState(history.state, '', window.location.pathname + window.location.search);
        }
        void launchOpenReview();
      }
    });
  }
}

// Listen for toolbar popup "Open Review on This Page" command
chrome.runtime.onMessage.addListener((msg: RuntimeRequestMessage, _sender, sendResponse) => {
  if (msg.type === 'OPEN_REVIEW_FROM_POPUP') {
    void launchOpenReview();
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type === 'OPEN_PUZZLES_FROM_POPUP') {
    launchPuzzles('menu');
    sendResponse({ ok: true });
    return false;
  }
  if (msg.type === 'OPEN_STATS_FROM_POPUP') {
    // A running game means no new tab either
    sendResponse({ ok: launchStats(msg.page), playing: isGameInProgress(document) });
    return false;
  }
  return false;
});

const applySettings = (settings: { hideUpsells: boolean }) => {
  hideUpsells = settings.hideUpsells;
  tidyUpsells();
};
void loadSettings().then(applySettings);
watchSettings(applySettings);

// Watch SPA navigation & DOM updates cleanly
let scheduled = false;
const scheduleInject = () => {
  if (scheduled) return;
  scheduled = true;
  window.setTimeout(() => {
    scheduled = false;
    if (window.location.pathname !== lastPath) {
      lastPath = window.location.pathname;
      if (isOpenReviewMounted()) {
        unmountOpenReview();
      }
    } else if (isOpenReviewMounted() && isGameInProgress(document)) {
      // Same pathname, new game (e.g. "New 10 min" on /play/online): never stay open over it.
      unmountOpenReview();
    }
    injectTriggerButtons();
  }, 300);
};

const observer = new MutationObserver(() => {
  // Popups go at once, not after the pause the buttons wait for
  if (hideUpsells) tidyUpsells();
  scheduleInject();
});
observer.observe(document.documentElement, { childList: true, subtree: true });
window.addEventListener('popstate', scheduleInject);
window.addEventListener('hashchange', scheduleInject);

// Initial check
scheduleInject();
