import type { AnalysisRequest, AnalysisUpdate, EngineConfig, IChessEngineAdapter } from '@/types/engine';
import type { EngineLine } from '@/types/chess';
import { parseUciBestMove, parseUciInfoLine } from './uciParser';

/**
 * Client-side Full Stockfish 19.0.2 (stockfish-19-single.js + 99 MB full NNUE .wasm)
 * running in a Web Worker.
 *
 * Strictly serializes UCI searches: if a search is aborted, the next `analyze()` waits until
 * the Stockfish worker actually emits the `bestmove` terminator of the stopped search before
 * sending the next `position` / `go` command. This eliminates stale `bestmove` leaks and
 * White/Black POV sign-flip contamination between consecutive moves.
 */
export class StockfishWasmAdapter implements IChessEngineAdapter {
  readonly id = 'stockfish-19-wasm' as const;
  readonly displayName = 'Stockfish 19 Full (Browser WASM)';

  private worker: Worker | null = null;
  private listeners = new Set<(line: string) => void>();
  private currentMultiPv = 2;

  /** Tracks whether the engine currently has an in-flight `go` command in the worker. */
  private engineBusy = false;
  /** Resolves only when the worker emits `bestmove` for the current in-flight search. */
  private currentSearchDrained: Promise<void> = Promise.resolve();
  private abortCurrentCaller: (() => void) | null = null;
  /** Monotonic token to prevent queued callers from starting after a newer caller arrived. */
  private requestSeq = 0;

  async init(config: EngineConfig): Promise<void> {
    if (!this.worker) {
      this.worker = new Worker('/stockfish/stockfish-19-single.js');
      this.worker.onmessage = (event: MessageEvent<string>) => {
        const line = typeof event.data === 'string' ? event.data.trim() : '';
        if (!line) return;
        for (const fn of this.listeners) {
          fn(line);
        }
      };
      this.worker.onerror = (ev) => {
        console.error('[Stockfish 19 Full WASM] Worker error:', ev.message);
      };

      // Full 99 MB NNUE WASM can take several seconds to download & instantiate on first load
      await this.sendAndWait('uci', 'uciok', 45000);
    }

    this.currentMultiPv = Math.max(1, Math.min(5, config.multiPv || 2));
    this.send(`setoption name MultiPV value ${this.currentMultiPv}`);
    if (config.hashMb >= 16 && config.hashMb <= 256) {
      this.send(`setoption name Hash value ${config.hashMb}`);
    }
    this.send('ucinewgame');
    await this.sendAndWait('isready', 'readyok', 10000);
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private sendAndWait(cmd: string, expectedToken: string, timeoutMs: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.listeners.delete(onLine);
        reject(new Error(`Stockfish 19 timed out waiting for "${expectedToken}"`));
      }, timeoutMs);

      const onLine = (line: string) => {
        if (line === expectedToken || line.startsWith(expectedToken + ' ')) {
          window.clearTimeout(timer);
          this.listeners.delete(onLine);
          resolve();
        }
      };

