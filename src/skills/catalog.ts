import type { SkillCategory, SkillDefinition, SkillId } from './types';

export const SKILL_CATEGORIES: Array<{ id: SkillCategory; label: string }> = [
  { id: 'fundamentals', label: 'Fundamentals' },
  { id: 'openings', label: 'Openings' },
  { id: 'tactics', label: 'Tactics' },
  { id: 'strategy', label: 'Strategy' },
  { id: 'endgames', label: 'Endgames' },
];

/**
 * Every Skill, in unlock order within its category: mastering one unlocks the next. The names and
 * point counts Chess.com publishes are used where they are known; its full list isn't public, so
 * the rest follow the same pattern.
 */
export const SKILLS: SkillDefinition[] = [
  // ---- Fundamentals ----
  {
    id: 'captures', category: 'fundamentals', name: 'Captures', target: 10,
    description: 'Taking an enemy piece or pawn. Look for safe captures on every move.',
    example: { fen: 'r1bqkbnr/ppp2ppp/2np4/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4', move: 'd4e5' },
  },
  {
    id: 'checks', category: 'fundamentals', name: 'Checks', target: 10,
    description: 'Attacking the king. Your opponent has to deal with it before anything else.',
    example: { fen: 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3', move: 'f1b5' },
  },
  {
    id: 'castles', category: 'fundamentals', name: 'Castles', target: 10,
    description: 'Tucking your king away behind its pawns while bringing a rook into the game.',
    example: { fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', move: 'e1g1' },
  },
  {
    id: 'checkmates', category: 'fundamentals', name: 'Checkmates', target: 5,
    description: 'Attacking the king when it has no way out. This is how games are won.',
    example: { fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', move: 'h5f7' },
  },
  {
    id: 'free-pieces', category: 'fundamentals', name: 'Free Pieces', target: 10,
    description: 'Taking a piece that nothing protects. Check for loose pieces before you move.',
    example: { fen: 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 1 3', move: 'c1g5' },
  },
  {
    id: 'recaptures', category: 'fundamentals', name: 'Recaptures', target: 10,
    description: 'Taking back right after your opponent captures, so the trade stays even.',
    example: { fen: 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2', move: 'd8d5' },
  },
  // ---- Openings ----
  {
    id: 'develops-pieces', category: 'openings', name: 'Develops Pieces', target: 10,
    description: 'Bringing a knight or bishop off the back rank to a square where it does more.',
    example: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', move: 'g1f3' },
  },
  {
    id: 'pawns-in-center', category: 'openings', name: 'Pawns in Center', target: 10,
    description: 'Placing a pawn on one of the four central squares to claim space early.',
    example: { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', move: 'e2e4' },
  },
  {
    id: 'strikes-at-center', category: 'openings', name: 'Strikes at Center', target: 5,
    description: 'Attacking an enemy pawn in the center with one of your own.',
    example: { fen: 'rnbqkbnr/pp1ppppp/2p5/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq - 0 2', move: 'd7d5' },
  },
  {
    id: 'connects-rooks', category: 'openings', name: 'Connects Rooks', target: 5,
    description: 'Clearing the back rank so your two rooks protect each other.',
    example: { fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NPBN2/PPP2PPP/R2Q1RK1 w - - 0 8', move: 'd1d2' },
  },
  {
    id: 'completes-development', category: 'openings', name: 'Completes Development', target: 10,
    description: 'Getting your last minor piece out once your king is safe.',
    example: { fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7', move: 'c1g5' },
  },
  {
    id: 'fianchettos', category: 'openings', name: 'Fianchettos', target: 3,
    description: 'Placing a bishop on the long diagonal, behind its own knight pawn.',
    example: { fen: 'rnbqkb1r/pppppp1p/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq - 1 3', move: 'f8g7' },
  },
  // ---- Tactics ----
  {
    id: 'forks', category: 'tactics', name: 'Forks', target: 10,
    description: 'Attacking two pieces with one. Your opponent can only save one of them.',
    example: { fen: 'r1b1k2r/ppppqppp/8/3N4/4P3/8/PPPP1PPP/R1BQK2R w KQkq - 0 1', move: 'd5c7' },
  },
  {
    id: 'pins', category: 'tactics', name: 'Pins', target: 10,
    description: 'Lining up on a piece that can’t move without exposing a bigger one behind it.',
    example: { fen: 'r1bqkbnr/ppp2ppp/2np4/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4', move: 'f1b5' },
  },
  {
    id: 'skewers', category: 'tactics', name: 'Skewers', target: 5,
    description: 'Attacking a big piece so that it has to step away from the one behind it.',
    example: { fen: '3r4/8/3k4/8/8/8/5PPP/R5K1 w - - 0 1', move: 'a1d1' },
  },
  {
    id: 'discovered-attacks', category: 'tactics', name: 'Discovered Attacks', target: 5,
    description: 'Moving one piece out of the way to reveal an attack from another.',
    example: { fen: 'r2qkb1r/ppp2ppp/8/4n3/8/8/PPP1NPPP/R1BQR1K1 w kq - 0 1', move: 'e2f4' },
  },
  {
    id: 'removes-defenders', category: 'tactics', name: 'Removes Defenders', target: 5,
    description: 'Taking the piece that was holding something else together.',
    example: { fen: 'r4rk1/ppp1qppp/2n5/1B6/3b4/8/PPP2PPP/R2Q1RK1 w - - 0 1', move: 'b5c6' },
  },
  {
    id: 'traps-pieces', category: 'tactics', name: 'Traps Pieces', target: 5,
    description: 'Attacking a piece that has no safe square left to go to.',
    example: { fen: 'r1bqkbnr/5ppp/p2p4/1pp1p3/4P3/1B3N2/PPP2PPP/RNBQK2R b KQkq - 0 8', move: 'c5c4' },
  },
  {
    id: 'mate-threats', category: 'tactics', name: 'Mate Threats', target: 5,
    description: 'Setting up checkmate on the next move so your opponent has to react.',
    example: { fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 2 3', move: 'd1h5' },
  },
  {
    id: 'double-checks', category: 'tactics', name: 'Double Checks', target: 3,
    description: 'Checking with two pieces at once. The king has no choice but to move.',
    example: { fen: 'rnbqk2r/pppp1ppp/8/8/4N3/8/PPP2PPP/R1B1R1K1 w kq - 0 1', move: 'e4f6' },
  },
  {
    id: 'brilliant-sacrifice', category: 'tactics', name: 'Brilliant Sacrifice', target: 3,
    description: 'Giving up a piece for something worth more. The move has to be rated Brilliant.',
    example: { fen: 'r1bq1rk1/pppn1ppp/4pn2/3p4/1b1P4/2NBPN2/PPP2PPP/R1BQK2R w KQ - 0 1', move: 'd3h7' },
  },
  {
    id: 'queen-sacrifice', category: 'tactics', name: 'Queen Sacrifice', target: 1,
    description: 'Giving up your queen and coming out ahead. The move has to be rated Brilliant.',
    example: { fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 1', move: 'b3b8' },
  },
  // ---- Strategy ----
  {
    id: 'open-files', category: 'strategy', name: 'Rooks on Open Files', target: 10,
    description: 'Putting a rook on a file with no pawns in its way.',
    example: { fen: 'r4rk1/ppp2ppp/8/8/8/8/PPP2PPP/R4RK1 w - - 0 1', move: 'a1d1' },
  },
  {
    id: 'defends-pieces', category: 'strategy', name: 'Defends Pieces', target: 10,
    description: 'Protecting a piece that your opponent was threatening to win.',
    example: { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', move: 'b8c6' },
  },
  {
    id: 'outposts', category: 'strategy', name: 'Outposts', target: 5,
    description: 'Settling a knight on a protected square that no enemy pawn can attack.',
    example: { fen: 'r4rk1/pp3ppp/3p4/4p3/4P3/2N5/PPP2PPP/R4RK1 w - - 0 1', move: 'c3d5' },
  },
  {
    id: 'good-trades', category: 'strategy', name: 'Trades When Ahead', target: 5,
    description: 'Swapping pieces when you have more of them, which makes your lead count for more.',
    example: { fen: '3r4/4kppp/8/8/8/2N5/5PPP/3R2K1 w - - 0 1', move: 'd1d8' },
  },
  {
    id: 'passed-pawns', category: 'strategy', name: 'Passed Pawns', target: 5,
    description: 'Pushing a pawn that no enemy pawn can stop on its way to promotion.',
    example: { fen: '6k1/5ppp/8/2P5/8/8/5PPP/6K1 w - - 0 1', move: 'c5c6' },
  },
  {
    id: 'seventh-rank', category: 'strategy', name: 'Rooks on the Seventh', target: 5,
    description: 'Getting a rook to the seventh rank, where it attacks pawns and boxes in the king.',
    example: { fen: 'r5k1/pp3ppp/8/8/8/8/PP3PPP/3R2K1 w - - 0 1', move: 'd1d7' },
  },
  // ---- Endgames ----
  {
    id: 'active-king', category: 'endgames', name: 'Active King', target: 10,
    description: 'Walking your king toward the center once most of the pieces are gone.',
    example: { fen: '8/5ppp/4k3/8/8/4K3/5PPP/8 w - - 0 1', move: 'e3e4' },
  },
  {
    id: 'promotions', category: 'endgames', name: 'Promotions', target: 5,
    description: 'Taking a pawn all the way across the board and trading it in for a stronger piece.',
    example: { fen: '8/2P2k2/8/8/8/8/5PPP/6K1 w - - 0 1', move: 'c7c8q' },
  },
  {
    id: 'queen-checkmate', category: 'endgames', name: 'Queen Checkmate', target: 3,
    description: 'Finishing an endgame with your queen and king working together.',
    example: { fen: '3k4/8/3K4/8/8/8/8/6Q1 w - - 0 1', move: 'g1g8' },
  },
  {
    id: 'rook-checkmate', category: 'endgames', name: 'Rook Checkmate', target: 3,
    description: 'Finishing an endgame with your rook and king working together.',
    example: { fen: '3k4/8/3K4/8/8/8/8/7R w - - 0 1', move: 'h1h8' },
  },
  {
    id: 'king-pawn-endgames', category: 'endgames', name: 'King and Pawn Endgames', target: 3,
    description: 'Winning a game that came down to kings and pawns.',
    example: { fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', move: 'e6d6' },
  },
  {
    id: 'rook-endgames', category: 'endgames', name: 'Rook Endgames', target: 3,
    description: 'Winning a game that came down to rooks and pawns.',
    example: { fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1', move: 'c1d1' },
  },
  {
    id: 'queen-endgames', category: 'endgames', name: 'Queen Endgames', target: 3,
    description: 'Winning a game that came down to queens and pawns.',
    example: { fen: '6k1/1q3pp1/7p/8/P7/3Q3P/5PP1/6K1 w - - 0 1', move: 'd3d8' },
  },
  {
    id: 'minor-endgames', category: 'endgames', name: 'Knight and Bishop Endgames', target: 3,
    description: 'Winning a game that came down to knights, bishops and pawns.',
    example: { fen: '8/5kpp/8/3B4/5P2/5KPP/8/8 w - - 0 1', move: 'f3e4' },
  },
];

export const SKILL_BY_ID = Object.fromEntries(SKILLS.map((s) => [s.id, s])) as Record<SkillId, SkillDefinition>;
