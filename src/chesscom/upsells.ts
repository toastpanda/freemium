/**
 * Chess.com's ads, "Go Premium" buttons and upgrade popups, hidden.
 *
 * This only tidies what's on screen. Nothing locked is opened: a popup is closed with its own close
 * button, so the page carries on as if the visitor had declined.
 */

const STYLE_ID = 'openreview-no-upsells';

/** Pages about paying. Someone there came on purpose, or is managing a subscription. */
const PAYMENT_PATH = /^\/([a-z]{2,3}(-[A-Za-z]{2,4})?\/)?(membership|no-ads|settings|gift|billing|checkout|payment)(\/|$)/i;

export function isPaymentPath(pathname: string): boolean {
  return PAYMENT_PATH.test(pathname);
}

/** The upgrade popups. Class names end at a hash or not at all, hence the prefix matches. */
const POPUPS = [
  '[data-cy="modal-trial"]',
  '.modal-trial-component',
  '.modal-trial-animated-content-modal',
  '.trial-offer-modal',
  '.upgrade-modal',
  '.upgrade-modal-animated',
  '.board-upgrade-modal',
  '.lessons-upgrade-modal',
  '.modal-pro-puzzles-upgrade-animation',
];
/** A popup of another kind counts only if one of these fills it. */
const UPSELL_BODY = '.trial-slideshow-component, .trial-slideshow-new-component, .long-form-paywall-paywall, .trial-static-image-container';
const POPUP_ROOT = 'dialog, .cc-modal-component, [class*="modal-component"]';
/** The end-of-game popup is never closed, whatever is advertised inside it. */
const KEEP = '[class*="game-over"], .board-modal-container-container';

const PAY_LINK = ['a[href*="/membership"]', 'a[href*="/no-ads"]'];
const AS_BUTTON = ['[class*="button"]', '[class*="upgrade"]', '[class*="trial"]', '[class*="sidebar-link"]'];

/** Ads, and the buttons that sell removing them. */
const HIDDEN = [
  '#board-layout-ad',
  '.board-layout-ad',
  '.skyscraper-ad-component',
  '.game-over-ad-sidecar-component',
  // The room kept for a banner, which would stay behind as a gap
  '[id$="-atf-ad"]',
  '[id$="-btf-ad"]',
  '.leaderboard-ad-component',
  '.medium-rectangle-ad-component',
  '.iframe-ad-upgrade-content',
  '[class^="slot600x160-"]',
  '[class^="slot600x300-"]',
  '[class^="slot300x250-"]',
  '.sidebar-free-trial-button',
  '.upgrade-link-component',
  // Links inside a sentence stay, or the sentence would lose a word
  ...PAY_LINK.flatMap((link) => AS_BUTTON.map((as) => link + as)),
];

const CSS = `${HIDDEN.join(',\n')} { display: none !important; }
${POPUPS.map((p) => `${p}:not(:has(${KEEP}))`).join(',\n')} { display: none !important; }`;

export function setUpsellsHidden(doc: Document, hidden: boolean): void {
  const style = doc.getElementById(STYLE_ID);
  if (!hidden) style?.remove();
  else if (!style) {
    const el = doc.createElement('style');
    el.id = STYLE_ID;
    el.textContent = CSS;
    (doc.head ?? doc.documentElement).append(el);
  }
}

export function areUpsellsHidden(doc: Document): boolean {
  return Boolean(doc.getElementById(STYLE_ID));
}

export function findUpsellPopup(doc: Document): HTMLElement | null {
  const direct = doc.querySelector<HTMLElement>(POPUPS.join(','));
  const popup =
    direct?.closest<HTMLElement>(POPUP_ROOT) ??
    direct ??
    doc.querySelector(UPSELL_BODY)?.closest<HTMLElement>(POPUP_ROOT) ??
    null;
  if (!popup || popup.matches(KEEP) || popup.closest(KEEP) || popup.querySelector(KEEP)) return null;
  return popup;
}

/** Popups whose close button was tried already, so a stubborn one isn't clicked forever. */
const tried = new WeakSet<HTMLElement>();

/** Closes an upgrade popup if one is up. Returns true the first time it sees each popup. */
export function closeUpsellPopup(doc: Document): boolean {
  const popup = findUpsellPopup(doc);
  if (!popup || tried.has(popup)) return false;
  tried.add(popup);
  // Out of sight at once; the page takes it away properly when its own button is pressed.
  popup.style.setProperty('display', 'none', 'important');
  popup
    .querySelector<HTMLElement>('[data-cy="modal-close"], [class*="cc-close-button-component"], button[aria-label="Close" i]')
    ?.click();
  return true;
}
