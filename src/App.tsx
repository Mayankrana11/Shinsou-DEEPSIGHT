import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  FlipVertical2,
  Palette,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type {
  BoardArrow,
  Color,
  EngineLine,
  EvalScore,
  GameMetadata,
  GameReviewSummary,
  MoveNode,
} from '@/types/chess';
import type {
  EngineBackendId,
  EngineConfig,
  EngineStatus,
  IChessEngineAdapter,
} from '@/types/engine';
import {
  BOARD_THEMES,
  PIECE_SETS,
  VISUAL_ASSETS,
  type BoardThemeId,
  type PieceSetId,
} from '@/theme/assets';
import { createEngineAdapter, DEFAULT_ENGINE_CONFIG } from '@/engines/engineManager';
import { uciListToSan } from '@/engines/uciParser';
import { classifyMove } from '@/analysis/classifier';
import { computeMaterialStatus } from '@/analysis/materialCounter';
import { lookupLocalOpeningBook, lookupOpeningTheory, MAX_BOOK_PLIES } from '@/analysis/openingBook';
import { runFullGameReview, summarizeGameReview } from '@/analysis/gameReviewer';
import { STANDARD_START_FEN, type ImportedGame } from '@/importers/gameImporters';
import {
  applyBoardMove,
  attachAnalysisToTimeline,
  createImportedTimeline,
  createInitialTimeline,
  getActiveMoves,
  getCurrentFen,
  getCurrentMove,
  navigateToMainlinePly,
  navigateToPly,
  type GameTimelineState,
} from '@/state/gameTimeline';
import { EvalBar } from '@/components/EvalBar';
import { ChessBoard2D } from '@/components/ChessBoard2D';
import { CapturedPiecesBar } from '@/components/CapturedPiecesBar';
import { EnginePanel } from '@/components/EnginePanel';
import { MoveListPanel } from '@/components/MoveListPanel';
import { ImportModal } from '@/components/ImportModal';
import { LocalEngineModal } from '@/components/LocalEngineModal';
import { ThemeModal } from '@/components/ThemeModal';

const INITIAL_METADATA: GameMetadata = {
  white: 'White',
  black: 'Black',
  event: 'Analysis Board',
};

interface CachedPositionEval {
  score: EvalScore;
  bestMoveUci: string | null;
  secondBestEval: EvalScore | null;
  depth: number;
}

