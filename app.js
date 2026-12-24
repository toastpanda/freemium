import data from './data.js';
import stats from './stats.js';
import { MARKS, drawnPiece, mark, piece } from './art.js';

const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COACH = { brilliant: 'excited', great: 'excited', best: 'happy', excellent: 'happy', good: 'happy', book: 'reading', inaccuracy: 'concerned', mistake: 'concerned' };

/** "rnbq…" to { a8: 'r', … } */
function parse(board) {
  const out = {};
  board.split('/').forEach((row, r) => {
    let f = 0;
    for (const c of row) {
      if (c > '0' && c < '9') f += Number(c);
      else out['abcdefgh'[f++] + (8 - r)] = c;
    }
  });
  return out;
}

/** A board that slides its pieces from one position to the next, and can take one move at a time. */
class Board {
  constructor(el) {
    this.el = el;
    this.flip = false;
    this.pieces = new Map(); // square -> { el, letter }
    this.squares = {};
    for (let i = 0; i < 64; i++) {
      const name = 'abcdefgh'[i % 8] + (8 - (i >> 3));
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `sq${((i >> 3) + i) % 2 ? ' is-dark' : ''}`;
      b.disabled = true;
      b.dataset.sq = name;
      this.squares[name] = b;
      el.append(b);
    }
    this.coords = [...Array(16)].map((_, i) => {
      const c = document.createElement('span');
      c.className = `coord ${i < 8 ? 'is-rank' : 'is-file'}${i % 2 ? '' : ' on-light'}`;
      c.setAttribute('aria-hidden', 'true');
      c.style[i < 8 ? 'top' : 'left'] = `${(i % 8) * 12.5}%`;
      el.append(c);
      return c;
    });
    el.addEventListener('error', (e) => {
      if (e.target.dataset.piece) e.target.outerHTML = drawnPiece(e.target.dataset.piece);
    }, true);
    el.addEventListener('click', (e) => e.target.dataset.sq && this.tap(e.target.dataset.sq));
    // Dragging with a mouse. Touch and keyboard tap the piece, then the square.
    el.addEventListener('pointerdown', (e) => {
      const from = e.target.dataset?.sq;
      if (e.pointerType !== 'mouse' || !this.legal?.[from]) return;
      this.dragged = from;
    });
    window.addEventListener('pointerup', (e) => {
      const from = this.dragged;
      this.dragged = null;
      const to = from && document.elementFromPoint(e.clientX, e.clientY)?.dataset?.sq;
      if (to && to !== from && this.legal?.[from]?.includes(to)) this.play(from, to);
    });
    this.place();
  }
  xy(sq) {
    const f = sq.charCodeAt(0) - 97, r = 8 - Number(sq[1]);
    return this.flip ? [7 - f, 7 - r] : [f, r];
  }
  place() {
    for (const [sq, b] of Object.entries(this.squares)) {
      const [x, y] = this.xy(sq);
      b.style.left = `${x * 12.5}%`;
      b.style.top = `${y * 12.5}%`;
    }
    this.coords.forEach((c, i) => {
      const n = this.flip ? 7 - (i % 8) : i % 8;
      c.textContent = i < 8 ? 8 - n : 'abcdefgh'[n];
    });
  }
  show({ board, from, to, kind, arrow, flip = false }) {
    if (flip !== this.flip) {
      this.flip = flip;
      this.place();
    }
    const want = parse(board);
    const left = new Map(this.pieces);
    const next = new Map();
    // Pieces that stay, then the nearest matching piece for each square that's still empty.
    for (const [sq, letter] of Object.entries(want)) {
      if (left.get(sq)?.letter === letter) {
        next.set(sq, left.get(sq));
        left.delete(sq);
      }
    }
    for (const [sq, letter] of Object.entries(want)) {
      if (next.has(sq)) continue;
      const near = [...left].filter(([, p]) => p.letter === letter)
        .sort(([a], [b]) => this.far(a, sq) - this.far(b, sq))[0];
      let p = near?.[1];
      if (near) left.delete(near[0]);
      else {
        p = { letter, el: document.createElement('div') };
        p.el.className = 'piece';
        p.el.innerHTML = piece(letter);
        this.el.append(p.el);
      }
      next.set(sq, p);
    }
    // A captured piece goes as the other one lands
    for (const [, p] of left) {
      p.el.style.opacity = 0;
      setTimeout(() => p.el.remove(), 160);
    }
    this.pieces = next;
    for (const [sq, p] of next) {
      const [x, y] = this.xy(sq);
      p.el.style.translate = `${x * 100}% ${y * 100}%`;
      p.el.style.zIndex = sq === to ? 2 : 1;
    }
    for (const [sq, b] of Object.entries(this.squares)) {
      b.classList.toggle('is-last', sq === from || sq === to);
      b.setAttribute('aria-label', want[sq] ? `${sq}, ${want[sq] < 'a' ? 'white' : 'black'} ${NAMES[want[sq].toLowerCase()]}` : sq);
    }
    for (const old of $$('.mark, .burst, .arrow', this.el)) old.remove();
    this.el.style.setProperty('--tint', kind ? MARKS[kind][1] : '#f5f682');
    if (kind && to) {
      const [x, y] = this.xy(to);
      const m = document.createElement('div');
      m.className = 'mark';
      m.innerHTML = mark(kind, false);
      // On the corner of the square, kept inside the board
      m.style.left = `${Math.min(x * 12.5 + 9.4, 94)}%`;
      m.style.top = `${Math.max(y * 12.5 - 2.4, 0.4)}%`;
      m.style.zIndex = 3;
      this.el.append(m);
      if (kind === 'brilliant' || kind === 'best') {
        const b = document.createElement('div');
        b.className = 'burst';
        b.style.cssText = `left:${x * 12.5}%;top:${y * 12.5}%;color:${MARKS[kind][1]}`;
        this.el.append(b);
      }
    }
    if (arrow) this.arrow(arrow);
  }
  far(a, b) {
    const [x, y] = this.xy(a), [u, v] = this.xy(b);
    return Math.hypot(x - u, y - v);
  }
  arrow(uci) {
    const [x1, y1] = this.xy(uci.slice(0, 2)).map((n) => n * 12.5 + 6.25);
    const [x2, y2] = this.xy(uci.slice(2, 4)).map((n) => n * 12.5 + 6.25);
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const [bx, by] = [x2 - ux * 5, y2 - uy * 5];
    this.el.insertAdjacentHTML('beforeend', `<svg class="arrow" viewBox="0 0 100 100" aria-hidden="true"><g fill="#96be46" stroke="#96be46" opacity=".92"><path d="M${x1 + ux * 3} ${y1 + uy * 3}L${bx} ${by}" stroke-width="2.6"/><path stroke="none" d="M${x2} ${y2}L${bx - uy * 3.6} ${by + ux * 3.6}L${bx + uy * 3.6} ${by - ux * 3.6}z"/></g></svg>`);
  }
  /** Lets the visitor play one of these moves; onMove gets "e2", "e4". */
  ask(legal, onMove) {
    this.legal = legal;
    this.onMove = onMove;
    this.picked = null;
    this.paint();
  }
  tap(sq) {
    if (!this.legal) return;
    if (this.picked && this.legal[this.picked].includes(sq)) return this.play(this.picked, sq);
    this.picked = this.legal[sq] && this.picked !== sq ? sq : null;
    this.paint();
  }
  play(from, to) {
    this.picked = null;
    this.paint();
    this.onMove(from, to);
  }
  paint() {
    const targets = this.picked ? this.legal[this.picked] : [];
    for (const [sq, b] of Object.entries(this.squares)) {
      b.disabled = !this.legal;
      b.classList.toggle('is-picked', sq === this.picked);
      b.classList.toggle('is-target', targets.includes(sq));
      b.classList.toggle('is-taken', this.pieces.has(sq));
      b.style.cursor = this.legal?.[sq] || targets.includes(sq) ? 'pointer' : '';
    }
  }
}

