import { Chess } from 'chess.js';
import type { MoveNode } from '@/types/chess';
import type { PieceCode } from '@/theme/assets';
import { STANDARD_START_FEN } from '@/importers/gameImporters';

export type NonKingPieceType = 'q' | 'r' | 'b' | 'n' | 'p';

const DISPLAY_ORDER: NonKingPieceType[] = ['q', 'r', 'b', 'n', 'p'];

const STANDARD_COUNTS: Record<NonKingPieceType, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<NonKingPieceType, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

export interface CapturedPieceGroup {
  type: NonKingPieceType;
  /** The PieceCode of the captured piece (e.g., 'bQ' for a Black Queen captured by White). */
  piece: PieceCode;
  count: number;
}

export interface MaterialStatus {
  /** Black pieces won/captured by White. */
  capturedByWhite: CapturedPieceGroup[];
  /** White pieces won/captured by Black. */
  capturedByBlack: CapturedPieceGroup[];
  /** Net material lead for White (> 0 if White is ahead, else 0). */
  whiteAdvantage: number;
  /** Net material lead for Black (> 0 if Black is ahead, else 0). */
  blackAdvantage: number;
}

function countBoardPieces(fen: string): {
  w: Record<NonKingPieceType, number>;
  b: Record<NonKingPieceType, number>;
} {
  const counts = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };

  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return counts;
  }

  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.type === 'k') continue;
      counts[sq.color][sq.type]++;
    }
  }
  return counts;
}

function totalMaterial(side: Record<NonKingPieceType, number>): number {
  return (
    side.q * PIECE_VALUES.q +
    side.r * PIECE_VALUES.r +
    side.b * PIECE_VALUES.b +
    side.n * PIECE_VALUES.n +
    side.p * PIECE_VALUES.p
  );
}

/**
 * Computes captured/traded pieces for each player and net material advantage.
 * - Tracks exact captures across `playedMoves` (plus any pieces already missing in a custom startFen).
 * - Computes material advantage directly from `currentFen` so promotions are reflected accurately.
 */
export function computeMaterialStatus(
  startFen: string,
  currentFen: string,
  playedMoves: MoveNode[]
): MaterialStatus {
  const currentCounts = countBoardPieces(currentFen);
  const startCounts = countBoardPieces(startFen);

  const byWhite: Record<NonKingPieceType, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const byBlack: Record<NonKingPieceType, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  // If starting from a custom midgame/endgame FEN, account for pieces already missing at startFen
  const isCustomStart =
    startFen.split(' ')[0] !== STANDARD_START_FEN.split(' ')[0];
  if (isCustomStart) {
    for (const type of DISPLAY_ORDER) {
      byWhite[type] = Math.max(0, STANDARD_COUNTS[type] - startCounts.b[type]);
      byBlack[type] = Math.max(0, STANDARD_COUNTS[type] - startCounts.w[type]);
    }
  }

  // Add every piece captured during the played moves
  for (const move of playedMoves) {
    if (!move.captured || move.captured === 'k') continue;
    const capType = move.captured as NonKingPieceType;
    if (!(capType in byWhite)) continue;
    if (move.color === 'w') {
      byWhite[capType]++;
    } else {
      byBlack[capType]++;
    }
  }

  const capturedByWhite: CapturedPieceGroup[] = [];
  const capturedByBlack: CapturedPieceGroup[] = [];

  for (const type of DISPLAY_ORDER) {
    const upper = type.toUpperCase();
    if (byWhite[type] > 0) {
      capturedByWhite.push({
        type,
        piece: `b${upper}` as PieceCode,
        count: byWhite[type],
      });
    }
    if (byBlack[type] > 0) {
      capturedByBlack.push({
        type,
        piece: `w${upper}` as PieceCode,
        count: byBlack[type],
      });
    }
  }

  const diff = totalMaterial(currentCounts.w) - totalMaterial(currentCounts.b);

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: diff > 0 ? diff : 0,
    blackAdvantage: diff < 0 ? -diff : 0,
  };
}
