export type PieceColor = 'w' | 'b';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'tricky'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type GamePhaseName = 'opening' | 'middlegame' | 'endgame';

export type BoardThemeId = 'auto' | 'green' | 'brown' | 'blue' | 'icy-sea' | 'walnut';

export type ResolvedBoardThemeId = Exclude<BoardThemeId, 'auto'>;

export interface EvalScore {
  type: 'cp' | 'mate';
  /** Centipawns (cp) or moves-to-mate (mate), ALWAYS normalized to White's perspective. */
  value: number;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  score: EvalScore;
  pvUci: string[];
  pvSan: string[];
}

export interface PositionEval {
  fen: string;
  depth: number;
  source: 'stockfish' | 'lichess-cloud';
  lines: EngineLine[];
}

export interface PlayerFlag {
  image: string;
  position: string;
  size: string;
  width: string;
  height: string;
  country?: string;
}

export interface PlayerInfo {
  username: string;
  rating?: number;
  avatarUrl?: string;
  title?: string;
  /** The flag shown on the page, read from Chess.com's own sprite at runtime (never bundled). */
  flag?: PlayerFlag;
  color: PieceColor;
}

export interface ExtractedGame {
  id: string;
  url?: string;
  pgn: string;
  white: PlayerInfo;
  black: PlayerInfo;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  timeControl?: string;
  timeClass?: string;
  termination?: string;
  date?: string;
  userColor?: PieceColor;
  isFinished: boolean;
  source: 'callback-api' | 'dom' | 'pub-api' | 'manual';
  /** Per-ply remaining clock strings formatted as h:mm:ss.t (from Chess.com moveTimestamps). */
  clocks?: string[];
}

export interface OpeningInfo {
  eco: string;
  name: string;
}

export type TacticalMotifKind =
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'hanging_piece'
  | 'free_capture'
  | 'sacrifice'
  | 'mate_threat'
  | 'missed_mate'
  | 'check'
  | 'checkmate'
  | 'castle'
  | 'promotion'
  | 'passed_pawn'
  | 'blundered_piece'
  | 'discovered_attack'
  | 'double_check'
  | 'trapped_piece'
  | 'removes_defender';

export interface TacticalMotif {
  kind: TacticalMotifKind;
  summary: string;
  squares?: string[];
  targetPiece?: string;
}

/** Shown in place of an evaluation when the position ends the game. */
export type GameOverLabel = '1-0' | '0-1' | '½-½';

export interface MoveReview {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  winPercentBefore: number;
  winPercentAfter: number;
  winPercentLoss: number;
  accuracy: number;
  classification: MoveClassification;
  bestMoveUci: string;
  bestMoveSan: string;
  bestLineUci: string[];
  bestLineSan: string[];
  secondBestWinPercent?: number;
  isForced?: boolean;
  /** Set on a move that ends the game on the board (mate, stalemate or another draw). */
  gameOver?: GameOverLabel;
  opening?: OpeningInfo;
  phase: GamePhaseName;
  motifs: TacticalMotif[];
  localCoachHeadline: string;
  localCoachComment: string;
  /** The engine's best answers to this move (UCI), for the coach's arrows and Explain. */
  replyUci?: string[];
  clock?: string;
}

export interface PhaseGrade {
  phase: GamePhaseName;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  whiteGrade: MoveClassification | null;
  blackGrade: MoveClassification | null;
  startPly: number;
  endPly: number;
}

/** The report card's lines, in Chess.com's order. */
export type ReportCardArea = 'opening' | 'tactics' | 'strategy' | 'endgame';

export interface ReportCardRow {
  area: ReportCardArea;
  whiteGrade: MoveClassification | null;
  blackGrade: MoveClassification | null;
}

/** One lesson from the game, with the move that shows it. */
export interface Takeaway {
  area: ReportCardArea;
  /** Names it in the list under the moves. */
  title: string;
  /** What the coach says about it. */
  text: string;
  ply: number;
}

export type ClassificationCounts = Record<MoveClassification, number>;

