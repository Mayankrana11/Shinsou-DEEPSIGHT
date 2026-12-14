import type { AnalysisRequest, AnalysisUpdate, EngineConfig, IChessEngineAdapter } from '@/types/engine';
import type { EngineLine } from '@/types/chess';
import { getTurnFromFen, parseShinsouOutput, uciListToSan } from './uciParser';

interface ShinsouWorkerReply {
  id: number;
  ok: boolean;
  out?: string;
  error?: string;
}

/**
 * Adapter for the user's custom Shinsou WASM chess engine located in `shinsou/`.
 * Runs in an isolated Web Worker (`/shinsou/deepsight-worker.js`) so search never
 * blocks the React main thread. Uses progressive depth steps for live feedback
 * and clean cancellation between steps.
 */
export class ShinsouWasmAdapter implements IChessEngineAdapter {
  readonly id = 'shinsou-wasm' as const;
  readonly displayName = 'Shinsou Engine (WASM)';

  private worker: Worker | null = null;
  private reqCounter = 0;
  private activeRequestId = 0;
  private timeBudgetMs = 3000;
  private pending = new Map<
    number,
    { resolve: (out: string) => void; reject: (err: Error) => void }
  >();

  async init(config: EngineConfig): Promise<void> {
    this.timeBudgetMs = Math.max(250, config.shinsouTimeMs || 3000);
    if (this.worker) return;

    this.worker = new Worker('/shinsou/deepsight-worker.js');
    this.worker.onmessage = (event: MessageEvent<ShinsouWorkerReply>) => {
      const { id, ok, out, error } = event.data;
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      if (ok && typeof out === 'string') {
        entry.resolve(out);
      } else {
        entry.reject(new Error(error || 'Shinsou WASM search failed'));
      }
    };
    this.worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Shinsou WASM worker failed to load');
      for (const entry of this.pending.values()) {
        entry.reject(err);
      }
      this.pending.clear();
    };

    // Warm-up probe to ensure WASM instantiates immediately and validates ready state.
    await this.callWorker(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      '',
      60,
      1
    );
  }

  private callWorker(
    startFen: string,
    moves: string,
    timeMs: number,
    maxDepth: number
  ): Promise<string> {
    if (!this.worker) {
      return Promise.reject(new Error('Shinsou WASM worker is not initialized'));
    }
    const id = ++this.reqCounter;
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ id, startFen, moves, timeMs, maxDepth });
    });
  }

  async analyze(
    request: AnalysisRequest,
    onUpdate: (update: AnalysisUpdate) => void,
    signal?: AbortSignal
  ): Promise<AnalysisUpdate> {
    if (!this.worker) {
      throw new Error('Shinsou WASM engine not initialized');
    }

    const searchToken = ++this.activeRequestId;
    const targetDepth = Math.max(1, Math.min(request.depth, 32));
    const maxTimeMs = request.timeMs ?? this.timeBudgetMs;
    const sideToMove = getTurnFromFen(request.fen);

    // Progressive deepening preview steps so the eval bar & arrow appear immediately,
    // followed by an open full-budget search up to targetDepth / maxTimeMs.
    const steps: Array<{ depth: number; timeMs: number }> = [];
    if (targetDepth > 7 && maxTimeMs >= 400) {
      steps.push({ depth: 7, timeMs: Math.min(120, Math.round(maxTimeMs * 0.15)) });
    }
    if (targetDepth > 12 && maxTimeMs >= 1000) {
      steps.push({ depth: 12, timeMs: Math.min(450, Math.round(maxTimeMs * 0.25)) });
    }
    steps.push({ depth: targetDepth, timeMs: maxTimeMs });

    const startFen = request.startFen ?? request.fen;
    const movesStr = request.startFen && request.movesUci ? request.movesUci.join(' ') : '';

    let latestUpdate: AnalysisUpdate = {
      fen: request.fen,
      depth: 0,
      lines: [],
      bestMoveUci: null,
      done: false,
    };

    for (let i = 0; i < steps.length; i++) {
      if (signal?.aborted || searchToken !== this.activeRequestId) {
        return { ...latestUpdate, done: true };
      }

      const step = steps[i]!;
      const isFinalStep = i === steps.length - 1;

      const t0 = performance.now();
      const raw = await this.callWorker(startFen, movesStr, step.timeMs, step.depth);
      const elapsedSec = Math.max(0.001, (performance.now() - t0) / 1000);

      if (signal?.aborted || searchToken !== this.activeRequestId) {
        return { ...latestUpdate, done: true };
      }

      const parsed = parseShinsouOutput(raw, sideToMove);
      const pvUci = parsed.bestMoveUci ? [parsed.bestMoveUci] : [];
      const line: EngineLine = {
        multipv: 1,
        depth: parsed.depth,
        score: parsed.score,
        nodes: parsed.nodes,
        nps: Math.round(parsed.nodes / elapsedSec),
        pvUci,
        pvSan: uciListToSan(request.fen, pvUci),
      };

      const foundForcedMate = parsed.score.mate !== null && Math.abs(parsed.score.mate) <= 4;
      const doneNow = isFinalStep || foundForcedMate;

      latestUpdate = {
        fen: request.fen,
        depth: parsed.depth,
        lines: parsed.bestMoveUci ? [line] : [],
        bestMoveUci: parsed.bestMoveUci,
        nodes: parsed.nodes,
        nps: line.nps,
        done: doneNow,
      };
      onUpdate(latestUpdate);

      if (doneNow) break;
    }

    return latestUpdate;
  }

  stop(): void {
    this.activeRequestId++;
  }

  dispose(): void {
    this.stop();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}
