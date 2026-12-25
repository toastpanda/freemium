import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { BOARD_THEMES, CLASSIFICATION_META } from '@/shared/constants';
import type { MoveClassification, PieceColor, ResolvedBoardThemeId } from '@/shared/types';
import { ClassificationBadge, SKILL_GOLD, SkillBadge, VerdictIcon } from '@/ui/assets/badges';
import { ChessPiece } from '@/ui/assets/pieces';
import { matchPieces, type BoardPiece, type IdentifiedPiece } from '@/ui/piece-identity';

export interface BoardArrow {
  from: string;
  to: string;
  /** Opaque CSS colour; translucency comes from `opacity` so overlapping parts never double up. */
  color?: string;
  opacity?: number;
}

export interface ChessBoardProps {
  fen: string;
  flipped: boolean;
  themeId: ResolvedBoardThemeId;
  lastMove?: { from: string; to: string } | null;
  /** The move's rating: tints both squares and sits on the corner (unless `hidden`). */
  badge?: { square: string; classification: MoveClassification; skill?: boolean; hidden?: boolean } | null;
  /** Puzzle verdict on the last move: a tick or cross on its square, and both squares tinted. */
  mark?: { square: string; kind: 'correct' | 'incorrect' } | null;
  /** Fills the hint square with this colour instead of the pulsing gold frame. */
  hintColor?: string;
  arrows?: BoardArrow[];
  hintSquare?: string | null;
  /** Squares the coach points at, filled with their colour. */
  marks?: Array<{ square: string; color: string }>;
  interactive?: boolean;
  onMoveAttempt?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => void;
  onWheelStep?: (delta: -1 | 1) => void;
  /** Live Chess.com board image (read from the page). Overrides theme square colours. */
  boardImageUrl?: string;
  coordLight?: string;
  coordDark?: string;
  /** The live board theme's move highlight (falls back to Chess.com's classic yellow). */
  highlightColor?: string;
  /** Shorter piece slides (Next playing briskly through routine moves). */
  fastSlides?: boolean;
}

export const ARROW_BEST = { color: 'rgb(150, 190, 70)', opacity: 0.84 };
export const ARROW_LINE = { color: 'rgb(92, 168, 224)', opacity: 0.78 };
export const ARROW_USER = { color: 'rgb(255, 170, 0)', opacity: 0.8 };
/** The coach's arrows: a stronger move, a threat, the idea behind a move, the opponent's plan. */
export const COACH_TONES = {
  good: 'rgb(150, 190, 70)',
  danger: 'rgb(250, 90, 70)',
  idea: 'rgb(255, 170, 0)',
  plan: 'rgb(82, 176, 220)',
} as const;
/** Chess.com's puzzle colours. */
const MARK_TINTS = { correct: 'rgba(172, 206, 89, 0.5)', incorrect: 'rgba(255, 119, 105, 0.5)' };
export const PUZZLE_HINT_TINT = 'rgba(27, 172, 166, 0.5)';
const LAST_MOVE_TINT = 'rgba(255, 255, 51, 0.5)';
const SELECTED_TINT = 'rgba(255, 255, 51, 0.5)';

const DRAW_COLORS = {
  orange: 'rgb(255, 170, 0)',
  red: 'rgb(235, 97, 80)',
  green: 'rgb(150, 190, 70)',
  blue: 'rgb(82, 176, 220)',
};

/**
 * Colour of a drawn arrow or marked square, as on Chess.com: plain right-click draws orange arrows
 * and marks squares red; Shift is green, Ctrl blue, and Alt the other one of red and orange.
 */