      this.listeners.add(onLine);
      this.send(cmd);
    });
  }

  /**
   * Stops any in-flight search and waits until the worker actually emits its `bestmove`
   * (with a safety fallback timeout) so no stale `info` or `bestmove` can leak into the next search.
   */
  private async waitUntilIdle(): Promise<void> {
    if (!this.engineBusy) return;
    this.send('stop');
    await Promise.race([
      this.currentSearchDrained,
      new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
    ]);
    await this.sendAndWait('isready', 'readyok', 4000).catch(() => {});
  }

  async analyze(
    request: AnalysisRequest,
    onUpdate: (update: AnalysisUpdate) => void,
    signal?: AbortSignal
  ): Promise<AnalysisUpdate> {
    if (!this.worker) {
      throw new Error('Stockfish 19 WASM engine not initialized');
    }

    const mySeq = ++this.requestSeq;
    const emptySnapshot: AnalysisUpdate = {
      fen: request.fen,
      depth: 0,
      lines: [],
      bestMoveUci: null,
      done: true,
    };

    if (signal?.aborted) return emptySnapshot;

    // Drain any prior search completely before issuing `position` / `go`
    this.abortCurrentCaller?.();
    await this.waitUntilIdle();

    if (signal?.aborted || mySeq !== this.requestSeq) {
      return emptySnapshot;
    }

    const multiPv = Math.max(1, Math.min(5, request.multiPv || 2));
    if (multiPv !== this.currentMultiPv) {
      this.currentMultiPv = multiPv;
      this.send(`setoption name MultiPV value ${multiPv}`);
      await this.sendAndWait('isready', 'readyok', 5000);
    }

    if (signal?.aborted || mySeq !== this.requestSeq) {
      return emptySnapshot;
    }

    const lineMap = new Map<number, EngineLine>();
    let highestDepth = 0;
    let latestNodes: number | undefined;
    let latestNps: number | undefined;
    let resolvedBestMove: string | null = null;
    let lastEmitTs = 0;
    let callerResolved = false;
    let searchAborted = false;

    let markDrained!: () => void;
    this.currentSearchDrained = new Promise<void>((res) => {
      markDrained = res;
    });
    this.engineBusy = true;

    return new Promise<AnalysisUpdate>((resolve) => {
      const buildSnapshot = (done: boolean): AnalysisUpdate => {
        const sortedLines = Array.from(lineMap.values())
          .sort((a, b) => a.multipv - b.multipv)
          .slice(0, multiPv);
        return {
          fen: request.fen,
          depth: highestDepth,
          lines: sortedLines,
          bestMoveUci: resolvedBestMove ?? sortedLines[0]?.pvUci[0] ?? null,
          nodes: latestNodes,
          nps: latestNps,
          done,
        };
      };

      const resolveCallerOnce = (emitFinal: boolean) => {
        if (callerResolved) return;
        callerResolved = true;
        signal?.removeEventListener('abort', onAbort);
        if (this.abortCurrentCaller === onAbort) {
          this.abortCurrentCaller = null;
        }
        const snap = buildSnapshot(true);
        if (emitFinal) {
          onUpdate(snap);
        }
        resolve(snap);
      };

      const onAbort = () => {
        if (searchAborted) return;
        searchAborted = true;
        this.send('stop');
        // Resolve the caller immediately, but keep `onLine` attached until the real `bestmove`
        // drains from the worker so `currentSearchDrained` fires cleanly.
        resolveCallerOnce(false);
      };

      const onLine = (raw: string) => {
        // Check for bestmove terminator first (always drains the engine even if aborted!)
        if (raw.startsWith('bestmove ')) {
          const bestMove = parseUciBestMove(raw);
          this.listeners.delete(onLine);
          this.engineBusy = false;
          markDrained();

          if (!searchAborted) {
            resolvedBestMove = bestMove;
            resolveCallerOnce(true);
          }
          return;
        }

        // Ignore info lines if this search has already been aborted
        if (searchAborted) return;

        const parsedLine = parseUciInfoLine(raw, request.fen);
        if (parsedLine) {
          // If Stockfish stepped up to a new depth, keep previous higher-index PV lines until overwritten
          lineMap.set(parsedLine.multipv, parsedLine);
          if (parsedLine.depth > highestDepth) highestDepth = parsedLine.depth;
          if (parsedLine.nodes !== undefined) latestNodes = parsedLine.nodes;
          if (parsedLine.nps !== undefined) latestNps = parsedLine.nps;

          // Only emit once MultiPV 1 is populated to avoid flickering partial lines
          if (!lineMap.has(1)) return;

          const now = performance.now();
          if (now - lastEmitTs >= 70 || parsedLine.depth >= request.depth) {
            lastEmitTs = now;
            onUpdate(buildSnapshot(false));
          }
        }
      };

      this.abortCurrentCaller = onAbort;
      signal?.addEventListener('abort', onAbort, { once: true });
      this.listeners.add(onLine);

      this.send(`position fen ${request.fen}`);
      const depth = Math.max(1, Math.min(30, request.depth || 16));
      if (request.timeMs && request.timeMs > 0) {
        this.send(`go depth ${depth} movetime ${request.timeMs}`);
      } else {
        this.send(`go depth ${depth}`);
      }
    });
  }

  stop(): void {
    this.requestSeq++;
    this.abortCurrentCaller?.();
    if (this.engineBusy) {
      this.send('stop');
    }
  }

  dispose(): void {
    this.stop();
    if (this.worker) {
      this.send('quit');
      this.worker.terminate();
      this.worker = null;
    }
    this.engineBusy = false;
    this.listeners.clear();
  }
}
