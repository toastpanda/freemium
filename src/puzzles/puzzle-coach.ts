import type { Puzzle } from './puzzle';
import { themeById } from './themes';

/** Most telling first: a named idea says more than "sacrifice", which says more than "endgame". */
const VAGUE = new Set(['mate', 'middlegame', 'endgame', 'opening', 'kingsideAttack', 'queensideAttack', 'exposedKing', 'equality', 'sacrifice', 'advancedPawn']);

export function mainTheme(puzzle: Puzzle): string | null {
  const known = puzzle.themes.filter((id) => themeById(id));
  const specific = known.filter((id) => !VAGUE.has(id) && !/Endgame$/.test(id));
  // For a mate, the pattern's name beats "mate in 2", and that beats a fork along the way.
  return (
    specific.find((id) => /Mate$/.test(id)) ??
    specific.find((id) => /^mateIn/.test(id)) ??
    specific[0] ??
    known.find((id) => id === 'sacrifice') ??
    known.find((id) => /Endgame$/.test(id)) ??
    known[0] ??
    null
  );
}

function pickLine(lines: string[], id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return lines[h % lines.length];
}

/** What to look for, without giving the idea away. */
export function promptText(puzzle: Puzzle): string {
  if (puzzle.themes.includes('mate')) {
    return pickLine(['Find the checkmate.', 'There is a forced mate here.', 'Can you finish the game?'], puzzle.id);
  }
  if (puzzle.themes.includes('equality')) return 'You’re in trouble. Find the move that saves you.';
  return pickLine(
    ['Find the best move.', 'There’s something strong here.', 'My last move was a mistake. Show me why.'],
    puzzle.id,
  );
}

export function hintText(puzzle: Puzzle): string {
  const theme = mainTheme(puzzle);
  return (theme && themeById(theme)?.hint) || 'Look at checks, captures and threats.';
}

const PRAISE = ['Well done!', 'Nicely spotted!', 'Great solving!', 'Exactly right!', 'Very sharp!'];

export function solvedText(puzzle: Puzzle): string {
  return `${pickLine(PRAISE, puzzle.id)} ${explainText(puzzle)}`.trim();
}

export function explainText(puzzle: Puzzle): string {
  const theme = mainTheme(puzzle);
  return (theme && themeById(theme)?.explain) || '';
}