export interface GameReviewReport {
  gameKey: string;
  analyzedAt: number;
  depth: number;
  game: ExtractedGame;
  moves: MoveReview[];
  opening?: OpeningInfo;
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteEstimatedRating: number;
  blackEstimatedRating: number;
  engineLabel?: string;
  engineVariant?: 'full' | 'lite' | 'remote';
  counts: {
    w: ClassificationCounts;
    b: ClassificationCounts;
  };
  phases: PhaseGrade[];
  reportCard: ReportCardRow[];
  takeaways: Takeaway[];
  localSummary: string;
}

export type EngineVariantPreference = 'auto' | 'full' | 'lite';
export type RemoteEnginePreset = 'custom' | 'stockfish-online' | 'chess-api';
export type AutoPlaySpeed = 'smart' | 'fast' | 'steady';
export type ReviewArrows = 'coach' | 'best' | 'both' | 'off';
export type LineDelay = 500 | 1000 | 1500 | 2000 | 3000;

export interface RemoteEngineConfig {
  enabled: boolean;
  preset: RemoteEnginePreset;
  url: string;
  apiKey: string;
}

export interface RemoteEngineTestResult {
  ok: boolean;
  label?: string;
  evalText?: string;
  error?: string;
}

export interface VariationStep {
  uci: string;
  san: string;
  from: string;
  to: string;
  fen: string;
}

export interface VariationState {
  anchorPly: number;
  baseFen: string;
  /** 'explain' is the coach showing what a move leads to. */
  source: 'user' | 'best-line' | 'explain';
  steps: VariationStep[];
  /** -1 = standing at baseFen (e.g. before an error move to try alternatives), 0..steps.length-1 = after steps[cursor] */
  cursor: number;
}

export interface OpenReviewSettings {
  analysisDepth: 14 | 16 | 18 | 20 | 22;
  workerCount: 1 | 2 | 3 | 4 | 6 | 8;
  engineVariant: EngineVariantPreference;
  remoteEngineEnabled: boolean;
  remoteEnginePreset: RemoteEnginePreset;
  remoteEngineUrl: string;
  remoteEngineApiKey: string;
  useLichessCloud: boolean;
  boardTheme: BoardThemeId;
  soundEnabled: boolean;
  autoPlaySpeed: AutoPlaySpeed;
  autoOpenReview: boolean;
  showEvalBar: boolean;
  /** Which arrows the review draws (Chess.com's "Show Arrows"). */
  reviewArrows: ReviewArrows;
  /** Whose key moves are marked and stopped on. */
  highlightFor: 'both' | 'me' | 'opponent';
  /** The move rating on the board's own square. */
  showBoardBadge: boolean;
  /** Explain plays its line by itself, one move every `lineDelay` ms. */
  autoplayLines: boolean;
  lineDelay: LineDelay;
  showCoachAvatar: boolean;
  /** Skill points in the review. Progress is kept while this is off. */
  skills: boolean;
  /** Show the time spent on each move in the move list (off by default, like Chess.com). */
  showMoveTimes: boolean;
  /** Coach shown in the review: a Chess.com coach id, or 'knight' (Freemium's own mascot). */
  coach: string;
  /** Master volume 0..1 for all Freemium sounds. */
  soundVolume: number;
  /** Bumped when a default changes meaning; see migrate() in storage/settings.ts. */
  settingsRev: number;
  /** 'auto' uses the live Chess.com piece set when available; 'bundled' forces Freemium's own set. */
  pieceSet: PieceSetPreference;
  /** Block Chess.com's ads, and hide upgrade buttons and upgrade popups. */
  hideUpsells: boolean;
  /** Whose games Insights and Openings show; empty means whoever is signed in. */
  playerName: string;
}

export type PieceSetPreference = 'auto' | 'bundled';

/**
 * Theme assets read from the user's live Chess.com board (never bundled).
 * All fields optional: anything missing falls back to bundled assets.
 */
export interface LiveBoardTheme {
  /** e.g. https://assets-themes.chess.com/image/ejgfv/150/ — append `wn.png` etc. */
  pieceBaseUrl?: string;
  /** Full-board background image URL. */
  boardImageUrl?: string;
  coordLight?: string;
  coordDark?: string;
  /** Detected page heading font family name (never bundled). */
  headingFont?: string;
  /** Detected Chess.com page background color. */
  bgColor?: string;
  /** The board theme's own move highlight, as an rgba() colour (amber on wood, yellow on green…). */
  highlightColor?: string;
}

