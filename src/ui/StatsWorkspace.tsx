import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { lookupOpeningByFen } from '@/analysis/eco-book';
import type { EngineClient } from '@/engine/engine-client';
import { checkGame, saveCheck, savedChecks } from '@/insights/check-game';
import { explore, indexPositions, loadGames, PlayerNotFound, type PlayedGame, type TimeClass } from '@/insights/games';
import {
  accuracyTrend,
  averageAccuracy,
  countResults,
  DAY_PARTS,
  dayPart,
  endingShares,
  groupResults,
  OPPONENT_GROUPS,
  opponentGroup,
  phaseAccuracy,
  tacticShares,
  totalOf,
  weekday,
  WEEKDAYS,
  type CheckedGame,
} from '@/insights/stats';
import { DEFAULT_SETTINGS, REVIEW_HASH } from '@/shared/constants';
import type { LiveBoardTheme, OpenReviewSettings, PieceColor, ResolvedBoardThemeId } from '@/shared/types';
import { loadSettings, saveSettings, watchSettings } from '@/storage/settings';
import { NEO_PIECE_BASE, PieceSetContext } from '@/ui/assets/pieces';
import { detectSoundBase, pickSoundForSan, playChessSound, setSampleSoundBase, setSoundVolume } from '@/ui/audio/sound';
import { ChessBoard } from '@/ui/components/ChessBoard';
import { FeatureIcon } from '@/ui/components/FeatureIcon';
import { Icon } from '@/ui/components/Icons';
import { PercentBars, ResultBar, ResultKey, ResultRows, TrendChart } from '@/ui/components/StatCharts';

export type StatsPage = 'insights' | 'openings';

interface StatsWorkspaceProps {
  page: StatsPage;
  engineClient: EngineClient;
  detectedBoardTheme: ResolvedBoardThemeId;
  liveTheme?: LiveBoardTheme;
  /** Who is signed in, if the page says. */
  signedInAs?: string;
  onOpen: (page: StatsPage) => void;
  onClose?: () => void;
}

const PERIODS = [
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
  [365, 'Last year'],
] as const;
const PERIOD_WORDS: Record<number, string> = { 30: '30 days', 90: '90 days', 365: 'year' };

type Filter = 'all' | TimeClass;
const FILTERS: Array<[Filter, string]> = [
  ['all', 'All games'],
  ['rapid', 'Rapid'],
  ['blitz', 'Blitz'],
  ['bullet', 'Bullet'],
  ['daily', 'Daily'],
];

const TABS = ['Overview', 'Openings', 'Phases', 'Tactics', 'Time', 'Opponents'] as const;
type Tab = (typeof TABS)[number];

/** Games checked with Stockfish without being asked, and with each press of the button after that. */
const BATCH = 20;

/** Kept between openings of the pages, so going from one to the other changes nothing. */
let lastChoice: { days: number; filter: Filter } = { days: 90, filter: 'all' };

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

function usePlayerGames(player: string, days: number) {
  const [games, setGames] = useState<PlayedGame[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!player) return;
    const stop = new AbortController();
    setState('loading');
    setGames([]);
    loadGames(player, days, setGames, stop.signal)
      .then((all) => {
        setGames(all);
        setState('ready');
      })
      .catch((err: unknown) => {
        if (stop.signal.aborted) return;
        setState(err instanceof PlayerNotFound ? 'not-found' : 'error');
      });
    return () => stop.abort();
  }, [player, days, attempt]);
  return { games, state, retry: () => setAttempt((n) => n + 1) };
}

