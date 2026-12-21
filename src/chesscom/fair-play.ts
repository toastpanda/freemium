export interface GameFinishedCheck {
  isFinished: boolean;
  reason: string;
}

const FINISHED_RESULT_PATTERN = /(^|\s)(1-0|0-1|1\/2-1\/2|½-½)(\s|$)/;
/** In-game controls. Chess.com renders most as icon-only buttons, so labels matter as much as text. */
const ACTIVE_CONTROL_PATTERN = /^(resign|abort|draw|offer draw|propose draw)$/i;
/** Controls Chess.com only shows once a game is over. "New Game" is deliberately absent: it is a permanent tab. */
const POST_GAME_CONTROL_PATTERN =
  /^(rematch|game review|new bot|new \d+(\s*\|\s*\d+)?\s*(min|sec|day|days)|create account to view analysis)$/i;
const GAME_OVER_TEXT_PATTERN =
  /\b(won by|checkmate|resigned|resignation|timeout|time out|abandoned|draw by|stalemate|repetition|insufficient material|agreement)\b/i;

const MODAL_SELECTOR =
  '.game-over-modal-content, .game-over-dialog-content, .game-over-modal-shell-content, .board-modal-container-container .game-over-header-component, [data-cy="game-over-modal-header"]';
const GAME_SIDEBAR_SELECTOR =
  '#board-layout-sidebar, .board-layout-sidebar, .board-layout-controls, .live-game-buttons-component, .daily-game-buttons-component';

function isVisible(el: Element): boolean {
  if (el.hasAttribute('hidden')) return false;
  const style = el.getAttribute('style') ?? '';
  if (/display\s*:\s*none/i.test(style)) return false;
  // Layout boxes: empty for display:none subtrees, kept for visibility:hidden — which is how the
  // open review hides Chess.com's sidebar, and controls under it must still count. jsdom has no
  // layout at all, so only trust boxes when the document itself has one.
  const laidOut = (el.ownerDocument.body?.getClientRects().length ?? 0) > 0;
  return laidOut ? el.getClientRects().length > 0 : true;
}

/** Text, aria-label, title and data-cy of a control, each trimmed. */
function controlNames(el: Element): string[] {
  return [
    (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    el.getAttribute('aria-label') ?? '',
    el.getAttribute('title') ?? '',
    (el.getAttribute('data-cy') ?? '').replace(/-/g, ' '),
  ]
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasControl(root: ParentNode, pattern: RegExp): boolean {
  return Array.from(root.querySelectorAll('button, a, [role="button"]')).some(
    (el) => isVisible(el) && controlNames(el).some((n) => pattern.test(n)),
  );
}

function modalTitle(doc: Document): string {
  return (
    doc.querySelector('.game-over-modal-title-component, .game-over-header-component, [data-cy="game-over-modal-header"]')
      ?.textContent ?? ''
  ).trim();
}

/**
 * Strict Fair Play guard: is the current Chess.com page a completed game (or an analysis board),
 * never a game in progress? It fails closed: a page counts as finished only on positive evidence
 * (game-over popup, result in the move list, post-game controls), and any visible in-game control
 * (Resign / Abort / Draw, including icon-only buttons) vetoes everything.
 */
export function checkGameFinishedStatus(url: string, doc: Document): GameFinishedCheck {
  if (/\/analysis(\/|$|\?)/i.test(url)) {
    return { isFinished: true, reason: 'Analysis page' };
  }

  // 1. Veto: an in-game control anywhere in the game sidebar / controls means a game is running.
  //    Never scan the whole document: the global left nav always has "Play" / "New Game" links.
  for (const container of Array.from(doc.querySelectorAll(GAME_SIDEBAR_SELECTOR))) {
    if (hasControl(container, ACTIVE_CONTROL_PATTERN)) {
      return {
        isFinished: false,
        reason: 'A game is in progress. OpenReview stays off during games for Fair Play.',
      };
    }
  }

  const gameOverModal = doc.querySelector(MODAL_SELECTOR);
  if (gameOverModal && /\baborted\b/i.test(modalTitle(doc))) {
    return { isFinished: false, reason: 'This game was aborted, so there is nothing to review.' };
  }

  // 2. Positive evidence only.
  if (gameOverModal) {
    return { isFinished: true, reason: 'Game-over popup detected' };
  }

  const resultEl = doc.querySelector(
    '.result-row, .game-result, [class*="game-result"], .vertical-move-list .result, .main-line-row.result-row',
  );
  if (resultEl && FINISHED_RESULT_PATTERN.test((resultEl.textContent ?? '').trim())) {
    return { isFinished: true, reason: 'Game result found in the move list' };
  }

  for (const container of Array.from(doc.querySelectorAll(`${GAME_SIDEBAR_SELECTOR}, ${MODAL_SELECTOR}`))) {
    if (hasControl(container, POST_GAME_CONTROL_PATTERN)) {
      return { isFinished: true, reason: 'Post-game controls visible' };
    }
  }

  const statusEl = doc.querySelector('.live-game-over-component, .daily-game-over-component, .game-over-message-component');
  if (statusEl && GAME_OVER_TEXT_PATTERN.test(statusEl.textContent ?? '')) {
    return { isFinished: true, reason: 'Game-over status text detected' };
  }

  // 3. No positive evidence: refuse.
  if (/\/(game\/(live|daily)\/\d+|(live|daily)\/game\/\d+|play\/(online|computer))/i.test(url)) {
    return {
      isFinished: false,
      reason: 'This game doesn’t look finished yet. OpenReview opens once the game is over.',
    };
  }
  return { isFinished: false, reason: 'No finished game on this page.' };
}

/**
 * True only when a game is visibly running (an in-game control is showing). Used to close an open
 * review if a new game starts on the same page, e.g. "New 10 min" on /play/online.
 */
export function isGameInProgress(doc: Document): boolean {
  return Array.from(doc.querySelectorAll(GAME_SIDEBAR_SELECTOR)).some((c) => hasControl(c, ACTIVE_CONTROL_PATTERN));
}
