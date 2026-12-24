import { Chess } from 'chess.js';
import type { ExtractedGame, PieceColor, PlayerFlag, PlayerInfo, RuntimeRequestMessage } from '@/shared/types';
import { parseChessComGameUrl } from './game-url';
import { decodeTcnToPgn } from './tcn-decoder';

export { parseChessComGameUrl };

interface CallbackPlayer {
  username?: string;
  rating?: number;
  avatarUrl?: string;
  color?: 'white' | 'black';
  chessTitle?: string;
}

interface ChessComCallbackResponse {
  game?: {
    id?: number | string;
    moveList?: string;
    pgnHeaders?: Record<string, string>;
    resultMessage?: string;
    isFinished?: boolean;
    endTime?: number;
    timeControl?: string | { baseMs?: number; incrementMs?: number };
    timeClass?: string;
    type?: string;
    moveTimestamps?: string;
  };
  players?: {
    top?: CallbackPlayer;
    bottom?: CallbackPlayer;
  };
}

export function detectLoggedInUsername(doc: Document): string | undefined {
  const userEl = doc.querySelector(
    '.home-username-link, [data-user-activity-key="profile"], .nav-user-popover .user-tagline-username',
  );
  const text = userEl?.textContent?.trim();
  if (text) return text;
  // The menu's own profile link; other players' links are only ever outside the menu.
  const profile = doc.querySelector('#sidebar-main-menu a[href*="/member/"], .board-layout-nav a[href*="/member/"]');
  return profile?.getAttribute('href')?.match(/\/member\/([\w-]+)/)?.[1];
}

/**
 * Converts Chess.com's comma-separated decisecond `moveTimestamps` string into per-ply
 * `h:mm:ss.t` strings matching PGN `[%clk ...]` format.
 */
export function parseChessComTimestamps(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const parts = raw.split(',');
  const out: string[] = [];
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const ds = Number(trimmed);
    if (!Number.isFinite(ds) || ds < 0) return [];
    const totalTenths = Math.round(ds);
    const tenths = totalTenths % 10;
    const totalSeconds = Math.floor(totalTenths / 10);
    const secs = totalSeconds % 60;
    const totalMinutes = Math.floor(totalSeconds / 60);
    const mins = totalMinutes % 60;
    const hrs = Math.floor(totalMinutes / 60);
    out.push(`${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`);
  }
  return out;
}

function normalizeResult(raw?: string): ExtractedGame['result'] {
  if (!raw) return '*';
  if (raw === '1-0' || raw === '0-1' || raw === '1/2-1/2') return raw;
  if (raw.includes('½')) return '1/2-1/2';
  return '*';
}

async function fetchGameJsonViaBackground(
  url: string,
): Promise<ChessComCallbackResponse | null> {
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'FETCH_CHESSCOM_GAME',
        url,
      } satisfies RuntimeRequestMessage)) as
        | { ok: boolean; data?: ChessComCallbackResponse }
        | undefined;
      if (res?.ok && res.data) return res.data;
    } catch {
      // Fall through to direct fetch
    }
  }
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    return (await res.json()) as ChessComCallbackResponse;
  } catch {
    return null;
  }
}

function parseCallbackGame(
  data: ChessComCallbackResponse,
  id: string,
  pageUrl: string,
  doc: Document,
): ExtractedGame | null {
  const moveList = data.game?.moveList;
  if (!moveList) return null;

  const headers = data.game?.pgnHeaders ?? {};
  const initialFen = headers.FEN && headers.SetUp === '1' ? headers.FEN : undefined;

  let pgn: string;
  try {
    pgn = decodeTcnToPgn(moveList, headers, initialFen).pgn;
  } catch {
    return null;
  }

  const top = data.players?.top;
  const bottom = data.players?.bottom;
  const topColor: PieceColor = top?.color === 'white' ? 'w' : 'b';
  const bottomColor: PieceColor = topColor === 'w' ? 'b' : 'w';

  const makePlayer = (p: CallbackPlayer | undefined, color: PieceColor): PlayerInfo => ({
    username:
      p?.username ||
      (color === 'w' ? headers.White : headers.Black) ||
      (color === 'w' ? 'White' : 'Black'),
    rating:
      p?.rating ??
      (Number(color === 'w' ? headers.WhiteElo : headers.BlackElo) || undefined),
    avatarUrl: p?.avatarUrl,
    title: p?.chessTitle,
    color,
  });

  const white =
    topColor === 'w' ? makePlayer(top, 'w') : makePlayer(bottom, 'w');
  const black =
    topColor === 'b' ? makePlayer(top, 'b') : makePlayer(bottom, 'b');

  const loggedIn = detectLoggedInUsername(doc)?.toLowerCase();
  let userColor: PieceColor | undefined;
  if (loggedIn) {
    if (white.username.toLowerCase() === loggedIn) userColor = 'w';
    else if (black.username.toLowerCase() === loggedIn) userColor = 'b';
  } else if (bottom) {
    userColor = bottomColor;
  }

  const result = normalizeResult(headers.Result);
  const rawTc = data.game?.timeControl;
  const timeControl =
    headers.TimeControl ??
    (typeof rawTc === 'string'
      ? rawTc
      : rawTc && typeof rawTc.baseMs === 'number' && Number.isFinite(rawTc.baseMs)
        ? String(Math.round(rawTc.baseMs / 1000))
        : undefined);
  const clocks = parseChessComTimestamps(data.game?.moveTimestamps);

  return {
    id,
    url: pageUrl,
    pgn,
    white,
    black,
    result,
    timeControl,
    timeClass: data.game?.timeClass,
    termination: headers.Termination ?? data.game?.resultMessage,
    date: headers.Date,
    userColor,
    isFinished: Boolean(data.game?.isFinished ?? (result !== '*')),
    source: 'callback-api',
    ...(clocks.length > 0 ? { clocks } : {}),
  };
}

