import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import path from 'node:path';
import type { EngineLine } from '@/types/chess';
import type { AnalysisRequest, AnalysisUpdate, IChessEngineAdapter } from '@/types/engine';
import { parseUciBestMove, parseUciInfoLine } from '@/engines/uciParser';
import { runFullGameReview } from '@/analysis/gameReviewer';
import { parsePgnInput, SAMPLE_OPERA_GAME_PGN } from '@/importers/gameImporters';

/**
 * Node-side wrapper around the exact Full `stockfish@19.0.2` (`stockfish-19-single.js`)
 * shipped in `public/stockfish/` to verify end-to-end UCI parsing, POV sign consistency,
 * and Chess.com-style move classification on a real complete game.
 */
function createNodeStockfish19Adapter(): IChessEngineAdapter {
  const sfPath = path.resolve(
    process.cwd(),
    'node_modules/stockfish/bin/stockfish-19-single.js'
  );
  const proc = spawn(process.execPath, [sfPath], { stdio: ['pipe', 'pipe', 'pipe'] });
  const rl = readline.createInterface({ input: proc.stdout });
  const listeners = new Set<(line: string) => void>();

  rl.on('line', (l: string) => {
    const trimmed = l.trim();
    if (!trimmed) return;
    for (const fn of listeners) fn(trimmed);
  });

  const send = (cmd: string) => {
    proc.stdin.write(`${cmd}\n`);
  };

  const waitFor = (token: string) =>
    new Promise<void>((resolve) => {
      const fn = (line: string) => {
        if (line === token || line.startsWith(token + ' ')) {
          listeners.delete(fn);
          resolve();
        }
      };
      listeners.add(fn);
    });

  return {
    id: 'stockfish-19-wasm',
    displayName: 'Stockfish 19.0.2 Full (Test)',
    async init() {
      send('uci');
      await waitFor('uciok');
      send('setoption name MultiPV value 2');
      send('ucinewgame');
      send('isready');
      await waitFor('readyok');
    },
    async analyze(request: AnalysisRequest): Promise<AnalysisUpdate> {
      const lineMap = new Map<number, EngineLine>();
      let highestDepth = 0;

      return new Promise<AnalysisUpdate>((resolve) => {
        const fn = (line: string) => {
          if (line.startsWith('bestmove ')) {
            listeners.delete(fn);
            const best = parseUciBestMove(line);
            const sorted = Array.from(lineMap.values()).sort((a, b) => a.multipv - b.multipv);
            resolve({
              fen: request.fen,
              depth: highestDepth,
              lines: sorted,
              bestMoveUci: best ?? sorted[0]?.pvUci[0] ?? null,
              done: true,
            });
            return;
          }
          const parsed = parseUciInfoLine(line, request.fen);
          if (parsed) {
            lineMap.set(parsed.multipv, parsed);
            if (parsed.depth > highestDepth) highestDepth = parsed.depth;
          }
        };

        listeners.add(fn);
        send(`position fen ${request.fen}`);
        send(`go depth ${Math.min(request.depth, 12)}`);
      });
    },
    stop() {
      send('stop');
    },
    dispose() {
      send('quit');
      proc.kill();
    },
  };
}

describe('Stockfish 19.0.2 Full WASM End-to-End Accuracy & POV Consistency', () => {
  it('maintains consistent White-POV evaluations across alternating turns without sign flips', async () => {
    const adapter = createNodeStockfish19Adapter();
    try {
      await adapter.init({
        backend: 'stockfish-19-wasm',
        depth: 12,
        multiPv: 2,
        threads: 1,
        hashMb: 16,
        shinsouTimeMs: 400,
        localBridgeUrl: '',
        localEngineId: '',
        localCustomPath: '',
      });

      const game = parsePgnInput('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6');
      const reviewed = await runFullGameReview({
        engine: adapter,
        startFen: game.startFen,
        moves: game.moves,
        depth: 12,
        allowOpeningApi: false,
        onProgress: () => {},
      });

      // Every ply in a standard Italian Giuoco Piano must stay near equality (-100 to +100 cp),
      // with ZERO blunders and ZERO wild sign-flips!
      for (const m of reviewed) {
        expect(m.analysis).toBeDefined();
        expect(m.analysis!.evalAfter.mate).toBeNull();
        expect(Math.abs(m.analysis!.evalAfter.cp)).toBeLessThan(120);
        expect(m.analysis!.classification).not.toBe('blunder');
        expect(m.analysis!.classification).not.toBe('mistake');
      }
    } finally {
      adapter.dispose();
    }
  }, 20000);

  it('produces realistic Chess.com-like review on Morphy Opera Game with Stockfish 19.0.2', async () => {
    const adapter = createNodeStockfish19Adapter();
    try {
      await adapter.init({
        backend: 'stockfish-19-wasm',
        depth: 12,
        multiPv: 2,
        threads: 1,
        hashMb: 16,
        shinsouTimeMs: 400,
        localBridgeUrl: '',
        localEngineId: '',
        localCustomPath: '',
      });

      const opera = parsePgnInput(SAMPLE_OPERA_GAME_PGN);
      let finalSummary: { whiteAccuracy: number; blackAccuracy: number } = {
        whiteAccuracy: 0,
        blackAccuracy: 0,
      };
      const reviewed = await runFullGameReview({
        engine: adapter,
        startFen: opera.startFen,
        moves: opera.moves,
        depth: 12,
        whiteElo: 2500,
        blackElo: 1800,
        allowOpeningApi: false,
        onProgress: (_moves, sum) => {
          finalSummary = sum;
        },
      });

      // Morphy (White) played a famous near-flawless game (> 85% accuracy), significantly higher than Black
      expect(finalSummary.whiteAccuracy).toBeGreaterThan(85);
      expect(finalSummary.whiteAccuracy).toBeGreaterThan(finalSummary.blackAccuracy);

      // Morphy had ZERO blunders
      const whiteBlunders = reviewed.filter(
        (m) => m.color === 'w' && m.analysis?.classification === 'blunder'
      );
      expect(whiteBlunders).toHaveLength(0);

      // Every single move has a classification
      expect(reviewed.every((m) => Boolean(m.analysis?.classification))).toBe(true);
    } finally {
      adapter.dispose();
    }
  }, 30000);
});
