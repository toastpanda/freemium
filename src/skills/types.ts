export type SkillCategory = 'fundamentals' | 'openings' | 'tactics' | 'strategy' | 'endgames';

export type SkillId =
  | 'captures' | 'checks' | 'castles' | 'checkmates' | 'free-pieces' | 'recaptures'
  | 'develops-pieces' | 'pawns-in-center' | 'strikes-at-center' | 'connects-rooks'
  | 'completes-development' | 'fianchettos'
  | 'forks' | 'pins' | 'skewers' | 'discovered-attacks' | 'removes-defenders' | 'traps-pieces'
  | 'mate-threats' | 'double-checks' | 'brilliant-sacrifice' | 'queen-sacrifice'
  | 'open-files' | 'defends-pieces' | 'outposts' | 'good-trades' | 'passed-pawns' | 'seventh-rank'
  | 'active-king' | 'promotions' | 'queen-checkmate' | 'rook-checkmate'
  | 'king-pawn-endgames' | 'rook-endgames' | 'queen-endgames' | 'minor-endgames';

export interface SkillDefinition {
  id: SkillId;
  category: SkillCategory;
  name: string;
  /** Points needed to master it. */
  target: number;
  description: string;
  /** The position on its info card, with the move that shows it. */
  example: { fen: string; move: string };
}

/** Saved on this device only. */
export interface SkillProgress {
  /** Points per Skill. */
  points: Partial<Record<SkillId, number>>;
  /** Moves that already gave their point, per game. */
  claimed: Record<string, number[]>;
}

/** A move that will give a point when it is reached. */
export interface SkillAward {
  ply: number;
  skill: SkillId;
}