/** The position after a move, without the rules: enough to show a wrong try for a moment. */
function moved(board, from, to) {
  const at = parse(board);
  at[to] = at[from];
  delete at[from];
  return [8, 7, 6, 5, 4, 3, 2, 1].map((r) => {
    let row = '', gap = 0;
    for (const f of 'abcdefgh') {
      const p = at[f + r];
      if (!p) gap++;
      else { row += (gap || '') + p; gap = 0; }
    }
    return row + (gap || '');
  }).join('/');
}

/* ---- The demo: one board, with a review and puzzles to try ---- */
const board = new Board($('#board'));
const puzzleBoard = new Board($('#puzzle-board'));
const still = matchMedia('(prefers-reduced-motion: reduce)');
const LAST = data.moves.length;
const KEYS = [18, 30, 31, LAST]; // the moves worth stopping at

const talk = (root) => ({ kind, title, text, score = '', face }) => {
  $('.kind', root).innerHTML = kind ? mark(kind, false) : '';
  $('strong', root).textContent = title;
  $('p', root).textContent = text;
  $('.score', root).textContent = score;
  const src = `img/coach-${face}.webp`;
  const img = $('img', root);
  if (img && !img.src.endsWith(src)) img.src = src;
};
const say = talk($('#review-coach'));
const sayPuzzle = talk($('#puzzle-coach'));

