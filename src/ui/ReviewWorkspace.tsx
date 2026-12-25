import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { coachMarks, lineMarks, type CoachMarks } from '@/analysis/coach-arrows';
import { exportAnnotatedPgn } from '@/analysis/pgn-export';
import { buildGameReview, extractFensFromPgn } from '@/analysis/review-builder';
import { getCapturedPieces } from '@/analysis/tactics';
import { gameOverLabel } from '@/analysis/terminal';
import { evalToPlayerWinPercent, formatEval } from '@/analysis/win-probability';
import type { EngineClient } from '@/engine/engine-client';
import { getRemoteEngineLabel } from '@/engine/remote-engine';
import { STOCKFISH_HAS_FULL } from '@/engine/stockfish-asset';
import { CLASSIFICATION_META, DEFAULT_SETTINGS } from '@/shared/constants';
import type {
  EvalScore,
  ExtractedGame,
  GameReviewReport,
  LiveBoardTheme,
  MoveClassification,
  MoveReview,
  OpenReviewSettings,
  PieceColor,
  PositionEval,
  RemoteEngineConfig,
  ResolvedBoardThemeId,
  Takeaway,
  VariationState,
  VariationStep,
} from '@/shared/types';
import { SKILL_BY_ID } from '@/skills/catalog';
import { availableAwards } from '@/skills/detect';
import { claim, EMPTY_PROGRESS, loadSkillProgress, pointsIn, saveSkillProgress } from '@/skills/progress';
import type { SkillAward, SkillId, SkillProgress } from '@/skills/types';
import {
  getCachedReview,
  isFavoriteReview,
  saveCachedReview,
  toggleFavoriteReview,
} from '@/storage/review-cache';
import { loadSettings, saveSettings, watchSettings } from '@/storage/settings';
import {
  pickClassificationCue,
  pickSoundForSan,
  playChessSound,
  setSoundVolume,
  setSampleSoundBase,
  detectSoundBase,
} from '@/ui/audio/sound';
import { NEO_PIECE_BASE, PieceSetContext } from '@/ui/assets/pieces';
import { CoachAvatar, CoachContext } from '@/ui/assets/coach-avatar';
import { BoardCelebration, CELEBRATION_MS } from '@/ui/components/BoardCelebration';
import type { BubbleNote } from '@/ui/components/CoachBubble';
import { CoachPicker } from '@/ui/components/CoachPicker';
import { AnalysisTab } from '@/ui/components/AnalysisTab';
import { BoardControls } from '@/ui/components/BoardControls';
import {
  ARROW_BEST,
  ARROW_LINE,
  ChessBoard,
  COACH_TONES,
  type BoardArrow,
} from '@/ui/components/ChessBoard';
import { EvalBar } from '@/ui/components/EvalBar';
import { ShareSkills } from '@/ui/components/ShareSkills';
import { SkillCard, SkillsMenu } from '@/ui/components/SkillsMenu';
import { Icon } from '@/ui/components/Icons';
import type { EvalGraphPoint } from '@/ui/components/EvalGraph';
import { LoadingOverlay } from '@/ui/components/LoadingOverlay';
import { clockText, MoveReviewView, parseTimeControl, type SkillMoment } from '@/ui/components/MoveReviewView';
import { PlayerBar } from '@/ui/components/PlayerBar';
import { SettingsModal } from '@/ui/components/SettingsModal';
import { SummaryView } from '@/ui/components/SummaryView';
import { highlightedPlies, nextHighlightedPly } from '@/ui/review-highlights';

export interface ReviewWorkspaceProps {
  game: ExtractedGame;
  engineClient: EngineClient;
  detectedBoardTheme?: ResolvedBoardThemeId;
  /** Live Chess.com theme assets (extension mode only). */
  liveTheme?: LiveBoardTheme;
  onClose?: () => void;
  mode: 'extension' | 'playground';
}

function resolveEngineIdentity(settings: OpenReviewSettings): {
  tag: 'full' | 'lite' | 'remote';
  label: string;
} {
  if (settings.remoteEngineEnabled) {
    const cfg: RemoteEngineConfig = {
      enabled: true,
      preset: settings.remoteEnginePreset,
      url: settings.remoteEngineUrl,
      apiKey: settings.remoteEngineApiKey,
    };
    return { tag: 'remote', label: getRemoteEngineLabel(cfg) };
  }
  const useFull =
    STOCKFISH_HAS_FULL &&
    (settings.engineVariant === 'full' || settings.engineVariant === 'auto');
  return useFull
    ? { tag: 'full', label: 'Stockfish 19 Full NNUE' }
    : { tag: 'lite', label: 'Stockfish 19 Lite' };
}

function replayUciSteps(baseFen: string, uciMoves: string[]): VariationStep[] {
  const chess = new Chess(baseFen);
  const steps: VariationStep[] = [];
  for (const uci of uciMoves) {
    if (uci.length < 4) break;
    try {
      const moved = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (!moved) break;
      steps.push({
        uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
        san: moved.san,
        from: moved.from,
        to: moved.to,
        fen: chess.fen(),
      });
    } catch {
      break;
    }
  }
  return steps;
}

function delayForAutoPlay(
  move: MoveReview | undefined,
  speed: OpenReviewSettings['autoPlaySpeed'],
): number {
  if (speed === 'steady') return 750;
  if (!move) return speed === 'fast' ? 300 : 420;
  const cls = move.classification;
  const isKey =
    cls === 'mistake' ||
    cls === 'miss' ||
    cls === 'blunder' ||
    cls === 'great' ||
    cls === 'brilliant';
  if (speed === 'fast') {
    if (isKey) return 1000;
    if (cls === 'inaccuracy') return 500;
    return 240;
  }
  // 'smart': breeze through routine moves, pause on turning points
  if (isKey) return 1700;
  if (cls === 'inaccuracy') return 780;
  return 360;
}

const NO_MARKS: CoachMarks = { arrows: [], squares: [] };
const toBoardArrows = (marks: CoachMarks): BoardArrow[] =>
  marks.arrows.map((a) => ({ from: a.from, to: a.to, ...ARROW_BEST, color: COACH_TONES[a.tone] }));

