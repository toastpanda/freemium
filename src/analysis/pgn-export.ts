import type { GameReviewReport, MoveClassification } from '@/shared/types';

const NAG_MAP: Partial<Record<MoveClassification, string>> = {
  brilliant: '$3',
  great: '$1',
  inaccuracy: '$6',
  mistake: '$2',
  miss: '$2',
  blunder: '$4',
};

function evalToPgnTag(score: { type: 'cp' | 'mate'; value: number }): string {
  if (score.type === 'mate') {
    return score.value >= 0 ? `#${score.value}` : `#-${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  return pawns >= 0 ? pawns.toFixed(2) : pawns.toFixed(2);
}

function escapeHeader(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Exports a reviewed game as a standard annotated PGN compatible with Lichess, Chess.com,
 * ChessBase, and other PGN viewers (headers, NAGs, `[%eval ...]`, `[%clk ...]`, best-move notes).
 */
export function exportAnnotatedPgn(report: GameReviewReport): string {
  const { game, opening, moves } = report;
  const headers: Array<[string, string]> = [
    ['Event', game.timeClass ? `Chess.com ${game.timeClass}` : 'OpenReview Game Review'],
    ['Site', game.url ?? 'https://www.chess.com'],
    ['Date', game.date ?? '????.??.??'],
    ['White', game.white.username || 'White'],
    ['Black', game.black.username || 'Black'],
    ['Result', game.result || '*'],
  ];
  if (game.white.rating) headers.push(['WhiteElo', String(game.white.rating)]);
  if (game.black.rating) headers.push(['BlackElo', String(game.black.rating)]);
  if (game.timeControl) headers.push(['TimeControl', game.timeControl]);
  if (opening?.eco) headers.push(['ECO', opening.eco]);
  if (opening?.name) headers.push(['Opening', opening.name]);
  headers.push([
    'Annotator',
    `OpenReview (${report.engineLabel ?? 'Stockfish 19'}, depth ${report.depth})`,
  ]);

  const headerText = headers.map(([k, v]) => `[${k} "${escapeHeader(v)}"]`).join('\n');

  const tokens: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      tokens.push(`${m.moveNumber}.`);
    } else if (i === 0) {
      tokens.push(`${m.moveNumber}...`);
    }

    tokens.push(m.san);
    const nag = NAG_MAP[m.classification];
    if (nag) tokens.push(nag);

    const commentParts: string[] = [`[%eval ${evalToPgnTag(m.evalAfter)}]`];
    if (m.clock) {
      commentParts.push(`[%clk ${m.clock}]`);
    }
    const showBest =
      ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(m.classification) &&
      m.bestMoveSan &&
      m.bestMoveSan !== m.san;
    if (showBest) {
      commentParts.push(`Best was ${m.bestMoveSan}`);
    }
    tokens.push(`{ ${commentParts.join(' ')} }`);
  }

  tokens.push(game.result || '*');
  return `${headerText}\n\n${tokens.join(' ')}\n`;
}
