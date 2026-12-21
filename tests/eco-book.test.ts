import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { ECO_LINES, getInvalidEcoLines, isBookPosition, lookupOpeningByFen } from '@/analysis/eco-book';

function playAndLookup(sans: string[]) {
  const c = new Chess();
  for (const s of sans) c.move(s);
  return lookupOpeningByFen(c.fen());
}

describe('eco-book', () => {
  it('identifies Ruy Lopez', () => {
    const op = playAndLookup(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
    expect(op?.eco).toBe('C60');
    expect(op?.name).toContain('Ruy Lopez');
  });

  it('identifies Sicilian Najdorf', () => {
    const op = playAndLookup(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']);
    expect(op?.eco).toBe('B90');
    expect(op?.name).toContain('Najdorf');
  });

  it('identifies Queen\'s Gambit Declined and London transpositions', () => {
    const qgd = playAndLookup(['d4', 'd5', 'c4', 'e6']);
    expect(qgd?.eco).toBe('D30');

    const london = playAndLookup(['d4', 'd5', 'Bf4', 'Nf6', 'Nf3']);
    expect(london?.eco).toBe('D02');
    expect(london?.name).toContain('London');
  });

  it('returns false for obscure non-book positions', () => {
    const c = new Chess();
    c.move('h4');
    c.move('a5');
    c.move('Rh3');
    expect(isBookPosition(c.fen())).toBe(false);
  });

  it('parses every curated ECO opening line cleanly without errors', () => {
    expect(ECO_LINES.length).toBeGreaterThanOrEqual(600);
    expect(getInvalidEcoLines()).toEqual([]);
  });

  it('identifies deeper popular Chess.com mainlines and gambits', () => {
    const greco = playAndLookup([
      'e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4',
      'cxd4', 'Bb4+', 'Nc3', 'Nxe4', 'O-O', 'Bxc3', 'bxc3', 'd5',
    ]);
    expect(greco?.eco).toBe('C54');
    expect(greco?.name).toContain('Greco');

    const stafford = playAndLookup(['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6']);
    expect(stafford?.name).toContain('Stafford');

    const alapin = playAndLookup(['e4', 'c5', 'c3']);
    expect(alapin?.eco).toBe('B22');

    const evans = playAndLookup(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'b4']);
    expect(evans?.eco).toBe('C51');

    const caroAdv = playAndLookup(['e4', 'c6', 'd4', 'd5', 'e5']);
    expect(caroAdv?.eco).toBe('B12');
  });
});

describe('eco-book theory positions', () => {
  it('treats positions on the way to a named line as book, not only the named end position', async () => {
    const { Chess } = await import('chess.js');
    const { isBookPosition, lookupOpeningByFen } = await import('@/analysis/eco-book');
    const c = new Chess();
    c.move('d4');
    expect(isBookPosition(c.fen())).toBe(true);
    c.move('Nf6');
    c.move('c4');
    expect(isBookPosition(c.fen())).toBe(true);
    // A random non-theory move is not book.
    const odd = new Chess();
    odd.move('a4');
    odd.move('h5');
    odd.move('Ra3');
    expect(isBookPosition(odd.fen())).toBe(false);
    expect(lookupOpeningByFen(odd.fen())).toBeUndefined();
  });
});
