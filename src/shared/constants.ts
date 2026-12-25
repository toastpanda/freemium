import { defaultWorkerCount } from '@/engine/worker-count';
import type {
  ClassificationCounts,
  MoveClassification,
  OpenReviewSettings,
  RemoteEnginePreset,
  ResolvedBoardThemeId,
} from './types';

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'tricky',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  color: string;
  symbol: string;
  description: string;
  isPositive: boolean;
  isRetryable: boolean;
  isKeyMoment: boolean;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    color: '#26c2a3',
    symbol: '!!',
    description: 'A great piece sacrifice or deeply calculated tactical shot.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: true,
  },
  great: {
    id: 'great',
    label: 'Great',
    color: '#749bbf',
    symbol: '!',
    description: 'A critical, hard-to-find move that changes or saves the game.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: true,
  },
  tricky: {
    id: 'tricky',
    label: 'Tricky',
    color: '#7a66f4',
    symbol: '!?',
    description: 'Not the strongest move, but it sets a problem that is hard to solve.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: true,
  },
  best: {
    id: 'best',
    label: 'Best',
    color: '#81b64c',
    symbol: '★',
    description: 'The strongest engine move in the position.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: false,
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    color: '#81b64c',
    symbol: '✓',
    description: 'Nearly as strong as the very best move.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: false,
  },
  good: {
    id: 'good',
    label: 'Good',
    color: '#95b776',
    symbol: '✓',
    description: 'A solid move that maintains a reasonable position.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: false,
  },
  book: {
    id: 'book',
    label: 'Book',
    color: '#d5a47d',
    symbol: 'B',
    description: 'An established opening theory move.',
    isPositive: true,
    isRetryable: false,
    isKeyMoment: false,
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    color: '#f7c631',
    symbol: '?!',
    description: 'A slightly weak move that gives away some advantage.',
    isPositive: false,
    isRetryable: true,
    isKeyMoment: false,
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    color: '#ffa459',
    symbol: '?',
    description: 'A significant error that noticeably worsens your position.',
    isPositive: false,
    isRetryable: true,
    isKeyMoment: true,
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    color: '#ff7769',
    symbol: '×',
    description: 'You missed a strong tactical win or forcing advantage.',
    isPositive: false,
    isRetryable: true,
    isKeyMoment: true,
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    color: '#fa412d',
    symbol: '??',
    description: 'A severe mistake that loses major material or the game.',
    isPositive: false,
    isRetryable: true,
    isKeyMoment: true,
  },
};

export function createEmptyClassificationCounts(): ClassificationCounts {
  return {
    brilliant: 0,
    great: 0,
    tricky: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export interface BoardThemeColors {
  id: ResolvedBoardThemeId;
  name: string;
  light: string;
  dark: string;
  highlightLight: string;
  highlightDark: string;
  coordLight: string;
  coordDark: string;
}

export const BOARD_THEMES: Record<ResolvedBoardThemeId, BoardThemeColors> = {
  green: {
    id: 'green',
    name: 'Classic Green',
    light: '#ebecd0',
    dark: '#739552',
    highlightLight: '#f5f682',
    highlightDark: '#b9ca43',
    coordLight: '#739552',
    coordDark: '#ebecd0',
  },
  brown: {
    id: 'brown',
    name: 'Brown',
    light: '#f0d9b5',
    dark: '#b58863',
    highlightLight: '#f7ec74',
    highlightDark: '#dac34b',
    coordLight: '#b58863',
    coordDark: '#f0d9b5',
  },
  blue: {
    id: 'blue',
    name: 'Blue',
    light: '#eae9d2',
    dark: '#4b7399',
    highlightLight: '#f5f582',
    highlightDark: '#87a86b',
    coordLight: '#4b7399',
    coordDark: '#eae9d2',
  },
  'icy-sea': {
    id: 'icy-sea',
    name: 'Icy Sea',
    light: '#c3d3de',
    dark: '#7092a8',
    highlightLight: '#d5e69a',
    highlightDark: '#8ab47a',
    coordLight: '#7092a8',
    coordDark: '#c3d3de',
  },
  walnut: {
    id: 'walnut',
    name: 'Walnut',
    light: '#d8c3a5',
    dark: '#815b3b',
    highlightLight: '#f0db72',
    highlightDark: '#ba9a3d',
    coordLight: '#815b3b',
    coordDark: '#d8c3a5',
  },
};

export interface RemoteEnginePresetMeta {
  id: RemoteEnginePreset;
  label: string;
  defaultUrl: string;
  note: string;
  needsUrl: boolean;
}

export const REMOTE_ENGINE_PRESETS: RemoteEnginePresetMeta[] = [
  {
    id: 'custom',
    label: 'Custom / Localhost Stockfish HTTP Server',
    defaultUrl: 'http://localhost:8080/analyze',
    note: 'POST { fen, depth, multipv } with optional Bearer key. Best for self-hosted Stockfish 17/19.',
    needsUrl: true,
  },
  {
    id: 'stockfish-online',
    label: 'Stockfish.online (Free · max depth 15)',
    defaultUrl: 'https://stockfish.online/api/s/v2.php',
    note: 'Public REST API (single best line). Falls back to local Stockfish if rate-limited.',
    needsUrl: false,
  },
  {
    id: 'chess-api',
    label: 'Chess-API.com (Stockfish 19 · max depth 18)',
    defaultUrl: 'https://chess-api.com/v1',
    note: 'Remote Stockfish 19 REST API with MultiPV. Falls back to local Stockfish if unreachable.',
    needsUrl: false,
  },
];

/** Added to a game's address to open our review of it straight away. */
export const REVIEW_HASH = '#freemium-review';

export const DEFAULT_SETTINGS: OpenReviewSettings = {
  analysisDepth: 16,
  workerCount: defaultWorkerCount(),
  engineVariant: 'auto',
  remoteEngineEnabled: false,
  remoteEnginePreset: 'custom',
  remoteEngineUrl: '',
  remoteEngineApiKey: '',
  useLichessCloud: true,
  boardTheme: 'auto',
  soundEnabled: true,
  autoPlaySpeed: 'smart',
  autoOpenReview: false,
  showEvalBar: true,
  reviewArrows: 'coach',
  highlightFor: 'both',
  showBoardBadge: true,
  autoplayLines: true,
  lineDelay: 1000,
  showCoachAvatar: true,
  skills: true,
  showMoveTimes: false,
  coach: 'david',
  soundVolume: 1,
  settingsRev: 5,
  pieceSet: 'auto',
  hideUpsells: true,
  playerName: '',
};