export const StatsWorkspace: React.FC<StatsWorkspaceProps> = (props) => {
  const { page, engineClient, detectedBoardTheme, liveTheme, signedInAs, onOpen, onClose } = props;
  const [settings, setSettings] = useState<OpenReviewSettings>(DEFAULT_SETTINGS);
  /** Null until settings are read, so the name form doesn't flash up. */
  const [player, setPlayer] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [choice, setChoice] = useState(lastChoice);

  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      setPlayer(s.playerName || signedInAs || '');
    });
    setSampleSoundBase(detectSoundBase());
    return watchSettings(setSettings);
  }, [signedInAs]);
  useEffect(() => setSoundVolume(settings.soundVolume), [settings.soundVolume]);

  const choose = (next: Partial<typeof lastChoice>) => {
    lastChoice = { ...lastChoice, ...next };
    setChoice(lastChoice);
  };

  const { games, state, retry } = usePlayerGames(player ?? '', choice.days);
  const shown = useMemo(
    () => (choice.filter === 'all' ? games : games.filter((g) => g.timeClass === choice.filter)),
    [games, choice.filter],
  );

  const pickPlayer = (name: string) => {
    setNaming(false);
    setPlayer(name);
    // The signed-in player is the default, so only somebody else is remembered.
    const own = name.toLowerCase() === signedInAs?.toLowerCase();
    void saveSettings({ playerName: own ? '' : name }).catch(() => {});
  };

  if (player === null) return <div className="or-stats" />;

  const askName = naming || !player || state === 'not-found';
  const filterName = choice.filter === 'all' ? '' : `${choice.filter} `;
  let notice: React.ReactNode = null;
  if (askName) {
    notice = (
      <NameForm
        initial={player}
        error={state === 'not-found' && !naming ? `There’s no Chess.com player called ${player}.` : ''}
        onSubmit={pickPlayer}
      />
    );
  } else if (state === 'error') {
    notice = (
      <div className="or-stats-notice">
        <p>Your games couldn’t be loaded from Chess.com.</p>
        <button type="button" className="or-btn-secondary" onClick={retry}>
          Try again
        </button>
      </div>
    );
  } else if (shown.length === 0) {
    notice = (
      <div className="or-stats-notice" role="status">
        <p>
          {state === 'loading'
            ? 'Loading your games…'
            : `No ${filterName}games in the last ${PERIOD_WORDS[choice.days]}.`}
        </p>
        {state === 'ready' && choice.days < 365 && (
          <button type="button" className="or-btn-secondary" onClick={() => choose({ days: 365 })}>
            Look back a year
          </button>
        )}
      </div>
    );
  }

  const filters = !askName && (
    <div className="or-stats-filters">
      <select aria-label="Time control" value={choice.filter} onChange={(e) => choose({ filter: e.target.value as Filter })}>
        {FILTERS.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <select aria-label="Period" value={choice.days} onChange={(e) => choose({ days: Number(e.target.value) })}>
        {PERIODS.map(([days, name]) => (
          <option key={days} value={days}>
            {name}
          </option>
        ))}
      </select>
      <button type="button" className="or-stats-player" onClick={() => setNaming(true)} title="See another player">
        {player}
      </button>
    </div>
  );

  const shared = { games: shown, loading: state === 'loading', notice, filters, settings, onClose };
  return page === 'insights' ? (
    <Insights {...shared} engineClient={engineClient} onExplore={() => onOpen('openings')} />
  ) : (
    <PieceSetContext.Provider value={settings.pieceSet === 'auto' ? (liveTheme?.pieceBaseUrl ?? NEO_PIECE_BASE) : null}>
      <Openings
        {...shared}
        themeId={settings.boardTheme === 'auto' ? detectedBoardTheme : settings.boardTheme}
        live={settings.boardTheme === 'auto' ? liveTheme : undefined}
      />
    </PieceSetContext.Provider>
  );
};

interface PageProps {
  games: PlayedGame[];
  loading: boolean;
  notice: React.ReactNode;
  filters: React.ReactNode;
  settings: OpenReviewSettings;
  onClose?: () => void;
}

