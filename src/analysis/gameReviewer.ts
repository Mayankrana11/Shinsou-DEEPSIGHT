import type { EvalScore, GameReviewSummary, MoveNode } from '@/types/chess';
import type { IChessEngineAdapter } from '@/types/engine';
import { uciListToSan } from '@/engines/uciParser';
import {
  classifyMove,
  computeAccuracyPercentage,
  createEmptyClassificationCounts,
} from './classifier';
import { lookupOpeningTheory, MAX_BOOK_PLIES } from './openingBook';

export interface GameReviewOptions {
  engine: IChessEngineAdapter;
  startFen: string;
  moves: MoveNode[];
  depth: number;
  whiteElo?: number;
  blackElo?: number;
  allowOpeningApi?: boolean;
  signal?: AbortSignal;
  onProgress: (updatedMoves: MoveNode[], summary: GameReviewSummary) => void;
}

export function summarizeGameReview(moves: MoveNode[]): GameReviewSummary {
  const whiteCounts = createEmptyClassificationCounts();
  const blackCounts = createEmptyClassificationCounts();
  const whiteLosses: number[] = [];
  const blackLosses: number[] = [];
  let completedPlies = 0;

  for (const m of moves) {
    if (!m.analysis) continue;
    completedPlies++;
    if (m.color === 'w') {
      whiteCounts[m.analysis.classification]++;
      if (m.analysis.classification !== 'forced') {
        whiteLosses.push(m.analysis.epLoss);
      }
    } else {
      blackCounts[m.analysis.classification]++;
      if (m.analysis.classification !== 'forced') {
        blackLosses.push(m.analysis.epLoss);
      }
    }
  }

  return {
    whiteAccuracy: computeAccuracyPercentage(whiteLosses),
    blackAccuracy: computeAccuracyPercentage(blackLosses),
    whiteCounts,
    blackCounts,
    completedPlies,
    totalPlies: moves.length,
  };
}

/**
 * Evaluates every ply of a game with the active engine adapter and attaches
 * move classifications, expected-point deltas, and opening book annotations.
 */
export async function runFullGameReview(options: GameReviewOptions): Promise<MoveNode[]> {
  const {
    engine,
    startFen,
    moves,
    depth,
    whiteElo = 1500,
    blackElo = 1500,
    allowOpeningApi = true,
    signal,
    onProgress,
  } = options;

  const workingMoves: MoveNode[] = moves.map((m) => ({ ...m }));
  if (workingMoves.length === 0) {
    onProgress(workingMoves, summarizeGameReview(workingMoves));
    return workingMoves;
  }

  const evalPosition = async (fen: string, plyIdx: number, multiPv: number) => {
    const movesUci = workingMoves.slice(0, plyIdx).map((m) => m.uci);
    const reviewDepth = Math.max(12, Math.min(depth, 18));
    const reviewTimeMs = engine.id === 'shinsou-wasm' ? 1000 : 1500;

    return engine.analyze(
      {
        fen,
        startFen,
        movesUci,
        depth: reviewDepth,
        multiPv,
        timeMs: reviewTimeMs,
      },
      () => {},
      signal
    );
  };

  // Evaluate initial position (ply 0)
  let prevEvalSnapshot = await evalPosition(startFen, 0, 2);
  let prevEval: EvalScore = prevEvalSnapshot.lines[0]?.score ?? { cp: 15, mate: null };
  let prevBestUci = prevEvalSnapshot.bestMoveUci;
  let prevSecondEval: EvalScore | null = prevEvalSnapshot.lines[1]?.score ?? null;
  let prevOpponentEpLoss = 0;
  let stillInOpening = true;

  for (let i = 0; i < workingMoves.length; i++) {
    if (signal?.aborted) break;

    const node = workingMoves[i]!;
    const sanHistory = workingMoves.slice(0, i + 1).map((m) => m.san);

    // Check opening book only while game hasn't left book theory
    let isBook = false;
    let openingName: string | undefined;
    let openingEco: string | undefined;

    if (stillInOpening && i < MAX_BOOK_PLIES) {
      const bookHit = await lookupOpeningTheory(node.fenAfter, sanHistory, {
        allowNetwork: allowOpeningApi,
        signal,
      });
      if (bookHit.inBook) {
        isBook = true;
        openingName = bookHit.name;
        openingEco = bookHit.eco;
      } else {
        stillInOpening = false;
      }
    }

    if (signal?.aborted) break;

    // Evaluate position after the move (also serves as prevEval for the next ply!)
    let afterEval: EvalScore;
    let nextBestUci: string | null = null;
    let nextSecondEval: EvalScore | null = null;
    let evalDepth = prevEvalSnapshot.depth || depth;

    if (node.isCheckmate) {
      afterEval = {
        cp: node.color === 'w' ? 10000 : -10000,
        mate: node.color === 'w' ? 1 : -1,
      };
    } else {
      const nextSnap = await evalPosition(node.fenAfter, i + 1, 2);
      if (signal?.aborted) break;
      afterEval = nextSnap.lines[0]?.score ?? { cp: 0, mate: null };
      nextBestUci = nextSnap.bestMoveUci;
      nextSecondEval = nextSnap.lines[1]?.score ?? null;
      evalDepth = Math.max(evalDepth, nextSnap.depth);
      prevEvalSnapshot = nextSnap;
    }

    const bestSan = prevBestUci ? (uciListToSan(node.fenBefore, [prevBestUci])[0] ?? null) : null;
    const playerElo = node.color === 'w' ? whiteElo : blackElo;

    const analysis = classifyMove({
      fenBefore: node.fenBefore,
      fenAfter: node.fenAfter,
      playedUci: node.uci,
      moverColor: node.color,
      legalMoveCountBefore: node.legalMoveCountBefore,
      evalBefore: prevEval,
      evalAfter: afterEval,
      bestMoveUci: prevBestUci,
      bestMoveSan: bestSan,
      secondBestEval: prevSecondEval,
      isBook,
      openingName,
      openingEco,
      prevOpponentEpLoss,
      playerElo,
      depth: evalDepth,
    });

    workingMoves[i] = { ...node, analysis };
    prevEval = afterEval;
    prevBestUci = nextBestUci;
    prevSecondEval = nextSecondEval;
    prevOpponentEpLoss = analysis.epLoss;

    onProgress([...workingMoves], summarizeGameReview(workingMoves));
  }

  return workingMoves;
}