export interface AnalysisProgressPayload {
  requestId: string;
  completed: number;
  total: number;
  ply: number;
  evaluation: PositionEval;
  phase?: 'evaluating' | 'refining';
}

export type PortFromClientMessage =
  | {
      type: 'START_GAME_ANALYSIS';
      requestId: string;
      fens: string[];
      depth: number;
      multipv: number;
      workerCount: number;
      useLichessCloud: boolean;
      playedMovesUci?: string[];
      engineVariant?: EngineVariantPreference;
      remoteEngine?: RemoteEngineConfig;
    }
  | { type: 'CANCEL_ANALYSIS'; requestId: string }
  | {
      type: 'START_LIVE_EVAL';
      requestId: string;
      fen: string;
      depth: number;
      multipv: number;
      engineVariant?: EngineVariantPreference;
      remoteEngine?: RemoteEngineConfig;
    }
  | { type: 'STOP_LIVE_EVAL'; requestId: string };

export type PortToClientMessage =
  | { type: 'ANALYSIS_PROGRESS'; payload: AnalysisProgressPayload }
  | { type: 'ANALYSIS_COMPLETE'; requestId: string; evals: PositionEval[] }
  | { type: 'ANALYSIS_ERROR'; requestId: string; error: string }
  | { type: 'LIVE_EVAL_UPDATE'; requestId: string; evaluation: PositionEval };

export type RuntimeRequestMessage =
  | { type: 'FETCH_CHESSCOM_GAME'; url: string }
  | { type: 'FETCH_LICHESS_CLOUD'; fen: string; multiPv: number }
  | { type: 'TEST_REMOTE_ENGINE'; config: RemoteEngineConfig }
  | { type: 'REMOTE_ENGINE_EVAL'; fen: string; depth: number; multipv: number; config: RemoteEngineConfig }
  | { type: 'OPEN_REVIEW_FROM_POPUP' }
  | { type: 'OPEN_PUZZLES_FROM_POPUP' }
  | { type: 'OPEN_STATS_FROM_POPUP'; page: 'insights' | 'openings' }
  | { type: 'LOAD_PUZZLES'; band: number }
  | { type: 'OPEN_PLAYGROUND' }
  | { type: 'OFFSCREEN_PING' }
  | {
      type: 'OFFSCREEN_START_GAME_ANALYSIS';
      requestId: string;
      fens: string[];
      depth: number;
      multipv: number;
      workerCount: number;
      useLichessCloud: boolean;
      playedMovesUci?: string[];
      engineVariant?: EngineVariantPreference;
      remoteEngine?: RemoteEngineConfig;
    }
  | { type: 'OFFSCREEN_CANCEL_ANALYSIS'; requestId: string }
  | {
      type: 'OFFSCREEN_START_LIVE_EVAL';
      requestId: string;
      fen: string;
      depth: number;
      multipv: number;
      engineVariant?: EngineVariantPreference;
      remoteEngine?: RemoteEngineConfig;
    }
  | { type: 'OFFSCREEN_STOP_LIVE_EVAL'; requestId: string }
  | { type: 'OFFSCREEN_ANALYSIS_PROGRESS'; payload: AnalysisProgressPayload }
  | { type: 'OFFSCREEN_ANALYSIS_COMPLETE'; requestId: string; evals: PositionEval[] }
  | { type: 'OFFSCREEN_ANALYSIS_ERROR'; requestId: string; error: string }
  | { type: 'OFFSCREEN_LIVE_EVAL_UPDATE'; requestId: string; evaluation: PositionEval };

export type CachedReviewSummary = {
  gameKey: string;
  depth: number;
  analyzedAt: number;
  whiteUsername: string;
  blackUsername: string;
  whiteAccuracy: number;
  blackAccuracy: number;
  result: ExtractedGame['result'];
  url?: string;
  openingName?: string;
};
