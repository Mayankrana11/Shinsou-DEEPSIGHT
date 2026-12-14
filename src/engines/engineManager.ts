import type { EngineBackendId, EngineConfig, IChessEngineAdapter } from '@/types/engine';
import { ShinsouWasmAdapter } from './shinsouAdapter';
import { StockfishWasmAdapter } from './stockfishAdapter';
import { LocalUciAdapter } from './localUciAdapter';

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  backend: 'stockfish-19-wasm',
  depth: 18,
  multiPv: 3,
  threads: 4,
  hashMb: 64,
  shinsouTimeMs: 3000,
  localBridgeUrl: 'ws://127.0.0.1:8787',
  localEngineId: '',
  localCustomPath: '',
};

export function createEngineAdapter(backend: EngineBackendId): IChessEngineAdapter {
  switch (backend) {
    case 'shinsou-wasm':
      return new ShinsouWasmAdapter();
    case 'stockfish-19-wasm':
      return new StockfishWasmAdapter();
    case 'local-uci':
      return new LocalUciAdapter();
  }
}