function scrapeFigurinePrefix(node: Element): string {
  const figEl = node.querySelector('[data-figurine]');
  if (figEl) return figEl.getAttribute('data-figurine') ?? '';
  const icon = node.querySelector('[class*="icon-font-chess"]');
  if (!icon) return '';
  const cls = icon.className.toLowerCase();
  if (cls.includes('knight')) return 'N';
  if (cls.includes('bishop')) return 'B';
  if (cls.includes('rook')) return 'R';
  if (cls.includes('queen')) return 'Q';
  if (cls.includes('king')) return 'K';
  return '';
}

const USERNAME_SEL =
  '.cc-user-username-component, .user-username-component, .player-tagline-username, [data-test-element="user-tagline-username"]';

function extractGameFromDom(doc: Document, pageUrl: string): ExtractedGame | null {
  const plyNodes = Array.from(
    doc.querySelectorAll(
      'wc-simple-move-list .main-line-ply, wc-simple-move-list [data-node], .move-list-component .node, [data-ply].node',
    ),
  );
  if (plyNodes.length === 0) return null;

  const chess = new Chess();
  let parsedAny = false;
  for (const node of plyNodes) {
    const rawText = (node.textContent ?? '').trim().replace(/[+#!?]+$/, (s) => s);
    if (!rawText || /^(1-0|0-1|1\/2-1\/2|\d+\.)$/.test(rawText)) continue;
    const prefix = scrapeFigurinePrefix(node);
    const candidate =
      prefix && !/^[KQRBN]/.test(rawText) && !rawText.startsWith('O-')
        ? `${prefix}${rawText}`
        : rawText;
    try {
      const moved = chess.move(candidate);
      if (moved) parsedAny = true;
    } catch {
      try {
        const moved = chess.move(rawText);
        if (moved) parsedAny = true;
      } catch {
        // Ignore unparseable decorator token
      }
    }
  }

  if (!parsedAny || chess.history().length === 0) return null;

  // Top, then bottom player bar. The layout containers exist on every game page; the inner
  // component differs (.player-component on game pages, .player-row-component on /play/*).
  const topBar = doc.querySelector('#board-layout-player-top');
  const bottomBar = doc.querySelector('#board-layout-player-bottom');
  const players =
    topBar && bottomBar ? [topBar, bottomBar] : Array.from(doc.querySelectorAll('.player-component, .player-row-component'));
  /**
   * The piece colour of a player bar, from its clock (`clock-white` / `clock-black`).
   * Not from `cc-user-username-white|black`: that is the name's text colour, and both bars carry it.
   */
  const colorOf = (el: Element | undefined): PieceColor | null => {
    const clock = el?.querySelector('[class*="clock-white"], [class*="clock-black"]');
    if (!clock) return null;
    if ([...clock.classList].some((c) => /^clock-white$/.test(c))) return 'w';
    if ([...clock.classList].some((c) => /^clock-black$/.test(c))) return 'b';
    return null;
  };
  const readPlayerDom = (el: Element | undefined, fallback: string, color: PieceColor): PlayerInfo => {
    const username = el?.querySelector(USERNAME_SEL)?.textContent?.trim() || fallback;
    const ratingText =
      el
        ?.querySelector('.rating-score-rating, [class*="cc-user-rating"], .user-tagline-rating, .player-tagline-rating')
        ?.textContent?.replace(/[^\d]/g, '') || '';
    const title = el?.querySelector('.cc-user-title-component')?.textContent?.trim() || undefined;
    const avatarUrl = (
      el?.querySelector('img.cc-avatar-img, img.player-avatar, img[class*="avatar"]') as HTMLImageElement | null
    )?.src;
    return {
      username,
      rating: ratingText ? Number(ratingText) : undefined,
      title,
      avatarUrl,
      color,
    };
  };

  // Which bar is White: the clock's colour class first, board orientation as the fallback.
  const boardEl = doc.querySelector('wc-chess-board, .board');
  const isFlipped = Boolean(boardEl?.classList.contains('flipped'));
  const tagged = colorOf(players[0]);
  const topColor: PieceColor = tagged ?? (isFlipped ? 'w' : 'b');
  const bottomColor: PieceColor = topColor === 'w' ? 'b' : 'w';

  const topPlayer = readPlayerDom(players[0], topColor === 'w' ? 'White' : 'Black', topColor);
  const bottomPlayer = readPlayerDom(players[1], bottomColor === 'w' ? 'White' : 'Black', bottomColor);
  const white = topColor === 'w' ? topPlayer : bottomPlayer;
  const black = topColor === 'b' ? topPlayer : bottomPlayer;

  const resultText = doc.querySelector('.result-row, .game-result')?.textContent ?? '';
  const resultMatch = resultText.match(/1-0|0-1|1\/2-1\/2/);
  const result: ExtractedGame['result'] = resultMatch
    ? (resultMatch[0] as ExtractedGame['result'])
    : chess.isCheckmate()
      ? chess.turn() === 'w'
        ? '0-1'
        : '1-0'
      : chess.isDraw()
        ? '1/2-1/2'
        : '*';

  chess.setHeader('White', white.username);
  chess.setHeader('Black', black.username);
  if (white.rating) chess.setHeader('WhiteElo', String(white.rating));
  if (black.rating) chess.setHeader('BlackElo', String(black.rating));
  chess.setHeader('Result', result);

  const parsedUrl = parseChessComGameUrl(pageUrl);
  const id = parsedUrl?.id ?? `dom-${Date.now()}`;

  return {
    id,
    url: pageUrl,
    pgn: chess.pgn(),
    white,
    black,
    result,
    userColor: bottomColor,
    isFinished: true,
    source: 'dom',
  };
}

/**
 * The country flag Chess.com shows in a player bar, as the piece of its own sprite the page is
 * already displaying. Nothing is bundled: without a flag on the page there is simply none.
 */
export function readPlayerFlag(bar: Element | null): PlayerFlag | undefined {
  const el = bar?.querySelector<HTMLElement>('.cc-country-flag-component, .country-flags-component, [class*="country-flag"]');
  const view = el?.ownerDocument.defaultView;
  if (!el || !view) return undefined;
  const cs = view.getComputedStyle(el);
  if (!/^url\(/.test(cs.backgroundImage)) return undefined;
  const px = (v: string) => (parseFloat(v) > 4 ? v : null);
  const width = px(cs.width);
  const height = px(cs.height);
  if (!width || !height) return undefined;
  return {
    image: cs.backgroundImage,
    position: cs.backgroundPosition || '0% 0%',
    size: cs.backgroundSize || 'auto',
    width,
    height,
    country: el.getAttribute('v-tooltip') ?? el.getAttribute('aria-label') ?? el.getAttribute('title') ?? undefined,
  };
}

/** Adds the flags of the page's two player bars, matched to the players by username. */
function withPlayerFlags(game: ExtractedGame | null, doc: Document): ExtractedGame | null {
  if (!game) return null;
  for (const id of ['board-layout-player-top', 'board-layout-player-bottom']) {
    const bar = doc.getElementById(id);
    const name = bar?.querySelector(USERNAME_SEL)?.textContent?.trim().toLowerCase();
    if (!name) continue;
    const player = [game.white, game.black].find((p) => p.username.toLowerCase() === name);
    if (player) player.flag = readPlayerFlag(bar);
  }
  return game;
}

/**
 * On /play/online and /play/computer the URL carries no game id. After the game ends, Chess.com's
 * own post-game links do (e.g. "Game Review" -> /analysis/game/live/<id>?tab=review), so read it
 * from there. Only the game-over popup and the game sidebar are searched, never the site nav.
 * Returns null when no such link exists; the DOM move-list fallback then takes over.
 */
export function findGameIdInPage(doc: Document): { type: 'live' | 'daily'; id: string } | null {
  const scopes = doc.querySelectorAll(
    '.board-modal-container-container, [class*="game-over-modal"], #board-layout-sidebar, .board-layout-sidebar',
  );
  for (const scope of Array.from(scopes)) {
    for (const a of Array.from(scope.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      const parsed = parseChessComGameUrl(new URL(a.getAttribute('href') ?? '', 'https://www.chess.com').href);
      if (parsed) return parsed;
    }
  }
  return null;
}

/**
 * Multi-tier game extractor:
 * 1. Chess.com callback JSON endpoint + TCN decoding (exact metadata, ratings, avatars, timestamps)
 * 2. Live DOM move-list scraping fallback (covers /play/computer, /analysis/*, custom boards)
 */
export async function extractCurrentChessComGame(
  pageUrl: string,
  doc: Document,
): Promise<ExtractedGame | null> {
  const parsed = parseChessComGameUrl(pageUrl) ?? findGameIdInPage(doc);
  if (parsed) {
    const callbackUrl = `https://www.chess.com/callback/${parsed.type}/game/${parsed.id}`;
    const data = await fetchGameJsonViaBackground(callbackUrl);
    if (data) {
      const extracted = parseCallbackGame(data, parsed.id, pageUrl, doc);
      if (extracted) return withPlayerFlags(extracted, doc);
    }
  }

  return withPlayerFlags(extractGameFromDom(doc, pageUrl), doc);
}
