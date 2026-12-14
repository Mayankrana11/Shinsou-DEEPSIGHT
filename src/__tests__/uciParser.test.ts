import { describe, expect, it } from 'vitest';
import {
  formatEvalScore,
  parseShinsouOutput,
  parseUciBestMove,
  parseUciInfoLine,
} from '@/engines/uciParser';

describe('parseShinsouOutput', () => {
  it('parses White move, depth, nodes, and centipawn score', () => {
    const parsed = parseShinsouOutput('7,6,5,5,-,10,6,4920', 'w');
    expect(parsed.bestMoveUci).toBe('g1f3');
    expect(parsed.score).toEqual({ cp: 10, mate: null });
    expect(parsed.depth).toBe(6);
    expect(parsed.nodes).toBe(4920);
  });

  it('normalizes Black side-to-move centipawn score to White POV', () => {
    // Shinsou returns +1042 when Black is up a queen and Black is to move -> -1042 White POV
    const parsed = parseShinsouOutput('0,1,2,2,-,1042,6,6981', 'b');
    expect(parsed.bestMoveUci).toBe('b8c6');
    expect(parsed.score).toEqual({ cp: -1042, mate: null });
  });

  it('converts mate scores for White and Black to White POV mate-in-N', () => {
    const whiteMate = parseShinsouOutput('7,3,0,3,-,99999,2,72', 'w');
    expect(whiteMate.bestMoveUci).toBe('d1d8');
    expect(whiteMate.score.mate).toBe(1);

    const blackMate = parseShinsouOutput('0,3,7,3,-,99999,2,57', 'b');
    expect(blackMate.bestMoveUci).toBe('d8d1');
    expect(blackMate.score.mate).toBe(-1);
  });

  it('parses promotion moves and no-legal-moves output', () => {
    const promo = parseShinsouOutput('1,4,0,4,q,1108,6,7831', 'w');
    expect(promo.bestMoveUci).toBe('e7e8q');

    const none = parseShinsouOutput('-1,-1,-1,-1,-,0,0,0', 'b');
    expect(none.bestMoveUci).toBeNull();
  });
});

describe('parseUciInfoLine', () => {
  it('parses Stockfish MultiPV info line and converts PV to SAN', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const line =
      'info depth 16 seldepth 22 multipv 1 score cp 34 nodes 120450 nps 450000 pv e2e4 e7e5 g1f3';
    const parsed = parseUciInfoLine(line, startFen);
    expect(parsed).not.toBeNull();
    expect(parsed?.multipv).toBe(1);
    expect(parsed?.depth).toBe(16);
    expect(parsed?.score).toEqual({ cp: 34, mate: null });
    expect(parsed?.pvSan).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('normalizes Black-to-move UCI mate score to negative White POV', () => {
    const fen = '3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1';
    const parsed = parseUciInfoLine(
      'info depth 10 multipv 1 score mate 1 nodes 500 pv d8d1',
      fen
    );
    expect(parsed?.score.mate).toBe(-1);
    expect(formatEvalScore(parsed!.score)).toBe('-M1');
  });

  it('parses bestmove tokens cleanly', () => {
    expect(parseUciBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
    expect(parseUciBestMove('bestmove (none)')).toBeNull();
  });
});
