import React from 'react';
import type { CapturedPieceGroup } from '@/analysis/materialCounter';
import type { PieceSetDefinition } from '@/theme/assets';
import { ChessPiece } from './ChessPiece';

interface CapturedPiecesBarProps {
  captured: CapturedPieceGroup[];
  advantage: number;
  pieceSet: PieceSetDefinition;
}

const PIECE_NAMES: Record<string, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

/**
 * Displays won/traded pieces beside a player's name:
 * - Single piece: just the crisp piece logo
 * - Multiple pieces of same type: piece logo × N (e.g. [Pawn]×3)
 * - Net material advantage: +N pill when ahead
 */
export const CapturedPiecesBar: React.FC<CapturedPiecesBarProps> = React.memo(
  ({ captured, advantage, pieceSet }) => {
    if (captured.length === 0 && advantage === 0) return null;

    return (
      <div className="captured-pieces-bar" aria-label="Captured pieces and material advantage">
        {captured.map((group) => (
          <span
            key={group.piece}
            className="captured-piece-chip"
            title={`${group.count} ${PIECE_NAMES[group.type] ?? group.type}${group.count > 1 ? 's' : ''} captured`}
          >
            <ChessPiece piece={group.piece} pieceSet={pieceSet} size={17} />
            {group.count > 1 && (
              <span className="captured-piece-mult">×{group.count}</span>
            )}
          </span>
        ))}
        {advantage > 0 && (
          <span className="material-adv-pill" title={`+${advantage} material advantage`}>
            +{advantage}
          </span>
        )}
      </div>
    );
  }
);
