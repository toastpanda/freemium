import type { LiveBoardTheme, ResolvedBoardThemeId } from '@/shared/types';

/**
 * Inspects Chess.com's active `<wc-chess-board>` / `.board` DOM element to detect
 * the user's current board theme, falling back cleanly to Classic Green.
 */
export function detectChessComBoardTheme(doc: Document): ResolvedBoardThemeId {
  const board = doc.querySelector('wc-chess-board, .board');
  if (!board) return 'green';

  const bgImage = window.getComputedStyle(board).backgroundImage || '';
  const className = (board.className || '').toString().toLowerCase();
  const combined = `${bgImage} ${className}`.toLowerCase();

  if (combined.includes('brown')) return 'brown';
  if (combined.includes('walnut') || combined.includes('wood') || combined.includes('maple')) {
    return 'walnut';
  }
  if (combined.includes('icy') || combined.includes('ice')) return 'icy-sea';
  if (combined.includes('blue') || combined.includes('sky') || combined.includes('ocean')) {
    return 'blue';
  }
  return 'green';
}

function extractUrl(value: string): string | undefined {
  const m = value.match(/url\((['"]?)(.*?)\1\)/);
  return m?.[2] || undefined;
}

const GENERIC_FONTS = new Set([
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
  'system-ui',
  'roboto',
  'helvetica',
  'helvetica neue',
  'arial',
  'sans-serif',
  'serif',
  'monospace',
  'ui-sans-serif',
]);

function sanitizeFontFamily(raw: string): string | undefined {
  const cleaned = raw.replace(/["';\r\n\\]/g, '').trim();
  if (!cleaned || cleaned.length > 64) return undefined;
  return GENERIC_FONTS.has(cleaned.toLowerCase()) ? undefined : cleaned;
}

/**
 * Checks whether Chess.com's heading typeface (typically "Chess Sans") is loaded in the
 * document so our Shadow DOM headings match the page font without bundling any font files.
 */
export function detectChessComHeadingFont(doc: Document): string | undefined {
  try {
    const fonts = doc.fonts;
    if (fonts && typeof fonts[Symbol.iterator] === 'function') {
      let chessSansLoaded: string | undefined;
      let chessSansAny: string | undefined;
      let montserratLoaded: string | undefined;
      let montserratAny: string | undefined;
      for (const face of fonts) {
        const clean = sanitizeFontFamily(face.family ?? '');
        if (!clean) continue;
        if (/chess[\s-]*sans/i.test(clean)) {
          if (face.status === 'loaded') chessSansLoaded ??= clean;
          chessSansAny ??= clean;
        } else if (/montserrat/i.test(clean)) {
          if (face.status === 'loaded') montserratLoaded ??= clean;
          montserratAny ??= clean;
        }
      }
      const matched = chessSansLoaded ?? chessSansAny ?? montserratLoaded ?? montserratAny;
      if (matched) return matched;
    }

    const probe = doc.querySelector<HTMLElement>(
      '.cc-button-primary, [class*="cc-button-primary"], .game-review-buttons-component a, .game-review-buttons-component button, #board-layout-sidebar h1, #board-layout-sidebar h2, h1, h2',
    );
    if (probe && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const first = (window.getComputedStyle(probe).fontFamily || '').split(',')[0] ?? '';
      return sanitizeFontFamily(first);
    }
  } catch {
    // Best-effort font detection only.
  }
  return undefined;
}

/**
 * Chess.com's last-move highlight depends on the board theme (an amber wash on wood, yellow on
 * green). Read it off a highlighted square of the live board: colour × the square's opacity.
 */
export function detectHighlightColor(doc: Document): string | undefined {
  const el = doc.querySelector<HTMLElement>(
    'wc-chess-board .highlight, .board .highlight, wc-chess-board .square-highlight',
  );
  if (!el) {
    // No highlighted square yet: fall back to the theme variable (Chess.com draws it at 50%).
    const hex = window
      .getComputedStyle(doc.documentElement)
      .getPropertyValue('--theme-board-style-highlight-color')
      .trim();
    const h = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!h) return undefined;
    return `rgba(${parseInt(h[1], 16)}, ${parseInt(h[2], 16)}, ${parseInt(h[3], 16)}, 0.5)`;
  }
  const style = window.getComputedStyle(el);
  const m = style.backgroundColor.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+))?/);
  if (!m) return undefined;
  const alpha = (m[4] === undefined ? 1 : Number(m[4])) * Number(style.opacity || 1);
  if (!(alpha > 0.05)) return undefined;
  return `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${Math.min(1, alpha).toFixed(3)})`;
}

/**
 * Reads the user's live Chess.com board assets so the review renders with *their* piece set and
 * board image. Nothing is bundled or cached: URLs point at Chess.com's own theme CDN, which the page
 * is already loading. Must run before the native board is hidden.
 */
export function detectChessComLiveTheme(doc: Document): LiveBoardTheme {
  const theme: LiveBoardTheme = {};
  try {
    const piece = doc.querySelector<HTMLElement>('wc-chess-board .piece, .board .piece');
    if (piece) {
      const url = extractUrl(window.getComputedStyle(piece).backgroundImage || '');
      // e.g. https://assets-themes.chess.com/image/ejgfv/150/wn.png → base ".../150/"
      const m = url?.match(/^(https:\/\/[^)]+\/)([wb][pnbrqk])\.png$/i);
      if (m) theme.pieceBaseUrl = m[1];
    }
    const board = doc.querySelector<HTMLElement>('wc-chess-board, .board');
    if (board) {
      const url = extractUrl(window.getComputedStyle(board).backgroundImage || '');
      if (url && /^https:\/\//.test(url)) theme.boardImageUrl = url;
    }
    const highlightColor = detectHighlightColor(doc);
    if (highlightColor) theme.highlightColor = highlightColor;
    const rootStyle = window.getComputedStyle(doc.documentElement);
    // Chess.com names coordinate colours by their own tint: "-light" text sits on dark squares.
    const textOnDark = rootStyle.getPropertyValue('--theme-board-style-coordinate-color-light').trim();
    const textOnLight = rootStyle.getPropertyValue('--theme-board-style-coordinate-color-dark').trim();
    if (textOnLight) theme.coordLight = textOnLight;
    if (textOnDark) theme.coordDark = textOnDark;
    const headingFont = detectChessComHeadingFont(doc);
    if (headingFont) theme.headingFont = headingFont;
    const bodyBg = window.getComputedStyle(doc.body).backgroundColor?.trim();
    if (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent') {
      theme.bgColor = bodyBg;
    }
  } catch {
    // Detection is best-effort; bundled assets are always available.
  }
  return theme;
}