const review = {
  ply: still.matches ? 31 : 13, // what the board shows
  goal: 13, // where it's heading, one move at a time
  mode: '', // 'best' or 'retry'
  timer: 0,
  auto: 0,

  render() {
    const m = data.moves[this.ply - 1];
    $('#evalbar i').style.transform = `scaleY(${(m?.win ?? 50) / 100})`;
    $('#next-key').textContent = this.ply === LAST ? 'Again' : 'Next';
    $('#best').disabled = !m?.best;
    $('#best').setAttribute('aria-pressed', this.mode === 'best');
    $('#retry').setAttribute('aria-pressed', this.mode === 'retry');
    if (this.mode === 'retry') return this.retry();
    board.ask(null);
    if (!m) {
      board.show({ board: data.start });
      return say({ title: 'The starting position', text: 'Press Next to jump to the first big moment.', face: 'neutral' });
    }
    if (this.mode === 'best') board.show({ board: data.moves[this.ply - 2]?.board ?? data.start, arrow: m.best });
    else board.show({ board: m.board, from: m.from, to: m.to, kind: m.mark });
    say({ kind: m.mark, title: m.title, text: m.text, score: m.score, face: this.ply === LAST ? 'happy' : COACH[m.mark] });
  },

  retry() {
    const r = data.retry;
    const back = () => {
      board.show({ board: r.board, from: 'b5', to: 'd7' });
      board.ask(r.legal, tryMove);
    };
    const tryMove = (from, to) => {
      board.ask(null);
      if (from + to === r.best) {
        board.show({ board: r.after, from, to, kind: 'best' });
        return say({ kind: 'best', title: `${r.san} is the best move!`, text: 'Nicely found! The queen takes back, and there’s no mate.', face: 'happy' });
      }
      board.show({ board: moved(r.board, from, to), from, to });
      say({ title: 'Not that one', text: from + to === 'f6d7' ? 'That’s what was played. It lets White force mate.' : 'There’s something better. Have another look.', face: 'concerned' });
      setTimeout(() => this.mode === 'retry' && back(), 1100);
    };
    say({ title: 'Your move', text: 'You’re Black, and White just took on d7. Find the better way to take back.', face: 'thinking' });
    back();
  },

  /** Plays to a move, one at a time and quicker when it's far off. */
  go(to, mode = '') {
    this.goal = Math.max(0, Math.min(LAST, to));
    this.mode = mode;
    if (still.matches) this.ply = this.goal;
    if (this.ply !== this.goal) return this.timer || this.tick();
    clearTimeout(this.timer);
    this.timer = 0;
    this.render();
  },
  tick() {
    this.ply += Math.sign(this.goal - this.ply);
    const left = Math.abs(this.goal - this.ply);
    board.el.style.setProperty('--slide', left ? '150ms' : '280ms');
    this.render();
    this.timer = left ? setTimeout(() => this.tick(), left > 8 ? 70 : 120) : 0;
  },
  halt() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.goal = this.ply;
  },

  /** Plays on by itself, resting at the big moments, until somebody takes over. */
  play(on) {
    clearTimeout(this.auto);
    this.auto = 0;
    if (!on) return;
    if (this.ply === LAST) this.go(0);
    const next = () => {
      if (this.ply === LAST) return this.play(false);
      this.go(this.ply + 1);
      this.auto = setTimeout(next, KEYS.includes(this.ply) ? 3600 : 800);
    };
    this.auto = setTimeout(next, 900);
  },
};

