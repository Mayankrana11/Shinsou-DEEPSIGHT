import { Chess } from 'chess.js';
import type {
  ClassificationMeta,
  Color,
  EvalScore,
  MoveAnalysis,
  MoveClassification,
} from '@/types/chess';

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  book: {
    id: 'book',
    label: 'Book',
    symbol: 'Bk',
    color: '#c49a6c',
    bgColor: '#a88054',
    textColor: '#fff9f2',
    description: 'Established opening theory move.',
  },
  brilliant: {
    id: 'brilliant',
    label: 'Brilliant',
    symbol: '!!',
    color: '#22d3ee',
    bgColor: '#1aa6bc',
    textColor: '#ffffff',
    description: 'A strong piece sacrifice that maintains or seizes the advantage.',
  },
  great: {
    id: 'great',
    label: 'Great Move',
    symbol: '!',
    color: '#60a5fa',
    bgColor: '#4381d4',
    textColor: '#ffffff',
    description: 'A critical move that flips the evaluation or finds the only good continuation.',
  },
  best: {
    id: 'best',
    label: 'Best',
    symbol: '★',
    color: '#86efac',
    bgColor: '#569c3d',
    textColor: '#ffffff',
    description: 'Matches or equals the engine’s top recommendation.',
  },
  excellent: {
    id: 'excellent',
    label: 'Excellent',
    symbol: '✓',
    color: '#a3e635',
    bgColor: '#76a83c',
    textColor: '#ffffff',
    description: 'Very close to the best move with negligible expected-point loss.',
  },
  good: {
    id: 'good',
    label: 'Good',
    symbol: '•',
    color: '#94c973',
    bgColor: '#6d945b',
    textColor: '#ffffff',
    description: 'Solid, playable move with only a small expected-point concession.',
  },
  forced: {
    id: 'forced',
    label: 'Forced',
    symbol: '→',
    color: '#9ca3af',
    bgColor: '#6b7280',
    textColor: '#ffffff',
    description: 'The only legal move available in the position.',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Inaccuracy',
    symbol: '?!',
    color: '#facc15',
    bgColor: '#d9a116',
    textColor: '#1d1505',
    description: 'A minor slip that gives up a moderate share of expected points.',
  },
  mistake: {
    id: 'mistake',
    label: 'Mistake',
    symbol: '?',
    color: '#fb923c',
    bgColor: '#e07222',
    textColor: '#ffffff',
    description: 'A noticeable error that weakens the position.',
  },
  miss: {
    id: 'miss',
    label: 'Miss',
    symbol: '×',
    color: '#f472b6',
    bgColor: '#d64579',
    textColor: '#ffffff',
    description: 'Failed to punish an opponent’s error and missed a winning opportunity.',
  },
  blunder: {
    id: 'blunder',
    label: 'Blunder',
    symbol: '??',
    color: '#f87171',
    bgColor: '#dc2626',
    textColor: '#ffffff',
    description: 'A severe error that heavily damages expected score or swings the outcome.',
  },
};

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Convert an engine score (White POV) into Expected Points (0.0 to 1.0)
 * from the specified `moverColor` perspective using the standard logistic win-probability curve.
 */
export function evalToExpectedPoints(score: EvalScore, moverColor: Color): number {
  const sign = moverColor === 'w' ? 1 : -1;
  if (score.mate !== null) {
    const moverMate = score.mate * sign;
    return moverMate > 0 ? 1.0 : 0.0;
  }
  const moverCp = score.cp * sign;
  const clamped = Math.max(-4000, Math.min(4000, moverCp));
  return 1 / (1 + Math.exp(-0.00368208 * clamped));
}

/**
 * Compute total material for a given color from a Chess instance.
 */
export function computeMaterial(chess: Chess, color: Color): number {
  let total = 0;
  const board = chess.board();
  for (const row of board) {
    for (const sq of row) {
      if (sq && sq.color === color) {
        total += PIECE_VALUES[sq.type] ?? 0;
      }
    }
  }
  return total;
}

/**
 * Detects whether a move represents a genuine material sacrifice:
 * Either the moved non-pawn piece lands on a square where the opponent can capture it
 * for a net material gain (en prise / exchange sac / queen sac), OR the mover leaves a
 * valuable piece hanging to execute a tactical sacrifice, and the move is not merely an equal recapture.
 */
