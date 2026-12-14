import type { AnalysisRequest, AnalysisUpdate, EngineConfig, IChessEngineAdapter } from '@/types/engine';
import type { EngineLine } from '@/types/chess';
import { parseUciBestMove, parseUciInfoLine } from './uciParser';

const FULL_STOCKFISH_SCRIPT = '/stockfish/stockfish-19-single.js';
const LITE_STOCKFISH_SCRIPT = '/stockfish/stockfish-19-lite-single.js';

/**
 * Detects real native iOS / iPadOS WebKit (Safari, Chrome iOS, Firefox iOS — all use WKWebView).
 * Desktop Chrome DevTools mobile emulation is NOT matched because `navigator.vendor` on real iOS
 * WebKit is always `"Apple Computer, Inc."` (and Chrome DevTools reports `"Google Inc."`).
 *
 * iOS WebKit enforces a strict per-worker WebAssembly memory ceiling that crashes or OOMs
 * the 99 MB Full NNUE WASM binary, so native iOS devices start directly on Stockfish 19 Lite WASM
 * (1.84 MB) for instant startup and zero crashes, while Desktop & Android run Full Stockfish 19 WASM
 * with automatic fallback to Lite if Full WASM fails to allocate or download.
 */
function isNativeIosWebKit(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const vendor = navigator.vendor || '';
  const isAppleWebKit = vendor.includes('Apple');
  const isIosUa =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
  return isAppleWebKit && isIosUa;
}

/**
 * Client-side Stockfish 19.0.2 running in a Web Worker.
 *
 * - Desktop & Android: uses Full Stockfish 19 WASM (`stockfish-19-single.js` + 99 MB full NNUE `.wasm`),
 *   automatically falling back to Stockfish 19 Lite WASM (`stockfish-19-lite-single.js`, 1.84 MB)
 *   if WASM memory allocation, streaming, or download fails.
 * - Native iOS (Safari / Chrome on iPhone & iPad): uses Stockfish 19 Lite WASM directly to stay
 *   comfortably inside iOS WebKit's per-worker memory ceiling.
 * - Strictly serializes UCI searches: waits for the stopped search's real `bestmove` terminator
 *   before sending the next `position` / `go`.
 */
export class StockfishWasmAdapter implements IChessEngineAdapter {
  readonly id = 'stockfish-19-wasm' as const;
  private _displayName = 'Stockfish 19 Full (Browser WASM)';

  get displayName(): string {
    return this._displayName;
  }

  private worker: Worker | null = null;
  private activeScriptUrl: string | null = null;
  private listeners = new Set<(line: string) => void>();
  private errorListeners = new Set<(err: Error) => void>();
  private currentMultiPv = 2;

  /** Tracks whether the engine currently has an in-flight `go` command in the worker. */
  private engineBusy = false;
  /** Resolves only when the worker emits `bestmove` for the current in-flight search. */
  private currentSearchDrained: Promise<void> = Promise.resolve();
  private abortCurrentCaller: (() => void) | null = null;
  /** Monotonic token to prevent queued callers from starting after a newer caller arrived. */
  private requestSeq = 0;

  private terminateWorker(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.activeScriptUrl = null;
    this.engineBusy = false;
    this.listeners.clear();
    this.errorListeners.clear();
  }

  private async bootWorker(scriptUrl: string, timeoutMs: number): Promise<void> {
    this.terminateWorker();

    const worker = new Worker(scriptUrl);
    this.worker = worker;
    this.activeScriptUrl = scriptUrl;

    worker.onmessage = (event: MessageEvent<string>) => {
      const line = typeof event.data === 'string' ? event.data.trim() : '';
      if (!line) return;
      for (const fn of this.listeners) {
        fn(line);
      }
    };

    worker.onerror = (ev) => {
      const msg = ev.message || 'Stockfish WASM worker crashed (likely out of WebAssembly memory)';
      console.error(`[Stockfish 19 WASM] Worker error (${scriptUrl}):`, msg);
      const err = new Error(msg);
      for (const fn of this.errorListeners) {
        fn(err);
      }
    };

    worker.onmessageerror = () => {
      const err = new Error('Stockfish WASM worker message deserialization failed');
      for (const fn of this.errorListeners) {
        fn(err);
      }
    };

    await this.sendAndWait('uci', 'uciok', timeoutMs);
  }

  async init(config: EngineConfig): Promise<void> {
    const preferLite = isNativeIosWebKit();

    if (!this.worker) {
      if (preferLite) {
        this._displayName = 'Stockfish 19 (iOS WASM)';
        await this.bootWorker(LITE_STOCKFISH_SCRIPT, 20000);
      } else {
        this._displayName = 'Stockfish 19 Full (Browser WASM)';
        try {
          await this.bootWorker(FULL_STOCKFISH_SCRIPT, 35000);
        } catch (fullErr) {
          console.warn(
            '[Stockfish 19 WASM] Full 99 MB WASM failed to initialize; falling back to Stockfish 19 Lite WASM:',
            fullErr
          );
          this._displayName = 'Stockfish 19 (Mobile/Lite WASM)';
          await this.bootWorker(LITE_STOCKFISH_SCRIPT, 20000);
        }
      }
    }

    const isLite = this.activeScriptUrl === LITE_STOCKFISH_SCRIPT;
    this.currentMultiPv = Math.max(1, Math.min(5, config.multiPv || 2));
    this.send(`setoption name MultiPV value ${this.currentMultiPv}`);

    // Keep Hash lean (16 MB) on iOS / Lite to avoid WebKit Jetsam worker OOM kills
    const hashMb = isLite
      ? 16
      : Math.max(16, Math.min(256, config.hashMb || 64));
    this.send(`setoption name Hash value ${hashMb}`);

    this.send('ucinewgame');
    await this.sendAndWait('isready', 'readyok', 12000);
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private sendAndWait(cmd: string, expectedToken: string, timeoutMs: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        window.clearTimeout(timer);
        this.listeners.delete(onLine);
        this.errorListeners.delete(onError);
      };

      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error(`Stockfish 19 timed out waiting for "${expectedToken}"`));
      }, timeoutMs);

      const onLine = (line: string) => {
        if (line === expectedToken || line.startsWith(expectedToken + ' ')) {
          cleanup();
          resolve();
        }
      };

      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };

      this.listeners.add(onLine);
      this.errorListeners.add(onError);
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
        resolveCallerOnce(false);
      };

      const onError = () => {
        this.listeners.delete(onLine);
        this.errorListeners.delete(onError);
        this.engineBusy = false;
        markDrained();
        resolveCallerOnce(!searchAborted);
      };

      const onLine = (raw: string) => {
        if (raw.startsWith('bestmove ')) {
          const bestMove = parseUciBestMove(raw);
          this.listeners.delete(onLine);
          this.errorListeners.delete(onError);
          this.engineBusy = false;
          markDrained();

          if (!searchAborted) {
            resolvedBestMove = bestMove;
            resolveCallerOnce(true);
          }
          return;
        }

        if (searchAborted) return;

        const parsedLine = parseUciInfoLine(raw, request.fen);
        if (parsedLine) {
          lineMap.set(parsedLine.multipv, parsedLine);
          if (parsedLine.depth > highestDepth) highestDepth = parsedLine.depth;
          if (parsedLine.nodes !== undefined) latestNodes = parsedLine.nodes;
          if (parsedLine.nps !== undefined) latestNps = parsedLine.nps;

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
      this.errorListeners.add(onError);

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
    }
    this.terminateWorker();
  }
}
