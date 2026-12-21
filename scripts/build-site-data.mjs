// Writes site/data.js: the Opera Game exactly as OpenReview reviewed it, and three puzzles from its own set.
// Usage: node scripts/build-site-data.mjs <report.json>   (a cached review exported from the extension)
import fs from 'node:fs';
import { Chess } from 'chess.js';

const raw = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))[0];
const report = raw.report ?? raw;
const board = (fen) => fen.split(' ')[0];
const legal = (fen) => {
  const out = {};
  for (const m of new Chess(fen).moves({ verbose: true })) (out[m.from] ??= []).push(m.to);
  return out;
};

const moves = report.moves.map((m) => ({
  san: m.san,
  no: `${m.moveNumber}${m.color === 'w' ? '.' : '...'}`,
  from: m.from,
  to: m.to,
  mark: m.classification,
  board: board(m.fenAfter),
  // Always White's chances; the report keeps them from the side that moved.
  win: Math.round((m.color === 'w' ? m.winPercentAfter : 100 - m.winPercentAfter) * 10) / 10,
  score: m.evalAfter.type === 'mate' ? `M${Math.abs(m.evalAfter.value)}` : `${m.evalAfter.value >= 0 ? '+' : ''}${(m.evalAfter.value / 100).toFixed(1)}`,
  title: m.localCoachHeadline,
  text: m.localCoachComment,
  best: m.bestMoveUci === m.uci ? null : m.bestMoveUci,
}));
moves[moves.length - 1].score = '1-0';

const lines = fs.readdirSync('public/puzzles').flatMap((f) => fs.readFileSync(`public/puzzles/${f}`, 'utf8').split('\n'));
const puzzles = ['0h9NQ', '0TKtQ', '0JJuL'].map((id) => {
  const [, fen, uci, rating] = lines.find((l) => l.startsWith(`${id},`)).split(',');
  const chess = new Chess(`${fen.split(' ').slice(0, 4).join(' ')} 0 1`);
  const steps = [{ board: board(chess.fen()) }];
  for (const u of uci.split(' ')) {
    steps[steps.length - 1].legal = legal(chess.fen());
    const m = chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    steps.push({ board: board(chess.fen()), from: m.from, to: m.to, san: m.san });
  }
  if (!chess.isCheckmate()) throw new Error(`${id} doesn't end in mate`);
  return { rating: Number(rating), side: fen.split(' ')[1] === 'w' ? 'b' : 'w', steps };
});

const retry = report.moves[29]; // 15...Nxd7, where Qxd7 was better
const data = {
  start: board(report.moves[0].fenBefore),
  moves,
  retry: { board: board(retry.fenBefore), legal: legal(retry.fenBefore), best: retry.bestMoveUci, san: retry.bestMoveSan, after: board(report.moves[29].fenBefore) },
  puzzles,
};
{
  const c = new Chess(retry.fenBefore);
  c.move({ from: retry.bestMoveUci.slice(0, 2), to: retry.bestMoveUci.slice(2, 4) });
  data.retry.after = board(c.fen());
}
fs.writeFileSync('site/data.js', `// Made by scripts/build-site-data.mjs. The coach's words are the extension's own.\nexport default ${JSON.stringify(data)};\n`);
console.log('site/data.js', fs.statSync('site/data.js').size, 'bytes');
