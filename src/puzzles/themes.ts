/**
 * Puzzle themes. The ids are Lichess's own theme tags; names and explanations are ours.
 * The position in this list is part of the packed puzzle format: only ever append.
 */
export interface PuzzleTheme {
  id: string;
  name: string;
  group: 'Tactics' | 'Checkmates' | 'Moves' | 'Endgames' | 'Game phase';
  /** Nudge shown with a hint, before the move is found. */
  hint: string;
  /** Said once the puzzle is over. */
  explain: string;
}

const t = (
  id: string,
  name: string,
  group: PuzzleTheme['group'],
  hint: string,
  explain: string,
): PuzzleTheme => ({ id, name, group, hint, explain });

export const PUZZLE_THEMES: PuzzleTheme[] = [
  t('fork', 'Fork', 'Tactics', 'One piece can attack two things at once.', 'That was a fork: one move, two threats, and only one can be answered.'),
  t('pin', 'Pin', 'Tactics', 'One of my pieces can’t move without exposing something behind it.', 'That used a pin: the pinned piece couldn’t move without losing what stood behind it.'),
  t('skewer', 'Skewer', 'Tactics', 'Attack a big piece and see what stands behind it.', 'That was a skewer: the front piece had to move, and the one behind it fell.'),
  t('discoveredAttack', 'Discovered Attack', 'Tactics', 'Moving one piece can open a line for another.', 'That was a discovered attack: one piece moved and the piece behind it did the damage.'),
  t('doubleCheck', 'Double Check', 'Tactics', 'What if two pieces gave check at once?', 'That was a double check: the king had to move, because two checks can’t both be blocked.'),
  t('hangingPiece', 'Hanging Piece', 'Tactics', 'Is everything of mine properly defended?', 'That piece was hanging: not enough defenders, so you could simply take it.'),
  t('trappedPiece', 'Trapped Piece', 'Tactics', 'One of my pieces is running out of squares.', 'That trapped a piece: every square it could go to was covered.'),
  t('capturingDefender', 'Remove the Defender', 'Tactics', 'One of my pieces is holding everything together.', 'That removed the defender: without it, the rest fell apart.'),
  t('deflection', 'Deflection', 'Tactics', 'Lure a defender away from its job.', 'That was a deflection: the defender was dragged away from what it guarded.'),
  t('attraction', 'Attraction', 'Tactics', 'Pull a piece onto a worse square.', 'That was an attraction: a piece was pulled onto a square where it could be hit.'),
  t('interference', 'Interference', 'Tactics', 'Get in between two of my pieces.', 'That was interference: a piece landed on the line between two defenders.'),
  t('clearance', 'Clearance', 'Tactics', 'One of your own pieces is in the way.', 'That was a clearance: moving a piece away opened the square or line you needed.'),
  t('intermezzo', 'In-between Move', 'Tactics', 'Before the obvious move, is there something stronger?', 'That was an in-between move: a bigger threat came before the expected recapture.'),
  t('xRayAttack', 'X-Ray', 'Tactics', 'Look through the pieces along the line.', 'That was an X-ray: a piece worked through another one on the same line.'),
  t('sacrifice', 'Sacrifice', 'Tactics', 'Sometimes you have to give something up first.', 'That took a sacrifice: material given up for something bigger.'),
  t('zugzwang', 'Zugzwang', 'Tactics', 'What if I had no good moves left?', 'That was zugzwang: every possible move made the position worse.'),
  t('attackingF2F7', 'Attacking f2 or f7', 'Tactics', 'Look at the pawn only the king defends.', 'That hit the weakest square near an uncastled king, the f-pawn.'),
  t('exposedKing', 'Exposed King', 'Tactics', 'My king has very little cover.', 'The king had too little cover, and that decided it.'),
  t('kingsideAttack', 'Kingside Attack', 'Tactics', 'Aim at the king that castled short.', 'That was an attack on the kingside.'),
  t('queensideAttack', 'Queenside Attack', 'Tactics', 'Aim at the king that castled long.', 'That was an attack on the queenside.'),
  t('mate', 'Checkmate', 'Checkmates', 'My king is in real danger.', 'Checkmate!'),
  t('mateIn1', 'Mate in 1', 'Checkmates', 'It’s over in a single move.', 'Mate in one!'),
  t('mateIn2', 'Mate in 2', 'Checkmates', 'It’s mate in two. Start with the most forcing move.', 'That was mate in two.'),
  t('mateIn3', 'Mate in 3', 'Checkmates', 'It’s mate in three. Look at every check.', 'That was mate in three.'),
  t('mateIn4', 'Mate in 4', 'Checkmates', 'It’s mate in four. Keep the king on a short leash.', 'That was mate in four.'),
  t('mateIn5', 'Mate in 5+', 'Checkmates', 'It’s a long forced mate. Keep giving checks.', 'That was a long forced mate.'),
  t('backRankMate', 'Back Rank Mate', 'Checkmates', 'My king is boxed in on the back rank.', 'That was a back rank mate: the king was shut in by its own pawns.'),
  t('smotheredMate', 'Smothered Mate', 'Checkmates', 'My king has no room at all. Which piece can jump?', 'That was a smothered mate: a knight mates a king blocked in by its own pieces.'),
  t('anastasiaMate', 'Anastasia’s Mate', 'Checkmates', 'A knight and a rook can trap the king at the edge.', 'That was Anastasia’s mate: a knight and rook catch the king on the edge.'),
  t('arabianMate', 'Arabian Mate', 'Checkmates', 'A knight and a rook work well in the corner.', 'That was the Arabian mate: the knight guards the rook next to a cornered king.'),
  t('bodenMate', 'Boden’s Mate', 'Checkmates', 'Two bishops can cross on the king.', 'That was Boden’s mate: two bishops crossing on a castled king.'),
  t('dovetailMate', 'Dovetail Mate', 'Checkmates', 'The queen can get right up close to the king.', 'That was a dovetail mate: the queen mates from next to the king, whose own pieces block the way out.'),
  t('doubleBishopMate', 'Double Bishop Mate', 'Checkmates', 'Two bishops on neighbouring diagonals are powerful.', 'That was a double bishop mate.'),
  t('hookMate', 'Hook Mate', 'Checkmates', 'Rook, knight and pawn can work together.', 'That was a hook mate: rook, knight and pawn all supporting each other.'),
  t('killBoxMate', 'Kill Box Mate', 'Checkmates', 'Rook and queen can build a box.', 'That was a kill box mate: rook and queen closed the king in a small box.'),
  t('vukovicMate', 'Vukovic Mate', 'Checkmates', 'Rook and knight, with a little support.', 'That was the Vukovic mate: a supported rook mates while the knight covers the escape.'),
  t('operaMate', 'Opera Mate', 'Checkmates', 'A bishop can guard a rook on the back rank.', 'That was the Opera mate, as in Morphy’s famous game: the bishop guards the mating rook.'),
  t('pillsburysMate', 'Pillsbury’s Mate', 'Checkmates', 'Rook and bishop aim at the castled king.', 'That was Pillsbury’s mate: rook on the open file, bishop covering the corner.'),
  t('morphysMate', 'Morphy’s Mate', 'Checkmates', 'The bishop can finish what the rook started.', 'That was Morphy’s mate: the bishop mates while the rook shuts the file.'),
  t('swallowstailMate', 'Swallow’s Tail Mate', 'Checkmates', 'The king’s own pieces are blocking its escape.', 'That was a swallow’s tail mate: the king’s own pieces took away its last squares.'),
  t('triangleMate', 'Triangle Mate', 'Checkmates', 'Queen and rook can form a triangle.', 'That was a triangle mate.'),
  t('quietMove', 'Quiet Move', 'Moves', 'The best move isn’t a check or a capture.', 'That was a quiet move: no check and no capture, but nothing could stop it.'),
  t('defensiveMove', 'Defensive Move', 'Moves', 'Make sure you’re safe first.', 'That was precise defence: the only way to hold everything together.'),
  t('advancedPawn', 'Advanced Pawn', 'Moves', 'One of your pawns is close to the end.', 'That far-advanced pawn was the difference.'),
  t('promotion', 'Promotion', 'Moves', 'A pawn is about to become something bigger.', 'That got a pawn promoted.'),
  t('underPromotion', 'Underpromotion', 'Moves', 'A queen isn’t always the best choice.', 'That was an underpromotion: something other than a queen worked better.'),
  t('enPassant', 'En Passant', 'Moves', 'Remember the special pawn capture.', 'That used en passant.'),
  t('castling', 'Castling', 'Moves', 'Your king and rook can move together.', 'That one was solved by castling.'),
  t('equality', 'Save the Game', 'Moves', 'You’re worse here, so look for a way to hold.', 'That saved the game from a worse position.'),
  t('pawnEndgame', 'Pawn Endgame', 'Endgames', 'Count the moves: every tempo matters.', 'A pawn endgame, decided by exact counting.'),
  t('rookEndgame', 'Rook Endgame', 'Endgames', 'Think about where the rook is most active.', 'A rook endgame, decided by activity.'),
  t('knightEndgame', 'Knight Endgame', 'Endgames', 'Knights are tricky up close.', 'A knight endgame.'),
  t('bishopEndgame', 'Bishop Endgame', 'Endgames', 'Look along the diagonals.', 'A bishop endgame.'),
  t('queenEndgame', 'Queen Endgame', 'Endgames', 'Look for useful checks.', 'A queen endgame.'),
  t('queenRookEndgame', 'Queen and Rook', 'Endgames', 'Your heavy pieces can work together.', 'A heavy-piece endgame.'),
  t('opening', 'Opening', 'Game phase', 'I came out of the opening badly.', 'A trap worth knowing in the opening.'),
  t('middlegame', 'Middlegame', 'Game phase', 'Look at checks, captures and threats.', 'A typical middlegame idea.'),
  t('endgame', 'Endgame', 'Game phase', 'Few pieces are left, so be exact.', 'Precise endgame play.'),
];

const BY_ID = new Map(PUZZLE_THEMES.map((x) => [x.id, x]));
export const themeById = (id: string): PuzzleTheme | undefined => BY_ID.get(id);

/** The packed format stores a theme as one printable character. */
export const themeCode = (id: string): string | null => {
  const i = PUZZLE_THEMES.findIndex((x) => x.id === id);
  return i < 0 ? null : String.fromCharCode(48 + i);
};
export const themeFromCode = (ch: string): string | undefined => PUZZLE_THEMES[ch.charCodeAt(0) - 48]?.id;

export const THEME_GROUPS: Array<PuzzleTheme['group']> = ['Tactics', 'Checkmates', 'Moves', 'Endgames', 'Game phase'];
