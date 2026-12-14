import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import {
  classifyMove,
  computeAccuracyPercentage,
  detectMaterialSacrifice,
  evalToExpectedPoints,
} from '@/analysis/classifier';
import { runFullGameReview } from '@/analysis/gameReviewer';
import {
  detectOpeningNameFromHistory,
  formatOpeningName,
  lookupLocalOpeningBook,
  lookupOpeningTheory,
  MAX_BOOK_PLIES,
} from '@/analysis/openingBook';
import { parsePgnInput, SAMPLE_OPERA_GAME_PGN } from '@/importers/gameImporters';
import type { IChessEngineAdapter } from '@/types/engine';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('Move Classification System', () => {
  it('classifies opening book moves first', () => {
    const chess = new Chess(START_FEN);
    chess.move('e4');
    const res = classifyMove({
      fenBefore: START_FEN,
      fenAfter: chess.fen(),
      playedUci: 'e2e4',
      moverColor: 'w',
      legalMoveCountBefore: 20,
      evalBefore: { cp: 20, mate: null },
      evalAfter: { cp: 20, mate: null },
      bestMoveUci: 'd2d4',
      isBook: true,
      openingEco: 'B00',
      openingName: "King's Pawn Game",
      depth: 12,
    });
    expect(res.classification).toBe('book');
  });

  it('classifies single-legal-move positions as Forced', () => {
    const res = classifyMove({
      fenBefore: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1',
      fenAfter: '8/6Qk/6K1/8/8/8/8/8 w - - 1 2',
      playedUci: 'h8h7',
      moverColor: 'b',
      legalMoveCountBefore: 1,
      evalBefore: { cp: 500, mate: null },
      evalAfter: { cp: 500, mate: null },
      bestMoveUci: 'h8h7',
      depth: 10,
    });
    expect(res.classification).toBe('forced');
  });

  it('classifies Brilliant (!!) for a valid piece sacrifice with rating-aware leeway', () => {
    // Morphy's Opera Game exact position before 16. Qb8+!! sacrificing the Queen for Rd8#
    const fenBefore = '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16';
    const chess = new Chess(fenBefore);
    const mv = chess.move({ from: 'b3', to: 'b8' });
    expect(mv?.san).toBe('Qb8+');

    const fenAfter = chess.fen();
    expect(detectMaterialSacrifice(fenBefore, fenAfter, 'b3b8', 'w')).toBe(true);

    // Position is balanced/good before (+1.5, ep ~0.63) and stays strong after (+1.25 -> epLoss ~0.025)
    // At 1200 Elo, rating-aware leeway allows up to ~0.046 EP loss -> Brilliant!
    const resLowerRating = classifyMove({
      fenBefore,
      fenAfter,
      playedUci: 'b3b8',
      moverColor: 'w',
      legalMoveCountBefore: 35,
      evalBefore: { cp: 150, mate: null },
      evalAfter: { cp: 120, mate: null },
      bestMoveUci: 'b3b8',
      playerElo: 1200,
      depth: 14,
    });
    expect(resLowerRating.classification).toBe('brilliant');

    // Does NOT award Brilliant when player is already completely winning (+8.0 -> epBefore > 0.94)
    const resAlreadyCrushing = classifyMove({
      fenBefore,
      fenAfter,
      playedUci: 'b3b8',
      moverColor: 'w',
      legalMoveCountBefore: 35,
      evalBefore: { cp: 800, mate: null },
      evalAfter: { cp: 790, mate: null },
      bestMoveUci: 'b3b8',
      playerElo: 1800,
      depth: 14,
    });
    expect(resAlreadyCrushing.classification).not.toBe('brilliant');
  });

  it('classifies Great Move (!) when finding the only good move in a sharp position', () => {
    const res = classifyMove({
      fenBefore: START_FEN,
      fenAfter: START_FEN,
      playedUci: 'e2e4',
      moverColor: 'w',
      legalMoveCountBefore: 20,
      evalBefore: { cp: 150, mate: null },
      evalAfter: { cp: 150, mate: null },
      bestMoveUci: 'e2e4',
      secondBestEval: { cp: -120, mate: null }, // huge gap to 2nd best
      depth: 16,
    });
    expect(res.classification).toBe('great');
  });

  it('classifies Best, Excellent, Good, Inaccuracy, Mistake, Miss, and Blunder accurately', () => {
    const base = {
      fenBefore: START_FEN,
      fenAfter: START_FEN,
      moverColor: 'w' as const,
      legalMoveCountBefore: 20,
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      depth: 14,
    };

    expect(
      classifyMove({
        ...base,
        playedUci: 'e2e4',
        evalBefore: { cp: 30, mate: null },
        evalAfter: { cp: 30, mate: null },
      }).classification
    ).toBe('best');

    expect(
      classifyMove({
        ...base,
        playedUci: 'd2d4',
        evalBefore: { cp: 30, mate: null },
        evalAfter: { cp: 18, mate: null },
      }).classification
    ).toBe('excellent');

    expect(
      classifyMove({
        ...base,
        playedUci: 'c2c4',
        evalBefore: { cp: 30, mate: null },
        evalAfter: { cp: -10, mate: null },
      }).classification
    ).toBe('good');

    expect(
      classifyMove({
        ...base,
        playedUci: 'a2a3',
        evalBefore: { cp: 30, mate: null },
        evalAfter: { cp: -55, mate: null },
      }).classification
    ).toBe('inaccuracy');

    expect(
      classifyMove({
        ...base,
        playedUci: 'f2f3',
        evalBefore: { cp: 30, mate: null },
        evalAfter: { cp: -140, mate: null },
      }).classification
    ).toBe('mistake');

    // Miss: opponent just blundered (prevOpponentEpLoss = 0.25), giving White +3.5 (ep ~0.78),
    // and White failed to punish, returning to equal (+0.3, ep ~0.53)
    expect(
      classifyMove({
        ...base,
        playedUci: 'h2h3',
        evalBefore: { cp: 350, mate: null },
        evalAfter: { cp: 30, mate: null },
        prevOpponentEpLoss: 0.25,
      }).classification
    ).toBe('miss');

    // Blunder: drops from equal (+0.2) to losing (-3.5)
    expect(
      classifyMove({
        ...base,
        playedUci: 'g2g4',
        evalBefore: { cp: 20, mate: null },
        evalAfter: { cp: -350, mate: null },
      }).classification
    ).toBe('blunder');
  });

  it('computes reasonable expected points and CAPS accuracy', () => {
    expect(evalToExpectedPoints({ cp: 0, mate: null }, 'w')).toBeCloseTo(0.5, 4);
    expect(evalToExpectedPoints({ cp: 10000, mate: 2 }, 'w')).toBe(1);
    expect(evalToExpectedPoints({ cp: 10000, mate: 2 }, 'b')).toBe(0);

    expect(computeAccuracyPercentage([0, 0, 0])).toBe(100);
    expect(computeAccuracyPercentage([0.25, 0.30])).toBeLessThan(40);
  });

  it('marks 100% of moves in runFullGameReview (including opening book, sacrifices, and checkmate)', async () => {
    const imported = parsePgnInput(SAMPLE_OPERA_GAME_PGN);
    const mockEngine: IChessEngineAdapter = {
      id: 'shinsou-wasm',
      displayName: 'Mock Engine',
      init: async () => {},
      analyze: async (req) => ({
        fen: req.fen,
        depth: 6,
        bestMoveUci: 'e2e4',
        lines: [
          {
            multipv: 1,
            depth: 6,
            score: { cp: 40, mate: null },
            pvUci: ['e2e4'],
            pvSan: ['e4'],
          },
        ],
        done: true,
      }),
      stop: () => {},
      dispose: () => {},
    };

    const reviewed = await runFullGameReview({
      engine: mockEngine,
      startFen: imported.startFen,
      moves: imported.moves,
      depth: 6,
      allowOpeningApi: false,
      onProgress: () => {},
    });

    expect(reviewed).toHaveLength(imported.moves.length);
    for (const move of reviewed) {
      expect(move.analysis).toBeDefined();
      expect(move.analysis?.classification).toBeTruthy();
    }
    // Early standard moves should be marked as Book via bundled ECO fallback
    expect(reviewed[0]?.analysis?.classification).toBe('book');
    // Final move Rd8# is also classified
    expect(reviewed[reviewed.length - 1]?.analysis?.classification).toBeTruthy();
  });

  it('caps Book move classification at MAX_BOOK_PLIES (4 full moves / 8 plies)', async () => {
    expect(MAX_BOOK_PLIES).toBe(8);
    const eightPlies = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6'];
    const ninePlies = [...eightPlies, 'd3'];

    expect(lookupLocalOpeningBook(eightPlies).inBook).toBe(true);
    expect(lookupLocalOpeningBook(ninePlies).inBook).toBe(false);

    const theoryAtNine = await lookupOpeningTheory(START_FEN, ninePlies, {
      allowNetwork: false,
    });
    expect(theoryAtNine.inBook).toBe(false);
  });

  it('progressively refines opening names into sub-variations without ECO prefixes', () => {
    expect(formatOpeningName("D06 Queen's Gambit")).toBe("Queen's Gambit");
    expect(detectOpeningNameFromHistory(['d4', 'd5', 'c4'])?.name).toBe("Queen's Gambit");
    expect(detectOpeningNameFromHistory(['d4', 'd5', 'c4', 'dxc4'])?.name).toBe(
      "Queen's Gambit Accepted"
    );
    expect(detectOpeningNameFromHistory(['d4', 'd5', 'c4', 'e6'])?.name).toBe(
      "Queen's Gambit Declined"
    );
    expect(detectOpeningNameFromHistory(['d4', 'd5', 'c4', 'c6'])?.name).toBe('Slav Defense');
    expect(
      detectOpeningNameFromHistory(['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Nf3', 'c6'])?.name
    ).toBe('Semi-Slav Defense');
  });
});
