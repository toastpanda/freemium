/**
 * Chess.com's game addresses. The same finished game can be at /game/live/123, /live/game/123,
 * /game/123 or /analysis/game/live/123, depending on where you came from.
 */
const GAME_PATH = /\/(?:analysis\/)?(?:game\/(live|daily)|(live|daily)\/game)\/(\d+)/i;
const SHORT_GAME_PATH = /^\/game\/(\d+)/i;

function pathOf(url: string): string {
  try {
    const { hostname, pathname } = new URL(url);
    return /(^|\.)chess\.com$/i.test(hostname) ? pathname : '';
  } catch {
    return '';
  }
}

export function parseChessComGameUrl(url: string): { type: 'live' | 'daily'; id: string } | null {
  const path = pathOf(url);
  const match = path.match(GAME_PATH);
  if (match) return { type: (match[1] ?? match[2]).toLowerCase() as 'live' | 'daily', id: match[3] };
  const short = path.match(SHORT_GAME_PATH);
  return short ? { type: 'live', id: short[1] } : null;
}

/**
 * Pages where a finished game may be shown. Being on one is never enough to open a review: the
 * Fair Play guard (fair-play.ts) must still see proof that the game is over.
 */
export function isReviewablePath(pathname: string): boolean {
  return /^\/(game\/(live|daily|\d)|(live|daily)\/game\/|analysis|play\/(computer|online))/i.test(pathname);
}

/** Chess.com's puzzle pages, where Free Puzzles can open in place of the puzzle board. */
export function isPuzzlePath(pathname: string): boolean {
  return /^\/puzzles(\/|$)/i.test(pathname);
}

export function isPuzzleUrl(url: string): boolean {
  return isPuzzlePath(pathOf(url));
}

export function isReviewableUrl(url: string): boolean {
  return isReviewablePath(pathOf(url));
}
