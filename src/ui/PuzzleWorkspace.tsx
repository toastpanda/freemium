import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EngineClient } from '@/engine/engine-client';
import { explainText, hintText, mainTheme, promptText, solvedText } from '@/puzzles/puzzle-coach';
import {
  loadProgress,
  NEW_PROGRESS,
  recordOutcome,
  recordRush,
  saveProgress,
  type PuzzleProgress,
} from '@/puzzles/progress';
import { levelFor, levelsToPromotion, rankFor } from '@/puzzles/levels';
import type { Puzzle } from '@/puzzles/puzzle';
import { ratingChange } from '@/puzzles/rating';
import { localDay, RUSH_MODES, RUSH_STRIKES, rushRating, type RushMode } from '@/puzzles/rush';
import { judgeMove, playUci, solutionLine, solverColor, type PuzzlePosition } from '@/puzzles/solver';
import type { PuzzleSource } from '@/puzzles/source';
import { PUZZLE_THEMES, THEME_GROUPS, themeById } from '@/puzzles/themes';
import { DEFAULT_SETTINGS } from '@/shared/constants';
import type {
  LiveBoardTheme,
  OpenReviewSettings,
  PositionEval,
  ResolvedBoardThemeId,
  VariationState,
} from '@/shared/types';
import { loadSettings, saveSettings, watchSettings } from '@/storage/settings';
import { VerdictIcon } from '@/ui/assets/badges';
import { CoachAvatar, CoachContext, type CoachExpression } from '@/ui/assets/coach-avatar';
import { NEO_PIECE_BASE, PIECE_NAMES, PieceSetContext } from '@/ui/assets/pieces';
import {
  detectSoundBase,
  pickSoundForSan,
  playChessSound,
  setSampleSoundBase,
  setSoundVolume,
} from '@/ui/audio/sound';
import { AnalysisTab } from '@/ui/components/AnalysisTab';
import {
  BoardCelebration,
  CELEBRATION_MS,
  isStreakMilestone,
  type Celebration,
} from '@/ui/components/BoardCelebration';
import { BoardControls } from '@/ui/components/BoardControls';
import { ARROW_USER, ChessBoard, PUZZLE_HINT_TINT } from '@/ui/components/ChessBoard';
import { FeatureIcon, type FeatureIconName } from '@/ui/components/FeatureIcon';
import { Icon } from '@/ui/components/Icons';
import { PuzzlePath } from '@/ui/components/PuzzlePath';
import { SettingsModal } from '@/ui/components/SettingsModal';
import { FLY_MS, flyPoints, reducedMotion, useCountUp } from '@/ui/puzzle-effects';

export type PuzzleEntry = 'menu' | 'rated' | 'rush' | 'custom';

type Screen = 'menu' | 'rated' | 'customSetup' | 'custom' | 'rushSetup' | 'rush' | 'rushOver' | 'rushReview';

/** Where the current puzzle stands. */
type Phase =
  | 'loading'
  | 'none' // nothing matches the filters
  | 'error'
  | 'intro' // before the opponent's first move
  | 'solving'
  | 'reply' // right so far; the opponent is about to answer
  | 'wrong'
  | 'solved'
  | 'shown'; // solution shown

interface Board {
  puzzle: Puzzle;
  line: PuzzlePosition[];
  /** Moves of the solution on the board. */
  step: number;
  /** A position off the solution: your wrong move, or a different mate. */
  aside: PuzzlePosition | null;
}

interface RushRun {
  mode: RushMode;
  results: Array<{ puzzle: Puzzle; solved: boolean }>;
  endsAt: number | null;
}

interface CustomFilter {
  themes: string[];
  min: number;
  max: number;
  failedOnly: boolean;
}

const START_POSITION = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LEVELS = [
  { label: 'New', rating: 400 },
  { label: 'Beginner', rating: 800 },
  { label: 'Intermediate', rating: 1200 },
  { label: 'Advanced', rating: 1600 },
  { label: 'Expert', rating: 2000 },
];
const INTRO_MS = 550;
const REPLY_MS = 420;
const SOLUTION_STEP_MS = 1000;

/** What the road leads to next. */
function promotionText(level: number): string {
  const left = levelsToPromotion(level);
  if (!left) return 'You made it all the way to king. Ready for more?';
  return `${left} ${left === 1 ? 'level' : 'levels'} until you’re promoted to ${PIECE_NAMES[rankFor(level + left)]}.`;
}

const TITLES: Record<Screen, { title: string; icon: FeatureIconName }> = {
  menu: { title: 'Puzzles', icon: 'puzzle-piece' },
  rated: { title: 'Puzzles', icon: 'puzzle-piece' },
  customSetup: { title: 'Custom Puzzles', icon: 'book-open-knight' },
  custom: { title: 'Custom Puzzles', icon: 'book-open-knight' },
  rushSetup: { title: 'Puzzle Rush', icon: 'puzzle-rush' },
  rush: { title: 'Puzzle Rush', icon: 'puzzle-rush' },
  rushOver: { title: 'Puzzle Rush', icon: 'puzzle-rush' },
  rushReview: { title: 'Puzzle Rush', icon: 'puzzle-rush' },
};

const BACK_TO: Record<Screen, Screen | null> = {
  menu: null,
  rated: 'menu',
  customSetup: 'menu',
  custom: 'customSetup',
  rushSetup: 'menu',
  rush: 'rushSetup',
  rushOver: 'rushSetup',
  rushReview: 'rushOver',
};

const ENTRY_SCREEN: Record<PuzzleEntry, Screen> = {
  menu: 'menu',
  rated: 'rated',
  rush: 'rushSetup',
  custom: 'customSetup',
};

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const isPlaying = (s: Screen) => s === 'rated' || s === 'custom' || s === 'rush' || s === 'rushReview';

export interface PuzzleWorkspaceProps {
  engineClient: EngineClient;
  source: PuzzleSource;
  entry?: PuzzleEntry;
  detectedBoardTheme: ResolvedBoardThemeId;
  liveTheme?: LiveBoardTheme;
  onClose?: () => void;
  mode: 'extension' | 'playground';
}