export function drawColor(
  kind: 'arrow' | 'square',
  keys: { shiftKey: boolean; ctrlKey: boolean; metaKey?: boolean; altKey: boolean },
): string {
  if (keys.shiftKey) return DRAW_COLORS.green;
  if (keys.ctrlKey || keys.metaKey) return DRAW_COLORS.blue;
  const [plain, alt] = kind === 'arrow' ? (['orange', 'red'] as const) : (['red', 'orange'] as const);
  return DRAW_COLORS[keys.altKey ? alt : plain];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/** Board-space (0..8) column/row of a square for the given orientation. */
function squareToCell(sq: string, flipped: boolean): { col: number; row: number } {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return flipped ? { col: 7 - f, row: r } : { col: f, row: 7 - r };
}

function cellToSquare(col: number, row: number, flipped: boolean): Square {
  const f = flipped ? 7 - col : col;
  const r = flipped ? row : 7 - row;
  return `${FILES[f]}${r + 1}` as Square;
}

/**
 * Tapered arrow geometry in board units (1 = one square). Knight moves bend into an "L" along
 * the long leg first, like Chess.com. Returns the shaft polyline and head polygon.
 */
function arrowGeometry(from: string, to: string, flipped: boolean) {
  const a = squareToCell(from, flipped);
  const b = squareToCell(to, flipped);
  const A = { x: a.col + 0.5, y: a.row + 0.5 };
  const B = { x: b.col + 0.5, y: b.row + 0.5 };
  const dxs = Math.abs(b.col - a.col);
  const dys = Math.abs(b.row - a.row);
  const isKnight = (dxs === 1 && dys === 2) || (dxs === 2 && dys === 1);

  const headLen = 0.46;
  const headHalf = 0.275;
  const shaftWidth = 0.2;

  const pts: Array<{ x: number; y: number }> = [A];
  if (isKnight) {
    pts.push(dys === 2 ? { x: A.x, y: B.y } : { x: B.x, y: A.y });
  }
  const last = pts[pts.length - 1];
  const ux0 = B.x - last.x;
  const uy0 = B.y - last.y;
  const len = Math.hypot(ux0, uy0) || 1;
  const ux = ux0 / len;
  const uy = uy0 / len;
  // Tip lands a little past centre so the head covers the target square like Chess.com.
  const tip = { x: B.x + ux * 0.08, y: B.y + uy * 0.08 };
  const base = { x: tip.x - ux * headLen, y: tip.y - uy * headLen };
  const nx = -uy;
  const ny = ux;
  const head = [
    { x: base.x + nx * headHalf, y: base.y + ny * headHalf },
    tip,
    { x: base.x - nx * headHalf, y: base.y - ny * headHalf },
  ];
  // Start the shaft slightly off-centre toward the target, like Chess.com.
  const first = pts[1] ?? base;
  const sdx = first.x - A.x;
  const sdy = first.y - A.y;
  const slen = Math.hypot(sdx, sdy) || 1;
  pts[0] = { x: A.x + (sdx / slen) * 0.18, y: A.y + (sdy / slen) * 0.18 };
  const shaft = [...pts, base];
  return { shaft, head, shaftWidth };
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  flipped,
  themeId,
  lastMove,
  badge,
  mark = null,
  hintColor,
  arrows = [],
  hintSquare = null,
  marks = [],
  interactive = true,
  onMoveAttempt,
  onWheelStep,
  boardImageUrl,
  coordLight,
  coordDark,
  highlightColor,
  fastSlides = false,
}) => {
  const theme = BOARD_THEMES[themeId] ?? BOARD_THEMES.green;
  const boardRef = useRef<HTMLDivElement | null>(null);
  const lastWheelAtRef = useRef(0);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [drag, setDrag] = useState<{
    from: Square;
    x: number;
    y: number;
    moved: boolean;
    over: Square | null;
  } | null>(null);
  const dragMeta = useRef<{ from: Square; startX: number; startY: number; wasSelected: boolean } | null>(
    null,
  );
  const [pendingPromo, setPendingPromo] = useState<{ from: Square; to: Square; color: PieceColor } | null>(
    null,
  );
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [markedSquares, setMarkedSquares] = useState<Array<{ square: Square; color: string }>>([]);
  const arrowStart = useRef<Square | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Clear transient UI when the position changes.
  useLayoutEffect(() => {
    setSelectedSquare(null);
    setUserArrows([]);
    setMarkedSquares([]);
    setPendingPromo(null);
  }, [fen]);

  // ---- Stable piece identities so pieces slide instead of teleporting -------------------------
  const prevPlacement = useRef<IdentifiedPiece[]>([]);
  const idCounter = useRef(0);
  const justDroppedRef = useRef<{ from: Square; to: Square; at: number } | null>(null);
  const [vanishing, setVanishing] = useState<IdentifiedPiece[]>([]);
  const vanishTimerRef = useRef<number | null>(null);

  // Skip the slide animation on orientation changes.
  const lastFlipped = useRef(flipped);
  const animate = lastFlipped.current === flipped;
  useLayoutEffect(() => {
    lastFlipped.current = flipped;
  }, [flipped]);

  const { pieces, droppedIds, capturedGhosts } = useMemo(() => {
    const next: BoardPiece[] = [];
    for (const row of chess.board()) {
      for (const p of row) {
        if (p) next.push({ square: p.square, color: p.color, type: p.type });
      }
    }
    const { pieces: result, gone, changed } = matchPieces(prevPlacement.current, next, () => {
      idCounter.current += 1;
      return `p${idCounter.current}`;
    });

    const snapped = new Set<string>();
    const dropInfo = justDroppedRef.current;
    if (dropInfo && performance.now() - dropInfo.at < 450) {
      const dropped = result.find((p) => p.square === dropInfo.to && p.movedFrom === dropInfo.from);
      if (dropped) snapped.add(dropped.id);
    }

    // Keep a stable DOM order. If a moved piece changed position in the list, React would
    // re-insert its node, and a re-inserted node skips its CSS transition (it teleports).
    result.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));

    // A single captured piece fades out (jumps and resets would only flicker).
    const ghosts = animate && prevPlacement.current.length > 0 && changed <= 2 && gone.length === 1 ? gone : [];
    prevPlacement.current = result;
    return { pieces: result, droppedIds: snapped, capturedGhosts: ghosts };
  }, [chess, animate]);

  useLayoutEffect(() => {
    if (capturedGhosts.length === 0) return;
    setVanishing(capturedGhosts);
    if (vanishTimerRef.current) window.clearTimeout(vanishTimerRef.current);
    vanishTimerRef.current = window.setTimeout(() => {
      setVanishing([]);
      vanishTimerRef.current = null;
    }, 230);
    return () => {
      if (vanishTimerRef.current) window.clearTimeout(vanishTimerRef.current);
    };
  }, [capturedGhosts]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const p of row) {
        if (p && p.type === 'k' && p.color === turn) return p.square;
      }
    }
    return null;
  }, [chess]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || !interactive) return new Map<Square, boolean>();
    const map = new Map<Square, boolean>();
    for (const m of chess.moves({ square: selectedSquare, verbose: true })) {
      map.set(m.to as Square, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSquare, interactive]);

  const squareFromPoint = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return cellToSquare(col, row, flipped);
  };

  const tryMove = (from: Square, to: Square): boolean => {
    if (!interactive || !onMoveAttempt) return false;
    const piece = chess.get(from);
    if (!piece) return false;
    const matching = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (matching.length === 0) return false;
    if (matching.some((m) => Boolean(m.promotion))) {
      setPendingPromo({ from, to, color: piece.color });
      setSelectedSquare(null);
      return true;
    }
    onMoveAttempt(from, to);
    setSelectedSquare(null);
    return true;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pendingPromo) return;
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;

    if (e.button === 2) {
      arrowStart.current = sq;
      return;
    }
    if (e.button !== 0) return;
    setUserArrows([]);
    setMarkedSquares([]);
    if (!interactive) return;

    if (selectedSquare && selectedSquare !== sq && legalTargets.has(sq)) {
      tryMove(selectedSquare, sq);
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      const rect = boardRef.current!.getBoundingClientRect();
      dragMeta.current = {
        from: sq,
        startX: e.clientX,
        startY: e.clientY,
        wasSelected: selectedSquare === sq,
      };
      setSelectedSquare(sq);
      setDrag({ from: sq, x: e.clientX - rect.left, y: e.clientY - rect.top, moved: false, over: sq });
      e.currentTarget.setPointerCapture(e.pointerId);
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const meta = dragMeta.current;
    if (!meta || !drag) return;
    const rect = boardRef.current!.getBoundingClientRect();
    const moved = drag.moved || Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY) > 4;
    setDrag({
      from: meta.from,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      moved,
      over: squareFromPoint(e.clientX, e.clientY),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const sq = squareFromPoint(e.clientX, e.clientY);

    if (e.button === 2) {
      const start = arrowStart.current;
      arrowStart.current = null;
      if (!start || !sq) return;
      // Drawing the same thing again removes it; in another colour, it's recoloured.
      if (start === sq) {
        const color = drawColor('square', e);
        setMarkedSquares((prev) => {
          const old = prev.find((m) => m.square === sq);
          const rest = prev.filter((m) => m.square !== sq);
          return old?.color === color ? rest : [...rest, { square: sq, color }];
        });
      } else {
        const color = drawColor('arrow', e);
        setUserArrows((prev) => {
          const old = prev.find((a) => a.from === start && a.to === sq);
          const rest = prev.filter((a) => a !== old);
          return old?.color === color ? rest : [...rest, { from: start, to: sq, color, opacity: ARROW_USER.opacity }];
        });
      }
      return;
    }

    const meta = dragMeta.current;
    dragMeta.current = null;
    const wasDrag = drag?.moved ?? false;
    setDrag(null);
    if (!meta) return;

    if (wasDrag) {
      if (sq && sq !== meta.from) {
        justDroppedRef.current = { from: meta.from, to: sq, at: performance.now() };
        if (tryMove(meta.from, sq)) return;
        justDroppedRef.current = null;
      }
      // Dropped off-target: keep the piece selected so click-to-move still works.
      return;
    }
    // Plain click on an already selected piece toggles selection off.
    if (meta.wasSelected && sq === meta.from) setSelectedSquare(null);
  };

  const allArrows = [...arrows, ...userArrows];
  const badgeColor = badge ? (badge.skill ? SKILL_GOLD : CLASSIFICATION_META[badge.classification].color) : null;
  const moveTint = badgeColor
    ? `color-mix(in srgb, ${badgeColor} 50%, transparent)`
    : mark
      ? MARK_TINTS[mark.kind]
      : (highlightColor ?? LAST_MOVE_TINT);

  const lightCoord = coordLight ?? theme.coordLight;
  const darkCoord = coordDark ?? theme.coordDark;

  const cellStyle = (sq: string): React.CSSProperties => {
    const { col, row } = squareToCell(sq, flipped);
    return { transform: `translate(${col * 100}%, ${row * 100}%)` };
  };

  const highlightSquares: Array<{ sq: string; color: string; key: string }> = [];
  if (lastMove) {
    highlightSquares.push({ sq: lastMove.from, color: moveTint, key: 'lm-from' });
    highlightSquares.push({ sq: lastMove.to, color: moveTint, key: 'lm-to' });
  }
  for (const m of marks) {
    highlightSquares.push({ sq: m.square, color: `color-mix(in srgb, ${m.color} 60%, transparent)`, key: `co-${m.square}` });
  }
  if (selectedSquare) highlightSquares.push({ sq: selectedSquare, color: highlightColor ?? SELECTED_TINT, key: 'sel' });
  for (const m of markedSquares) {
    highlightSquares.push({ sq: m.square, color: `color-mix(in srgb, ${m.color} 80%, transparent)`, key: `mk-${m.square}` });
  }

  // Badge sits on the target square's top-right corner, nudged inside the board at the edges.
  let badgeStyle: React.CSSProperties | null = null;
  const badgeSquare = badge?.square ?? mark?.square;
  if (badgeSquare) {
    const { col, row } = squareToCell(badgeSquare, flipped);
    const size = 12.5 * 0.375;
    const left = Math.min(100 - size, (col + 1) * 12.5 - size * 0.65);
    const top = Math.max(0, row * 12.5 - size * 0.37);
    badgeStyle = { left: `${left}%`, top: `${top}%`, width: `${size}%`, height: `${size}%` };
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!onWheelStep || pendingPromo) return;
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheelAtRef.current < 90) return;
    lastWheelAtRef.current = now;
    onWheelStep(e.deltaY > 0 ? 1 : -1);
  };

  return (
    <div
      ref={boardRef}
      className={`or-board${drag?.moved ? ' is-dragging' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragMeta.current = null;
        setDrag(null);
      }}
      style={boardImageUrl ? { backgroundImage: `url("${boardImageUrl}")` } : undefined}
    >
      {/* Squares */}
      {!boardImageUrl && (
        <svg className="or-board-squares" viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
          <rect width="8" height="8" fill={theme.light} />
          {Array.from({ length: 64 }, (_, i) => {
            const col = i % 8;
            const row = Math.floor(i / 8);
            return (col + row) % 2 === 1 ? (
              <rect key={i} x={col} y={row} width="1" height="1" fill={theme.dark} />
            ) : null;
          })}
        </svg>
      )}

      {/* Square tints */}
      {highlightSquares.map((h) => (
        <div key={h.key} className="or-sq-tint" style={{ ...cellStyle(h.sq), background: h.color }} />
      ))}
      {checkedKingSquare && <div className="or-sq-check" style={cellStyle(checkedKingSquare)} />}
      {hintSquare &&
        (hintColor ? (
          <div className="or-sq-tint" style={{ ...cellStyle(hintSquare), background: hintColor }} />
        ) : (
          <div className="or-sq-hint" style={cellStyle(hintSquare)} />
        ))}
      {drag?.moved && drag.over && <div className="or-sq-hover" style={cellStyle(drag.over)} />}

      {/* Coordinates (inside the board, Chess.com style) */}
      <svg className="or-board-coords" viewBox="0 0 100 100" aria-hidden="true">
        {Array.from({ length: 8 }, (_, row) => {
          const rank = flipped ? row + 1 : 8 - row;
          const isLight = row % 2 === 0; // left column: row 0 is light
          return (
            <text
              key={`r${row}`}
              x={0.75}
              y={row * 12.5 + 3.5}
              fontSize={2.8}
              fontWeight={600}
              fill={isLight ? lightCoord : darkCoord}
            >
              {rank}
            </text>
          );
        })}
        {Array.from({ length: 8 }, (_, col) => {
          const file = flipped ? FILES[7 - col] : FILES[col];
          const isLight = col % 2 === 1; // bottom row: col 0 is dark
          return (
            <text
              key={`f${col}`}
              x={col * 12.5 + 10.35}
              y={99}
              fontSize={2.8}
              fontWeight={600}
              fill={isLight ? lightCoord : darkCoord}
            >
              {file}
            </text>
          );
        })}
      </svg>

      {/* Pieces */}
      <div className={`or-piece-layer${animate ? '' : ' no-anim'}${fastSlides ? ' is-fast' : ''}`}>
        {vanishing.map((g) => (
          <div key={`gone-${g.id}`} className="or-piece is-vanishing" style={cellStyle(g.square)}>
            <ChessPiece color={g.color} type={g.type} />
          </div>
        ))}
        {pieces.map((p) => {
          const isDragged = drag?.moved && drag.from === p.square;
          const noSlide = droppedIds.has(p.id);
          // While choosing a promotion, the pawn already stands on the last rank.
          const promoting = pendingPromo?.from === p.square;
          if (pendingPromo?.to === p.square) return null;
          return (
            <div
              key={p.id}
              className={`or-piece${isDragged ? ' is-ghosted' : ''}${noSlide || promoting ? ' no-slide' : ''}`}
              style={cellStyle(promoting ? pendingPromo.to : p.square)}
            >
              {p.was && !noSlide && (
                <span className="or-piece-was">
                  <ChessPiece color={p.color} type={p.was} />
                </span>
              )}
              <span className={p.was && !noSlide ? 'or-piece-becomes' : 'or-piece-face'}>
                <ChessPiece color={p.color} type={p.type} />
              </span>
            </div>
          );
        })}
      </div>

      {/* Legal move hints */}
      {Array.from(legalTargets.entries()).map(([sq, isCapture]) => (
        <div key={`h-${sq}`} className="or-hint-cell" style={cellStyle(sq)}>
          <div className={isCapture ? 'or-hint-capture' : 'or-hint-dot'} />
        </div>
      ))}

      {/* Arrows */}
      {allArrows.length > 0 && (
        <svg className="or-arrow-layer" viewBox="0 0 8 8" aria-hidden="true">
          {allArrows.map((a, idx) => {
            if (a.from === a.to) return null;
            const { shaft, head, shaftWidth } = arrowGeometry(a.from, a.to, flipped);
            const color = a.color ?? ARROW_BEST.color;
            return (
              <g
                key={`${a.from}${a.to}${idx}`}
                className="or-arrow-group"
                opacity={a.opacity ?? ARROW_BEST.opacity}
              >
                <polyline
                  points={shaft.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={shaftWidth}
                  strokeLinejoin="miter"
                  strokeLinecap="butt"
                />
                <polygon points={head.map((p) => `${p.x},${p.y}`).join(' ')} fill={color} />
              </g>
            );
          })}
        </svg>
      )}

      {/* Classification badge */}
      {badge && !badge.hidden && badgeStyle && (
        <div
          key={`${badge.square}-${badge.classification}${badge.skill ? '-skill' : ''}`}
          className={`or-board-badge is-${badge.skill ? 'skill' : badge.classification}`}
          style={badgeStyle}
        >
          {badge.skill ? (
            <SkillBadge size={64} className="or-board-badge-svg" />
          ) : (
            <ClassificationBadge classification={badge.classification} size={64} className="or-board-badge-svg" />
          )}
        </div>
      )}

      {mark?.kind === 'correct' && (
        <div key={`burst-${mark.square}`} className="or-sq-burst" style={cellStyle(mark.square)} />
      )}
      {mark && !badge && badgeStyle && (
        <div key={`${mark.square}-${mark.kind}`} className={`or-board-badge is-${mark.kind}`} style={badgeStyle}>
          <VerdictIcon kind={mark.kind} size={64} className="or-board-badge-svg" />
        </div>
      )}

      {/* Drag ghost follows the cursor */}
      {drag?.moved && (() => {
        const piece = chess.get(drag.from);
        if (!piece) return null;
        return (
          <div className="or-drag-ghost" style={{ left: drag.x, top: drag.y }}>
            <ChessPiece color={piece.color} type={piece.type} />
          </div>
        );
      })()}

      {/* Promotion picker (Chess.com-style column over the target file) */}
      {pendingPromo && (() => {
        const { col, row } = squareToCell(pendingPromo.to, flipped);
        const downward = row === 0;
        const order = ['q', 'n', 'r', 'b'] as const;
        return (
          <div
            className="or-promo-overlay"
            onPointerDown={(e) => {
              e.stopPropagation();
              setPendingPromo(null);
            }}
          >
            <div
              className={`or-promo-column${downward ? '' : ' is-up'}`}
              style={{ left: `${col * 12.5}%`, ...(downward ? { top: 0 } : { bottom: 0 }) }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {order.map((promo) => (
                <button
                  key={promo}
                  type="button"
                  className="or-promo-btn"
                  onClick={() => {
                    onMoveAttempt?.(pendingPromo.from, pendingPromo.to, promo);
                    setPendingPromo(null);
                  }}
                >
                  <ChessPiece color={pendingPromo.color} type={promo} />
                </button>
              ))}
              <button type="button" className="or-promo-cancel" onClick={() => setPendingPromo(null)}>
                ✕
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