const plural = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`;

const FreeTag = () => (
  <span className="or-pz-free" title="Made by Freemium from your own games">
    Free
  </span>
);

const CloseButton: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <button type="button" className="or-icon-btn or-stats-close" onClick={onClose} title="Return to Chess.com" aria-label="Return to Chess.com">
    <Icon name="close" size={22} />
  </button>
);

const NameForm: React.FC<{ initial: string; error: string; onSubmit: (name: string) => void }> = ({ initial, error, onSubmit }) => {
  const [name, setName] = useState(initial);
  return (
    <form
      className="or-stats-notice"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit(name.trim());
      }}
    >
      <label htmlFor="or-player">Your Chess.com username</label>
      <input
        id="or-player"
        value={name}
        onChange={(e) => setName(e.target.value)}
        // Chess.com has one-key shortcuts that must not fire while typing
        onKeyDown={(e) => e.stopPropagation()}
        autoComplete="off"
        spellCheck={false}
        autoFocus
      />
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="or-btn-primary" disabled={!name.trim()}>
        Show games
      </button>
    </form>
  );
};

/* ==== Insights ==== */

const Card: React.FC<{ title: string; side?: React.ReactNode; wide?: boolean; children: React.ReactNode }> = ({ title, side, wide, children }) => (
  <section className={`or-stat-card${wide ? ' is-wide' : ''}`}>
    <header>
      <h2>{title}</h2>
      {side && <span>{side}</span>}
    </header>
    {children}
  </section>
);

/** Checks the newest `want` games with Stockfish, one after another, and remembers the results. */
function useChecks(engine: EngineClient, games: PlayedGame[], loading: boolean, settings: OpenReviewSettings, want: number) {
  const [checks, setChecks] = useState<Map<string, CheckedGame>>(new Map());
  // Busy from the start, until the saved results have been read
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const latest = useRef(settings);
  latest.current = settings;

  useEffect(() => {
    if (loading) return;
    const stop = new AbortController();
    setFailed(false);
    setBusy(true);
    void (async () => {
      const known = await savedChecks(games);
      if (stop.signal.aborted) return;
      setChecks(new Map(known));
      const todo = games.slice(0, want).filter((g) => !known.has(g.id));
      let misses = 0;
      for (const game of todo) {
        try {
          const check = await checkGame(engine, game, latest.current, stop.signal);
          misses = 0;
          void saveCheck(game, check);
          known.set(game.id, check);
          setChecks(new Map(known));
        } catch {
          if (stop.signal.aborted) return;
          // One odd game is skipped; several in a row means the engine itself isn't working.
          if (++misses >= 3) {
            setFailed(true);
            break;
          }
        }
      }
      if (!stop.signal.aborted) setBusy(false);
    })();
    return () => stop.abort();
  }, [engine, games, loading, want]);

  return { checks, busy, failed };
}

const Insights: React.FC<PageProps & { engineClient: EngineClient; onExplore: () => void }> = ({
  games,
  loading,
  notice,
  filters,
  settings,
  onClose,
  engineClient,
  onExplore,
}) => {
  const [tab, setTab] = useState<Tab>('Overview');
  const [want, setWant] = useState(BATCH);
  const { checks, busy, failed } = useChecks(engineClient, games, loading, settings, want);

  const checked = useMemo(() => games.flatMap((g) => checks.get(g.id) ?? []), [games, checks]);
  const results = useMemo(() => countResults(games), [games]);
  const trend = useMemo(() => accuracyTrend(games, checks), [games, checks]);
  const phases = useMemo(() => phaseAccuracy(checked), [checked]);
  const tactics = useMemo(() => tacticShares(checked), [checked]);
  const byOpening = (list: PlayedGame[], max: number) => groupResults(list, (g) => g.opening).slice(0, max);
  const goal = Math.min(want, games.length);

  const progress = (
    <div className="or-stat-check" role="status">
      {failed ? (
        <span>Stockfish stopped, so some games are missing. Reload the page to try again.</span>
      ) : busy ? (
        <>
          <span>
            Checking your games: {Math.min(checked.length, goal)} of {goal}
          </span>
          <span className="or-stat-track">
            <i style={{ width: `${(100 * Math.min(checked.length, goal)) / goal}%` }} />
          </span>
        </>
      ) : (
        <>
          <span>
            From {checked.length === games.length ? 'all' : `your last ${checked.length} of`} {plural(games.length)}
          </span>
          {checked.length < games.length && !loading && (
            <button type="button" className="or-stat-more" onClick={() => setWant(checked.length + BATCH)}>
              Check {Math.min(BATCH, games.length - checked.length)} more
            </button>
          )}
        </>
      )}
    </div>
  );
  const waiting = <p className="or-stat-empty">{busy || loading ? 'This fills in as your games are checked.' : 'Nothing to show for these games yet.'}</p>;
  const overall = averageAccuracy(checked);

  const accuracyCard = (
    <Card title="Accuracy" side={overall !== null && <b>{overall.toFixed(1)}%</b>}>
      {trend.length > 1 ? <TrendChart points={trend} /> : waiting}
      {progress}
    </Card>
  );
  const phaseCard = <Card title="Accuracy by phase">{phases.length > 0 ? <PercentBars rows={phases.map((p) => ({ ...p, note: plural(p.games) }))} /> : waiting}</Card>;
  const endings = (outcome: 'won' | 'lost', title: string) => {
    const list = games.filter((g) => g.outcome === outcome);
    return (
      <Card title={title}>
        {list.length > 0 ? (
          <PercentBars rows={endingShares(list).filter((e) => e.percent >= 1).map((e) => ({ ...e, note: plural(e.count) }))} />
        ) : (
          <p className="or-stat-empty">None in this period.</p>
        )}
      </Card>
    );
  };
  const side = (color: PieceColor) => games.filter((g) => g.color === color);
  const sideCard = (color: PieceColor, title: string) => {
    const list = side(color);
    return (
      <Card title={title} side={plural(list.length)}>
        <ResultRows rows={byOpening(list, 10)} />
      </Card>
    );
  };

  const views: Record<Tab, () => React.ReactNode> = {
    Overview: () => (
      <div className="or-stat-grid is-uneven">
        {accuracyCard}
        <Card title="Results">
          <div className="or-stat-figure">
            {Math.round((100 * results[0]) / games.length)}%<span>won, of {plural(games.length)}</span>
          </div>
          <p className="or-stat-label">As White</p>
          <ResultBar wdl={countResults(side('w'))} />
          <p className="or-stat-label">As Black</p>
          <ResultBar wdl={countResults(side('b'))} />
          <ResultKey />
        </Card>
        <Card
          title="Your openings"
          side={
            <button type="button" className="or-stat-more" onClick={onExplore}>
              Explore them
            </button>
          }
        >
          <ResultRows rows={byOpening(games, 5)} />
        </Card>
        {phaseCard}
      </div>
    ),
    Openings: () => (
      <div className="or-stat-grid">
        {sideCard('w', 'As White')}
        {sideCard('b', 'As Black')}
      </div>
    ),
    Phases: () => (
      <div className="or-stat-grid">
        <Card title="Accuracy by phase" wide>
          {phases.length > 0 ? <PercentBars rows={phases.map((p) => ({ ...p, note: plural(p.games) }))} /> : waiting}
          {progress}
        </Card>
        {endings('won', 'How you win')}
        {endings('lost', 'How you lose')}
      </div>
    ),
    Tactics: () => (
      <div className="or-stat-grid">
        <Card title="Tactics you found" side="Share of chances taken" wide>
          {tactics.length > 0 ? (
            <PercentBars rows={tactics.map((t) => ({ ...t, note: `${t.taken} of ${t.chances}` }))} />
          ) : (
            waiting
          )}
          {progress}
        </Card>
      </div>
    ),
    Time: () => (
      <div className="or-stat-grid">
        <Card title="By time of day">
          <ResultRows rows={groupResults(games, (g) => dayPart(g.endedAt), DAY_PARTS)} />
        </Card>
        <Card title="By day of the week">
          <ResultRows rows={groupResults(games, (g) => weekday(g.endedAt), WEEKDAYS)} />
        </Card>
      </div>
    ),
    Opponents: () => (
      <div className="or-stat-grid">
        <Card title="By opponent rating" wide>
          <ResultRows rows={groupResults(games, opponentGroup, OPPONENT_GROUPS)} />
        </Card>
      </div>
    ),
  };

  return (
    <div className="or-stats">
      <div className="or-stats-page">
        <header className="or-stats-head">
          <FeatureIcon name="rating-stats" size={36} />
          <h1>Insights</h1>
          <FreeTag />
          {filters}
          {onClose && <CloseButton onClose={onClose} />}
        </header>
        {notice ?? (
          <>
            <div className="or-stats-tabs" role="tablist">
              {TABS.map((t) => (
                <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div key={tab} className="or-stats-view" role="tabpanel">
              {views[tab]()}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ==== Openings ==== */

const DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const OUTCOME_NAME = { won: 'Won', drawn: 'Drew', lost: 'Lost' } as const;

const Openings: React.FC<PageProps & { themeId: ResolvedBoardThemeId; live?: LiveBoardTheme }> = ({
  games,
  notice,
  filters,
  settings,
  onClose,
  themeId,
  live,
}) => {
  const [side, setSide] = useState<PieceColor>('w');
  const [line, setLine] = useState<string[]>([]);
  /** Goes up once other move orders have been worked out, to count them in. */
  const [indexed, setIndexed] = useState(0);

  const mine = useMemo(() => games.filter((g) => g.color === side), [games, side]);
  useEffect(() => {
    const stop = new AbortController();
    void indexPositions(mine, stop.signal).then(() => !stop.signal.aborted && setIndexed((n) => n + 1));
    return () => stop.abort();
  }, [mine]);

  const { fen, lastMove, name } = useMemo(() => {
    const chess = new Chess();
    let opening = '';
    for (const san of line) {
      chess.move(san);
      opening = lookupOpeningByFen(chess.fen())?.name ?? opening;
    }
    const last = chess.history({ verbose: true }).at(-1);
    return { fen: chess.fen(), lastMove: last ? { from: last.from, to: last.to } : null, name: opening };
  }, [line]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `indexed` changes what explore() knows
  const moves = useMemo(() => explore(mine, line), [mine, line, indexed]);
  const here = useMemo(() => mine.filter((g) => line.every((san, i) => g.sans[i] === san)), [mine, line]);

  const play = useCallback(
    (san: string) => {
      setLine((l) => [...l, san]);
      playChessSound(pickSoundForSan(san), settings.soundEnabled);
    },
    [settings.soundEnabled],
  );
  const attempt = (from: string, to: string, promotion?: string) => {
    try {
      play(new Chess(fen).move({ from, to, promotion }).san);
    } catch {
      // Not a legal move: the piece goes back
    }
  };
  const back = useCallback(() => setLine((l) => l.slice(0, -1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' || (e.composedPath()[0] as HTMLElement).matches?.('input, select')) return;
      back();
      e.preventDefault();
      e.stopPropagation(); // Chess.com's own board must not react as well
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [back]);

  const text = line.map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`)).join(' ');

  return (
    <div className="or-workspace is-puzzles is-openings">
      <div className="or-board-column">
        <div className="or-board-stage">
          <ChessBoard
            key={side}
            fen={fen}
            flipped={side === 'b'}
            themeId={themeId}
            lastMove={lastMove}
            interactive={!notice}
            onMoveAttempt={attempt}
            boardImageUrl={live?.boardImageUrl}
            coordLight={live?.coordLight}
            coordDark={live?.coordDark}
            highlightColor={live?.highlightColor}
          />
        </div>
      </div>
      <aside className="or-panel" aria-label="Openings">
        <header className="or-pz-header">
          {onClose && (
            <button type="button" className="or-pz-back" onClick={onClose} title="Return to Chess.com" aria-label="Return to Chess.com">
              <Icon name="arrowLeft" size={20} />
            </button>
          )}
          <FeatureIcon name="book-open-knight" size={36} />
          <h1>Openings</h1>
          <FreeTag />
        </header>
        <div className="or-panel-body or-op-body">
          {filters}
          {notice ?? (
            <>
              <div className="or-op-sides" role="group" aria-label="Your colour">
                {(['w', 'b'] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={side === c} onClick={() => (setSide(c), setLine([]))}>
                    <i className={`is-${c}`} />
                    {c === 'w' ? 'As White' : 'As Black'}
                  </button>
                ))}
              </div>
              <div className="or-op-name">
                <h2>{name || 'Starting position'}</h2>
                <p>{text || 'Play a move or pick one below.'}</p>
              </div>
              {moves.length > 0 ? (
                <div className="or-op-moves">
                  {moves.map((m) => (
                    <button key={m.san} type="button" onClick={() => play(m.san)}>
                      <b>{m.san}</b>
                      <span title="Games">{totalOf(m.wdl)}</span>
                      <ResultBar wdl={m.wdl} />
                    </button>
                  ))}
                  <ResultKey />
                </div>
              ) : (
                <p className="or-stat-empty">{here.length > 0 ? 'Your games end here.' : 'You haven’t played this line yet.'}</p>
              )}
              {line.length > 0 && here.length > 0 && (
                <div className="or-op-games">
                  <h3>Your latest games here</h3>
                  {here.slice(0, 5).map((g) => (
                    <a key={g.id} href={`${g.url}${REVIEW_HASH}`} title="Open the game with its review" target="_blank" rel="noreferrer">
                      <span>{g.color === 'w' ? g.black : g.white}</span>
                      <span>{OUTCOME_NAME[g.outcome]}</span>
                      <span>{DATE.format(g.endedAt)}</span>
                    </a>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        {!notice && (
          <div className="or-panel-footer or-op-foot">
            <button type="button" className="or-btn-secondary" onClick={back} disabled={line.length === 0} title="Back (←)">
              Back
            </button>
            <button type="button" className="or-btn-secondary" onClick={() => setLine([])} disabled={line.length === 0}>
              Start over
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