export const PuzzleWorkspace: React.FC<PuzzleWorkspaceProps> = ({
  engineClient,
  source,
  entry = 'menu',
  detectedBoardTheme,
  liveTheme,
  onClose,
  mode,
}) => {
  const [settings, setSettings] = useState<OpenReviewSettings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [progress, setProgressState] = useState<PuzzleProgress | null>(null);
  const progressRef = useRef<PuzzleProgress>(NEW_PROGRESS);

  const [screen, setScreen] = useState<Screen>(ENTRY_SCREEN[entry]);
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const [phase, setPhase] = useState<Phase>('loading');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [board, setBoard] = useState<Board | null>(null);
  const boardRef = useRef(board);
  boardRef.current = board;
  /** Looking back through the moves: index into the line, or null for the current position. */
  const [view, setView] = useState<number | null>(null);
  const [hint, setHint] = useState<0 | 1 | 2>(0);
  const [flipped, setFlipped] = useState(false);

  /** Set once this puzzle's result is recorded; retries don't count again. */
  const [result, setResult] = useState<{ solved: boolean; change: number | null; assisted: boolean } | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  const startedAt = useRef<number | null>(null);
  /** A hint on any move of this puzzle, even though each move starts without one showing. */
  const hinted = useRef(false);
  const [seconds, setSeconds] = useState(0);

  const [filter, setFilter] = useState<CustomFilter>({ themes: [], min: 400, max: 1400, failedOnly: false });
  const [rushMode, setRushMode] = useState<RushMode>('5min');
  const [rush, setRush] = useState<RushRun | null>(null);
  const rushRef = useRef(rush);
  rushRef.current = rush;
  const [rushLeft, setRushLeft] = useState<number | null>(null);

  const [analysis, setAnalysis] = useState<VariationState | null>(null);
  const [liveEval, setLiveEval] = useState<PositionEval | null>(null);
  const [liveEvalStalled, setLiveEvalStalled] = useState(false);

  // ---- Celebrations: points fly to the level bar, then it fills, then a level-up or streak -------
  const rootRef = useRef<HTMLDivElement>(null);
  const [party, setParty] = useState<Celebration | null>(null);
  /** What the level bar shows. It lags behind the real points until they have landed. */
  const [barPoints, setBarPoints] = useState(0);
  const [barFull, setBarFull] = useState(false);
  const shownLevel = useRef<number | null>(null);
  const ratingShown = useCountUp(progress?.rating ?? 0);
  const points = progress?.points ?? 0;
  const barPointsRef = useRef(0);
  barPointsRef.current = barPoints;
  const puzzleId = board?.puzzle.id ?? null;

  useEffect(() => {
    const settle = () => {
      setBarFull(false);
      setBarPoints(points);
    };
    setParty(null);
    const root = rootRef.current;
    const track = root?.querySelector('.or-pz-level-track');
    const won = resultRef.current?.solved ?? false;
    if (!won || !root || !track || points <= barPointsRef.current) {
      settle();
      return;
    }
    const levelUp = levelFor(points).level > levelFor(barPointsRef.current).level;
    const streak = progressRef.current.streak;
    const milestone = resultRef.current?.change != null && !resultRef.current.assisted && isStreakMilestone(streak);
    if (reducedMotion()) {
      settle();
      return;
    }
    const badge = root.querySelector('.or-board-badge');
    const stopFlying = badge ? flyPoints(root, badge, track) : () => {};
    const ids: number[] = [];
    const at = (ms: number, run: () => void) => ids.push(window.setTimeout(run, ms));
    at(FLY_MS, () => (levelUp ? setBarFull(true) : settle()));
    if (levelUp) at(FLY_MS + 380, settle);
    if (levelUp || milestone) {
      const start = FLY_MS + (levelUp ? 380 : 0);
      at(start, () =>
        setParty(levelUp ? { kind: 'level', value: levelFor(points).level } : { kind: 'streak', value: streak }),
      );
      at(start + CELEBRATION_MS, () => setParty(null));
    }
    return () => {
      stopFlying();
      ids.forEach((id) => window.clearTimeout(id));
    };
    // A new puzzle or another screen ends whatever is still playing.
  }, [points, puzzleId, screen]);

  // ---- Setup ------------------------------------------------------------------------------------
  useEffect(() => {
    let live = true;
    void loadSettings().then((s) => live && setSettings(s));
    const unwatch = watchSettings(setSettings);
    void loadProgress().then((p) => {
      if (!live) return;
      progressRef.current = p;
      setProgressState(p);
      setFilter((f) => ({
        ...f,
        min: Math.max(400, Math.round((p.rating - 300) / 100) * 100),
        max: Math.round((p.rating + 300) / 100) * 100,
      }));
    });
    setSampleSoundBase(detectSoundBase());
    return () => {
      live = false;
      unwatch();
    };
  }, []);
  useEffect(() => setSoundVolume(settings.soundVolume), [settings.soundVolume]);

  const updateProgress = useCallback((next: PuzzleProgress) => {
    progressRef.current = next;
    setProgressState(next);
    void saveProgress(next);
  }, []);

  const handleSaveSettings = useCallback(async (patch: Partial<OpenReviewSettings>) => {
    setSettings(await saveSettings(patch));
  }, []);

  const soundOn = useRef(settings.soundEnabled);
  soundOn.current = settings.soundEnabled;
  const moveSound = useCallback((san: string | undefined, opponent = false) => {
    const sound = pickSoundForSan(san ?? '');
    playChessSound(sound === 'move' && opponent ? 'moveOpponent' : sound, soundOn.current);
  }, []);

  // ---- Timers: everything scheduled belongs to one puzzle and stops when it does ----------------
  const timers = useRef<number[]>([]);
  const stopTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms));
  }, []);
  useEffect(() => stopTimers, [stopTimers]);

  // ---- Playing a puzzle -------------------------------------------------------------------------
  const place = useCallback((next: Board, nextPhase: Phase) => {
    boardRef.current = next;
    phaseRef.current = nextPhase;
    setBoard(next);
    setPhase(nextPhase);
  }, []);

  const begin = useCallback(
    (puzzle: Puzzle, retry = false) => {
      const line = solutionLine(puzzle);
      if (!line) return false;
      stopTimers();
      setView(null);
      setHint(0);
      setAnalysis(null);
      if (!retry) {
        setResult(null);
        resultRef.current = null;
        setSeconds(0);
        startedAt.current = null;
        hinted.current = false;
      }
      setFlipped(solverColor(puzzle) === 'b');
      place({ puzzle, line, step: 0, aside: null }, 'intro');
      later(screenRef.current === 'rush' ? INTRO_MS * 0.6 : INTRO_MS, () => {
        place({ puzzle, line, step: 1, aside: null }, 'solving');
        moveSound(line[1].move?.san, true);
        if (!resultRef.current) startedAt.current = performance.now();
      });
      return true;
    },
    [later, moveSound, place, stopTimers],
  );

  /** Guards against an earlier, slower request replacing a newer puzzle. */
  const requestId = useRef(0);
  const lastId = useRef<string | null>(null);
  const loadNext = useCallback(async () => {
    const mine = ++requestId.current;
    const where = screenRef.current;
    stopTimers();
    setAnalysis(null);
    const p = progressRef.current;
    const seen = new Set(p.seen);
    if (lastId.current) seen.add(lastId.current);
    // Only say "loading" if it actually takes a moment.
    const slow = window.setTimeout(() => {
      if (mine === requestId.current) setPhase('loading');
    }, 400);
    try {
      let next: Puzzle | null = null;
      for (let tries = 0; tries < 5; tries++) {
        if (where === 'rush') {
          next = await source.pick({ rating: rushRating(rushRef.current?.results.length ?? 0), seen });
        } else if (where === 'custom' && filter.failedOnly) {
          const left = p.failed.filter(
            (f) => f.id !== lastId.current && f.rating >= filter.min && f.rating <= filter.max,
          );
          next = null;
          for (const f of left) {
            const found = await source.byId(f.id, f.rating);
            if (found && (filter.themes.length === 0 || found.themes.some((x) => filter.themes.includes(x)))) {
              next = found;
              break;
            }
          }
        } else if (where === 'custom') {
          const middle = filter.min + Math.random() * Math.max(0, filter.max - filter.min);
          next = await source.pick({ rating: middle, range: [filter.min, filter.max], themes: filter.themes, seen });
        } else {
          next = await source.pick({ rating: p.rating, seen });
        }
        if (mine !== requestId.current) return;
        if (!next) break;
        lastId.current = next.id;
        if (begin(next)) return;
        seen.add(next.id); // unplayable data: skip it
      }
      setBoard(null);
      setPhase('none');
    } catch {
      if (mine === requestId.current) {
        setBoard(null);
        setPhase('error');
      }
    } finally {
      window.clearTimeout(slow);
    }
  }, [begin, filter, source, stopTimers]);

  const finish = useCallback(
    (solved: boolean) => {
      const b = boardRef.current;
      if (!b || resultRef.current || screenRef.current === 'rushReview') return;
      const spent = startedAt.current === null ? 0 : (performance.now() - startedAt.current) / 1000;
      startedAt.current = null;
      setSeconds(spent);
      const assisted = solved && hinted.current;
      const p = progressRef.current;
      const change =
        screenRef.current !== 'rated'
          ? null
          : assisted
            ? 0
            : ratingChange({
                user: p.rating,
                puzzle: b.puzzle.rating,
                solved,
                seconds: spent,
                yourMoves: Math.ceil((b.puzzle.moves.length - 1) / 2),
                played: p.played,
              });
      updateProgress(recordOutcome(p, { puzzle: b.puzzle, solved: solved && !assisted, change, assisted }));
      const r = { solved, change, assisted };
      resultRef.current = r;
      setResult(r);
    },
    [updateProgress],
  );

  // ---- Puzzle Rush ------------------------------------------------------------------------------
  const endRush = useCallback(() => {
    const run = rushRef.current;
    if (!run || screenRef.current !== 'rush') return;
    stopTimers();
    requestId.current++;
    const score = run.results.filter((r) => r.solved).length;
    const best = progressRef.current.rush[run.mode]?.top ?? 0;
    updateProgress(recordRush(progressRef.current, run.mode, score));
    if (score > best && !reducedMotion()) {
      window.setTimeout(() => {
        if (screenRef.current !== 'rushOver') return;
        setParty({ kind: 'record', value: score });
        window.setTimeout(() => setParty(null), CELEBRATION_MS);
      }, 250);
    }
    playChessSound('gameEnd', soundOn.current);
    screenRef.current = 'rushOver';
    setScreen('rushOver');
  }, [stopTimers, updateProgress]);

  const rushResult = useCallback(
    (solved: boolean) => {
      const run = rushRef.current;
      const b = boardRef.current;
      if (!run || !b) return;
      const next = { ...run, results: [...run.results, { puzzle: b.puzzle, solved }] };
      rushRef.current = next;
      setRush(next);
      const out = next.results.filter((r) => !r.solved).length >= RUSH_STRIKES;
      later(solved ? 450 : 900, () => (out ? endRush() : void loadNext()));
    },
    [endRush, later, loadNext],
  );

  useEffect(() => {
    if (screen !== 'rush' || !rush?.endsAt) return;
    const endsAt = rush.endsAt;
    const tick = () => {
      const left = (endsAt - performance.now()) / 1000;
      setRushLeft(Math.max(0, left));
      if (left <= 0) endRush();
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [screen, rush?.endsAt, endRush]);

  // ---- Moves on the board -----------------------------------------------------------------------
  const analysisFen = analysis
    ? analysis.cursor >= 0
      ? analysis.steps[analysis.cursor].fen
      : analysis.baseFen
    : null;

  const analysisMove = useCallback(
    (ucis: string[]) => {
      setAnalysis((prev) => {
        if (!prev) return prev;
        const steps = prev.steps.slice(0, prev.cursor + 1);
        let fen = steps.length > 0 ? steps[steps.length - 1].fen : prev.baseFen;
        for (const uci of ucis) {
          const pos = playUci(fen, uci);
          if (!pos?.move) break;
          steps.push({ ...pos.move, fen: pos.fen });
          fen = pos.fen;
        }
        return { ...prev, steps, cursor: steps.length - 1 };
      });
    },
    [],
  );

  const handleMove = (from: string, to: string, promotion?: string) => {
    const uci = `${from}${to}${promotion ?? ''}`;
    if (analysis && analysisFen) {
      moveSound(playUci(analysisFen, uci)?.move?.san);
      analysisMove([uci]);
      return;
    }
    const b = boardRef.current;
    if (!b || phaseRef.current !== 'solving' || view !== null) return;
    const verdict = judgeMove(b.puzzle, b.line, b.step, uci);
    if (verdict.kind === 'illegal') return;
    moveSound(verdict.position.move?.san);

    if (verdict.kind === 'wrong') {
      place({ ...b, aside: verdict.position }, 'wrong');
      finish(false);
      if (screenRef.current === 'rush') rushResult(false);
      return;
    }
    const onLine = verdict.position === b.line[b.step + 1];
    const next: Board = onLine ? { ...b, step: b.step + 1, aside: null } : { ...b, aside: verdict.position };
    if (verdict.solved) {
      place(next, 'solved');
      finish(true);
      if (screenRef.current === 'rush') rushResult(true);
      return;
    }
    place(next, 'reply');
    later(REPLY_MS, () => {
      setHint(0);
      place({ ...next, step: next.step + 1 }, 'solving');
      moveSound(next.line[next.step + 1].move?.san, true);
    });
  };

  const showHint = () => {
    if (phase !== 'solving' || view !== null || hint === 2) return;
    hinted.current = true;
    setHint(hint === 0 ? 1 : 2);
  };

  const showSolution = () => {
    const b = boardRef.current;
    if (!b || phaseRef.current !== 'wrong') return;
    stopTimers();
    setView(null);
    place({ ...b, aside: null }, 'shown');
    playChessSound('move', soundOn.current);
    const play = (step: number) => {
      if (step >= b.line.length) return;
      place({ ...b, step, aside: null }, 'shown');
      moveSound(b.line[step].move?.san);
      later(SOLUTION_STEP_MS, () => play(step + 1));
    };
    later(SOLUTION_STEP_MS, () => play(b.step + 1));
  };

  /** Analysis starts where you are, with the puzzle's moves behind it to step back through. */
  const openAnalysis = () => {
    const b = boardRef.current;
    if (!b) return;
    stopTimers();
    const played = [...b.line.slice(1, b.step + 1), ...(b.aside ? [b.aside] : [])];
    const steps = played.flatMap((p) => (p.move ? [{ ...p.move, fen: p.fen }] : []));
    setAnalysis({
      anchorPly: 0,
      baseFen: b.line[0].fen,
      source: 'user',
      steps,
      cursor: view === null ? steps.length - 1 : view - 1,
    });
  };

  const retry = () => {
    if (board) begin(board.puzzle, true);
  };

  const over = phase === 'solved' || phase === 'shown' || phase === 'wrong';
  const next = () => {
    if (!over) return;
    if (screen === 'rushReview') goTo('rushOver');
    else void loadNext();
  };

  // ---- Looking back through the moves -----------------------------------------------------------
  const browse = (delta: -1 | 1) => {
    if (analysis) {
      const cursor = analysis.cursor + delta;
      if (cursor < -1 || cursor >= analysis.steps.length) return;
      moveSound(analysis.steps[delta > 0 ? cursor : analysis.cursor]?.san);
      setAnalysis({ ...analysis, cursor });
      return;
    }
    const b = boardRef.current;
    if (!b || phase === 'intro' || phase === 'reply' || phase === 'loading') return;
    // Looking around stops the solution where it is.
    if (phase === 'shown') stopTimers();
    const end = phase === 'shown' ? b.line.length - 1 : b.step;
    // A move off the solution sits one past the end.
    const last = b.aside ? end + 1 : end;
    const at = view ?? (phase === 'shown' ? b.step : last);
    const to = Math.max(0, Math.min(last, at + delta));
    if (to === at) return;
    const sounded = Math.max(at, to);
    moveSound((b.aside && sounded === last ? b.aside : b.line[sounded]).move?.san);
    if (phase === 'shown') place({ ...b, step: to }, 'shown');
    else setView(to === last ? null : to);
  };

  // ---- Screens ----------------------------------------------------------------------------------
  const goTo = useCallback(
    (to: Screen) => {
      stopTimers();
      requestId.current++;
      screenRef.current = to;
      setScreen(to);
      setAnalysis(null);
      setView(null);
      setHint(0);
      if (!isPlaying(to)) {
        setBoard(null);
        boardRef.current = null;
        setFlipped(false);
      }
    },
    [stopTimers],
  );

  const back = () => {
    if (analysis) {
      setAnalysis(null);
      return;
    }
    // Leaving a rush early still counts what you solved.
    if (screen === 'rush' && (rush?.results.length ?? 0) > 0) {
      endRush();
      return;
    }
    const to = BACK_TO[screen];
    if (to) goTo(to);
    else onClose?.();
  };

  const startRated = () => {
    goTo('rated');
    void loadNext();
  };
  const startCustom = () => {
    goTo('custom');
    void loadNext();
  };
  const startRush = (which: RushMode) => {
    const seconds = RUSH_MODES.find((m) => m.id === which)?.seconds ?? null;
    const run: RushRun = {
      mode: which,
      results: [],
      endsAt: seconds === null ? null : performance.now() + seconds * 1000 + 600,
    };
    rushRef.current = run;
    setRush(run);
    setRushLeft(seconds);
    goTo('rush');
    void loadNext();
  };
  const reviewRushPuzzle = (puzzle: Puzzle) => {
    goTo('rushReview');
    begin(puzzle);
  };

  // Opened straight into rated puzzles: wait for the saved rating, then start.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !progress || entry !== 'rated') return;
    autoStarted.current = true;
    if (progress.started) startRated();
    else goTo('menu'); // choose a level first
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, entry]);

  // ---- Clock ------------------------------------------------------------------------------------
  useEffect(() => {
    if (screen !== 'rated') return;
    const id = window.setInterval(() => {
      if (startedAt.current !== null) setSeconds((performance.now() - startedAt.current) / 1000);
    }, 250);
    return () => window.clearInterval(id);
  }, [screen]);

  // ---- Engine, for Analysis only ----------------------------------------------------------------
  useEffect(() => {
    if (!analysisFen) {
      setLiveEval(null);
      return;
    }
    let active = true;
    setLiveEval(null);
    setLiveEvalStalled(false);
    const stall = window.setTimeout(() => active && setLiveEvalStalled(true), 8000);
    const stop = engineClient.startLiveEval(
      analysisFen,
      18,
      3,
      (ev) => {
        if (!active || ev.fen !== analysisFen) return;
        window.clearTimeout(stall);
        setLiveEvalStalled(false);
        setLiveEval(ev);
      },
      {
        engineVariant: settings.engineVariant,
        remoteEngine: {
          enabled: settings.remoteEngineEnabled,
          preset: settings.remoteEnginePreset,
          url: settings.remoteEngineUrl,
          apiKey: settings.remoteEngineApiKey,
        },
      },
    );
    return () => {
      active = false;
      window.clearTimeout(stall);
      stop();
    };
  }, [
    analysisFen,
    engineClient,
    settings.engineVariant,
    settings.remoteEngineEnabled,
    settings.remoteEnginePreset,
    settings.remoteEngineUrl,
    settings.remoteEngineApiKey,
  ]);

  // ---- What the board shows ---------------------------------------------------------------------
  const shown: PuzzlePosition = board
    ? view !== null
      ? board.line[view]
      : (board.aside ?? board.line[board.step])
    : { fen: START_POSITION, move: null };
  const analysisStep = analysis && analysis.cursor >= 0 ? analysis.steps[analysis.cursor] : null;
  const boardFen = analysisFen ?? shown.fen;
  const lastMove = analysis ? analysisStep : shown.move;

  const mark = useMemo(() => {
    if (analysis || view !== null || !shown.move) return null;
    if (phase === 'wrong') return { square: shown.move.to, kind: 'incorrect' as const };
    if (phase === 'solved' || phase === 'reply') return { square: shown.move.to, kind: 'correct' as const };
    return null;
  }, [analysis, view, shown.move, phase]);

  const answer = board && phase === 'solving' ? board.puzzle.moves[board.step] : null;
  const hintSquare = answer && hint > 0 && view === null ? answer.slice(0, 2) : null;
  const arrows = answer && hint === 2 && view === null
    ? [{ from: answer.slice(0, 2), to: answer.slice(2, 4), color: ARROW_USER.color, opacity: ARROW_USER.opacity }]
    : [];

  // ---- Keyboard ---------------------------------------------------------------------------------
  const keys = useRef<(e: KeyboardEvent) => boolean>(() => false);
  keys.current = (e) => {
    if (showSettings) {
      if (e.key !== 'Escape') return false;
      setShowSettings(false);
      return true;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      browse(e.key === 'ArrowLeft' ? -1 : 1);
      return true;
    }
    switch (e.key.toLowerCase()) {
      case 'escape':
        back();
        return true;
      case ' ':
      case 'enter':
        if (!isPlaying(screen) || screen === 'rush') return false;
        next();
        return true;
      case 'h':
        if (screen !== 'rush') showHint();
        return true;
      case 'r':
        if (over && screen !== 'rush') retry();
        return true;
      case 'f':
        setFlipped((v) => !v);
        return true;
      default:
        return false;
    }
  };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = (e.composedPath()[0] ?? e.target) as HTMLElement | null;
      if (target instanceof HTMLElement) {
        if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) {
          if (e.key !== 'Escape') return;
        }
        // Space and Enter press a focused button; only take them from the board or the page.
        if ((e.key === ' ' || e.key === 'Enter') && target.closest('button, a')) return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!keys.current(e)) return;
      e.preventDefault();
      e.stopPropagation(); // Chess.com's own board must not react as well
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // ---- Coach ------------------------------------------------------------------------------------
  const puzzle = board?.puzzle ?? null;
  const you = puzzle ? solverColor(puzzle) : 'w';
  const coach: { icon?: React.ReactNode; title?: string; text?: string; mood: CoachExpression } = (() => {
    if (screen === 'menu') {
      return progress && !progress.started
        ? { title: 'Welcome!', text: 'Pick your level to start. Your rating adjusts as you solve.', mood: 'happy' }
        : { text: promotionText(levelFor(progress?.points ?? 0).level), mood: 'neutral' };
    }
    if (screen === 'rushSetup') {
      return { text: 'Solve as many as you can. They get harder as you go, and three misses end the rush.', mood: 'neutral' };
    }
    if (phase === 'loading' || !puzzle) return { text: 'Finding a puzzle for you…', mood: 'thinking' };
    if (phase === 'wrong') return { icon: <VerdictIcon kind="incorrect" />, title: 'Incorrect', mood: 'concerned' };
    if (phase === 'solved') {
      return { icon: <VerdictIcon kind="correct" />, title: 'Solved', text: solvedText(puzzle), mood: 'happy' }
    }
    if (phase === 'shown') {
      return { icon: <Icon name="solution" size={22} />, title: 'Solution', text: explainText(puzzle), mood: 'thinking' };
    }
    if (hint > 0) {
      return { icon: <Icon name="bulb" size={22} className="or-pz-bulb" />, title: 'Hint', text: hintText(puzzle), mood: 'thinking' };
    }
    if (board && board.step > 1) {
      return { icon: <VerdictIcon kind="correct" />, title: 'Correct', text: 'Keep going.', mood: 'happy' }
    }
    return {
      icon: <span className={`or-pz-side is-${you}`} />,
      title: `${you === 'w' ? 'White' : 'Black'} to move`,
      text: promptText(puzzle),
      mood: 'neutral',
    };
  })();

  const bubble = (
    <div className="or-coach-row">
      <CoachAvatar expression={coach.mood} size={64} />
      <div className="or-speech-bubble" aria-live="polite">
        {/* A new line slides in, as on Chess.com. */}
        <div key={`${coach.title}|${coach.text}`} className="or-pz-say">
        {coach.title && (
          <div className="or-pz-bubble-head">
            {coach.icon}
            <span>{coach.title}</span>
          </div>
        )}
        {coach.text && <div className="or-pz-bubble-text">{coach.text}</div>}
        </div>
      </div>
    </div>
  );

  // ---- Panels -----------------------------------------------------------------------------------
  const resolvedTheme = settings.boardTheme === 'auto' ? detectedBoardTheme : settings.boardTheme;
  const live = settings.boardTheme === 'auto' ? liveTheme : undefined;
  const header = analysis ? { title: 'Analysis', icon: 'puzzle-piece' as const } : TITLES[screen];
  const canClose = Boolean(onClose) || BACK_TO[screen] !== null || analysis !== null;

  const statRow = (items: Array<{ icon: FeatureIconName; value: React.ReactNode; label: string }>) => (
    <div className="or-pz-stats">
      {items.map((s) => (
        <div key={s.label} className="or-pz-stat">
          <span className="or-pz-stat-value">
            <FeatureIcon name={s.icon} size={24} />
            {s.value}
          </span>
          <span className="or-pz-stat-label">{s.label}</span>
        </div>
      ))}
    </div>
  );

  const { level, into, cost } = levelFor(barPoints);
  const markPathShown = useCallback(() => {
    shownLevel.current = level;
  }, [level]);
  const levelBar = (
    <div className="or-pz-level" title={`${cost - into} points to level ${level + 1}`}>
      <span>Level {level}</span>
      <div
        className="or-pz-level-track"
        role="progressbar"
        aria-label={`Progress to level ${level + 1}`}
        aria-valuemin={0}
        aria-valuemax={cost}
        aria-valuenow={into}
      >
        {/* A new level is a new bar: it grows from empty instead of running backwards. */}
        <div key={level} style={{ width: barFull ? '100%' : `${(into / cost) * 100}%` }} />
      </div>
      <span>{level + 1}</span>
    </div>
  );

  const menu = (
    <>
      {!progress || !progress.started ? (
        <div className="or-panel-body or-pz-body">
          {bubble}
          {progress && (
          <div className="or-pz-levels" role="group" aria-label="Your level">
            {LEVELS.map((l) => (
              <button
                key={l.rating}
                type="button"
                className={`or-btn-secondary${progress.rating === l.rating ? ' is-picked' : ''}`}
                aria-pressed={progress.rating === l.rating}
                onClick={() => updateProgress({ ...progressRef.current, rating: l.rating, peak: l.rating })}
              >
                <span>{l.label}</span>
                <span className="or-pz-level-rating">{l.rating}</span>
              </button>
            ))}
          </div>
          )}
        </div>
      ) : (
        <>
          {statRow([
            { icon: 'puzzle-piece', value: progress.rating, label: 'Rating' },
            { icon: 'rating-stats', value: progress.peak, label: 'Highest' },
            { icon: 'streak', value: progress.streak, label: 'Streak' },
          ])}
          <div className="or-pz-hub">
            {barPoints === points && (
              <PuzzlePath
                level={level}
                progress={into / cost}
                from={shownLevel.current ?? undefined}
                onShown={markPathShown}
                onPlay={startRated}
              />
            )}
            {bubble}
          </div>
        </>
      )}
      <div className="or-panel-footer or-pz-menu">
        {progress?.started && levelBar}
        <button type="button" className="or-btn-primary is-xl" onClick={startRated} disabled={!progress}>
          Solve Puzzles
        </button>
        <div className="or-pz-menu-row">
        <button type="button" className="or-btn-secondary is-xl" onClick={() => goTo('rushSetup')}>
          <FeatureIcon name="puzzle-rush" size={32} />
          Puzzle Rush
        </button>
        <button type="button" className="or-btn-secondary is-xl" onClick={() => goTo('customSetup')}>
          <FeatureIcon name="book-open-knight" size={32} />
          Custom
        </button>
        </div>
      </div>
    </>
  );

  const rushBest = progress?.rush[rushMode];
  const rushToday = rushBest && rushBest.day === localDay() ? rushBest.today : null;
  const rushSetup = (
    <>
      <div className="or-panel-body">
        {statRow([
          { icon: 'calendar-blank', value: rushToday ?? '--', label: 'Best today' },
          { icon: 'rating-stats', value: rushBest?.top ?? '--', label: 'Top score' },
        ])}
        <div className="or-pz-body">
          {bubble}
          <div className="or-pz-modes" role="group" aria-label="Rush length">
            {RUSH_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`or-btn-secondary${rushMode === m.id ? ' is-picked' : ''}`}
                aria-pressed={rushMode === m.id}
                onClick={() => setRushMode(m.id)}
              >
                <Icon name={m.id === '3min' ? 'bolt' : m.id === '5min' ? 'timer' : 'survival'} size={22} />
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="or-panel-footer or-pz-menu">
        <button type="button" className="or-btn-primary is-xl" onClick={() => startRush(rushMode)}>
          Play
        </button>
      </div>
    </>
  );

  const rushScore = rush?.results.filter((r) => r.solved).length ?? 0;
  const rushTicks = (clickable: boolean) => (
    <div className="or-pz-ticks">
      {rush?.results.map((r, i) =>
        clickable ? (
          <button
            key={r.puzzle.id}
            type="button"
            className="or-pz-tick"
            title={`Puzzle ${i + 1}: try it again`}
            onClick={() => reviewRushPuzzle(r.puzzle)}
          >
            <VerdictIcon kind={r.solved ? 'correct' : 'incorrect'} size={26} />
            <span>{r.puzzle.rating}</span>
          </button>
        ) : (
          <span key={r.puzzle.id} className="or-pz-tick">
            <VerdictIcon kind={r.solved ? 'correct' : 'incorrect'} size={26} />
            <span>{r.puzzle.rating}</span>
          </span>
        ),
      )}
    </div>
  );

  const rushPlay = (
    <div className="or-panel-body or-pz-body">
      <div className="or-pz-rush-head">
        <span className={`or-pz-rush-side is-${you}`}>{you === 'w' ? 'White' : 'Black'} to move</span>
        {rushLeft !== null && (
          <span className={`or-pz-rush-clock${rushLeft <= 10 ? ' is-low' : ''}`}>
            <Icon name="timer" size={22} />
            {formatClock(Math.ceil(rushLeft))}
          </span>
        )}
      </div>
      <div key={rushScore} className="or-pz-rush-score is-bump" aria-live="polite">
        {rushScore}
      </div>
      {rushTicks(false)}
    </div>
  );

  const rushOver = (
    <>
      <div className="or-panel-body or-pz-body">
        <div className="or-pz-over">
          <FeatureIcon name="puzzle-rush" size={56} />
          <div className="or-pz-rush-score">{rushScore}</div>
          <div className="or-pz-over-note">
            {rush && progress?.rush[rush.mode]?.top === rushScore && rushScore > 0
              ? 'That’s your top score!'
              : `Top score: ${(rush && progress?.rush[rush.mode]?.top) ?? 0}`}
          </div>
        </div>
        {rushTicks(true)}
        {(rush?.results.length ?? 0) > 0 && <p className="or-pz-note">Click a puzzle to try it again.</p>}
      </div>
      <div className="or-panel-footer or-pz-menu">
        <button type="button" className="or-btn-primary is-xl" onClick={() => rush && startRush(rush.mode)}>
          Play Again
        </button>
      </div>
    </>
  );

  const toggleTheme = (id: string) =>
    setFilter((f) => ({ ...f, themes: f.themes.includes(id) ? f.themes.filter((x) => x !== id) : [...f.themes, id] }));
  const setRange = (key: 'min' | 'max', value: string) => {
    const n = Number(value);
    if (Number.isFinite(n)) setFilter((f) => ({ ...f, [key]: Math.max(0, Math.min(3300, Math.round(n))) }));
  };
  const rangeOk = filter.min <= filter.max;
  const customSetup = (
    <>
      <div className="or-pz-filters">
        <label>
          <span>Include</span>
          <select
            value={filter.failedOnly ? 'failed' : 'all'}
            onChange={(e) => setFilter((f) => ({ ...f, failedOnly: e.target.value === 'failed' }))}
          >
            <option value="all">All Puzzles</option>
            <option value="failed">Puzzles I Have Failed</option>
          </select>
        </label>
        <div role="group" aria-label="Rating range">
          <span>Rating Range</span>
          <div className="or-pz-range">
            <input type="number" aria-label="Lowest rating" step={100} value={filter.min} onChange={(e) => setRange('min', e.target.value)} />
            –
            <input type="number" aria-label="Highest rating" step={100} value={filter.max} onChange={(e) => setRange('max', e.target.value)} />
          </div>
        </div>
      </div>
      <div className="or-pz-themes-head">
        <span>Select Theme(s)</span>
        {filter.themes.length > 0 ? (
          <button type="button" className="or-link-btn" onClick={() => setFilter((f) => ({ ...f, themes: [] }))}>
            Clear {filter.themes.length}
          </button>
        ) : (
          <span>My Score</span>
        )}
      </div>
      <div className="or-panel-body">
        {THEME_GROUPS.map((group) => (
          <section key={group} className="or-pz-theme-group">
            <h2>{group}</h2>
            {PUZZLE_THEMES.filter((x) => x.group === group).map((x) => {
              const [won, tried] = progress?.themes[x.id] ?? [0, 0];
              return (
                <label key={x.id} className="or-pz-theme">
                  <input type="checkbox" checked={filter.themes.includes(x.id)} onChange={() => toggleTheme(x.id)} />
                  <span className="or-pz-theme-name">{x.name}</span>
                  <span className="or-pz-theme-score">{tried > 0 ? `${Math.round((won / tried) * 100)}%` : '–'}</span>
                </label>
              );
            })}
          </section>
        ))}
      </div>
      <div className="or-panel-footer or-pz-menu">
        {!rangeOk && <p className="or-pz-note">The lowest rating is above the highest.</p>}
        <button type="button" className="or-btn-primary is-xl" onClick={startCustom} disabled={!rangeOk}>
          Start
        </button>
      </div>
    </>
  );

  const themeChips = puzzle && over
    ? puzzle.themes.filter((id) => !['mate', 'middlegame', 'endgame', 'opening'].includes(id))
    : [];
  const nothingLeft = phase === 'none' || phase === 'error';
  const main = puzzle ? mainTheme(puzzle) : null;

  const solve = (
    <>
      <div className="or-panel-body or-pz-body">
        {nothingLeft ? (
          <div className="or-pz-empty">
            <p>
              {phase === 'error'
                ? 'The puzzles couldn’t be loaded. Reload the page and try again.'
                : filter.failedOnly
                  ? 'No missed puzzles match. Nice work!'
                  : 'No puzzles match these themes and ratings. Try a wider range.'}
            </p>
            <button type="button" className="or-btn-secondary" onClick={() => (phase === 'error' ? void loadNext() : back())}>
              {phase === 'error' ? 'Try again' : 'Change settings'}
            </button>
          </div>
        ) : (
          bubble
        )}

        {(phase === 'solved' || phase === 'shown') && puzzle && (
          <div className="or-pz-about">
            <span className="or-pz-about-rating">Puzzle rating {puzzle.rating}</span>
            <div className="or-pz-chips">
              {(themeChips.length > 0 ? themeChips : main ? [main] : []).slice(0, 6).map((id) => (
                <span key={id} className="or-pz-chip">
                  {themeById(id)?.name}
                </span>
              ))}
            </div>
          </div>
        )}

        {screen === 'rated' && progress && !nothingLeft && (
          <div className="or-pz-score">
            <div className="or-pz-clock">
              <Icon name="timer" size={20} />
              {formatClock(seconds)}
            </div>
            <div className="or-pz-rating">
              {result?.change != null && result.change !== 0 && (
                <span key={puzzle?.id} className={`or-pz-change ${result.change > 0 ? 'is-up' : 'is-down'}`}>
                  {result.change > 0 ? `+${result.change}` : result.change}
                </span>
              )}
              {result?.assisted && <span className="or-pz-change is-none">Hint used</span>}
              <span className="or-pz-rating-value">{ratingShown}</span>
            </div>
            {progress.streak >= 2 && (
              <div className="or-pz-streak">
                <span key={progress.streak} className="or-pz-flame">
                  <FeatureIcon name="streak" size={20} />
                </span>
                {progress.streak} in a row
              </div>
            )}
            {levelBar}
          </div>
        )}
        {screen === 'custom' && progress && !nothingLeft && <div className="or-pz-score">{levelBar}</div>}
      </div>

      {!nothingLeft && (
        <div className="or-panel-footer or-pz-controls">
          <div className="or-pz-primary">
            {over ? (
              <>
                <button
                  type="button"
                  className={`or-btn-secondary${phase === 'wrong' ? ' is-danger' : ''}`}
                  onClick={retry}
                  title="Retry (R)"
                  aria-label="Retry"
                >
                  <Icon name="retry" size={22} />
                </button>
                {phase === 'wrong' && (
                  <button type="button" className="or-btn-secondary" onClick={showSolution} title="Show Solution" aria-label="Show Solution">
                    <Icon name="solution" size={22} />
                  </button>
                )}
                <button
                  type="button"
                  className="or-btn-secondary"
                  onClick={openAnalysis}
                  title="Analysis"
                  aria-label="Analysis"
                >
                  <Icon name="analysis" size={22} />
                </button>
                <button
                  type="button"
                  className={phase === 'wrong' ? 'or-btn-secondary' : 'or-btn-primary is-wide'}
                  onClick={next}
                  title={screen === 'rushReview' ? 'Back to results (Space)' : 'Next Puzzle (Space)'}
                  aria-label={screen === 'rushReview' ? 'Back to results' : 'Next Puzzle'}
                >
                  <Icon name="chevronRight" size={24} />
                </button>
              </>
            ) : (
              <button
                type="button"
                className="or-btn-secondary is-hint"
                onClick={showHint}
                disabled={phase !== 'solving' || view !== null || hint === 2}
                title={hint === 0 ? 'Show which piece to move (H)' : 'Show the move (H)'}
              >
                <Icon name={hint === 0 ? 'bulb' : 'question'} size={24} />
                {hint === 0 ? 'Hint' : 'Move'}
              </button>
            )}
          </div>
          <div className="or-pz-tray">
            <button type="button" className="or-icon-btn" onClick={() => browse(-1)} title="Previous Move (←)" aria-label="Previous Move">
              <Icon name="chevronLeft" size={20} />
            </button>
            <button type="button" className="or-icon-btn" onClick={() => browse(1)} title="Next Move (→)" aria-label="Next Move">
              <Icon name="chevronRight" size={20} />
            </button>
          </div>
        </div>
      )}
    </>
  );

  const analysisPanel = analysis && analysisFen && (
    <div className="or-panel-body">
      <AnalysisTab
        fen={analysisFen}
        pgn={puzzlePgn(analysis)}
        engineLabel="Stockfish 19"
        liveEval={liveEval}
        liveEvalStalled={liveEvalStalled}
        variation={analysis.steps.length > 0 ? analysis : null}
        onPlayPvLine={analysisMove}
        onStepVariation={(d) => browse(d < 0 ? -1 : 1)}
        onJumpVariationCursor={(cursor) => setAnalysis({ ...analysis, cursor })}
        onResetToGame={() => setAnalysis(null)}
        onFlip={() => setFlipped((v) => !v)}
        resetLabel="Back to puzzle"
      />
    </div>
  );

  const panel =
    analysisPanel ||
    (screen === 'menu'
      ? menu
      : screen === 'rushSetup'
        ? rushSetup
        : screen === 'rush'
          ? rushPlay
          : screen === 'rushOver'
            ? rushOver
            : screen === 'customSetup'
              ? customSetup
              : solve);

  return (
    <PieceSetContext.Provider value={settings.pieceSet === 'auto' ? (liveTheme?.pieceBaseUrl ?? NEO_PIECE_BASE) : null}>
      <CoachContext.Provider value={settings.coach}>
        <div className={`or-workspace is-puzzles is-${mode}`} ref={rootRef}>
          <div className="or-board-column">
            <div className="or-board-stage">
              <ChessBoard
                // A new puzzle appears at once instead of every piece sliding over from the last one.
                key={puzzle?.id ?? 'start'}
                fen={boardFen}
                flipped={flipped}
                themeId={resolvedTheme}
                lastMove={lastMove}
                mark={mark}
                arrows={arrows}
                hintSquare={hintSquare}
                hintColor={PUZZLE_HINT_TINT}
                interactive={analysis !== null || (phase === 'solving' && view === null && isPlaying(screen))}
                onMoveAttempt={handleMove}
                onWheelStep={isPlaying(screen) && screen !== 'rush' ? browse : undefined}
                boardImageUrl={live?.boardImageUrl}
                coordLight={live?.coordLight}
                coordDark={live?.coordDark}
                highlightColor={live?.highlightColor}
              />
              {party && <BoardCelebration key={`${party.kind}${party.value}`} celebration={party} />}
              <BoardControls
                soundEnabled={settings.soundEnabled}
                onSettings={() => setShowSettings(true)}
                onFlip={() => setFlipped((v) => !v)}
                onToggleSound={() => {
                  setSettings((prev) => ({ ...prev, soundEnabled: !settings.soundEnabled }));
                  void handleSaveSettings({ soundEnabled: !settings.soundEnabled }).catch(() => {});
                }}
              />
            </div>
          </div>

          <aside className="or-panel" aria-label={header.title}>
            <header className="or-pz-header">
              {canClose && (
                <button
                  type="button"
                  className="or-pz-back"
                  onClick={back}
                  title={BACK_TO[screen] || analysis ? 'Back' : 'Return to Chess.com'}
                  aria-label={BACK_TO[screen] || analysis ? 'Back' : 'Return to Chess.com'}
                >
                  <Icon name="arrowLeft" size={20} />
                </button>
              )}
              <FeatureIcon name={header.icon} size={40} />
              <h1>{header.title}</h1>
              {/* Chess.com's own puzzles look much the same: say which these are. */}
              <span className="or-pz-free" title="Freemium's free puzzles, not Chess.com's">
                Free
              </span>
            </header>
            {panel}
          </aside>

          {showSettings && (
            <SettingsModal
              settings={settings}
              testRemoteEngine={(cfg) => engineClient.testRemoteEngine(cfg)}
              onSave={handleSaveSettings}
              onClose={() => setShowSettings(false)}
            />
          )}
        </div>
      </CoachContext.Provider>
    </PieceSetContext.Provider>
  );
};

function puzzlePgn(v: VariationState): string {
  const [, turn] = v.baseFen.split(' ');
  const body = v.steps
    .map((s, i) => {
      const half = i + (turn === 'b' ? 1 : 0);
      const no = Math.floor(half / 2) + 1;
      return half % 2 === 0 ? `${no}. ${s.san}` : i === 0 ? `${no}... ${s.san}` : s.san;
    })
    .join(' ');
  return `[SetUp "1"]\n[FEN "${v.baseFen}"]\n\n${body} *`;
}
