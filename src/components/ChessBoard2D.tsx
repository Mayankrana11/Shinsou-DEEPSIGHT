import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { BoardArrow, Color, MoveClassification } from '@/types/chess';
import type { BoardThemeDefinition, PieceCode, PieceSetDefinition } from '@/theme/assets';
import { ChessPiece } from './ChessPiece';
import { ClassificationBadge } from './ClassificationBadge';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

interface ChessBoard2DProps {
  fen: string;
  orientation: Color;
  theme: BoardThemeDefinition;
  pieceSet: PieceSetDefinition;
  lastMove?: { from: string; to: string } | null;
  classificationBadge?: { square: string; type: MoveClassification } | null;
  engineArrows: BoardArrow[];
  showArrows: boolean;
  onMove: (from: string, to: string, promotion?: string) => boolean;
}

interface DragState {
  from: string;
  piece: PieceCode;
  clientX: number;
  clientY: number;
  squareSize: number;
}

function squareToPercentCenter(sq: string, orientation: Color): { x: number; y: number } {
  const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankIdx : 7 - rankIdx;
  return {
    x: (col + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
  };
}

export const ChessBoard2D: React.FC<ChessBoard2DProps> = ({
  fen,
  orientation,
  theme,
  pieceSet,
  lastMove,
  classificationBadge,
  engineArrows,
  showArrows,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: Color;
  } | null>(null);
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<Set<string>>(new Set());
  const rightDragFromRef = useRef<string | null>(null);

  const { chess, piecesMap, kingInCheckSquare } = useMemo(() => {
    const c = new Chess();
    try {
      c.load(fen);
    } catch {
      // Fallback to default board if malformed FEN
    }
    const map = new Map<string, PieceCode>();
    let checkSq: string | null = null;
    const inCheck = c.isCheck();
    const turn = c.turn();

    const grid = c.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = grid[r]?.[f];
        if (!cell) continue;
        const sq = `${FILES[f]}${RANKS[r]}`;
        const code = `${cell.color}${cell.type.toUpperCase()}` as PieceCode;
        map.set(sq, code);
        if (inCheck && cell.type === 'k' && cell.color === turn) {
          checkSq = sq;
        }
      }
    }

    return { chess: c, piecesMap: map, kingInCheckSquare: checkSq };
  }, [fen]);

  const legalTargets = useMemo(() => {
    const map = new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    if (!selectedSquare) return map;
    const moves = chess.moves({ square: selectedSquare as never, verbose: true });
    for (const m of moves) {
      map.set(m.to, {
        isCapture: Boolean(m.captured),
        isPromotion: Boolean(m.promotion),
      });
    }
    return map;
  }, [chess, selectedSquare]);

  const getSquareFromPoint = useCallback(
    (clientX: number, clientY: number): string | null => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
      const col = Math.floor((x / rect.width) * 8);
      const row = Math.floor((y / rect.height) * 8);
      const fileIdx = orientation === 'w' ? col : 7 - col;
      const rankIdx = orientation === 'w' ? row : 7 - row;
      return `${FILES[fileIdx]}${RANKS[rankIdx]}`;
    },
    [orientation]
  );

  const attemptMove = useCallback(
    (from: string, to: string) => {
      if (from === to) return false;
      const moves = chess.moves({ square: from as never, verbose: true });
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return false;

      if (matching.some((m) => m.promotion)) {
        setPendingPromotion({ from, to, color: chess.turn() });
        setSelectedSquare(null);
        return true;
      }

      const ok = onMove(from, to);
      if (ok) {
        setSelectedSquare(null);
        setUserArrows([]);
        setUserHighlights(new Set());
      }
      return ok;
    },
    [chess, onMove]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, square: string) => {
    // Right click: draw user arrow or highlight square
    if (e.button === 2) {
      e.preventDefault();
      rightDragFromRef.current = square;
      return;
    }
    if (e.button !== 0) return;

    // Clear user annotations on left click
    if (userArrows.length > 0) setUserArrows([]);
    if (userHighlights.size > 0) setUserHighlights(new Set());

    const piece = piecesMap.get(square);

    // If a piece is already selected and clicking a legal target square, execute move
    if (selectedSquare && legalTargets.has(square)) {
      attemptMove(selectedSquare, square);
      return;
    }

    // Select & start drag if clicking a piece of the side to move
    if (piece && piece[0] === chess.turn()) {
      setSelectedSquare(square);
      const rect = boardRef.current?.getBoundingClientRect();
      const squareSize = rect ? rect.width / 8 : 72;
      setDragState({
        from: square,
        piece,
        clientX: e.clientX,
        clientY: e.clientY,
        squareSize,
      });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    setDragState((prev) =>
      prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>, square: string) => {
    if (e.button === 2 && rightDragFromRef.current) {
      const startSq = rightDragFromRef.current;
      rightDragFromRef.current = null;
      const endSq = getSquareFromPoint(e.clientX, e.clientY) ?? square;
      if (startSq === endSq) {
        setUserHighlights((prev) => {
          const next = new Set(prev);
          if (next.has(startSq)) next.delete(startSq);
          else next.add(startSq);
          return next;
        });
      } else {
        setUserArrows((prev) => {
          const exists = prev.some((a) => a.from === startSq && a.to === endSq);
          if (exists) {
            return prev.filter((a) => !(a.from === startSq && a.to === endSq));
          }
          return [...prev, { from: startSq, to: endSq, color: '#f6c96e', opacity: 0.85, kind: 'user' }];
        });
      }
      return;
    }

    if (!dragState) return;
    const dropSquare = getSquareFromPoint(e.clientX, e.clientY);
    const fromSq = dragState.from;
    setDragState(null);

    if (dropSquare && dropSquare !== fromSq) {
      attemptMove(fromSq, dropSquare);
    }
  };

  const orderedRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const orderedFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const visibleArrows = useMemo(() => {
    return [...(showArrows ? engineArrows : []), ...userArrows];
  }, [engineArrows, showArrows, userArrows]);

  // Compute Chess.com-accurate top-right badge position on the board overlay layer
  // (~43% of a square = 5.375% of full board width), straddling the top-right corner of the
  // destination square on interior squares and staying cleanly inside the board on top/right edges.
  const boardBadgePosition = useMemo<React.CSSProperties | null>(() => {
    if (!classificationBadge) return null;
    const sq = classificationBadge.square;
    if (!sq || sq.length < 2) return null;
    const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
    const rankIdx = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
    if (fileIdx < 0 || rankIdx < 0) return null;

    const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
    const row = orientation === 'w' ? rankIdx : 7 - rankIdx;

    const badgePct = 5.35; // 42.8% of one square (12.5% * 0.428) — matches Chess.com review circle
    const overhang = 1.65; // ~13% of a square overhanging past top-right corner like Chess.com

    // Top-right corner of the target square is at (x = (col + 1) * 12.5, y = row * 12.5)
    let leftPct = (col + 1) * 12.5 - badgePct + overhang;
    let topPct = row * 12.5 - overhang;

    // Keep badge completely inside board edges on rank 8 / file h (or flipped rank 1 / file a)
    leftPct = Math.min(100 - badgePct - 0.35, Math.max(0.35, leftPct));
    topPct = Math.max(0.35, Math.min(100 - badgePct - 0.35, topPct));

    return {
      left: `${leftPct}%`,
      top: `${topPct}%`,
      width: `${badgePct}%`,
      height: `${badgePct}%`,
    };
  }, [classificationBadge, orientation]);

  return (
    <div
      ref={boardRef}
      className="board-frame"
      onContextMenu={(e) => e.preventDefault()}
      onPointerMove={handlePointerMove}
    >
      <div className="board-grid">
        {orderedRanks.map((rank, rowIdx) =>
          orderedFiles.map((file, colIdx) => {
            const square = `${file}${rank}`;
            const fileIdx = FILES.indexOf(file);
            const rankIdx = RANKS.indexOf(rank);
            const isLight = (fileIdx + rankIdx) % 2 === 0;
            const piece = piecesMap.get(square);
            const isSelected = selectedSquare === square;
            const isLastFrom = lastMove?.from === square;
            const isLastTo = lastMove?.to === square;
            const isCheck = kingInCheckSquare === square;
            const legalInfo = legalTargets.get(square);
            const isUserHighlighted = userHighlights.has(square);
            const isDragSource = dragState?.from === square;

            const bgTexture = isLight ? theme.lightTextureUrl : theme.darkTextureUrl;

            return (
              <div
                key={square}
                className="board-square"
                data-square={square}
                onPointerDown={(e) => handlePointerDown(e, square)}
                onPointerUp={(e) => handlePointerUp(e, square)}
                style={{
                  backgroundColor: isLight ? theme.lightSquare : theme.darkSquare,
                  backgroundImage: bgTexture ? `url(${bgTexture})` : undefined,
                }}
              >
                {/* Last move & selection overlays */}
                {(isLastFrom || isLastTo) && (
                  <div
                    className="square-overlay"
                    style={{
                      backgroundColor: isLastTo ? theme.lastMoveTo : theme.lastMoveFrom,
                    }}
                  />
                )}
                {isSelected && (
                  <div
                    className="square-overlay"
                    style={{ backgroundColor: theme.selectedSquare }}
                  />
                )}
                {isUserHighlighted && (
                  <div
                    className="square-overlay"
                    style={{ backgroundColor: 'rgba(224, 87, 128, 0.52)' }}
                  />
                )}
                {isCheck && (
                  <div
                    className="square-overlay"
                    style={{ background: theme.checkHighlight }}
                  />
                )}

                {/* Coordinates on left & bottom edges */}
                {colIdx === 0 && (
                  <span
                    className="board-coord-rank"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {rank}
                  </span>
                )}
                {rowIdx === 7 && (
                  <span
                    className="board-coord-file"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {file}
                  </span>
                )}

                {/* Legal move indicator */}
                {legalInfo && !legalInfo.isCapture && <div className="legal-dot" />}
                {legalInfo && legalInfo.isCapture && <div className="legal-ring" />}

                {/* Chess Piece */}
                {piece && (
                  <div
                    className={`piece-wrapper${isDragSource ? ' dragging-source' : ''}`}
                  >
                    <ChessPiece piece={piece} pieceSet={pieceSet} />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Top-layer Move Classification Badge (Chess.com-style top-right circle, never obscured by adjacent squares) */}
      {classificationBadge && boardBadgePosition && (
        <ClassificationBadge
          type={classificationBadge.type}
          variant="board"
          style={boardBadgePosition}
        />
      )}

      {/* SVG Arrow Layer (Evaluation Best Moves + User Right-Click Arrows) */}
      <svg className="board-arrows-svg" viewBox="0 0 100 100" aria-hidden="true">
        {visibleArrows.map((arrow, idx) => {
          const from = squareToPercentCenter(arrow.from, orientation);
          const to = squareToPercentCenter(arrow.to, orientation);
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const len = Math.hypot(dx, dy);
          if (len < 1) return null;

          const ux = dx / len;
          const uy = dy / len;
          const headLen = 3.6;
          const headHalfWidth = 2.6;
          const shaftWidth = arrow.kind === 'engine' ? 1.7 : 1.45;
          const startPad = 1.8;
          const endPad = 1.1;

          const x1 = from.x + ux * startPad;
          const y1 = from.y + uy * startPad;
          const tipX = to.x - ux * endPad;
          const tipY = to.y - uy * endPad;
          const baseX = tipX - ux * headLen;
          const baseY = tipY - uy * headLen;

          const px = -uy;
          const py = ux;

          const points = [
            `${tipX},${tipY}`,
            `${baseX + px * headHalfWidth},${baseY + py * headHalfWidth}`,
            `${baseX - px * headHalfWidth},${baseY - py * headHalfWidth}`,
          ].join(' ');

          return (
            <g
              key={`${arrow.from}-${arrow.to}-${idx}`}
              opacity={arrow.opacity ?? 0.82}
            >
              <line
                x1={x1}
                y1={y1}
                x2={baseX}
                y2={baseY}
                stroke={arrow.color}
                strokeWidth={shaftWidth}
                strokeLinecap="round"
              />
              <polygon points={points} fill={arrow.color} />
            </g>
          );
        })}
      </svg>

      {/* Dragging piece ghost */}
      {dragState && (
        <div
          className="drag-ghost"
          style={{
            left: dragState.clientX,
            top: dragState.clientY,
            width: dragState.squareSize * 0.96,
            height: dragState.squareSize * 0.96,
          }}
        >
          <ChessPiece piece={dragState.piece} pieceSet={pieceSet} />
        </div>
      )}

      {/* Pawn Promotion Picker */}
      {pendingPromotion && (
        <div
          className="promotion-overlay"
          onClick={() => setPendingPromotion(null)}
        >
          <div
            className="promotion-picker"
            onClick={(e) => e.stopPropagation()}
          >
            {(['q', 'r', 'b', 'n'] as const).map((promo) => {
              const code =
                `${pendingPromotion.color}${promo.toUpperCase()}` as PieceCode;
              return (
                <button
                  key={promo}
                  type="button"
                  className="promotion-choice"
                  aria-label={`Promote to ${promo.toUpperCase()}`}
                  onClick={() => {
                    onMove(pendingPromotion.from, pendingPromotion.to, promo);
                    setPendingPromotion(null);
                  }}
                >
                  <ChessPiece piece={code} pieceSet={pieceSet} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