export function detectMaterialSacrifice(
  fenBefore: string,
  fenAfter: string,
  playedUci: string,
  moverColor: Color
): boolean {
  try {
    const before = new Chess(fenBefore);
    const after = new Chess(fenAfter);

    const from = playedUci.slice(0, 2);
    const to = playedUci.slice(2, 4);

    const movedPiece = before.get(from as never);
    if (!movedPiece || movedPiece.type === 'k') return false;

    const capturedPiece = before.get(to as never);
    const movedVal = PIECE_VALUES[movedPiece.type] ?? 0;
    const capturedVal = capturedPiece ? PIECE_VALUES[capturedPiece.type] ?? 0 : 0;

    // Inspect opponent's legal responses after our move
    const oppMoves = after.moves({ verbose: true });

    // Case 1: Opponent can capture our moved piece (worth >= minor piece) on `to`,
    // and our piece is worth strictly more than what we just captured (or captured nothing)
    if (movedVal >= 3 && movedVal > capturedVal) {
      const capturesOfMoved = oppMoves.filter((m) => m.to === to);
      if (capturesOfMoved.length > 0) {
        // Check if capturing our moved piece wins material after simple immediate recapture
        const lowestAttackerVal = Math.min(
          ...capturesOfMoved.map((m) => PIECE_VALUES[m.piece] ?? 9)
        );
        // If opponent can take with a cheaper piece, OR if `to` isn't defended by us (or even if defended,
        // opponent's capture gains >= 2 pts net over what we captured, e.g. exchange sac or Nxf7)
        const netRisk = movedVal - capturedVal;
        if (lowestAttackerVal < movedVal || netRisk >= 2) {
          // Verify that after opponent's capture, we don't simply win back equal/more on the same square
          // unless we gave up >= 2 points (like Rook for Knight/Bishop or piece for pawn)
          const testAfterOpp = new Chess(fenAfter);
          const cheapestCap = capturesOfMoved.reduce((best, cur) =>
            (PIECE_VALUES[cur.piece] ?? 9) < (PIECE_VALUES[best.piece] ?? 9) ? cur : best
          );
          testAfterOpp.move(cheapestCap);
          const ourRecaptures = testAfterOpp.moves({ verbose: true }).filter((m) => m.to === to);
          const immediateGainBack = ourRecaptures.length > 0 ? lowestAttackerVal : 0;
          const netMaterialGiven = movedVal - capturedVal - immediateGainBack;
          if (netMaterialGiven >= 2 || (ourRecaptures.length === 0 && movedVal - capturedVal >= 3)) {
            return true;
          }
        }
      }
    }

    // Case 2: Quiet tactical sacrifice leaving another valuable piece (N/B/R/Q) genuinely newly hanging
    // (must NOT have been identically hanging on the same square before our move!)
    if (capturedVal === 0 && movedPiece.type !== 'p') {
      const oppBeforeMoves = (() => {
        try {
          // Flip turn in fenBefore to inspect which pieces opponent could already win cleanly
          const parts = fenBefore.split(' ');
          parts[1] = moverColor === 'w' ? 'b' : 'w';
          parts[3] = '-';
          const flipped = new Chess(parts.join(' '));
          return flipped.moves({ verbose: true });
        } catch {
          return [];
        }
      })();

      const alreadyHangingSquares = new Set(
        oppBeforeMoves
          .filter((m) => m.captured && (PIECE_VALUES[m.captured] ?? 0) >= 3)
          .map((m) => m.to)
      );

      const oppCleanWins = oppMoves.filter((m) => {
        if (!m.captured) return false;
        if (alreadyHangingSquares.has(m.to)) return false;
        const capVal = PIECE_VALUES[m.captured] ?? 0;
        if (capVal < 3) return false;
        const attVal = PIECE_VALUES[m.piece] ?? 0;
        // Must either be completely undefended or attacked by a strictly cheaper piece (losing >= 2 pts)
        const probe = new Chess(fenAfter);
        probe.move(m);
        const recaptures = probe.moves({ verbose: true }).filter((rm) => rm.to === m.to);
        if (recaptures.length === 0) return true;
        return capVal - attVal >= 2;
      });

      if (oppCleanWins.length > 0) {
        const myMat = computeMaterial(before, moverColor);
        const oppMat = computeMaterial(before, moverColor === 'w' ? 'b' : 'w');
        if (myMat - oppMat <= 4) {
          return true;
        }
      }
    }

    return false;
  } catch {
    return false;
  }
}

export interface ClassifyMoveInput {
  fenBefore: string;
  fenAfter: string;
  playedUci: string;
  moverColor: Color;
  legalMoveCountBefore: number;
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  bestMoveUci: string | null;
  bestMoveSan?: string | null;
  /** Optional 2nd best engine move evaluation (White POV) for "only good move" Great detection. */
  secondBestEval?: EvalScore | null;
  /** Whether the position is confirmed opening theory. */
  isBook?: boolean;
  openingName?: string;
  openingEco?: string;
  /** Previous opponent move's expected-point loss (helps detect "Miss" when failing to punish an opponent error). */
  prevOpponentEpLoss?: number;
  /** Player Elo for rating-aware Brilliant leeway (defaults to 1500). */
  playerElo?: number;
  depth: number;
}