const puzzles = {
  index: 0,
  step: 0,
  turn: 0, // drops timers left over from a puzzle that was skipped
  get now() { return data.puzzles[this.index]; },
  draw(kind) { puzzleBoard.show({ ...this.now.steps[this.step], kind, flip: this.now.side === 'b' }); },
  later(fn, ms) {
    const mine = this.turn;
    setTimeout(() => mine === this.turn && fn(), ms);
  },
  load(n) {
    this.turn++;
    this.index = n % data.puzzles.length;
    this.step = 0;
    puzzleBoard.ask(null);
    puzzleBoard.el.style.setProperty('--slide', '320ms');
    this.draw();
    $('#puzzle-next').textContent = 'Skip';
    $('#hint').disabled = true;
    sayPuzzle({ title: `${this.now.side === 'w' ? 'White' : 'Black'} to move`, text: 'It’s mate in two. Tap a piece, then where it should go.', score: String(this.now.rating), face: 'thinking' });
    if (this.seen) this.begin();
  },
  begin() { this.later(() => { this.step = 1; this.draw(); this.ask(); }, 700); },
  ask() {
    $('#hint').disabled = false;
    puzzleBoard.ask(this.now.steps[this.step].legal, (from, to) => {
      puzzleBoard.ask(null);
      const answer = this.now.steps[this.step + 1];
      if (from !== answer.from || to !== answer.to) {
        puzzleBoard.show({ board: moved(this.now.steps[this.step].board, from, to), from, to, kind: 'miss', flip: this.now.side === 'b' });
        sayPuzzle({ kind: 'miss', title: 'Not that one', text: 'Have another look.', face: 'concerned' });
        return this.later(() => { this.draw(); this.ask(); }, 900);
      }
      this.step++;
      this.draw('best');
      $('#hint').disabled = true;
      if (this.step === this.now.steps.length - 1) {
        $('#puzzle-next').textContent = 'Next puzzle';
        return sayPuzzle({ kind: 'best', title: `${answer.san}, checkmate!`, text: 'Solved. There are nearly 100,000 more where that came from.', face: 'excited' });
      }
      sayPuzzle({ kind: 'best', title: 'That’s it!', text: 'Now finish it off.', face: 'happy' });
      this.later(() => { this.step++; this.draw(); this.ask(); }, 700);
    });
  },
};

{
  const jump = (to, mode) => { review.play(false); review.halt(); review.go(to, mode); };
  $('#next-key').addEventListener('click', () => jump(review.ply === LAST ? KEYS[0] : KEYS.find((k) => k > review.ply)));
  $('#best').addEventListener('click', () => jump(review.ply, review.mode === 'best' ? '' : 'best'));
  $('#retry').addEventListener('click', () => jump(30, 'retry'));
  $('#board').addEventListener('click', () => review.auto && review.play(false)); // a click stops the show
  // The board lays itself out square by square
  Object.values(board.squares).forEach((sq, i) => sq.style.setProperty('--wait', `${((i % 8) + (i >> 3)) * 30}ms`));
  review.goal = review.ply;
  review.render();
  if (!still.matches) review.play(true);

  $('#puzzle-next').addEventListener('click', () => puzzles.load(puzzles.index + 1));
  $('#hint').addEventListener('click', () => { puzzleBoard.picked = null; puzzleBoard.tap(puzzles.now.steps[puzzles.step + 1].from); });
  puzzles.load(0);
  const tab = (name) => {
    for (const t of ['review', 'puzzles', 'insights', 'openings']) {
      $(`#tab-${t}`).setAttribute('aria-pressed', t === name);
      $(`#view-${t}`).hidden = t !== name;
    }
    $('#whose').hidden = name === 'review' || name === 'puzzles';
    review.play(false);
  };
  $('#tab-review').addEventListener('click', () => tab('review'));
  $('#tab-puzzles').addEventListener('click', () => tab('puzzles'));
  $('#tab-insights').addEventListener('click', () => tab('insights'));
  $('#tab-openings').addEventListener('click', () => tab('openings'));
  // The other side plays its move once you get there
  new IntersectionObserver(([e], watch) => {
    if (!e.isIntersecting) return;
    puzzles.seen = true;
    watch.disconnect();
    puzzles.begin();
  }, { threshold: 0.5 }).observe($('#puzzle-board'));
}