export const App: React.FC = () => {
  // Non-destructive Position, Mainline & Temporary Exploration Branch State
  const [timeline, setTimeline] = useState<GameTimelineState>(() =>
    createInitialTimeline(STANDARD_START_FEN)
  );
  const [metadata, setMetadata] = useState<GameMetadata>(INITIAL_METADATA);
  const [orientation, setOrientation] = useState<Color>('w');

  // Theme & Visual State
  const [boardThemeId, setBoardThemeId] = useState<BoardThemeId>('sakura-lacquer');
  const [pieceSetId, setPieceSetId] = useState<PieceSetId>('sakura-vector');
  const [showArrows, setShowArrows] = useState<boolean>(true);
  const [copiedFen, setCopiedFen] = useState<boolean>(false);

  // Modals
  const [importOpen, setImportOpen] = useState(false);
  const [localEngineOpen, setLocalEngineOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);

  // Engine State
  const [engineConfig, setEngineConfig] = useState<EngineConfig>(DEFAULT_ENGINE_CONFIG);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('loading');
  const [engineLabel, setEngineLabel] = useState<string>('Stockfish 19 Full (Browser WASM)');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [liveEnabled, setLiveEnabled] = useState<boolean>(true);
  const [liveDepth, setLiveDepth] = useState<number>(0);
  const [liveNodes, setLiveNodes] = useState<number | undefined>(undefined);
  const [liveNps, setLiveNps] = useState<number | undefined>(undefined);
  const [liveLines, setLiveLines] = useState<EngineLine[]>([]);
  const [liveScore, setLiveScore] = useState<EvalScore>({ cp: 15, mate: null });

  // Full-Game Review State (tracks mainline accuracy & classification counts)
  const [isReviewing, setIsReviewing] = useState<boolean>(false);
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(null);
  const [playerEloCalibration, setPlayerEloCalibration] = useState<number>(1500);
  const [autoReviewNonce, setAutoReviewNonce] = useState<number>(0);

  const adapterRef = useRef<IChessEngineAdapter | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const reviewAbortRef = useRef<AbortController | null>(null);
  const evalCacheRef = useRef<Map<string, CachedPositionEval>>(new Map());
  const timelineRef = useRef<GameTimelineState>(timeline);
  timelineRef.current = timeline;

  const autoReviewPendingRef = useRef<boolean>(false);

  // Derived active sequence, FEN & displayed move
  const activeMoves = useMemo(() => getActiveMoves(timeline), [timeline]);
  const currentMove = useMemo(() => getCurrentMove(timeline), [timeline]);
  const currentFen = useMemo(() => getCurrentFen(timeline), [timeline]);
  const currentPly = timeline.currentPly;

  // Stable string key so attaching `.analysis` to moves never re-triggers live analysis
  const currentMovesUciKey = useMemo(
    () => activeMoves.slice(0, currentPly).map((m) => m.uci).join(' '),
    [activeMoves, currentPly]
  );

  // Displayed Eval Bar score: prefer live engine score, else precomputed move analysis
  const displayedEval: EvalScore = useMemo(() => {
    if (liveLines.length > 0 && liveLines[0]) {
      return liveLines[0].score;
    }
    if (currentMove?.analysis) {
      return currentMove.analysis.evalAfter;
    }
    return liveScore;
  }, [liveLines, currentMove, liveScore]);

  // Build engine evaluation arrows (top MultiPV recommendations)
  const engineArrows = useMemo<BoardArrow[]>(() => {
    const arrows: BoardArrow[] = [];
    const palette = ['#f497b6', '#7dd3fc', '#c4b5fd'];
    const linesToDraw = liveLines.slice(0, 2);

    for (let i = 0; i < linesToDraw.length; i++) {
      const topMove = linesToDraw[i]?.pvUci[0];
      if (!topMove || topMove.length < 4) continue;
      arrows.push({
        from: topMove.slice(0, 2),
        to: topMove.slice(2, 4),
        color: palette[i] ?? '#f497b6',
        opacity: i === 0 ? 0.86 : 0.45,
        kind: 'engine',
      });
    }
    return arrows;
  }, [liveLines]);

  // Attach an analysis object onto a specific ply in either the exploration branch or mainline
  const attachMoveAnalysis = useCallback(
    (
      ply: number,
      expectedUci: string,
      beforeSnap: CachedPositionEval,
      afterScore: EvalScore,
      depth: number,
      bookInfo: { inBook: boolean; eco?: string; name?: string }
    ) => {
      setTimeline((prev) => {
        const active = getActiveMoves(prev);
        const target = active[ply - 1];
        if (!target || target.uci !== expectedUci) return prev;

        const prevMove = ply >= 2 ? active[ply - 2] : undefined;
        const prevOpponentEpLoss = prevMove?.analysis?.epLoss ?? 0;
        const bestSan = beforeSnap.bestMoveUci
          ? (uciListToSan(target.fenBefore, [beforeSnap.bestMoveUci])[0] ?? null)
          : null;
        const elo =
          target.color === 'w'
            ? (metadata.whiteElo ?? playerEloCalibration)
            : (metadata.blackElo ?? playerEloCalibration);

        const analysis = classifyMove({
          fenBefore: target.fenBefore,
          fenAfter: target.fenAfter,
          playedUci: target.uci,
          moverColor: target.color,
          legalMoveCountBefore: target.legalMoveCountBefore,
          evalBefore: beforeSnap.score,
          evalAfter: afterScore,
          bestMoveUci: beforeSnap.bestMoveUci,
          bestMoveSan: bestSan,
          secondBestEval: beforeSnap.secondBestEval,
          isBook: bookInfo.inBook,
          openingName: bookInfo.name,
          openingEco: bookInfo.eco,
          prevOpponentEpLoss,
          playerElo: elo,
          depth,
        });

        const next = attachAnalysisToTimeline(prev, ply, expectedUci, analysis);
        if (next.mainMoves !== prev.mainMoves) {
          setReviewSummary(summarizeGameReview(next.mainMoves));
        }
        return next;
      });
    },
    [metadata.whiteElo, metadata.blackElo, playerEloCalibration]
  );

  // Initialize / switch engine adapter whenever backend or bridge settings change
  useEffect(() => {
    let cancelled = false;

    const setup = async () => {
      reviewAbortRef.current?.abort();
      liveAbortRef.current?.abort();
      setIsReviewing(false);
      evalCacheRef.current.clear();

      if (adapterRef.current) {
        adapterRef.current.dispose();
        adapterRef.current = null;
      }

      setEngineStatus('loading');
      setEngineError(null);
      setLiveLines([]);
      setLiveDepth(0);
      setLiveNodes(undefined);
      setLiveNps(undefined);

      const adapter = createEngineAdapter(engineConfig.backend);
      setEngineLabel(adapter.displayName);

      try {
        await adapter.init(engineConfig);
        if (cancelled) {
          adapter.dispose();
          return;
        }
        adapterRef.current = adapter;
        setEngineLabel(adapter.displayName);
        setEngineStatus('ready');
      } catch (err) {
        if (cancelled) return;
        adapter.dispose();
        setEngineStatus('error');
        setEngineError(err instanceof Error ? err.message : 'Engine initialization failed.');
      }
    };

    void setup();

    return () => {
      cancelled = true;
    };
  }, [
    engineConfig.backend,
    engineConfig.localBridgeUrl,
    engineConfig.localEngineId,
    engineConfig.localCustomPath,
    engineConfig.threads,
    engineConfig.hashMb,
    engineConfig.shinsouTimeMs,
  ]);

  // Dispose worker cleanly on unmount
  useEffect(() => {
    return () => {
      reviewAbortRef.current?.abort();
      liveAbortRef.current?.abort();
      adapterRef.current?.dispose();
    };
  }, []);

  const engineIsAvailable = engineStatus === 'ready' || engineStatus === 'analyzing';

  // Trigger live position evaluation & AUTOMATIC real-time move classification on every ply
  useEffect(() => {
    if (!liveEnabled || isReviewing || autoReviewPendingRef.current) return;
    if (!engineIsAvailable) return;
    const adapter = adapterRef.current;
    if (!adapter) return;

    liveAbortRef.current?.abort();
    const controller = new AbortController();
    liveAbortRef.current = controller;

    const uciList = currentMovesUciKey ? currentMovesUciKey.split(' ') : [];
    const activePly = currentPly;
    const currentTimeline = timelineRef.current;
    const activeListSnapshot = getActiveMoves(currentTimeline);
    const activeMoveSnapshot = activePly > 0 ? (activeListSnapshot[activePly - 1] ?? null) : null;
    const startFenSnapshot = currentTimeline.startFen;

    const runLive = async () => {
      // Determine opening book eligibility for the current played move
      let bookInfo: { inBook: boolean; eco?: string; name?: string } = { inBook: false };
      if (activeMoveSnapshot && activePly <= MAX_BOOK_PLIES) {
        const prevMove = activePly >= 2 ? activeListSnapshot[activePly - 2] : undefined;
        const prevWasBookOrStart =
          activePly === 1 ||
          !prevMove?.analysis ||
          prevMove.analysis.classification === 'book';
        if (prevWasBookOrStart) {
          const sanHistory = activeListSnapshot.slice(0, activePly).map((m) => m.san);
          const hit = await lookupOpeningTheory(activeMoveSnapshot.fenAfter, sanHistory, {
            allowNetwork: true,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          bookInfo = { inBook: hit.inBook, eco: hit.eco, name: hit.name };
        }
      }

      // Ensure we have evalBefore cached for the move just played (covers rapid play / jumping)
      let beforeSnap: CachedPositionEval | undefined = activeMoveSnapshot
        ? evalCacheRef.current.get(activeMoveSnapshot.fenBefore)
        : undefined;

      if (activeMoveSnapshot && !beforeSnap && !activeMoveSnapshot.analysis) {
        const prevMoveEval =
          activePly >= 2 ? activeListSnapshot[activePly - 2]?.analysis?.evalAfter : undefined;
        if (activePly === 1 && startFenSnapshot === STANDARD_START_FEN) {
          beforeSnap = {
            score: { cp: 20, mate: null },
            bestMoveUci: null,
            secondBestEval: null,
            depth: 1,
          };
        } else if (prevMoveEval) {
          beforeSnap = {
            score: prevMoveEval,
            bestMoveUci: null,
            secondBestEval: null,
            depth: 1,
          };
        }

        try {
          setEngineStatus('analyzing');
          const probeBefore = await adapter.analyze(
            {
              fen: activeMoveSnapshot.fenBefore,
              startFen: startFenSnapshot,
              movesUci: uciList.slice(0, -1),
              depth: Math.max(12, Math.min(engineConfig.depth, 15)),
              multiPv: Math.max(2, engineConfig.multiPv),
              timeMs: engineConfig.backend === 'shinsou-wasm' ? 900 : 1200,
            },
            () => {},
            controller.signal
          );
          if (controller.signal.aborted) return;
          if (probeBefore.lines.length > 0) {
            beforeSnap = {
              score: probeBefore.lines[0]!.score,
              bestMoveUci: probeBefore.bestMoveUci,
              secondBestEval: probeBefore.lines[1]?.score ?? null,
              depth: probeBefore.depth,
            };
            evalCacheRef.current.set(activeMoveSnapshot.fenBefore, beforeSnap);
          }
        } catch {
          if (controller.signal.aborted) return;
        }
      }

      // Check for terminal positions (checkmate / draw) — still classify the move!
      const probe = new Chess();
      try {
        probe.load(currentFen);
        if (probe.isCheckmate()) {
          const winnerIsWhite = probe.turn() === 'b';
          const mateScore: EvalScore = {
            cp: winnerIsWhite ? 10000 : -10000,
            mate: winnerIsWhite ? 1 : -1,
          };
          setLiveScore(mateScore);
          setLiveLines([]);
          setLiveDepth(0);
          setEngineStatus('ready');
          if (activeMoveSnapshot && beforeSnap) {
            attachMoveAnalysis(
              activePly,
              activeMoveSnapshot.uci,
              beforeSnap,
              mateScore,
              beforeSnap.depth || engineConfig.depth,
              bookInfo
            );
          }
          return;
        }
        if (probe.isDraw()) {
          const drawScore: EvalScore = { cp: 0, mate: null };
          setLiveScore(drawScore);
          setLiveLines([]);
          setLiveDepth(0);
          setEngineStatus('ready');
          if (activeMoveSnapshot && beforeSnap) {
            attachMoveAnalysis(
              activePly,
              activeMoveSnapshot.uci,
              beforeSnap,
              drawScore,
              beforeSnap.depth || engineConfig.depth,
              bookInfo
            );
          }
          return;
        }
      } catch {
        return;
      }

      setEngineStatus('analyzing');
      setEngineError(null);

      try {
        await adapter.analyze(
          {
            fen: currentFen,
            startFen: startFenSnapshot,
            movesUci: uciList,
            depth: engineConfig.depth,
            multiPv: Math.max(2, engineConfig.multiPv),
            timeMs: engineConfig.backend === 'shinsou-wasm' ? engineConfig.shinsouTimeMs : undefined,
          },
          (update) => {
            if (controller.signal.aborted) return;
            setLiveDepth(update.depth);
            setLiveNodes(update.nodes);
            setLiveNps(update.nps);
            setLiveLines(update.lines.slice(0, engineConfig.multiPv));

            const topScore = update.lines[0]?.score;
            if (topScore) {
              setLiveScore(topScore);
              evalCacheRef.current.set(currentFen, {
                score: topScore,
                bestMoveUci: update.bestMoveUci,
                secondBestEval: update.lines[1]?.score ?? null,
                depth: update.depth,
              });

              const minClassifyDepth = engineConfig.backend === 'shinsou-wasm' ? 7 : 12;
              const needsClassification =
                activeMoveSnapshot &&
                (!activeMoveSnapshot.analysis || activeMoveSnapshot.analysis.depth < minClassifyDepth);
              if (
                needsClassification &&
                beforeSnap &&
                (update.done || update.depth >= minClassifyDepth)
              ) {
                attachMoveAnalysis(
                  activePly,
                  activeMoveSnapshot.uci,
                  beforeSnap,
                  topScore,
                  update.depth,
                  bookInfo
                );
              }
            }

            if (update.done) {
              setEngineStatus('ready');
            }
          },
          controller.signal
        );

        // Backfill any earlier moves in the active line played rapidly before the engine finished them
        const activeNow = getActiveMoves(timelineRef.current);
        const missingMoves = activeNow.filter((m) => !m.analysis);
        for (const missing of missingMoves) {
          if (controller.signal.aborted) return;

          let mBefore = evalCacheRef.current.get(missing.fenBefore);
          if (!mBefore) {
            const mBeforeRes = await adapter.analyze(
              {
                fen: missing.fenBefore,
                depth: 14,
                multiPv: 2,
                timeMs: engineConfig.backend === 'shinsou-wasm' ? 900 : 1200,
              },
              () => {},
              controller.signal
            );
            if (controller.signal.aborted) return;
            mBefore = {
              score: mBeforeRes.lines[0]?.score ?? { cp: 0, mate: null },
              bestMoveUci: mBeforeRes.bestMoveUci,
              secondBestEval: mBeforeRes.lines[1]?.score ?? null,
              depth: mBeforeRes.depth,
            };
            evalCacheRef.current.set(missing.fenBefore, mBefore);
          }

          let mAfter = evalCacheRef.current.get(missing.fenAfter);
          if (!mAfter) {
            if (missing.isCheckmate) {
              mAfter = {
                score: {
                  cp: missing.color === 'w' ? 10000 : -10000,
                  mate: missing.color === 'w' ? 1 : -1,
                },
                bestMoveUci: null,
                secondBestEval: null,
                depth: mBefore.depth,
              };
            } else {
              const mAfterRes = await adapter.analyze(
                {
                  fen: missing.fenAfter,
                  depth: 14,
                  multiPv: 2,
                  timeMs: engineConfig.backend === 'shinsou-wasm' ? 900 : 1200,
                },
                () => {},
                controller.signal
              );
              if (controller.signal.aborted) return;
              mAfter = {
                score: mAfterRes.lines[0]?.score ?? { cp: 0, mate: null },
                bestMoveUci: mAfterRes.bestMoveUci,
                secondBestEval: mAfterRes.lines[1]?.score ?? null,
                depth: mAfterRes.depth,
              };
            }
            evalCacheRef.current.set(missing.fenAfter, mAfter);
          }

          let mBook: { inBook: boolean; eco?: string; name?: string } = { inBook: false };
          if (missing.ply <= MAX_BOOK_PLIES) {
            const sanHist = getActiveMoves(timelineRef.current)
              .slice(0, missing.ply)
              .map((x) => x.san);
            const hit = await lookupOpeningTheory(missing.fenAfter, sanHist, {
              allowNetwork: true,
              signal: controller.signal,
            });
            if (controller.signal.aborted) return;
            mBook = { inBook: hit.inBook, eco: hit.eco, name: hit.name };
          }

          attachMoveAnalysis(
            missing.ply,
            missing.uci,
            mBefore,
            mAfter.score,
            Math.max(mBefore.depth, mAfter.depth),
            mBook
          );
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setEngineStatus('error');
        setEngineError(err instanceof Error ? err.message : 'Analysis error');
      }
    };

    void runLive();

    return () => {
      controller.abort();
    };
  }, [
    currentFen,
    timeline.startFen,
    currentPly,
    currentMovesUciKey,
    liveEnabled,
    isReviewing,
    engineConfig.backend,
    engineConfig.depth,
    engineConfig.multiPv,
    engineConfig.shinsouTimeMs,
    engineIsAvailable,
    attachMoveAnalysis,
  ]);

  // Execute a user move on the 2D board non-destructively (opens temporary exploration branch
  // when diverging from mainline; stepping back to branchPly auto-resumes original game!)
  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      const chess = new Chess(currentFen);
      const legalCountBefore = chess.moves().length;
      const moveNumber = chess.moveNumber();

      let result;
      try {
        result = chess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!result) return false;

      const uci = `${result.from}${result.to}${result.promotion ?? ''}`;
      const newNode: MoveNode = {
        ply: currentPly + 1,
        moveNumber,
        color: result.color,
        san: result.san,
        uci,
        from: result.from,
        to: result.to,
        promotion: result.promotion,
        fenBefore: currentFen,
        fenAfter: chess.fen(),
        captured: result.captured,
        isCheck: chess.isCheck(),
        isCheckmate: chess.isCheckmate(),
        legalMoveCountBefore: legalCountBefore,
      };

      // Instant preliminary marker for Forced or local ECO Book moves (refined once engine returns)
      const prevSlice = activeMoves.slice(0, currentPly);
      const sanHistory = [...prevSlice.map((m) => m.san), newNode.san];
      const localBook = lookupLocalOpeningBook(sanHistory);
      const cachedBefore = evalCacheRef.current.get(currentFen);

      if (localBook.inBook || legalCountBefore === 1) {
        newNode.analysis = classifyMove({
          fenBefore: newNode.fenBefore,
          fenAfter: newNode.fenAfter,
          playedUci: newNode.uci,
          moverColor: newNode.color,
          legalMoveCountBefore: legalCountBefore,
          evalBefore: cachedBefore?.score ?? { cp: 15, mate: null },
          evalAfter: cachedBefore?.score ?? { cp: 15, mate: null },
          bestMoveUci: cachedBefore?.bestMoveUci ?? newNode.uci,
          isBook: localBook.inBook,
          openingEco: localBook.eco,
          openingName: localBook.name,
          depth: cachedBefore?.depth ?? 0,
        });
      }

      setTimeline((prev) => {
        const next = applyBoardMove(prev, newNode);
        if (next.mainMoves !== prev.mainMoves) {
          setReviewSummary(summarizeGameReview(next.mainMoves));
        }
        return next;
      });

      return true;
    },
    [currentFen, currentPly, activeMoves]
  );

  const handlePlayPvMove = useCallback(
    (uci: string) => {
      if (uci.length < 4) return;
      handleUserMove(uci.slice(0, 2), uci.slice(2, 4), uci.length >= 5 ? uci[4] : undefined);
    },
    [handleUserMove]
  );

  const handleStartReview = useCallback(async () => {
    const adapter = adapterRef.current;
    const currentState = timelineRef.current;
    const movesToReview = currentState.mainMoves;
    if (!adapter || movesToReview.length === 0) return;

    liveAbortRef.current?.abort();
    reviewAbortRef.current?.abort();

    // Exit any temporary exploration branch before reviewing the full mainline
    if (currentState.branch) {
      setTimeline((prev) => navigateToMainlinePly(prev, prev.branch?.branchPly ?? prev.currentPly));
    }

    const controller = new AbortController();
    reviewAbortRef.current = controller;
    setIsReviewing(true);
    setEngineStatus('analyzing');
    setEngineError(null);

    try {
      await runFullGameReview({
        engine: adapter,
        startFen: currentState.startFen,
        moves: movesToReview,
        depth: engineConfig.depth,
        whiteElo: metadata.whiteElo ?? playerEloCalibration,
        blackElo: metadata.blackElo ?? playerEloCalibration,
        allowOpeningApi: true,
        signal: controller.signal,
        onProgress: (updatedMoves, summary) => {
          setTimeline((prev) => ({
            ...prev,
            mainMoves: updatedMoves,
          }));
          setReviewSummary(summary);
          for (const m of updatedMoves) {
            if (m.analysis) {
              evalCacheRef.current.set(m.fenAfter, {
                score: m.analysis.evalAfter,
                bestMoveUci: null,
                secondBestEval: null,
                depth: m.analysis.depth,
              });
            }
          }
        },
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        setEngineError(err instanceof Error ? err.message : 'Game review failed.');
      }
    } finally {
      setIsReviewing(false);
      setEngineStatus('ready');
    }
  }, [engineConfig.depth, metadata.whiteElo, metadata.blackElo, playerEloCalibration]);

  // Automatically classify every move when a multi-move PGN / Online Game is imported
  useEffect(() => {
    if (!autoReviewPendingRef.current) return;
    if (!engineIsAvailable || isReviewing) return;
    if (timelineRef.current.mainMoves.length === 0) {
      autoReviewPendingRef.current = false;
      return;
    }
    autoReviewPendingRef.current = false;
    void handleStartReview();
  }, [engineIsAvailable, isReviewing, autoReviewNonce, handleStartReview]);

  const handleImportGame = useCallback((imported: ImportedGame & { orientation?: Color }) => {
    reviewAbortRef.current?.abort();
    liveAbortRef.current?.abort();
    setIsReviewing(false);

    const nextTimeline = createImportedTimeline(
      imported.startFen,
      imported.moves,
      imported.moves.length > 0
    );
    setTimeline(nextTimeline);
    timelineRef.current = nextTimeline;
    setMetadata(imported.metadata);
    setReviewSummary(null);
    if (imported.orientation) {
      setOrientation(imported.orientation);
    }
    if (imported.moves.length > 0) {
      autoReviewPendingRef.current = true;
      setAutoReviewNonce((n) => n + 1);
    }
  }, []);

  const handleResetBoard = useCallback(() => {
    reviewAbortRef.current?.abort();
    autoReviewPendingRef.current = false;
    setIsReviewing(false);
    const fresh = createInitialTimeline(STANDARD_START_FEN);
    setTimeline(fresh);
    timelineRef.current = fresh;
    setMetadata(INITIAL_METADATA);
    setReviewSummary(null);
    setLiveLines([]);
    setLiveScore({ cp: 15, mate: null });
    setEngineConfig((prev) =>
      prev.backend === 'stockfish-19-wasm' ? prev : { ...prev, backend: 'stockfish-19-wasm' }
    );
  }, []);

  const handleSwitchBackend = useCallback((backend: EngineBackendId) => {
    setEngineConfig((prev) => ({
      ...prev,
      backend,
      depth: Math.max(prev.depth, 18),
    }));
    if (backend === 'local-uci') {
      setLocalEngineOpen(true);
    }
  }, []);

  const handleCancelReview = useCallback(() => {
    reviewAbortRef.current?.abort();
    adapterRef.current?.stop();
    setIsReviewing(false);
    setEngineStatus('ready');
  }, []);

  const handleCopyFen = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(currentFen);
      setCopiedFen(true);
      window.setTimeout(() => setCopiedFen(false), 1600);
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  }, [currentFen]);

  // Keyboard shortcuts for fast analysis navigation (auto-resumes mainline at branchPly!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (importOpen || localEngineOpen || themeOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setTimeline((prev) => navigateToPly(prev, prev.currentPly - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setTimeline((prev) => navigateToPly(prev, prev.currentPly + 1));
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault();
        setTimeline((prev) => navigateToPly(prev, 0));
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault();
        setTimeline((prev) => navigateToPly(prev, getActiveMoves(prev).length));
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [importOpen, localEngineOpen, themeOpen]);

  const activeBoardTheme = BOARD_THEMES[boardThemeId];
  const activePieceSet = PIECE_SETS[pieceSetId];

  const materialStatus = useMemo(
    () =>
      computeMaterialStatus(
        timeline.startFen,
        currentFen,
        activeMoves.slice(0, currentPly)
      ),
    [timeline.startFen, currentFen, activeMoves, currentPly]
  );

  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;

  const topPlayer =
    topColor === 'w'
      ? {
          name: metadata.white,
          elo: metadata.whiteElo,
          acc: reviewSummary?.whiteAccuracy,
          captured: materialStatus.capturedByWhite,
          advantage: materialStatus.whiteAdvantage,
        }
      : {
          name: metadata.black,
          elo: metadata.blackElo,
          acc: reviewSummary?.blackAccuracy,
          captured: materialStatus.capturedByBlack,
          advantage: materialStatus.blackAdvantage,
        };

  const bottomPlayer =
    bottomColor === 'w'
      ? {
          name: metadata.white,
          elo: metadata.whiteElo,
          acc: reviewSummary?.whiteAccuracy,
          captured: materialStatus.capturedByWhite,
          advantage: materialStatus.whiteAdvantage,
        }
      : {
          name: metadata.black,
          elo: metadata.blackElo,
          acc: reviewSummary?.blackAccuracy,
          captured: materialStatus.capturedByBlack,
          advantage: materialStatus.blackAdvantage,
        };

  const reviewProgress =
    reviewSummary && reviewSummary.totalPlies > 0
      ? reviewSummary.completedPlies / reviewSummary.totalPlies
      : 0;

  return (
    <div className="app-shell">
      {VISUAL_ASSETS.appBackdropUrl && (
        <div
          className="app-backdrop-image"
          style={{ backgroundImage: `url(${VISUAL_ASSETS.appBackdropUrl})` }}
        />
      )}

      {/* Top Sakura Header */}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-seal" aria-hidden="true">
            {VISUAL_ASSETS.brandLogoUrl ? (
              <img
                src={VISUAL_ASSETS.brandLogoUrl}
                alt=""
                style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
              />
            ) : (
              '深'
            )}
          </div>
          <div className="brand-title">
            <strong>Shinsou DeepSight</strong>
            <span>深層 • DEEPER-LAYER CHESS ANALYSIS</span>
          </div>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setImportOpen(true)}
          >
            <Upload size={14} />
            <span>Import FEN / PGN / Link</span>
          </button>

          <button type="button" className="btn" onClick={() => setThemeOpen(true)}>
            <Palette size={14} />
            <span>Sakura Theme</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={() => void handleCopyFen()}
            title="Copy current FEN to clipboard"
          >
            {copiedFen ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedFen ? 'Copied FEN' : 'Copy FEN'}</span>
          </button>

          <button
            type="button"
            className="btn"
            onClick={handleResetBoard}
            title="Reset to starting position"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="workspace-grid">
        {/* Left Stage: Player Bars, Eval Bar + 2D Board, Navigation */}
        <div className="board-stage">
          <div className="player-strip">
            <div className="player-strip-left">
              <div className="player-strip-name">
                <span className={`player-dot ${topColor === 'w' ? 'white' : 'black'}`} />
                <span>{topPlayer.name}</span>
                {topPlayer.elo && <span className="player-elo">({topPlayer.elo})</span>}
              </div>
              <CapturedPiecesBar
                captured={topPlayer.captured}
                advantage={topPlayer.advantage}
                pieceSet={activePieceSet}
              />
            </div>
            {reviewSummary && reviewSummary.completedPlies > 0 && topPlayer.acc !== undefined && (
              <span className="player-accuracy-pill">{topPlayer.acc.toFixed(1)}%</span>
            )}
          </div>

          <div className="board-and-eval">
            <EvalBar
              score={displayedEval}
              orientation={orientation}
              isAnalyzing={engineStatus === 'analyzing'}
            />

            <ChessBoard2D
              fen={currentFen}
              orientation={orientation}
              theme={activeBoardTheme}
              pieceSet={activePieceSet}
              lastMove={currentMove ? { from: currentMove.from, to: currentMove.to } : null}
              classificationBadge={
                currentMove?.analysis
                  ? {
                      square: currentMove.to,
                      type: currentMove.analysis.classification,
                    }
                  : null
              }
              engineArrows={engineArrows}
              showArrows={showArrows}
              onMove={handleUserMove}
            />
          </div>

          <div className="player-strip">
            <div className="player-strip-left">
              <div className="player-strip-name">
                <span className={`player-dot ${bottomColor === 'w' ? 'white' : 'black'}`} />
                <span>{bottomPlayer.name}</span>
                {bottomPlayer.elo && <span className="player-elo">({bottomPlayer.elo})</span>}
              </div>
              <CapturedPiecesBar
                captured={bottomPlayer.captured}
                advantage={bottomPlayer.advantage}
                pieceSet={activePieceSet}
              />
            </div>
            {reviewSummary &&
              reviewSummary.completedPlies > 0 &&
              bottomPlayer.acc !== undefined && (
                <span className="player-accuracy-pill">{bottomPlayer.acc.toFixed(1)}%</span>
              )}
          </div>

          {/* Navigation & Board Controls */}
          <div className="board-toolbar">
            <div className="nav-button-group">
              <button
                type="button"
                className="btn btn-icon"
                disabled={currentPly === 0}
                onClick={() => setTimeline((prev) => navigateToPly(prev, 0))}
                aria-label="Go to start position"
                title="First move (Home)"
              >
                <ChevronFirst size={16} />
              </button>
              <button
                type="button"
                className="btn btn-icon"
                disabled={currentPly === 0}
                onClick={() => setTimeline((prev) => navigateToPly(prev, prev.currentPly - 1))}
                aria-label="Previous move"
                title="Previous move (←)"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="btn btn-icon"
                disabled={currentPly >= activeMoves.length}
                onClick={() => setTimeline((prev) => navigateToPly(prev, prev.currentPly + 1))}
                aria-label="Next move"
                title="Next move (→)"
              >
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                className="btn btn-icon"
                disabled={currentPly >= activeMoves.length}
                onClick={() =>
                  setTimeline((prev) => navigateToPly(prev, getActiveMoves(prev).length))
                }
                aria-label="Go to last move"
                title="Last move (End)"
              >
                <ChevronLast size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {timeline.branch
                  ? `Exploring ply ${currentPly} (game: ${timeline.mainMoves.length})`
                  : `Ply ${currentPly}/${timeline.mainMoves.length}`}
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                title="Flip board (F)"
              >
                <FlipVertical2 size={14} />
                <span>Flip</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Engine Selector + PV Lines + Move List & Classification */}
        <aside className="analysis-sidebar">
          <EnginePanel
            config={engineConfig}
            status={engineStatus}
            engineLabel={engineLabel}
            errorMessage={engineError}
            liveEnabled={liveEnabled}
            depth={liveDepth}
            nodes={liveNodes}
            nps={liveNps}
            lines={liveLines}
            onSwitchBackend={handleSwitchBackend}
            onUpdateConfig={(patch) => setEngineConfig((prev) => ({ ...prev, ...patch }))}
            onToggleLive={() => setLiveEnabled((v) => !v)}
            onOpenLocalSettings={() => setLocalEngineOpen(true)}
            onPlayPvMove={handlePlayPvMove}
          />

          <MoveListPanel
            mainMoves={timeline.mainMoves}
            branch={timeline.branch}
            currentPly={currentPly}
            metadata={metadata}
            summary={reviewSummary}
            isReviewing={isReviewing}
            reviewProgress={reviewProgress}
            playerEloCalibration={playerEloCalibration}
            onChangeEloCalibration={setPlayerEloCalibration}
            onSelectMainlinePly={(ply) =>
              setTimeline((prev) => navigateToMainlinePly(prev, ply))
            }
            onSelectBranchPly={(ply) =>
              setTimeline((prev) => navigateToPly(prev, ply))
            }
            onExitBranch={() =>
              setTimeline((prev) =>
                navigateToMainlinePly(prev, prev.branch?.branchPly ?? prev.currentPly)
              )
            }
            onStartReview={() => void handleStartReview()}
            onCancelReview={handleCancelReview}
          />
        </aside>
      </main>

      {/* Modals */}
      <ImportModal
        isOpen={importOpen}
        localBridgeUrl={engineConfig.localBridgeUrl}
        onClose={() => setImportOpen(false)}
        onImport={handleImportGame}
      />

      <LocalEngineModal
        isOpen={localEngineOpen}
        config={engineConfig}
        onClose={() => setLocalEngineOpen(false)}
        onSaveAndConnect={(patch) => setEngineConfig((prev) => ({ ...prev, ...patch }))}
      />

      <ThemeModal
        isOpen={themeOpen}
        boardThemeId={boardThemeId}
        pieceSetId={pieceSetId}
        showArrows={showArrows}
        onChangeBoardTheme={setBoardThemeId}
        onChangePieceSet={setPieceSetId}
        onToggleShowArrows={() => setShowArrows((v) => !v)}
        onClose={() => setThemeOpen(false)}
      />
    </div>
  );
};
