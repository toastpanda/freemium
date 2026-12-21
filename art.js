// The pieces and the ten move marks. The drawn set is after Colin M.L. Burnett's (CC BY-SA 3.0).
const B = 'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
const shapes = {
  p: () => '<path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03C15.41 27.09 11 31.58 11 39.5h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"/>',
  n: (d) => `<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3"/><g fill="${d}" stroke="${d}"><circle cx="9" cy="25.5" r=".6"/><ellipse cx="14.5" cy="15.5" rx=".6" ry="1.6" transform="rotate(30 14.5 15.5)"/></g>`,
  b: (d) => `<g stroke-linecap="butt"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/></g><path fill="none" stroke="${d}" d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5"/>`,
  r: (d) => `<path stroke-linecap="butt" d="M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path stroke-linecap="butt" stroke-linejoin="miter" d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path fill="none" stroke="${d}" d="M11 14h23"/>`,
  q: (d) => `<path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1 2.5-1 2.5-1.5 1.5 0 2.5 0 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><path fill="none" stroke="${d}" d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"/><circle cx="6" cy="12" r="2"/><circle cx="14" cy="9" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="31" cy="9" r="2"/><circle cx="39" cy="12" r="2"/>`,
  k: (d) => `<path fill="none" stroke-linejoin="miter" d="M22.5 11.63V6M20 8h5"/><path stroke-linecap="butt" d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M12.5 37c5.5 3.5 14.5 3.5 20 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 6 10.5 6 10.5v7"/><path fill="none" stroke="${d}" d="M12.5 30c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0m-20 3.5c5.5-3 14.5-3 20 0"/>`,
};

const NEO = 'https://images.chesscomfiles.com/chess-themes/pieces/neo/150/';

/** A piece by its FEN letter (capitals are White): Chess.com's own, linked and never copied here. */
export const piece = (letter) => `<img src="${NEO}${letter < 'a' ? 'w' : 'b'}${letter.toLowerCase()}.png" alt="" data-piece="${letter}" draggable="false" referrerpolicy="no-referrer">`;

/** The set to use when Chess.com's can't load. */
export function drawnPiece(letter) {
  const white = letter < 'a';
  const [fill, line, detail] = white ? ['#fffef8', '#232b39', '#232b39'] : ['#2c3442', '#10151f', '#d8dde6'];
  return `<svg viewBox="0 0 45 45" aria-hidden="true"><g fill="${fill}" stroke="${line}" ${B}>${shapes[letter.toLowerCase()](detail)}</g></svg>`;
}

const bang = (x, s = 1) => `<g transform="translate(${x} 16) scale(${s}) translate(${-x} -16)"><rect x="${x - 1.7}" y="7.6" width="3.4" height="11" rx="1.7"/><circle cx="${x}" cy="23" r="2"/></g>`;
const ask = (x, s = 1) => `<g transform="translate(${x} 16) scale(${s}) translate(${-x} -16)"><path d="M${x - 3.7} 11.9a3.8 3.8 0 1 1 5.5 3.4c-1.35.72-1.8 1.55-1.8 3.15v.55" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><circle cx="${x}" cy="23.1" r="2"/></g>`;
const stroke = (d) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`;

export const MARKS = {
  brilliant: ['Brilliant', '#26c2a3', bang(12.2) + bang(19.8)],
  great: ['Great', '#749bbf', bang(16)],
  best: ['Best', '#81b64c', '<path d="M16 6.6l2.85 5.85 6.4.9-4.65 4.5 1.1 6.38L16 21.2l-5.7 3.03 1.1-6.38-4.65-4.5 6.4-.9z"/>'],
  excellent: ['Excellent', '#81b64c', '<rect x="8.4" y="14.6" width="3.6" height="9.6" rx="1"/><path d="M13.4 14.7l3.55-6.1c1.25-.25 2.35.65 2.2 1.95l-.55 3.05h4.4c1.25 0 2.1 1.15 1.75 2.3l-1.75 6.2c-.25.85-1.02 1.4-1.9 1.4H13.4z"/>'],
  good: ['Good', '#95b776', stroke('M10.2 16.6l3.9 3.9 7.7-8')],
  book: ['Book', '#d5a47d', '<path d="M8.2 10.4c2.9-.4 5.6.3 7.1 1.7v11.6c-1.6-1.2-4.2-1.75-7.1-1.4z"/><path d="M23.8 10.4c-2.9-.4-5.6.3-7.1 1.7v11.6c1.6-1.2 4.2-1.75 7.1-1.4z"/>'],
  inaccuracy: ['Inaccuracy', '#f7c631', ask(12.4, 0.9) + bang(21.2, 0.9)],
  mistake: ['Mistake', '#ffa459', ask(16.6)],
  miss: ['Miss', '#ff7769', stroke('M11 11l10 10M21 11L11 21')],
  blunder: ['Blunder', '#fa412d', ask(11.9, 0.88) + ask(21.1, 0.88)],
};

export function mark(kind, label = true) {
  const [name, color, glyph] = MARKS[kind];
  return `<svg viewBox="0 0 32 32" ${label ? `role="img" aria-label="${name}"` : 'aria-hidden="true"'}><circle cx="16" cy="16" r="15.5" fill="${color}"/><g fill="#fff">${glyph}</g></svg>`;
}
