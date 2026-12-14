import type { EngineLine } from './chess';

export type EngineBackendId = 'shinsou-wasm' | 'stockfish-19-wasm' | 'local-uci';

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'analyzing' | 'error' | 'disconnected';

export interface LocalEngineProfile {
  id: string;
  name: string;
  path: string;
  args?: string[];
  defaultOptions?: Record<string, string | number | boolean>;
}

export interface EngineConfig {
  backend: EngineBackendId;
  depth: number;
  multiPv: number;
  threads: number;
  hashMb: number;
  /** Search time budget per depth step for Shinsou WASM (ms). */
  shinsouTimeMs: number;
  /** Local UCI WebSocket bridge URL (default ws://127.0.0.1:8787). */
  localBridgeUrl: string;
  /** Selected local engine profile ID or raw executable path. */
  localEngineId: string;
  localCustomPath: string;
}

export interface AnalysisRequest {
  fen: string;
  /** Starting FEN of the game (optional, improves repetition awareness for Shinsou). */
  startFen?: string;
  /** Space-separated UCI moves from startFen to fen. */
  movesUci?: string[];
  depth: number;
  multiPv: number;
  timeMs?: number;
}

export interface AnalysisUpdate {
  fen: string;
  depth: number;
  lines: EngineLine[];
  bestMoveUci: string | null;
  nodes?: number;
  nps?: number;
  done: boolean;
}

export interface IChessEngineAdapter {
  readonly id: EngineBackendId;
  readonly displayName: string;
  init(config: EngineConfig): Promise<void>;
  analyze(
    request: AnalysisRequest,
    onUpdate: (update: AnalysisUpdate) => void,
    signal?: AbortSignal
  ): Promise<AnalysisUpdate>;
  stop(): void;
  dispose(): void;
}