/**
 * Classifies a chess move into one of the 11 Shinsou DeepSight / Chess.com-style categories
 * using Expected Points (win probability), MultiPV gap, material sacrifice geometry,
 * opening book lookup, and rating-aware Brilliant leeway.
 */
export function classifyMove(input: ClassifyMoveInput): MoveAnalysis {
  const {
    fenBefore,
    fenAfter,
    playedUci,
    moverColor,
    legalMoveCountBefore,
    evalBefore,
    evalAfter,
    bestMoveUci,
    bestMoveSan = null,
    secondBestEval = null,
    isBook = false,
    openingName,
    openingEco,
    prevOpponentEpLoss = 0,
    playerElo = 1500,
    depth,
  } = input;

  const epBefore = evalToExpectedPoints(evalBefore, moverColor);
  const epAfter = evalToExpectedPoints(evalAfter, moverColor);
  const epLoss = Math.max(0, epBefore - epAfter);

  const baseResult = {
    evalBefore,
    evalAfter,
    bestMoveUci,
    bestMoveSan,
    epBefore,
    epAfter,
    epLoss,
    openingName,
    openingEco,
    depth,
  };

  // 1. Opening Book
  if (isBook) {
    return {
      ...baseResult,
      classification: 'book',
      reason: openingName
        ? `Book theory (${openingName}).`
        : 'Known opening book move.',
    };
  }

  // 2. Forced Move (only 1 legal move)
  if (legalMoveCountBefore === 1) {
    return {
      ...baseResult,
      classification: 'forced',
      reason: 'Only legal move in the position.',
    };
  }

  const isTopEngineMove = bestMoveUci !== null && playedUci === bestMoveUci;

  // Rating-aware Brilliant leeway:
  // 800 Elo -> up to 0.045 EP loss allowed; 2400+ Elo -> up to 0.015 EP loss allowed.
  const clampedElo = Math.max(600, Math.min(2800, playerElo));
  const ratingFactor = Math.max(0, Math.min(1, (2400 - clampedElo) / 1600));
  const brilliantMaxLoss = 0.015 + ratingFactor * 0.03;
  const brilliantMinAfterEp = 0.52 - ratingFactor * 0.04;

  const secondBestEp = secondBestEval
    ? evalToExpectedPoints(secondBestEval, moverColor)
    : null;

  // Check if player is already completely winning effortlessly (big non-sacrificial margin or huge material lead)
  let materialAdvantageBefore = 0;
  try {
    const beforeBoard = new Chess(fenBefore);
    materialAdvantageBefore =
      computeMaterial(beforeBoard, moverColor) -
      computeMaterial(beforeBoard, moverColor === 'w' ? 'b' : 'w');
  } catch {
    materialAdvantageBefore = 0;
  }

  const alreadyCompletelyWinning =
    (epBefore > 0.88 && (secondBestEp === null ? evalBefore.mate === null : secondBestEp >= 0.84)) ||
    (epBefore > 0.88 && materialAdvantageBefore >= 5);

  // 3. Brilliant (!!)
  // Strong/near-best piece sacrifice that is not already effortlessly winning and leaves mover equal/better.
  if (
    (isTopEngineMove || epLoss <= brilliantMaxLoss) &&
    epLoss <= brilliantMaxLoss &&
    !alreadyCompletelyWinning &&
    epAfter >= brilliantMinAfterEp &&
    detectMaterialSacrifice(fenBefore, fenAfter, playedUci, moverColor)
  ) {
    return {
      ...baseResult,
      classification: 'brilliant',
      reason: 'A creative material sacrifice that preserves or seizes a strong position.',
    };
  }

  // 4. Great Move (!)
  // Critical move that flips losing -> equal, equal -> winning, punishes an opponent's error,
  // or finds the only good move in a difficult position.
  const isOnlyGoodMove =
    secondBestEp !== null &&
    epAfter - secondBestEp >= 0.16 &&
    epAfter >= 0.45 &&
    epBefore <= 0.92;
  const flipsPosition =
    (epBefore < 0.36 && epAfter >= 0.45) ||
    (epBefore <= 0.62 && epAfter >= 0.74);
  const punishesOpponentError =
    prevOpponentEpLoss >= 0.16 &&
    epAfter >= 0.68 &&
    (isTopEngineMove || epLoss <= 0.01);

  if (
    (isTopEngineMove || epLoss <= 0.015) &&
    (isOnlyGoodMove || flipsPosition || punishesOpponentError)
  ) {
    return {
      ...baseResult,
      classification: 'great',
      reason: isOnlyGoodMove
        ? 'Found the only strong move in a critical position.'
        : punishesOpponentError
          ? 'Punished the opponent’s error with the critical winning continuation.'
          : 'Crucial move that shifts the balance of the game.',
    };
  }

  // 5. Best Move (exact engine #1 recommendation)
  // Checked BEFORE Miss/Blunder/Mistake/Inaccuracy so horizon-effect score shifts between
  // depth D (fenBefore) and depth D+1 (fenAfter) can NEVER punish a player for playing the top engine move!
  if (isTopEngineMove) {
    return {
      ...baseResult,
      epLoss: 0,
      classification: 'best',
      reason: 'Matches the engine’s top choice.',
    };
  }

  // 6. Miss (×)
  // Failing to punish an opponent's error / passing up a clear winning chance.
  const hadWinningMateBefore =
    evalBefore.mate !== null &&
    (moverColor === 'w' ? evalBefore.mate > 0 : evalBefore.mate < 0);
  const stillHasWinningMate =
    evalAfter.mate !== null &&
    (moverColor === 'w' ? evalAfter.mate > 0 : evalAfter.mate < 0);

  const opponentJustErred = prevOpponentEpLoss >= 0.14;
  const missedMate = hadWinningMateBefore && !stillHasWinningMate && epAfter >= 0.45;
  const failedToPunish =
    opponentJustErred &&
    epBefore >= 0.68 &&
    epLoss >= 0.12 &&
    epAfter >= 0.38 &&
    epAfter < 0.68;

  if (missedMate || failedToPunish) {
    return {
      ...baseResult,
      classification: 'miss',
      reason: missedMate
        ? `Missed a forced checkmate${bestMoveSan ? ` (${bestMoveSan})` : ''}.`
        : `Missed a chance to punish the opponent’s error${bestMoveSan ? ` with ${bestMoveSan}` : ''}.`,
    };
  }

  // 7. Blunder (??)
  const walkedIntoMate =
    evalAfter.mate !== null &&
    (moverColor === 'w' ? evalAfter.mate < 0 : evalAfter.mate > 0) &&
    !(
      evalBefore.mate !== null &&
      (moverColor === 'w' ? evalBefore.mate < 0 : evalBefore.mate > 0)
    );

  if ((epLoss > 0.20 && epAfter < 0.72) || walkedIntoMate) {
    return {
      ...baseResult,
      classification: 'blunder',
      reason: walkedIntoMate
        ? `Allows forced checkmate${bestMoveSan ? `; ${bestMoveSan} was required` : ''}.`
        : `Severe error losing ${(epLoss * 100).toFixed(0)}% expected score${bestMoveSan ? `; ${bestMoveSan} was best` : ''}.`,
    };
  }

  // 8. Mistake (?)
  if (epLoss > 0.10) {
    return {
      ...baseResult,
      classification: 'mistake',
      reason: `Noticeable mistake${bestMoveSan ? `; ${bestMoveSan} kept a stronger position` : ''}.`,
    };
  }

  // 9. Inaccuracy (?!)
  if (epLoss > 0.05) {
    return {
      ...baseResult,
      classification: 'inaccuracy',
      reason: `Minor slip${bestMoveSan ? `; ${bestMoveSan} was more accurate` : ''}.`,
    };
  }

  // 10. Best (virtually equal to engine's top move)
  if (epLoss <= 0.005) {
    return {
      ...baseResult,
      classification: 'best',
      reason: 'Virtually equal to the engine’s top choice.',
    };
  }

  // 11. Excellent
  if (epLoss <= 0.02) {
    return {
      ...baseResult,
      classification: 'excellent',
      reason: 'Very close to the engine’s top recommendation.',
    };
  }

  // 12. Good
  return {
    ...baseResult,
    classification: 'good',
    reason: 'Solid move keeping the position on track.',
  };
}

/**
 * CAPS-style accuracy score (0..100) from a list of per-move expected-point losses (0..1).
 */
export function computeAccuracyPercentage(epLosses: number[]): number {
  if (epLosses.length === 0) return 100;
  const moveAccuracies = epLosses.map((loss) => {
    const pctLoss = Math.max(0, Math.min(100, loss * 100));
    const acc = 103.1668 * Math.exp(-0.04354 * pctLoss) - 3.1669;
    return Math.max(0, Math.min(100, acc));
  });
  const avg = moveAccuracies.reduce((sum, v) => sum + v, 0) / moveAccuracies.length;
  return Math.round(avg * 10) / 10;
}

export function createEmptyClassificationCounts(): Record<MoveClassification, number> {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    forced: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}
