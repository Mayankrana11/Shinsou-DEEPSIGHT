import { describe, expect, it } from 'vitest';
import {
  decodeChessComTcn,
  parseFenInput,
  parseOnlineGameUrl,
  parsePgnInput,
  SAMPLE_OPERA_GAME_PGN,
} from '@/importers/gameImporters';

describe('FEN & PGN Importers', () => {
  it('parses valid full and 4-field FEN strings', () => {
    const full = parseFenInput(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'
    );
    expect(full.moves).toHaveLength(0);
    expect(full.startFen).toContain('4P3');

    const partial = parseFenInput('8/8/8/8/8/8/4K3/4k3 w - -');
    expect(partial.startFen).toBe('8/8/8/8/8/8/4K3/4k3 w - - 0 1');
  });

  it('rejects malformed FEN strings with a clear error', () => {
    expect(() => parseFenInput('not-a-valid-fen')).toThrow(/Invalid FEN/i);
  });

  it('parses Morphy Opera Game PGN with metadata and checkmate flag', () => {
    const game = parsePgnInput(SAMPLE_OPERA_GAME_PGN);
    expect(game.metadata.white).toBe('Paul Morphy');
    expect(game.metadata.eco).toBe('C41');
    expect(game.moves.length).toBe(33);
    expect(game.moves[32]?.san).toBe('Rd8#');
    expect(game.moves[32]?.isCheckmate).toBe(true);
  });
});

describe('Online Game URL Parsing & TCN Decoding', () => {
  it('parses Lichess URLs including 12-char player IDs and orientations', () => {
    expect(parseOnlineGameUrl('https://lichess.org/ab12CD34')).toEqual({
      provider: 'lichess',
      gameId: 'ab12CD34',
      orientation: undefined,
    });

    expect(parseOnlineGameUrl('https://lichess.org/ab12CD34wxyz/black')).toEqual({
      provider: 'lichess',
      gameId: 'ab12CD34',
      orientation: 'b',
    });
  });

  it('parses Chess.com live, daily, and analysis URLs', () => {
    expect(
      parseOnlineGameUrl('https://www.chess.com/game/live/1234567890')
    ).toEqual({
      provider: 'chesscom',
      gameType: 'live',
      gameId: '1234567890',
    });

    expect(
      parseOnlineGameUrl('https://www.chess.com/analysis/game/daily/987654321')
    ).toEqual({
      provider: 'chesscom',
      gameType: 'daily',
      gameId: '987654321',
    });
  });

  it('rejects unsupported domains clearly', () => {
    expect(() => parseOnlineGameUrl('https://example.com/game/123')).toThrow(
      /Only Chess\.com and Lichess\.org/i
    );
  });

  it('decodes Chess.com TCN move strings into UCI squares', () => {
    // 'm' = index 12 (e2: file 4, rank 2), 'C' = index 28 (e4: file 4, rank 4)
    const decoded = decodeChessComTcn('mC');
    expect(decoded).toEqual([{ from: 'e2', to: 'e4', promotion: undefined }]);
  });
});