/* ---- Insights and openings, with a real player's numbers ---- */
const percent = ([w, d, l]) => Math.round((100 * w) / (w + d + l));
/** Won, drawn and lost as one bar; a number only where it fits. */
const bar = (wdl) => {
  const all = wdl[0] + wdl[1] + wdl[2];
  const words = ['won', 'drawn', 'lost'];
  return `<span class="wdl" role="img" aria-label="${wdl.map((n, i) => `${n} ${words[i]}`).join(', ')}">${wdl
    .map((n, i) => (n ? `<i class="is-${words[i]}" style="flex-grow:${n}">${n / all > 0.09 ? n : ''}</i>` : ''))
    .join('')}</span>`;
};
{
  $('#results').innerHTML = `<h2>Results</h2><p class="figure"><b>${percent(stats.all)}%</b> won, of ${stats.games} games</p>
    <p>As White</p>${bar(stats.white)}<p>As Black</p>${bar(stats.black)}`;
  $('#top-openings').innerHTML = `<h2>Openings</h2><div class="table">${stats.openings
    .map((o) => `<span>${o.name}</span>${bar(o.wdl)}<b>${percent(o.wdl)}%</b>`).join('')}</div>
    <p class="key"><i class="is-won"></i>Won<i class="is-drawn"></i>Drawn<i class="is-lost"></i>Lost</p>`;
  $('#phases').innerHTML = `<h2>Accuracy by phase</h2>${stats.phases
    .map(([name, n]) => `<p>${name}<b>${n}%</b></p><span class="meter"><i style="width:${n}%"></i></span>`).join('')}`;

  // 80 to 100 percent, oldest game first
  const { average, trend } = stats.accuracy;
  const x = (i) => (100 * i) / (trend.length - 1);
  const y = (v) => 5 * (100 - v);
  const el = $('#trend');
  el.innerHTML = `${[100, 90, 80].map((v) => `<span style="top:${y(v)}%">${v}%</span>`).join('')}
    <div class="plot" role="img" aria-label="Accuracy over the last 20 games, between ${Math.min(...trend)}% and ${Math.max(...trend)}%">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${trend.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/></svg><i></i></div>`;
  const plot = $('.plot', el), dot = $('i', plot), value = $('#trend-value');
  const point = (i, text) => {
    dot.style.left = `${x(i)}%`;
    dot.style.top = `${y(trend[i])}%`;
    value.textContent = `${text.toFixed(1)}%`;
  };
  const rest = () => point(trend.length - 1, average);
  plot.addEventListener('pointermove', (e) => {
    const r = plot.getBoundingClientRect();
    const i = Math.max(0, Math.min(trend.length - 1, Math.round(((e.clientX - r.left) / r.width) * (trend.length - 1))));
    point(i, trend[i]);
  });
  plot.addEventListener('pointerleave', rest);
  rest();
}
{
  const openings = new Board($('#openings-board'));
  let line = [];
  const at = (l) => stats.tree[l.join(' ')];
  const show = (next) => {
    line = next;
    const last = line.length && at(line.slice(0, -1)).moves.find((m) => m.san === line[line.length - 1]);
    const { name, moves } = at(line) ?? { name: at(line.slice(0, -1)).name, moves: [] };
    openings.show(last || { board: data.start });
    $('#line-name').textContent = name || (line.length ? 'Opening moves' : 'Starting position');
    $('#line-moves').textContent = line.length
      ? line.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ')
      : 'Pick a move to see how it went.';
    $('#replies').innerHTML = moves.length
      ? moves.map((m) => `<button type="button" data-san="${m.san}"><b>${m.san}</b>${bar(m.wdl)}<span>${percent(m.wdl)}%</span></button>`).join('')
      : '<p>Fewer than five games went further.</p>';
    $('#line-back').disabled = $('#line-start').disabled = !line.length;
    const legal = {};
    for (const m of moves) (legal[m.from] ??= []).push(m.to);
    openings.ask(moves.length ? legal : null, (from, to) => show([...line, moves.find((m) => m.from === from && m.to === to).san]));
  };
  $('#replies').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    show([...line, b.dataset.san]);
    $('#replies button')?.focus({ preventScroll: true });
  });
  $('#line-back').addEventListener('click', () => show(line.slice(0, -1)));
  $('#line-start').addEventListener('click', () => show([]));
  show([]);
}

