import { describe, expect, it } from 'vitest';
import { computeMaterialStatus } from '@/analysis/materialCounter';
import { parsePgnInput, SAMPLE_OPERA_GAME_PGN, STANDARD_START_FEN } from '@/importers/gameImporters';

describe('Captured & Material Piece Counter', () => {
  it('returns empty captures and zero advantage at starting position', () => {
    const status = computeMaterialStatus(STANDARD_START_FEN, STANDARD_START_FEN, []);
    expect(status.capturedByWhite).toEqual([]);
    expect(status.capturedByBlack).toEqual([]);
    expect(status.whiteAdvantage).toBe(0);
    expect(status.blackAdvantage).toBe(0);
  });

  it('tracks traded pieces on both sides and aggregates duplicate captures', () => {
    const game = parsePgnInput('1. e4 d5 2. exd5 Qxd5 3. Nc3 Qe5+ 4. Be2 c6 5. Nf3 Qxe2+ 6. Qxe2');
    const lastFen = game.moves[game.moves.length - 1]!.fenAfter;
    const status = computeMaterialStatus(game.startFen, lastFen, game.moves);

    // White captured Black Queen + Black Pawn; Black captured White Bishop + White Pawn
    expect(status.capturedByWhite).toEqual([
      { type: 'q', piece: 'bQ', count: 1 },
      { type: 'p', piece: 'bP', count: 1 },
    ]);
    expect(status.capturedByBlack).toEqual([
      { type: 'b', piece: 'wB', count: 1 },
      { type: 'p', piece: 'wP', count: 1 },
    ]);
    expect(status.whiteAdvantage).toBe(6); // Q (9) vs B (3)
    expect(status.blackAdvantage).toBe(0);
  });

  it('tracks multiple captures of the same piece type cleanly in Morphy Opera Game', () => {
    const opera = parsePgnInput(SAMPLE_OPERA_GAME_PGN);
    const finalFen = opera.moves[opera.moves.length - 1]!.fenAfter;
    const status = computeMaterialStatus(opera.startFen, finalFen, opera.moves);

    // White captured 3 Black pawns (4.dxe5, 10.Nxb5, 11.Bxb5+)
    const whitePawnGroup = status.capturedByWhite.find((g) => g.type === 'p');
    expect(whitePawnGroup?.count).toBe(3);
    expect(status.capturedByBlack.some((g) => g.type === 'q')).toBe(true); // 16... Nxb8 captured White's Queen!
  });

  it('infers missing pieces for a custom midgame FEN with no move history', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K2Q w - - 0 1';
    const status = computeMaterialStatus(fen, fen, []);
    // White has Q + P (+10 material), Black is missing Q, 2R, 2B, 2N, 8P
    expect(status.whiteAdvantage).toBe(10);
    expect(status.capturedByWhite).toEqual([
      { type: 'q', piece: 'bQ', count: 1 },
      { type: 'r', piece: 'bR', count: 2 },
      { type: 'b', piece: 'bB', count: 2 },
      { type: 'n', piece: 'bN', count: 2 },
      { type: 'p', piece: 'bP', count: 8 },
    ]);
  });
});