export const ReviewWorkspace: React.FC<ReviewWorkspaceProps> = ({
  game,
  engineClient,
  detectedBoardTheme = 'green',
  liveTheme,
  onClose,
  mode,
}) => {
  const [settings, setSettings] = useState<OpenReviewSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [report, setReport] = useState<GameReviewReport | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    phase: 'evaluating' | 'refining';
  }>({ completed: 0, total: 0, phase: 'evaluating' });
  const [previewPoints, setPreviewPoints] = useState<EvalGraphPoint[]>([]);

  const [activeTab, setActiveTab] = useState<'review' | 'analysis'>('review');
  const [reviewSubView, setReviewSubView] = useState<'summary' | 'moves'>('summary');
  const [currentPly, setCurrentPly] = useState(0);
  const [flipped, setFlipped] = useState(game.userColor === 'b');
  const [autoPlaying, setAutoPlaying] = useState(false);

  // Unified interactive variation & live engine state
  /** B hides the arrows for now; the setting decides which ones there are. */
  const [arrowsHidden, setArrowsHidden] = useState(false);
  const [variation, setVariation] = useState<VariationState | null>(null);
  const [liveEval, setLiveEval] = useState<PositionEval | null>(null);
  const [liveEvalStalled, setLiveEvalStalled] = useState(false);
  /** Explain is playing its line move by move. */
  const [linePlaying, setLinePlaying] = useState(false);

  // Skills, takeaways and the windows they open
  const [skillProgress, setSkillProgress] = useState<SkillProgress | null>(null);
  const skillProgressRef = useRef<SkillProgress>(EMPTY_PROGRESS);
  skillProgressRef.current = skillProgress ?? EMPTY_PROGRESS;
  /** The points this game had to give when it was opened; their stars stay for the visit. */
  const [awards, setAwards] = useState<SkillAward[]>([]);
  const [skillMoment, setSkillMoment] = useState<SkillMoment | null>(null);
  const [pointFlown, setPointFlown] = useState(false);
  const [note, setNote] = useState<BubbleNote | null>(null);
  const [takeaway, setTakeaway] = useState<Takeaway | null>(null);
  const [masteredSkill, setMasteredSkill] = useState<SkillId | null>(null);
  const [skillsTop, setSkillsTop] = useState<number | null>(null);
  const [openSkill, setOpenSkill] = useState<SkillId | null>(null);
  const [choosingCoach, setChoosingCoach] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const celebrationTimer = useRef<number | null>(null);

  const [retryState, setRetryState] = useState<{
    active: boolean;
    status: 'prompt' | 'checking' | 'correct' | 'wrong';
    message?: string;
    playedFen?: string;
    lastMove?: { from: string; to: string };
    hintSquare?: string;
  }>({ active: false, status: 'prompt' });

  const abortRef = useRef<AbortController | null>(null);
  const retryCancelRef = useRef<(() => void) | null>(null);
  const retrySnapTimerRef = useRef<number | null>(null);
  const variationRef = useRef<VariationState | null>(null);
  variationRef.current = variation;
  const retryActiveRef = useRef(false);
  retryActiveRef.current = retryState.active;

  const gameKey = `${game.source}:${game.id}`;
  const engineIdentity = useMemo(() => resolveEngineIdentity(settings), [settings]);
  const remoteTriggerKey = settings.remoteEngineEnabled
    ? `${settings.remoteEnginePreset}:${settings.remoteEngineUrl}`
    : '';

  const cancelRetryEval = useCallback(() => {
    retryCancelRef.current?.();
    retryCancelRef.current = null;
    if (retrySnapTimerRef.current !== null) {
      window.clearTimeout(retrySnapTimerRef.current);
      retrySnapTimerRef.current = null;
    }
  }, []);

  // Load persisted settings first
  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      setSettingsLoaded(true);
    });
    void loadSkillProgress().then(setSkillProgress);
    return watchSettings(setSettings);
  }, []);

  useEffect(() => {
    setSoundVolume(settings.soundVolume);
  }, [settings.soundVolume]);

  // Play Chess.com's own sound files (loaded from its CDN, never bundled).
  useEffect(() => {
    setSampleSoundBase(detectSoundBase());
  }, []);

  useEffect(() => () => cancelRetryEval(), [cancelRetryEval]);

  // Re-orient when game changes
  useEffect(() => {
    cancelRetryEval();
    setFlipped(game.userColor === 'b');
    setCurrentPly(0);
    setReviewSubView('summary');
    setVariation(null);
    setLiveEval(null);
    setRetryState({ active: false, status: 'prompt' });
  }, [game.id, game.pgn, game.userColor, cancelRetryEval]);

  const remoteConfig: RemoteEngineConfig = useMemo(
    () => ({
      enabled: settings.remoteEngineEnabled,
      preset: settings.remoteEnginePreset,
      url: settings.remoteEngineUrl,
      apiKey: settings.remoteEngineApiKey,
    }),
    [
      settings.remoteEngineEnabled,
      settings.remoteEnginePreset,
      settings.remoteEngineUrl,
      settings.remoteEngineApiKey,
    ],
  );

  // Run or load cached game review
  const runAnalysis = useCallback(
    async (activeSettings: OpenReviewSettings, forceRefresh = false) => {
      abortRef.current?.abort();
      cancelRetryEval();
      const controller = new AbortController();
      abortRef.current = controller;

      const identity = resolveEngineIdentity(activeSettings);
      const activeRemote: RemoteEngineConfig = {
        enabled: activeSettings.remoteEngineEnabled,
        preset: activeSettings.remoteEnginePreset,
        url: activeSettings.remoteEngineUrl,
        apiKey: activeSettings.remoteEngineApiKey,
      };

      setStatus('loading');
      setErrorMsg(null);
      setPreviewPoints([]);
      setReport(null);
      setVariation(null);
      setLiveEval(null);

      try {
        if (!forceRefresh) {
          const cached = await getCachedReview(
            gameKey,
            activeSettings.analysisDepth,
            identity.tag,
          );
          if (cached && !controller.signal.aborted) {
            setReport(cached);
            setStatus('ready');
            return;
          }
        }

        const { fens, moves } = extractFensFromPgn(game.pgn);
        const playedMovesUci = moves.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`);
        setProgress({ completed: 0, total: fens.length, phase: 'evaluating' });

        const collected = new Map<number, PositionEval>();
        const evals = await engineClient.analyzeGame({
          fens,
          depth: activeSettings.analysisDepth,
          multipv: 2,
          workerCount: activeSettings.workerCount,
          useLichessCloud: activeSettings.useLichessCloud,
          playedMovesUci,
          engineVariant: activeSettings.engineVariant,
          remoteEngine: activeRemote,
          signal: controller.signal,
          onProgress: (payload) => {
            if (payload.phase === 'refining') {
              setProgress({
                completed: payload.completed,
                total: payload.total,
                phase: 'refining',
              });
              return;
            }
            collected.set(payload.ply, payload.evaluation);
            setProgress({
              completed: payload.completed,
              total: payload.total,
              phase: 'evaluating',
            });
            const pts: EvalGraphPoint[] = Array.from(collected.entries())
              .sort((a, b) => a[0] - b[0])
              .map(([ply, ev]) => ({
                ply,
                score: ev.lines[0]?.score ?? { type: 'cp', value: 0 },
              }));
            setPreviewPoints(pts);
          },
        });

        if (controller.signal.aborted) return;

        const built = buildGameReview(game, evals, activeSettings.analysisDepth, gameKey, {
          engineLabel: identity.label,
          engineVariant: identity.tag,
        });
        await saveCachedReview(built, identity.tag);
        setReport(built);
        setStatus('ready');
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to analyze game.');
        setStatus('error');
      }
    },
    [engineClient, game, gameKey, cancelRetryEval],
  );

  useEffect(() => {
    if (!settingsLoaded) return;
    void runAnalysis(settings);
    return () => {
      abortRef.current?.abort();
    };
  }, [
    settingsLoaded,
    gameKey,
    game.pgn,
    settings.analysisDepth,
    settings.engineVariant,
    settings.remoteEngineEnabled,
    remoteTriggerKey,
  ]);

  const resolvedTheme: ResolvedBoardThemeId =
    settings.boardTheme === 'auto' ? detectedBoardTheme : settings.boardTheme;

  const activeMove = useMemo(() => {
    if (!report || currentPly <= 0) return null;
    return report.moves[currentPly - 1] ?? null;
  }, [report, currentPly]);

  // The marked moves: list icons, graph dots, and where Next and K stop.
  const skillPlies = useMemo<ReadonlySet<number>>(
    () => new Set(settings.skills ? awards.map((a) => a.ply) : []),
    [awards, settings.skills],
  );
  const highlightPlies = useMemo(() => {
    if (!report) return [];
    const me = report.game.userColor;
    const other: PieceColor | undefined = me && (me === 'w' ? 'b' : 'w');
    const only = settings.highlightFor === 'me' ? me : settings.highlightFor === 'opponent' ? other : undefined;
    return highlightedPlies(report.moves, { only, skillPlies });
  }, [report, settings.highlightFor, skillPlies]);
  const highlightSet = useMemo(() => new Set(highlightPlies), [highlightPlies]);

  // What this game can still give is settled when it opens.
  const awardsFor = useRef<GameReviewReport | null>(null);
  useEffect(() => {
    if (!report || !skillProgress || awardsFor.current === report) return;
    awardsFor.current = report;
    setAwards(availableAwards(report, skillProgress, { anyAge: mode === 'playground' }));
  }, [report, skillProgress, mode]);
  const claimedHere = skillProgress && report ? (skillProgress.claimed[report.gameKey] ?? []) : [];
  const skillsLeft = settings.skills ? awards.filter((a) => !claimedHere.includes(a.ply)).length : 0;

  const { startFen } = useMemo(() => {
    try {
      const parser = new Chess();
      parser.loadPgn(game.pgn);
      const custom = parser.getHeaders()['FEN'];
      return { startFen: custom || new Chess().fen() };
    } catch {
      return { startFen: new Chess().fen() };
    }
  }, [game.pgn]);

  // Derive displayed board FEN, last move highlight, arrows & badge
  const boardView = useMemo(() => {
    // The live engine's top move for the side to move in `fen`, once its evaluation has arrived.
    const liveArrowFor = (fen: string): BoardArrow[] => {
      const uci = liveEval && liveEval.fen === fen ? liveEval.lines[0]?.pvUci[0] : undefined;
      return uci && uci.length >= 4 ? [{ from: uci.slice(0, 2), to: uci.slice(2, 4), ...ARROW_LINE }] : [];
    };

    if (variation) {
      const step = variation.cursor >= 0 ? variation.steps[variation.cursor] : null;
      const fen = step ? step.fen : variation.baseFen;
      const arrows: BoardArrow[] = [];
      const nextStep = variation.steps[variation.cursor + 1];
      if (variation.source === 'explain') {
        // The coach points at what each move of the line does.
        const mine = variation.baseFen.split(' ')[1] === fen.split(' ')[1];
        const before = variation.steps[variation.cursor - 1]?.fen ?? variation.baseFen;
        const marks = step && !arrowsHidden ? lineMarks(before, step.uci, step.fen, mine ? 'idea' : 'danger') : NO_MARKS;
        return {
          fen,
          lastMove: step ? { from: step.from, to: step.to } : null,
          badge: null,
          arrows: toBoardArrows(marks),
          marks: marks.squares,
        };
      }
      if (arrowsHidden) {
        // B: no arrows at all.
      } else if (nextStep) {
        arrows.push({ from: nextStep.from, to: nextStep.to, ...ARROW_BEST });
      } else {
        arrows.push(...liveArrowFor(fen));
      }
      const badge =
        variation.source === 'best-line' && variation.cursor === 0 && step
          ? {
              square: step.to,
              classification:
                activeMove && activeMove.uci === step.uci
                  ? activeMove.classification
                  : ('best' as MoveClassification),
            }
          : null;
      return {
        fen,
        lastMove: step ? { from: step.from, to: step.to } : null,
        badge,
        arrows,
      };
    }

    if (retryState.active && activeMove) {
      return {
        fen: retryState.playedFen ?? activeMove.fenBefore,
        lastMove: retryState.lastMove ?? null,
        badge:
          retryState.status === 'correct' && retryState.lastMove
            ? { square: retryState.lastMove.to, classification: 'best' as MoveClassification }
            : null,
        arrows: [] as BoardArrow[],
      };
    }

    // Analysis tab: a plain board, as on Chess.com. The last move gets the board theme's own
    // highlight, and the arrow is the engine's best move for the side to move, matching the lines
    // listed in the panel (not the review's "better move").
    if (activeTab === 'analysis') {
      const fen = activeMove ? activeMove.fenAfter : startFen;
      return {
        fen,
        lastMove: activeMove ? { from: activeMove.from, to: activeMove.to } : null,
        badge: null,
        arrows: arrowsHidden ? [] : liveArrowFor(fen),
      };
    }

    if (activeMove) {
      const mode = arrowsHidden ? 'off' : settings.reviewArrows;
      const skill = skillPlies.has(activeMove.ply);
      const coach =
        mode === 'coach' || mode === 'both' ? coachMarks(activeMove, report?.moves[activeMove.ply - 2]) : NO_MARKS;
      const arrows = toBoardArrows(coach);
      const { bestMoveUci: best } = activeMove;
      if (
        (mode === 'best' || mode === 'both') &&
        !['book', 'best', 'brilliant', 'great'].includes(activeMove.classification) &&
        !activeMove.isForced &&
        best.length >= 4 &&
        best !== activeMove.uci &&
        !coach.arrows.some((a) => `${a.from}${a.to}` === best.slice(0, 4))
      ) {
        arrows.push({ from: best.slice(0, 2), to: best.slice(2, 4), ...ARROW_BEST, color: COACH_TONES.good });
      }
      return {
        fen: activeMove.fenAfter,
        lastMove: { from: activeMove.from, to: activeMove.to },
        badge: {
          square: activeMove.to,
          classification: activeMove.classification,
          skill,
          hidden: !settings.showBoardBadge || (skill && pointFlown),
        },
        arrows,
        marks: coach.squares,
      };
    }

    return { fen: startFen, lastMove: null, badge: null, arrows: [] as BoardArrow[] };
  }, [
    variation,
    liveEval,
    retryState,
    activeMove,
    arrowsHidden,
    settings.reviewArrows,
    settings.showBoardBadge,
    skillPlies,
    pointFlown,
    report,
    startFen,
    activeTab,
  ]);

  // The Best button first takes the played move back (~300 ms). That's an animation, not a place
  // to stop: no engine search and no variation card until the best move is on the board.
  const isRetracting = variation !== null && variation.source !== 'user' && variation.cursor === -1;

  // Single owner of live MultiPV=3 Stockfish evaluation (Analysis tab OR any active variation)
  const ready = status === 'ready' && Boolean(report);
  const shouldRunLiveEval = ready && !retryState.active && !isRetracting && (activeTab === 'analysis' || variation !== null);
  const liveFenTarget = boardView.fen;

  useEffect(() => {
    if (!shouldRunLiveEval) {
      setLiveEval(null);
      setLiveEvalStalled(false);
      return;
    }
    let active = true;
    setLiveEval(null);
    setLiveEvalStalled(false);
    const stallTimer = window.setTimeout(() => {
      if (active) setLiveEvalStalled(true);
    }, 8000);
    const liveDepth = Math.min(Math.max(settings.analysisDepth, 16), 18);
    const stop = engineClient.startLiveEval(
      liveFenTarget,
      liveDepth,
      3,
      (ev) => {
        if (!active || ev.fen !== liveFenTarget) return;
        window.clearTimeout(stallTimer);
        setLiveEvalStalled(false);
        setLiveEval(ev);
      },
      {
        engineVariant: settings.engineVariant,
        remoteEngine: remoteConfig,
      },
    );
    return () => {
      active = false;
      window.clearTimeout(stallTimer);
      stop();
    };
  }, [
    shouldRunLiveEval,
    liveFenTarget,
    settings.analysisDepth,
    settings.engineVariant,
    remoteConfig,
    engineClient,
  ]);

  const evalScore: EvalScore = useMemo(() => {
    if (liveEval && liveEval.fen === boardView.fen && liveEval.lines[0]) {
      return liveEval.lines[0].score;
    }
    if ((retryState.active || (variation && variation.cursor === -1)) && activeMove) {
      return activeMove.evalBefore;
    }
    if (activeMove) return activeMove.evalAfter;
    if (report?.moves[0]) return report.moves[0].evalBefore;
    return { type: 'cp', value: 20 };
  }, [liveEval, boardView.fen, retryState.active, variation, activeMove, report]);

  const gameOver = useMemo(
    () =>
      variation || retryState.active || !activeMove
        ? gameOverLabel(boardView.fen)
        : (activeMove.gameOver ?? null),
    [variation, retryState.active, activeMove, boardView.fen],
  );

  const evalPoints: EvalGraphPoint[] = useMemo(() => {
    if (!report) return previewPoints;
    const pts: EvalGraphPoint[] = [
      { ply: 0, score: report.moves[0]?.evalBefore ?? { type: 'cp', value: 20 } },
    ];
    for (const m of report.moves) {
      pts.push({
        ply: m.ply,
        score: m.evalAfter,
        san: m.san,
        classification: m.classification,
        marked: highlightSet.has(m.ply),
        skill: skillPlies.has(m.ply),
        gameOver: m.gameOver,
      });
    }
    return pts;
  }, [report, previewPoints, highlightSet, skillPlies]);

  const captured = useMemo(() => getCapturedPieces(boardView.fen), [boardView.fen]);

  const playMoveSounds = useCallback(
    (move: MoveReview, quick = false) => {
      // One sound per move, the last move and mate included, as measured on Chess.com.
      playChessSound(pickSoundForSan(move.san), settings.soundEnabled);
      if (quick) return;
      const cue = pickClassificationCue(move.classification);
      if (cue) playChessSound(cue, settings.soundEnabled, 0.14);
    },
    [settings.soundEnabled],
  );

  const plyRef = useRef(currentPly);
  plyRef.current = currentPly;
  const lastQuickSoundAt = useRef(0);

  // Next plays through routine moves one by one (see playThroughTo); any other navigation stops it.
  const playThroughTimerRef = useRef<number | null>(null);
  const playThroughStepRef = useRef(false);
  // Shorter slides while playing through, so brisk moves don't pile up.
  const [playingThrough, setPlayingThrough] = useState(false);
  const stopPlayThrough = useCallback(() => {
    if (playThroughTimerRef.current !== null) window.clearTimeout(playThroughTimerRef.current);
    playThroughTimerRef.current = null;
    setPlayingThrough(false);
  }, []);

  const selectPly = useCallback(
    (ply: number, switchToMoves = false, sound: 'normal' | 'quick' | 'silent' = 'normal') => {
      if (!report) return;
      if (!playThroughStepRef.current) stopPlayThrough();
      cancelRetryEval();
      const prev = plyRef.current;
      const clamped = Math.max(0, Math.min(report.moves.length, ply));
      plyRef.current = clamped;
      setCurrentPly(clamped);
      setVariation(null);
      setLinePlaying(false);
      setNote(null);
      setTakeaway(null);
      setRetryState({ active: false, status: 'prompt' });
      if (switchToMoves) setReviewSubView('moves');

      if (clamped === prev || sound === 'silent' || !settings.soundEnabled) return;
      if (sound === 'quick') {
        const now = performance.now();
        if (now - lastQuickSoundAt.current < 70) return;
        lastQuickSoundAt.current = now;
      }
      // Forward (one move, or Next skipping to a highlighted move): sound the landed move.
      if (clamped > prev) {
        playMoveSounds(report.moves[clamped - 1], sound === 'quick');
        return;
      }
      // Back one move: sound the move taken back. A longer jump sounds the move it lands on, and
      // jumping to the start is silent.
      const sounded = clamped === prev - 1 ? report.moves[prev - 1] : report.moves[clamped - 1];
      if (sounded) playChessSound(pickSoundForSan(sounded.san), true);
    },
    [report, playMoveSounds, settings.soundEnabled, cancelRetryEval, stopPlayThrough],
  );

  // The header heart, like Chess.com's: favourites appear in the toolbar popup.
  const [isFavorite, setIsFavorite] = useState(false);
  useEffect(() => {
    if (!report) return;
    let live = true;
    void isFavoriteReview(report.gameKey).then((v) => {
      if (live) setIsFavorite(v);
    });
    return () => {
      live = false;
    };
  }, [report]);
  // Chess.com's Next doesn't skip routine moves: it plays through them briskly (each one slides,
  // with its sound) and stops on the next highlighted move.
  const PLAY_THROUGH_MS = 200;
  const jumpToPly = useCallback(
    (target: number) => {
      stopPlayThrough();
      if (target - plyRef.current <= 1 || variationRef.current) {
        selectPly(target);
        return;
      }
      const step = () => {
        const next = plyRef.current + 1;
        // Stop if the user opened a line or a retry meanwhile.
        if (next > target || variationRef.current || retryActiveRef.current) {
          playThroughTimerRef.current = null;
          setPlayingThrough(false);
          return;
        }
        // The highlighted move itself gets the normal slide and sound.
        setPlayingThrough(next < target);
        playThroughStepRef.current = true;
        try {
          selectPly(next, false, next === target ? 'normal' : 'quick');
        } finally {
          playThroughStepRef.current = false;
        }
        playThroughTimerRef.current = next < target ? window.setTimeout(step, PLAY_THROUGH_MS) : null;
      };
      step();
    },
    [selectPly, stopPlayThrough],
  );
  useEffect(() => stopPlayThrough, [stopPlayThrough]);

  const stepVariation = useCallback(
    (delta: number) => {
      setLinePlaying(false);
      const prev = variationRef.current;
      if (!prev) return;
      const nextCursor = prev.cursor + delta;
      if (delta < 0) {
        const minCursor = prev.source === 'user' ? -1 : 0;
        if (nextCursor < minCursor) {
          playChessSound('move', settings.soundEnabled);
          variationRef.current = null;
          setVariation(null);
          return;
        }
        const snd = prev.steps[prev.cursor] ? pickSoundForSan(prev.steps[prev.cursor].san) : 'move';
        playChessSound(snd, settings.soundEnabled);
        const updated = { ...prev, cursor: nextCursor };
        variationRef.current = updated;
        setVariation(updated);
        return;
      }
      if (nextCursor >= prev.steps.length) return;
      playChessSound(pickSoundForSan(prev.steps[nextCursor].san), settings.soundEnabled);
      const updated = { ...prev, cursor: nextCursor };
      variationRef.current = updated;
      setVariation(updated);
    },
    [settings.soundEnabled],
  );

  const jumpVariationCursor = useCallback(
    (cursor: number) => {
      setLinePlaying(false);
      const prev = variationRef.current;
      if (!prev) return;
      const clamped = Math.max(-1, Math.min(prev.steps.length - 1, cursor));
      if (clamped >= 0) {
        playChessSound(pickSoundForSan(prev.steps[clamped].san), settings.soundEnabled);
      }
      const updated = { ...prev, cursor: clamped };
      variationRef.current = updated;
      setVariation(updated);
    },
    [settings.soundEnabled],
  );

  /** Puts a line on the board: the played move is taken back first when the line replaces it. */
  const showLine = useCallback(
    (source: 'best-line' | 'explain', baseFen: string, uciMoves: string[], takeBack: boolean) => {
      if (!activeMove) return;
      cancelRetryEval();
      setRetryState({ active: false, status: 'prompt' });
      setAutoPlaying(false);
      setLinePlaying(false);
      setNote(null);
      setTakeaway(null);
      const steps = replayUciSteps(baseFen, uciMoves);
      if (steps.length === 0) return;
      const start: VariationState = { anchorPly: currentPly, baseFen, source, steps, cursor: -1 };
      if (takeBack) playChessSound(pickSoundForSan(activeMove.san), settings.soundEnabled);
      variationRef.current = start;
      setVariation(start);
      window.setTimeout(
        () => {
          if (variationRef.current !== start) return;
          const played = { ...start, cursor: 0 };
          playChessSound(pickSoundForSan(steps[0].san), settings.soundEnabled);
          variationRef.current = played;
          setVariation(played);
          setLinePlaying(source === 'explain' && settings.autoplayLines);
        },
        takeBack ? 300 : 120,
      );
    },
    [activeMove, currentPly, settings.soundEnabled, settings.autoplayLines, cancelRetryEval],
  );

  const closeLine = useCallback(() => {
    playChessSound('move', settings.soundEnabled);
    setLinePlaying(false);
    variationRef.current = null;
    setVariation(null);
  }, [settings.soundEnabled]);

  // Best: the played move goes back, then the best one is played. Its follow-up is one → away.
  const handleShowBestLine = useCallback(() => {
    if (!activeMove) return;
    if (variation?.source === 'best-line') closeLine();
    else showLine('best-line', activeMove.fenBefore, activeMove.bestLineUci.slice(0, 5), true);
  }, [activeMove, variation, closeLine, showLine]);

  // Explain: what the move leads to, played out with a word from the coach on every move. For a
  // missed chance, that's the chance itself.
  const handleExplain = useCallback(() => {
    if (!activeMove) return;
    if (variation?.source === 'explain') closeLine();
    else if (activeMove.classification === 'miss' && activeMove.bestLineUci.length > 0) {
      showLine('explain', activeMove.fenBefore, activeMove.bestLineUci.slice(0, 5), true);
    } else if (activeMove.replyUci?.length) {
      showLine('explain', activeMove.fenAfter, activeMove.replyUci.slice(0, 5), false);
    }
  }, [activeMove, variation, closeLine, showLine]);

  useEffect(() => {
    if (!linePlaying || !variation) return;
    if (variation.cursor >= variation.steps.length - 1) {
      setLinePlaying(false);
      return;
    }
    // Long enough to read what the coach says about the move, whatever the delay is set to.
    const timer = window.setTimeout(() => {
      if (variationRef.current !== variation) return;
      const next = { ...variation, cursor: variation.cursor + 1 };
      playChessSound(pickSoundForSan(next.steps[next.cursor].san), settings.soundEnabled);
      variationRef.current = next;
      setVariation(next);
    }, settings.lineDelay + 240);
    return () => window.clearTimeout(timer);
  }, [linePlaying, variation, settings.lineDelay, settings.soundEnabled]);

  // Landing on a move that gives a Skill point opens its strip. The point is claimed once it lands
  // there, so flicking past a move doesn't use it up.
  const showsMove = activeTab === 'review' && reviewSubView === 'moves' && !variation && !retryState.active;
  useEffect(() => {
    if (celebrationTimer.current !== null) window.clearTimeout(celebrationTimer.current);
    celebrationTimer.current = null;
    setMasteredSkill(null);
    setPointFlown(false);
    const award = settings.skills ? awards.find((a) => a.ply === currentPly) : undefined;
    if (!award || !report || activeTab !== 'review' || reviewSubView !== 'moves') {
      setSkillMoment(null);
      return;
    }
    const progress = skillProgressRef.current;
    const earning = !(progress.claimed[report.gameKey] ?? []).includes(award.ply);
    const points = Math.min(SKILL_BY_ID[award.skill].target, pointsIn(award.skill, progress) + (earning ? 1 : 0));
    setSkillMoment({ ply: award.ply, skill: award.skill, points, earning });
    setPointFlown(!earning);
    if (earning) playChessSound('skillHighlight', settings.soundEnabled, 0.12);
    // Only a new move (or a new game's points) starts a new moment.
  }, [currentPly, awards, activeTab, reviewSubView, settings.skills]);

  const handleSkillLanded = () => {
    const award = awards.find((a) => a.ply === skillMoment?.ply);
    if (!award || !report) return;
    const result = claim(skillProgressRef.current, report.gameKey, award);
    if (!result) return;
    skillProgressRef.current = result.progress;
    setSkillProgress(result.progress);
    void saveSkillProgress(result.progress);
    if (!result.mastered) {
      playChessSound('skillProgress', settings.soundEnabled);
      return;
    }
    playChessSound('skillMastery', settings.soundEnabled);
    setMasteredSkill(award.skill);
    const next = result.unlocked[0];
    setNote({
      star: true,
      before: `You’ve mastered ${result.skill.name}!`,
      text: next ? `That’s ${result.skill.target} out of ${result.skill.target}. Next up: ${next.name}.` : `That’s ${result.skill.target} out of ${result.skill.target}. Great work!`,
    });
    celebrationTimer.current = window.setTimeout(() => {
      setMasteredSkill(null);
      if (!next) return;
      playChessSound('skillUnlocked', settings.soundEnabled);
      setOpenSkill(next.id);
    }, CELEBRATION_MS + 500);
  };
  useEffect(
    () => () => {
      if (celebrationTimer.current !== null) window.clearTimeout(celebrationTimer.current);
    },
    [],
  );

  /** The middle of the played move's square, where a Skill point sets off from. */
  const skillOrigin = () => {
    const board = stageRef.current?.querySelector('.or-board')?.getBoundingClientRect();
    if (!board || !activeMove) return null;
    const col = activeMove.to.charCodeAt(0) - 97;
    const row = 8 - Number(activeMove.to[1]);
    const cell = board.width / 8;
    return {
      x: board.left + ((flipped ? 7 - col : col) + 0.88) * cell,
      y: board.top + ((flipped ? 7 - row : row) + 0.12) * cell,
    };
  };

  const handleTakeaway = (t: Takeaway) => {
    if (takeaway?.area === t.area) {
      setTakeaway(null);
      setNote(null);
      return;
    }
    selectPly(t.ply, true, 'silent');
    playChessSound('takeaway', settings.soundEnabled);
    setTakeaway(t);
    setNote({ before: t.title, text: t.text });
  };

  /** The menu covers the panel from under the coach's buttons, as on Chess.com. */
  const openSkillsMenu = () => {
    const panel = panelRef.current?.getBoundingClientRect();
    const actions = panelRef.current?.querySelector('.or-review-actions')?.getBoundingClientRect();
    setSkillsTop(panel && actions ? Math.round(actions.bottom - panel.top + 8) : 64);
  };

  const handleJumpKeyMoment = useCallback(
    (direction: -1 | 1) => {
      if (!report || highlightPlies.length === 0) return;
      setAutoPlaying(false);
      setReviewSubView('moves');
      if (direction === 1) {
        jumpToPly(highlightPlies.find((p) => p > currentPly) ?? report.moves.length);
      } else {
        const prevList = highlightPlies.filter((p) => p < currentPly);
        selectPly(prevList.length > 0 ? prevList[prevList.length - 1] : 0, true);
      }
    },
    [report, highlightPlies, currentPly, selectPly, jumpToPly],
  );

  // Smart Auto-Play pacing: fast on routine moves, pause on key moments
  useEffect(() => {
    if (!autoPlaying || !report) return;
    if (currentPly >= report.moves.length) {
      setAutoPlaying(false);
      return;
    }
    const currentShown = currentPly > 0 ? report.moves[currentPly - 1] : undefined;
    const delayMs = delayForAutoPlay(currentShown, settings.autoPlaySpeed);
    const timer = window.setTimeout(() => {
      const nextPly = plyRef.current + 1;
      const nextMove = report.moves[nextPly - 1];
      const nextIsRoutine =
        settings.autoPlaySpeed !== 'steady' &&
        nextMove &&
        !CLASSIFICATION_META[nextMove.classification].isKeyMoment &&
        nextMove.classification !== 'inaccuracy';
      selectPly(nextPly, false, nextIsRoutine ? 'quick' : 'normal');
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, report, currentPly, selectPly, settings.autoPlaySpeed]);

  const handleToggleAutoPlay = useCallback(() => {
    if (!report) return;
    if (autoPlaying) {
      setAutoPlaying(false);
      return;
    }
    cancelRetryEval();
    setVariation(null);
    setRetryState({ active: false, status: 'prompt' });
    setActiveTab('review');
    setReviewSubView('moves');
    if (currentPly >= report.moves.length) {
      selectPly(0, true, 'silent');
    }
    setAutoPlaying(true);
  }, [report, autoPlaying, currentPly, selectPly, cancelRetryEval]);

  const handleShowRetryHint = useCallback(() => {
    if (!activeMove?.bestMoveUci || activeMove.bestMoveUci.length < 2) return;
    setRetryState((prev) => ({
      ...prev,
      hintSquare: activeMove.bestMoveUci.slice(0, 2),
    }));
  }, [activeMove]);

  const toggleRetry = useCallback(() => {
    cancelRetryEval();
    setAutoPlaying(false);
    setVariation(null);
    setRetryState((prev) =>
      prev.active
        ? { active: false, status: 'prompt' }
        : { active: true, status: 'prompt', message: 'Find a better move for this position.' },
    );
  }, [cancelRetryEval]);

  // Keyboard shortcuts (capture phase so Chess.com's hidden board never intercepts)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = (e.composedPath()[0] ?? e.target) as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      const windowOpen = showSettings || choosingCoach || openSkill !== null;
      if (windowOpen && e.key !== 'Escape') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      let handled = true;
      const step = e.repeat ? 'quick' : 'normal';
      const lower = e.key.toLowerCase();

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (variation) stepVariation(1);
        else selectPly(plyRef.current + 1, false, step);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (variation) stepVariation(-1);
        else selectPly(plyRef.current - 1, false, step);
      } else if (e.key === 'ArrowUp' || e.key === 'Home') {
        e.preventDefault();
        selectPly(0);
      } else if (e.key === 'ArrowDown' || e.key === 'End') {
        e.preventDefault();
        if (report) selectPly(report.moves.length);
      } else if (lower === 'f') {
        setFlipped((v) => !v);
      } else if (lower === 'b') {
        setArrowsHidden((v) => !v);
      } else if (lower === 'm' && activeTab === 'review' && reviewSubView === 'moves') {
        handleShowBestLine();
      } else if (lower === 'e' && activeTab === 'review' && reviewSubView === 'moves') {
        handleExplain();
      } else if (
        lower === 'r' &&
        activeTab === 'review' &&
        reviewSubView === 'moves' &&
        activeMove &&
        CLASSIFICATION_META[activeMove.classification].isRetryable
      ) {
        toggleRetry();
      } else if (lower === 'k' && ready) {
        handleJumpKeyMoment(e.shiftKey ? -1 : 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleToggleAutoPlay();
      } else if (e.key === 'Escape') {
        if (openSkill) setOpenSkill(null);
        else if (choosingCoach) setChoosingCoach(false);
        else if (showSettings) setShowSettings(false);
        else if (skillsTop !== null) setSkillsTop(null);
        else if (autoPlaying) setAutoPlaying(false);
        else {
          cancelRetryEval();
          setRetryState({ active: false, status: 'prompt' });
          setLinePlaying(false);
          setVariation(null);
        }
      } else {
        handled = false;
      }

      if (handled) e.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    report,
    variation,
    stepVariation,
    selectPly,
    showSettings,
    choosingCoach,
    openSkill,
    skillsTop,
    handleExplain,
    autoPlaying,
    activeTab,
    reviewSubView,
    activeMove,
    ready,
    handleShowBestLine,
    handleJumpKeyMoment,
    handleToggleAutoPlay,
    toggleRetry,
    cancelRetryEval,
  ]);

  // Board move handler (Live-evaluated Retry Mode OR Interactive Variation branching)
  const handleBoardMove = useCallback(
    (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
      if (retryState.active && activeMove) {
        cancelRetryEval();
        const playedUci = `${from}${to}${promotion ?? ''}`;
        const chess = new Chess(activeMove.fenBefore);
        const moved = chess.move({ from, to, promotion });
        if (!moved) return;

        const afterFen = chess.fen();
        playChessSound(pickSoundForSan(moved.san), settings.soundEnabled);

        if (playedUci === activeMove.bestMoveUci) {
          playChessSound('retryCorrect', settings.soundEnabled, 0.12);
          setRetryState({
            active: true,
            status: 'correct',
            message: `${moved.san} is the best move! Nicely found!`,
            playedFen: afterFen,
            lastMove: { from: moved.from, to: moved.to },
          });
          return;
        }
        const showWrongWithSnapback = (msg: string) => {
          playChessSound('retryWrong', settings.soundEnabled, 0.12);
          setRetryState((prev) => ({
            active: true,
            status: 'wrong',
            message: msg,
            playedFen: afterFen,
            lastMove: { from: moved.from, to: moved.to },
            hintSquare: prev.hintSquare,
          }));
          if (retrySnapTimerRef.current !== null) {
            window.clearTimeout(retrySnapTimerRef.current);
          }
          retrySnapTimerRef.current = window.setTimeout(() => {
            retrySnapTimerRef.current = null;
            setRetryState((prev) =>
              prev.active && prev.status === 'wrong'
                ? {
                    active: true,
                    status: 'wrong',
                    message: prev.message,
                    hintSquare: prev.hintSquare,
                  }
                : prev,
            );
          }, 650);
        };

        if (playedUci === activeMove.uci) {
          showWrongWithSnapback(`${moved.san} is the move played in the game. Try a stronger one!`);
          return;
        }

        // Fast live evaluation for strong alternative moves
        setRetryState((prev) => ({
          active: true,
          status: 'checking',
          message: `Checking ${moved.san}…`,
          playedFen: afterFen,
          lastMove: { from: moved.from, to: moved.to },
          hintSquare: prev.hintSquare,
        }));

        let settled = false;
        let lastScore: EvalScore | null = null;
        const finishCheck = (score: EvalScore | null) => {
          if (settled) return;
          settled = true;
          cancelRetryEval();
          if (!score) {
            showWrongWithSnapback(`${moved.san} isn't the top engine move here. Try again!`);
            return;
          }
          const winAfter = evalToPlayerWinPercent(score, activeMove.color);
          const loss = Math.max(0, activeMove.winPercentBefore - winAfter);
          if (loss <= 1.0) {
            playChessSound('retryCorrect', settings.soundEnabled, 0.12);
            setRetryState({
              active: true,
              status: 'correct',
              message: `${moved.san} is just as strong as ${activeMove.bestMoveSan} (${formatEval(score)})! Great find!`,
              playedFen: afterFen,
              lastMove: { from: moved.from, to: moved.to },
            });
          } else if (loss <= 3.0) {
            playChessSound('retryCorrect', settings.soundEnabled, 0.12);
            setRetryState({
              active: true,
              status: 'correct',
              message: `${moved.san} is a strong alternative (${formatEval(score)}), close to ${activeMove.bestMoveSan}!`,
              playedFen: afterFen,
              lastMove: { from: moved.from, to: moved.to },
            });
          } else if (loss <= 7.0) {
            showWrongWithSnapback(
              `${moved.san} is playable (${formatEval(score)}), but there's a sharper move here. Try again!`,
            );
          } else {
            showWrongWithSnapback(
              `${moved.san} gives up too much (${formatEval(score)}). Try again, or press Best to see it.`,
            );
          }
        };

        const timer = window.setTimeout(() => finishCheck(lastScore), 1400);
        const stop = engineClient.startLiveEval(
          afterFen,
          12,
          1,
          (ev) => {
            if (ev.fen !== afterFen || !ev.lines[0]) return;
            lastScore = ev.lines[0].score;
            if (ev.depth >= 12) finishCheck(lastScore);
          },
          { engineVariant: settings.engineVariant, remoteEngine: remoteConfig },
        );
        retryCancelRef.current = () => {
          window.clearTimeout(timer);
          stop();
        };
        return;
      }

      // Free variation branching (works in BOTH Review & Analysis tabs)
      const baseFen = boardView.fen;
      const chess = new Chess(baseFen);
      try {
        const moved = chess.move({ from, to, promotion });
        if (!moved) return;
        playChessSound(pickSoundForSan(moved.san), settings.soundEnabled);
        setAutoPlaying(false);
        setLinePlaying(false);
        const newStep: VariationStep = {
          uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
          san: moved.san,
          from: moved.from,
          to: moved.to,
          fen: chess.fen(),
        };
        setVariation((prev) => {
          if (!prev) {
            return {
              anchorPly: currentPly,
              baseFen,
              source: 'user',
              steps: [newStep],
              cursor: 0,
            };
          }
          const kept = prev.steps.slice(0, prev.cursor + 1);
          const nextSteps = [...kept, newStep];
          return {
            ...prev,
            source: 'user',
            steps: nextSteps,
            cursor: nextSteps.length - 1,
          };
        });
      } catch {
        // Ignore illegal move
      }
    },
    [
      retryState.active,
      activeMove,
      boardView.fen,
      currentPly,
      settings.soundEnabled,
      settings.engineVariant,
      remoteConfig,
      engineClient,
      cancelRetryEval,
    ],
  );

  // Play 1..N moves from a live possibility / PV line onto the active variation
  const handlePlayVariationLine = useCallback(
    (uciMoves: string[]) => {
      if (uciMoves.length === 0) return;
      cancelRetryEval();
      setAutoPlaying(false);
      if (retryState.active) {
        setRetryState({ active: false, status: 'prompt' });
      }
      const baseFen = boardView.fen;
      const added = replayUciSteps(baseFen, uciMoves);
      if (added.length === 0) return;

      playChessSound(pickSoundForSan(added[added.length - 1].san), settings.soundEnabled);
      setVariation((prev) => {
        if (!prev) {
          return {
            anchorPly: currentPly,
            baseFen,
            source: 'user',
            steps: added,
            cursor: added.length - 1,
          };
        }
        const kept = prev.steps.slice(0, prev.cursor + 1);
        const nextSteps = [...kept, ...added];
        return {
          ...prev,
          steps: nextSteps,
          cursor: nextSteps.length - 1,
        };
      });
    },
    [boardView.fen, currentPly, retryState.active, settings.soundEnabled, cancelRetryEval],
  );

  const handleSaveSettings = async (patch: Partial<OpenReviewSettings>) => {
    setSettings(await saveSettings(patch));
  };

  const jumpToClassification = useCallback(
    (cls: MoveClassification, color?: PieceColor) => {
      if (!report) return;
      const matches = report.moves.filter(
        (m) => m.classification === cls && (!color || m.color === color),
      );
      if (matches.length === 0) return;
      const next = matches.find((m) => m.ply > currentPly) ?? matches[0];
      selectPly(next.ply, true);
    },
    [report, currentPly, selectPly],
  );

  const clocks = useMemo(() => {
    // Before a side's first move its clock shows the starting time, as on Chess.com.
    const tc = parseTimeControl(game.timeControl);
    const start = tc ? clockText(tc.base) : undefined;
    const result: { w?: string; b?: string } = { w: start, b: start };
    if (!report) return result;
    for (let i = 0; i < Math.min(currentPly, report.moves.length); i++) {
      const m = report.moves[i];
      if (m.clock) result[m.color] = m.clock;
    }
    return result;
  }, [report, currentPly, game.timeControl]);

  const sideToMove: PieceColor = useMemo(() => {
    const parts = boardView.fen.split(' ');
    return parts[1] === 'b' ? 'b' : 'w';
  }, [boardView.fen]);

  const livePieceBase = settings.pieceSet === 'auto' ? (liveTheme?.pieceBaseUrl ?? NEO_PIECE_BASE) : null;
  const liveBoardImage = settings.boardTheme === 'auto' ? liveTheme?.boardImageUrl : undefined;

  const topPlayer = flipped ? game.white : game.black;
  const bottomPlayer = flipped ? game.black : game.white;
  const topCaptured = flipped ? captured.whiteCaptured : captured.blackCaptured;
  const bottomCaptured = flipped ? captured.blackCaptured : captured.whiteCaptured;
  const topMatAdv = flipped
    ? Math.max(0, captured.materialDiff)
    : Math.max(0, -captured.materialDiff);
  const bottomMatAdv = flipped
    ? Math.max(0, -captured.materialDiff)
    : Math.max(0, captured.materialDiff);

  const scrubTick = useCallback(() => {
    playChessSound('scrubTick', settings.soundEnabled);
  }, [settings.soundEnabled]);

  const exitRetryAndLines = () => {
    cancelRetryEval();
    setRetryState({ active: false, status: 'prompt' });
    setLinePlaying(false);
    variationRef.current = null;
    retryActiveRef.current = false;
    setVariation(null);
  };

  const inMoves = activeTab === 'review' && reviewSubView === 'moves';
  const atEnd = report ? currentPly >= report.moves.length : true;
  const workspaceStyle = liveTheme?.headingFont
    ? ({
        '--or-font-heading': `"${liveTheme.headingFont}", 'Chess Sans', 'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, Helvetica, Arial, sans-serif`,
      } as React.CSSProperties)
    : undefined;

  const friendlyErrorBody = (() => {
    const raw = (errorMsg ?? '').toLowerCase();
    if (/offscreen|worker|wasm|stockfish|timeout|timed out/.test(raw)) {
      return 'Stockfish couldn’t start on this page. Try again, or reload the Chess.com tab if the extension was recently updated.';
    }
    if (/no moves|empty|pgn/.test(raw)) {
      return 'No moves were found to analyze in this game. Open a finished game with at least one move.';
    }
    return 'Something interrupted the engine before it finished. Try running the review again.';
  })();

  const toggleSound = () => {
    // Off means off, even on a page that can no longer save it.
    setSettings((prev) => ({ ...prev, soundEnabled: !settings.soundEnabled }));
    void handleSaveSettings({ soundEnabled: !settings.soundEnabled }).catch(() => {});
  };
  const leave = () => {
    abortRef.current?.abort();
    cancelRetryEval();
    onClose?.();
  };

  const activeEngineLabel = report?.engineLabel ?? engineIdentity.label;
  const annotatedPgn = useMemo(() => (report ? exportAnnotatedPgn(report) : undefined), [report]);
  const handleWheelStep = useCallback(
    (delta: -1 | 1) => {
      if (!ready || retryState.active || showSettings || openSkill || choosingCoach) return;
      setAutoPlaying(false);
      if (variationRef.current) {
        stepVariation(delta);
      } else {
        selectPly(
          plyRef.current + delta,
          activeTab === 'review' && reviewSubView === 'summary',
          'quick',
        );
      }
    },
    [ready, retryState.active, showSettings, openSkill, choosingCoach, stepVariation, selectPly, activeTab, reviewSubView],
  );

  return (
    <PieceSetContext.Provider value={livePieceBase}>
      <CoachContext.Provider value={settings.coach}>
      <div
        className={`or-workspace is-${mode}${autoPlaying ? ' is-fast-nav' : ''}`}
        style={workspaceStyle}
      >
        {/* Board column: player, eval bar + board, player */}
        <div className="or-board-column">
          <PlayerBar
            player={topPlayer}
            capturedPieces={topCaptured}
            materialAdvantage={topMatAdv}
            clock={clocks[topPlayer.color]}
            isToMove={sideToMove === topPlayer.color}
          />

          <div className={`or-board-stage${skillMoment?.earning && !pointFlown && showsMove ? ' is-earning' : ''}`} ref={stageRef}>
            {settings.showEvalBar && <EvalBar score={evalScore} flipped={flipped} gameOver={gameOver} />}
            <ChessBoard
              fen={boardView.fen}
              flipped={flipped}
              themeId={resolvedTheme}
              lastMove={boardView.lastMove}
              badge={boardView.badge}
              arrows={boardView.arrows}
              marks={boardView.marks?.map((m) => ({ square: m.square, color: COACH_TONES[m.tone] }))}
              hintSquare={retryState.active ? (retryState.hintSquare ?? null) : null}
              interactive
              onMoveAttempt={handleBoardMove}
              onWheelStep={ready && !retryState.active && !showSettings ? handleWheelStep : undefined}
              boardImageUrl={liveBoardImage}
              coordLight={settings.boardTheme === 'auto' ? liveTheme?.coordLight : undefined}
              coordDark={settings.boardTheme === 'auto' ? liveTheme?.coordDark : undefined}
              highlightColor={settings.boardTheme === 'auto' ? liveTheme?.highlightColor : undefined}
              fastSlides={playingThrough}
            />
            {masteredSkill && <BoardCelebration celebration={{ kind: 'skill', value: 0, skill: masteredSkill }} />}
            <BoardControls
              soundEnabled={settings.soundEnabled}
              onSettings={() => setShowSettings(true)}
              onFlip={() => setFlipped((v) => !v)}
            />
          </div>

          <PlayerBar
            player={bottomPlayer}
            capturedPieces={bottomCaptured}
            materialAdvantage={bottomMatAdv}
            clock={clocks[bottomPlayer.color]}
            isToMove={sideToMove === bottomPlayer.color}
          />
        </div>

        {/* Sidebar */}
        <aside className="or-panel" aria-label="Game Review" ref={panelRef}>
          <header className="or-panel-header">
            <div className="or-header-side">
              {ready && (activeTab === 'analysis' || inMoves) && (
                <button
                  type="button"
                  className="or-icon-btn"
                  title={activeTab === 'analysis' ? 'Back to the review' : 'Back to the report'}
                  aria-label={activeTab === 'analysis' ? 'Back to the review' : 'Back to the report'}
                  onClick={() => {
                    if (activeTab === 'analysis') {
                      setActiveTab('review');
                      setReviewSubView(currentPly > 0 ? 'moves' : 'summary');
                    } else {
                      exitRetryAndLines();
                      setAutoPlaying(false);
                      setReviewSubView('summary');
                    }
                  }}
                >
                  <Icon name="arrowLeft" size={26} />
                </button>
              )}
              {report && mode === 'extension' && (
                <button
                  type="button"
                  className={`or-icon-btn or-fav-btn${isFavorite ? ' is-on' : ''}`}
                  title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-pressed={isFavorite}
                  onClick={() => {
                    void toggleFavoriteReview(report).then(setIsFavorite);
                  }}
                >
                  <Icon name={isFavorite ? 'heartFilled' : 'heart'} size={26} />
                </button>
              )}
            </div>
            <div className="or-panel-title">
              <Icon
                name={activeTab === 'analysis' ? 'analysis' : 'reviewMag'}
                size={26}
                className={`or-panel-title-icon${activeTab === 'review' ? ' is-reviewing' : ''}`}
              />
              <h1>{activeTab === 'analysis' ? 'Analysis' : 'Game Review'}</h1>
            </div>
            <div className="or-header-actions">
              <button
                type="button"
                className="or-icon-btn"
                title={settings.soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
                aria-label={settings.soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
                aria-pressed={!settings.soundEnabled}
                onClick={toggleSound}
              >
                <Icon name={settings.soundEnabled ? 'volume' : 'mute'} size={24} />
              </button>
              {/* In Analysis the title already has the magnifier, and the back arrow leads out. */}
              {ready && activeTab !== 'analysis' && (
                <button
                  type="button"
                  className="or-icon-btn"
                  title="Analysis"
                  aria-label="Open analysis"
                  onClick={() => {
                    cancelRetryEval();
                    setRetryState({ active: false, status: 'prompt' });
                    setActiveTab('analysis');
                  }}
                >
                  <Icon name="analysis" size={24} />
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  className="or-icon-btn"
                  title={mode === 'extension' ? 'Back to Chess.com' : 'Close'}
                  aria-label={mode === 'extension' ? 'Close the review' : 'Close'}
                  onClick={leave}
                >
                  <Icon name="close" size={20} />
                </button>
              )}
            </div>
          </header>

          <div className="or-panel-body">
            {status === 'loading' && (
              <LoadingOverlay
                completed={progress.completed}
                total={progress.total}
                depth={settings.analysisDepth}
                phase={progress.phase}
                game={game}
                showAvatar={settings.showCoachAvatar}
                onChooseCoach={() => setChoosingCoach(true)}
              />
            )}

            {status === 'error' && (
              <div className="or-error-card">
                <div className="or-coach-row">
                  <CoachAvatar expression="concerned" size={56} />
                  <div className="or-speech-bubble">
                    <div className="or-bubble-title">The review couldn’t finish</div>
                    <div className="or-bubble-body">{friendlyErrorBody}</div>
                    {errorMsg && <div className="or-error-detail">{errorMsg}</div>}
                  </div>
                </div>
                <div className="or-error-actions">
                  <button
                    type="button"
                    className="or-btn-primary is-compact"
                    onClick={() => void runAnalysis(settings, true)}
                  >
                    Try again
                  </button>
                  <button
                    type="button"
                    className="or-btn-secondary is-compact"
                    onClick={() => setShowSettings(true)}
                  >
                    Settings
                  </button>
                </div>
              </div>
            )}

            {ready && report && activeTab === 'review' && reviewSubView === 'summary' && (
              <SummaryView
                report={report}
                evalPoints={evalPoints}
                currentPly={currentPly}
                skillPoints={skillsLeft > 0 ? skillsLeft : null}
                showAvatar={settings.showCoachAvatar}
                onChooseCoach={() => setChoosingCoach(true)}
                onSelectPly={(ply, scrubbing) => selectPly(ply, true, scrubbing ? 'silent' : 'normal')}
                onScrub={scrubTick}
                onJumpToClassification={jumpToClassification}
              />
            )}

            {ready && report && inMoves && (
              <MoveReviewView
                report={report}
                settings={settings}
                evalPoints={evalPoints}
                currentPly={currentPly}
                activeMove={activeMove}
                highlights={highlightSet}
                skillPlies={skillPlies}
                skillMoment={showsMove ? skillMoment : null}
                note={variation ? null : note}
                takeaway={takeaway}
                variation={variation}
                isRetracting={isRetracting}
                explaining={variation?.source === 'explain'}
                liveEval={liveEval}
                retryState={retryState}
                onSelectPly={(ply, scrubbing) => selectPly(ply, false, scrubbing ? 'silent' : 'normal')}
                onScrub={scrubTick}
                onChooseCoach={() => setChoosingCoach(true)}
                onExplain={handleExplain}
                onToggleBest={handleShowBestLine}
                onToggleRetry={toggleRetry}
                onShowRetryHint={handleShowRetryHint}
                onJumpVariationCursor={jumpVariationCursor}
                onResetToMainline={exitRetryAndLines}
                onNext={() => {
                  exitRetryAndLines();
                  jumpToPly(nextHighlightedPly(report.moves, currentPly, highlightPlies));
                }}
                nextDisabled={atEnd}
                onSelectTakeaway={handleTakeaway}
                onSkillTakeoff={() => setPointFlown(true)}
                onSkillLanded={handleSkillLanded}
                skillOrigin={skillOrigin}
                onOpenSkill={setOpenSkill}
                onShowReport={() => {
                  exitRetryAndLines();
                  setReviewSubView('summary');
                }}
                onNewGame={
                  mode === 'extension'
                    ? () => {
                        window.location.href = 'https://www.chess.com/play/online';
                      }
                    : undefined
                }
              />
            )}

            {ready && report && activeTab === 'analysis' && (
              <AnalysisTab
                fen={boardView.fen}
                pgn={game.pgn}
                annotatedPgn={annotatedPgn}
                engineLabel={activeEngineLabel}
                liveEval={liveEval}
                liveEvalStalled={liveEvalStalled}
                variation={variation}
                onPlayPvLine={handlePlayVariationLine}
                onStepVariation={stepVariation}
                onJumpVariationCursor={jumpVariationCursor}
                onResetToGame={() => setVariation(null)}
                onFlip={() => setFlipped((v) => !v)}
              />
            )}
          </div>

          {/* Docked footer: Start Review on the report, Chess.com's five-button transport elsewhere. */}
          {ready && report && (
            <footer className={`or-panel-footer${activeTab === 'review' && reviewSubView === 'summary' ? ' is-start' : ''}`}>
              {activeTab === 'review' && reviewSubView === 'summary' ? (
                <div key="start" className="or-footer-primary">
                  <button
                    type="button"
                    className="or-btn-primary is-xl"
                    onClick={() => selectPly(currentPly > 0 && currentPly < report.moves.length ? currentPly : 1, true)}
                  >
                    Start Review
                  </button>
                </div>
              ) : (
                <div key="transport" className="or-footer-primary is-transport">
                  <button
                    type="button"
                    className="or-btn-secondary"
                    title="First move (↑)"
                    aria-label="First move"
                    disabled={currentPly === 0 && !variation}
                    onClick={() => selectPly(0)}
                  >
                    <Icon name="first" size={24} />
                  </button>
                  <button
                    type="button"
                    className="or-btn-secondary"
                    title="Previous move (←)"
                    aria-label="Previous move"
                    disabled={!variation && currentPly === 0}
                    onClick={() => (variation ? stepVariation(-1) : selectPly(currentPly - 1))}
                  >
                    <Icon name="chevronLeft" size={24} />
                  </button>
                  {inMoves && (
                    <button
                      type="button"
                      className="or-btn-secondary"
                      title={autoPlaying ? 'Pause (Space)' : 'Play (Space)'}
                      aria-label={autoPlaying ? 'Pause auto-play' : 'Start auto-play'}
                      onClick={handleToggleAutoPlay}
                    >
                      <Icon name={autoPlaying ? 'pause' : 'play'} size={22} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="or-btn-secondary"
                    title="Next move (→)"
                    aria-label="Next move"
                    disabled={variation ? variation.cursor >= variation.steps.length - 1 : atEnd}
                    onClick={() => (variation ? stepVariation(1) : selectPly(currentPly + 1))}
                  >
                    <Icon name="chevronRight" size={24} />
                  </button>
                  <button
                    type="button"
                    className="or-btn-secondary"
                    title="Last move (↓)"
                    aria-label="Last move"
                    disabled={atEnd && !variation}
                    onClick={() => selectPly(report.moves.length)}
                  >
                    <Icon name="last" size={24} />
                  </button>
                </div>
              )}
              {!(activeTab === 'review' && reviewSubView === 'summary') && (
                <ShareSkills
                  report={report}
                  fen={boardView.fen}
                  onOpenSkills={settings.skills && activeTab === 'review' ? openSkillsMenu : undefined}
                />
              )}
            </footer>
          )}
          {skillsTop !== null && settings.skills && (
            <div className="or-skills-layer" style={{ top: skillsTop }}>
              <SkillsMenu
                progress={skillProgress ?? EMPTY_PROGRESS}
                onOpenSkill={setOpenSkill}
                onClose={() => setSkillsTop(null)}
              />
            </div>
          )}
        </aside>

        {openSkill && (
          <SkillCard
            id={openSkill}
            themeId={resolvedTheme}
            boardImageUrl={liveBoardImage}
            onClose={() => setOpenSkill(null)}
          />
        )}

        {choosingCoach && (
          <CoachPicker
            value={settings.coach}
            onPick={(coach) => {
              setSettings((prev) => ({ ...prev, coach }));
              void handleSaveSettings({ coach }).catch(() => {});
            }}
            onClose={() => setChoosingCoach(false)}
          />
        )}

        {showSettings && (
          <SettingsModal
            settings={settings}
            testRemoteEngine={(cfg) => engineClient.testRemoteEngine(cfg)}
            onSave={handleSaveSettings}
            onClose={() => setShowSettings(false)}
            onReanalyze={ready ? (next) => void runAnalysis(next, true) : undefined}
          />
        )}
      </div>
      </CoachContext.Provider>
    </PieceSetContext.Provider>
  );
};