/* ---- Install guide ---- */
{
  const dialog = $('#install');
  const steps = $$('.steps li');
  const ua = navigator.userAgent;
  const mac = /Mac OS X/.test(ua) && !/iPhone|iPad/.test(ua);
  const phone = /Android|iPhone|iPad|Mobile/.test(ua) || (mac && navigator.maxTouchPoints > 1);
  const browser = /Edg\//.test(ua) ? 'edge' : /OPR\//.test(ua) ? 'opera' : navigator.brave ? 'brave' : 'chrome';
  const supported = /Chrome\//.test(ua);
  let at = 0;
  let downloading = false;

  // Dims each screenshot except for the part to click, numbered when there are two.
  for (const f of $$('[data-spots]')) {
    const spots = f.dataset.spots.split(';').map((s) => s.split(',').map(Number));
    const box = ([x, y, w, h], r = 1.6) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
    // Small targets get a closer look, zoomed toward their corner
    f.style.setProperty('--zoom', f.dataset.zoom ?? 1);
    f.style.setProperty('--from', `${spots[0][0] < 100 ? 0 : 100}% 0`);
    $('.shot', f).insertAdjacentHTML('beforeend', `<svg viewBox="0 0 200 100" aria-hidden="true">
      <path class="dim" fill-rule="evenodd" d="M0 0h200v100H0z${spots.map((s) => box(s)).join('')}"/>
      ${spots.map((s) => `<path class="spot" d="${box(s)}"/>`).join('')}
      ${spots.length > 1 ? spots.map(([x, y, w, h], i) => {
        // Beside the box, on whichever side has room
        const cx = x < 100 ? x + w + 7 : x - 7;
        return `<circle cx="${cx}" cy="${y + Math.min(h / 2, 10)}" r="4.6"/><text x="${cx}" y="${y + Math.min(h / 2, 10) + 1.9}">${i + 1}</text>`;
      }).join('') : ''}</svg>`);
  }
  $('#ext-url').textContent = `${browser}://extensions`;
  $('#edge-tip').hidden = browser !== 'edge';
  for (const el of $$('[data-os]')) el.hidden = el.dataset.os !== (mac ? 'mac' : 'win');
  if (mac) $('#pick-folder').textContent = 'Select';
  const warn = $('#install-warn');
  warn.hidden = supported && !phone;
  warn.textContent = phone
    ? 'You’re on a phone or tablet. Freemium only works on a computer, so open this page there to install it.'
    : 'You’ll need Chrome, Edge, Brave or Opera. Freemium doesn’t work in this browser.';

  $('#dots').innerHTML = steps.map((_, i) => `<button type="button" aria-label="Step ${i + 1}"></button>`).join('');
  const dots = $$('#dots button');
  dots.forEach((d, i) => d.addEventListener('click', () => show(i)));

  const show = (n) => {
    at = Math.max(0, Math.min(steps.length - 1, n));
    steps.forEach((s, i) => s.classList.toggle('is-on', i === at));
    $('#step-count').textContent = `${downloading && at === 0 ? 'Downloading now. ' : ''}Step ${at + 1} of ${steps.length}`;
    dots.forEach((d, i) => d.setAttribute('aria-current', i === at ? 'step' : 'false'));
    $('#step-back').disabled = at === 0;
    $('#step-next').textContent = at === steps.length - 1 ? 'Done' : 'Next';
    dialog.scrollTop = 0;
  };
  const open = (started) => {
    downloading = started;
    show(0);
    dialog.showModal();
    $('#step-next').focus({ preventScroll: true });
  };
  for (const a of $$('.js-download')) a.addEventListener('click', (e) => {
    if (phone) e.preventDefault();
    open(!phone);
  });
  for (const b of $$('.js-install')) b.addEventListener('click', () => open(false));
  $('#step-next').addEventListener('click', () => (at === steps.length - 1 ? dialog.close() : show(at + 1)));
  $('#step-back').addEventListener('click', () => show(at - 1));
  $('#install-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') show(at + 1);
    if (e.key === 'ArrowLeft') show(at - 1);
  });
  $('#copy-url').addEventListener('click', async (e) => {
    const button = e.currentTarget;
    try {
      await navigator.clipboard.writeText($('#ext-url').textContent);
      button.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren($('#ext-url'));
      button.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => (button.textContent = 'Copy'), 2000);
  });
}
