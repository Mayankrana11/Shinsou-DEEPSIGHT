import type {
  AnalysisRequest,
  AnalysisUpdate,
  EngineConfig,
  IChessEngineAdapter,
  LocalEngineProfile,
} from '@/types/engine';
import type { EngineLine } from '@/types/chess';
import { parseUciBestMove, parseUciInfoLine } from './uciParser';

interface BridgeServerMessage {
  type: 'engines' | 'engine_ready' | 'uci_line' | 'error' | 'engine_exited';
  engines?: LocalEngineProfile[];
  engineName?: string;
  line?: string;
  message?: string;
  code?: number | null;
}

export async function probeLocalBridge(bridgeUrl: string): Promise<{
  connected: boolean;
  engines: LocalEngineProfile[];
  error?: string;
}> {
  const httpUrl = bridgeUrl
    .replace(/^ws:\/\//i, 'http://')
    .replace(/^wss:\/\//i, 'https://')
    .replace(/\/$/, '');

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${httpUrl}/engines`, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { connected: false, engines: [], error: `Bridge returned HTTP ${res.status}` };
    }
    const data = (await res.json()) as { engines?: LocalEngineProfile[] };
    return { connected: true, engines: data.engines ?? [] };
  } catch (err) {
    return {
      connected: false,
      engines: [],
      error:
        err instanceof Error
          ? err.message
          : 'Unable to reach local UCI bridge. Run `npm run bridge` locally.',
    };
  }
}

/**
 * WebSocket client adapter communicating with the Shinsou DeepSight Local UCI Bridge
 * (`bridge/server.mjs`) with strict `bestmove`-draining search serialization.
 */
export class LocalUciAdapter implements IChessEngineAdapter {
  readonly id = 'local-uci' as const;
  private _displayName = 'Local UCI Engine';

  get displayName(): string {
    return this._displayName;
  }

  private ws: WebSocket | null = null;
  private listeners = new Set<(msg: BridgeServerMessage) => void>();
  private currentMultiPv = 2;
  private engineBusy = false;
  private currentSearchDrained: Promise<void> = Promise.resolve();
  private abortCurrentCaller: (() => void) | null = null;
  private requestSeq = 0;

  async init(config: EngineConfig): Promise<void> {
    this.dispose();

    const url = config.localBridgeUrl.trim() || 'ws://127.0.0.1:8787';
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = window.setTimeout(() => {
        ws.close();
        reject(
          new Error(
            `Timed out connecting to Local UCI Bridge at ${url}. Start it with "npm run bridge".`
          )
        );
      }, 4000);

      ws.onopen = () => {
        window.clearTimeout(timer);
        this.ws = ws;
        resolve();
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        reject(
          new Error(
            `Cannot connect to Local UCI Bridge at ${url}. Run "npm run bridge" on your machine.`
          )
        );
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as BridgeServerMessage;
          for (const fn of this.listeners) fn(msg);
        } catch {
          // Ignore malformed bridge frames
        }
      };
    });

    this.currentMultiPv = Math.max(1, Math.min(5, config.multiPv || 2));
    const options: Record<string, number> = {
      MultiPV: this.currentMultiPv,
      Threads: Math.max(1, Math.min(64, config.threads || 4)),
      Hash: Math.max(16, Math.min(4096, config.hashMb || 128)),
    };

    const startPayload = {
      type: 'start_engine',
      engineId: config.localEngineId || undefined,
      customPath: config.localCustomPath.trim() || undefined,
      options,
    };

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.listeners.delete(onMsg);
        reject(new Error('Local UCI engine did not respond with uciok within 10 seconds.'));
      }, 10000);

      const onMsg = (msg: BridgeServerMessage) => {
        if (msg.type === 'engine_ready') {
          window.clearTimeout(timer);
          this.listeners.delete(onMsg);
          if (msg.engineName) this._displayName = `Local: ${msg.engineName}`;
          resolve();
        } else if (msg.type === 'error') {
          window.clearTimeout(timer);
          this.listeners.delete(onMsg);
          reject(new Error(msg.message || 'Failed to launch local UCI engine'));
        }
      };

      this.listeners.add(onMsg);
      this.sendJson(startPayload);
    });
  }

  private sendJson(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private sendUci(command: string): void {
    this.sendJson({ type: 'uci', command });
  }

  private waitForUciToken(token: string, timeoutMs = 4000): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.listeners.delete(onMsg);
        reject(new Error(`Local engine timed out waiting for ${token}`));
      }, timeoutMs);

      const onMsg = (msg: BridgeServerMessage) => {
        if (msg.type === 'uci_line' && msg.line && (msg.line === token || msg.line.startsWith(token + ' '))) {
          window.clearTimeout(timer);
          this.listeners.delete(onMsg);
          resolve();
        }
      };

      this.listeners.add(onMsg);
    });
  }

  private async waitUntilIdle(): Promise<void> {
    if (!this.engineBusy) return;
    this.sendUci('stop');
    await Promise.race([
      this.currentSearchDrained,
      new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
    ]);
    this.sendUci('isready');
    await this.waitForUciToken('readyok', 3000).catch(() => {});
  }

  async analyze(
    request: AnalysisRequest,
    onUpdate: (update: AnalysisUpdate) => void,
    signal?: AbortSignal
  ): Promise<AnalysisUpdate> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Local UCI bridge is not connected');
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

    this.abortCurrentCaller?.();
    await this.waitUntilIdle();

    if (signal?.aborted || mySeq !== this.requestSeq) {
      return emptySnapshot;
    }

    const multiPv = Math.max(1, Math.min(5, request.multiPv || 2));
    if (multiPv !== this.currentMultiPv) {
      this.currentMultiPv = multiPv;
      this.sendUci(`setoption name MultiPV value ${multiPv}`);
      this.sendUci('isready');
      await this.waitForUciToken('readyok', 3000).catch(() => {});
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
        if (emitFinal) onUpdate(snap);
        resolve(snap);
      };

      const onAbort = () => {
        if (searchAborted) return;
        searchAborted = true;
        this.sendUci('stop');
        resolveCallerOnce(false);
      };

      const onMsg = (msg: BridgeServerMessage) => {
        if (msg.type === 'error' || msg.type === 'engine_exited') {
          this.listeners.delete(onMsg);
          this.engineBusy = false;
          markDrained();
          resolveCallerOnce(!searchAborted);
          return;
        }
        if (msg.type !== 'uci_line' || !msg.line) return;

        if (msg.line.startsWith('bestmove ')) {
          const bestMove = parseUciBestMove(msg.line);
          this.listeners.delete(onMsg);
          this.engineBusy = false;
          markDrained();

          if (!searchAborted) {
            resolvedBestMove = bestMove;
            resolveCallerOnce(true);
          }
          return;
        }

        if (searchAborted) return;

        const parsedLine = parseUciInfoLine(msg.line, request.fen);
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
      this.listeners.add(onMsg);

      this.sendUci(`position fen ${request.fen}`);
      const depth = Math.max(1, Math.min(35, request.depth || 18));
      if (request.timeMs && request.timeMs > 0) {
        this.sendUci(`go depth ${depth} movetime ${request.timeMs}`);
      } else {
        this.sendUci(`go depth ${depth}`);
      }
    });
  }

  stop(): void {
    this.requestSeq++;
    this.abortCurrentCaller?.();
    if (this.engineBusy) {
      this.sendUci('stop');
    }
  }

  dispose(): void {
    this.stop();
    if (this.ws) {
      try {
        this.sendJson({ type: 'stop_engine' });
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.engineBusy = false;
    this.listeners.clear();
  }
}
