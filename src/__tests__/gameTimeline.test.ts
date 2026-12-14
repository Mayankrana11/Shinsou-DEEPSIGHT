import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import type { MoveNode } from '@/types/chess';
import { parsePgnInput, SAMPLE_OPERA_GAME_PGN, STANDARD_START_FEN } from '@/importers/gameImporters';
import {
  applyBoardMove,
  createImportedTimeline,
  createInitialTimeline,
  getActiveMoves,
  getCurrentMove,
  navigateToMainlinePly,
  navigateToPly,
} from '@/state/gameTimeline';

function makeMoveNode(fenBefore: string, san: string, ply: number): MoveNode {
  const c = new Chess(fenBefore);
  const legalMoveCountBefore = c.moves().length;
  const moveNumber = c.moveNumber();
  const res = c.move(san);
  if (!res) throw new Error(`Illegal test move ${san}`);
  return {
    ply,
    moveNumber,
    color: res.color,
    san: res.san,
    uci: `${res.from}${res.to}${res.promotion ?? ''}`,
    from: res.from,
    to: res.to,
    promotion: res.promotion,
    fenBefore,
    fenAfter: c.fen(),
    captured: res.captured,
    isCheck: c.isCheck(),
    isCheckmate: c.isCheckmate(),
    legalMoveCountBefore,
  };
}

describe('Non-Destructive Exploration Branch & Mainline Resumption', () => {
  it('resumes original PGN move 18 when stepping back to move 17 after custom self-moves', () => {
    const opera = parsePgnInput(SAMPLE_OPERA_GAME_PGN);
    let state = createImportedTimeline(opera.startFen, opera.moves, true);

    const originalPly17 = opera.moves[16]!;
    const originalPly18 = opera.moves[17]!;

    // Go to ply 17 (9. Bg5)
    state = navigateToPly(state, 17);
    expect(state.branch).toBeNull();
    expect(getCurrentMove(state)?.uci).toBe(originalPly17.uci);

    // Play custom self-move at ply 18 (different from PGN's 9... b5)
    const custom18 = makeMoveNode(originalPly17.fenAfter, 'h6', 18);
    expect(custom18.uci).not.toBe(originalPly18.uci);
    state = applyBoardMove(state, custom18);

    expect(state.branch).not.toBeNull();
    expect(state.branch?.branchPly).toBe(17);
    expect(state.currentPly).toBe(18);
    expect(getCurrentMove(state)?.uci).toBe(custom18.uci);
    // Original mainline is 100% preserved
    expect(state.mainMoves).toHaveLength(opera.moves.length);
    expect(state.mainMoves[17]?.uci).toBe(originalPly18.uci);

    // Play a second & third custom self-move (plies 19 and 20)
    const custom19 = makeMoveNode(custom18.fenAfter, 'Bh4', 19);
    state = applyBoardMove(state, custom19);
    const custom20 = makeMoveNode(custom19.fenAfter, 'g5', 20);
    state = applyBoardMove(state, custom20);
    expect(state.currentPly).toBe(20);
    expect(state.branch?.moves).toHaveLength(3);

    // Step back inside exploration branch: 20 -> 19 -> 18 (branch stays active!)
    state = navigateToPly(state, 19);
    expect(state.branch).not.toBeNull();
    expect(getCurrentMove(state)?.san).toBe('Bh4');

    state = navigateToPly(state, 18);
    expect(state.branch).not.toBeNull();
    expect(getCurrentMove(state)?.san).toBe('h6');

    // Step back to ply 17 (the branch point): exploration branch auto-clears!
    state = navigateToPly(state, 17);
    expect(state.branch).toBeNull();
    expect(state.currentPly).toBe(17);
    expect(getCurrentMove(state)?.uci).toBe(originalPly17.uci);

    // Stepping Next (17 -> 18) now goes straight to the ORIGINAL PGN's ply 18!
    state = navigateToPly(state, 18);
    expect(state.branch).toBeNull();
    expect(getCurrentMove(state)?.uci).toBe(originalPly18.uci);
    expect(getActiveMoves(state)).toHaveLength(opera.moves.length);
  });

  it('allows stepping forward on mainline when playing the exact PGN move', () => {
    const opera = parsePgnInput(SAMPLE_OPERA_GAME_PGN);
    let state = createImportedTimeline(opera.startFen, opera.moves, true);
    state = navigateToPly(state, 17);

    const exactMove18 = opera.moves[17]!;
    state = applyBoardMove(state, exactMove18);

    expect(state.branch).toBeNull();
    expect(state.currentPly).toBe(18);
  });

  it('builds mainline normally on a blank board and branches non-destructively when deviating earlier', () => {
    let state = createInitialTimeline(STANDARD_START_FEN);
    const m1 = makeMoveNode(STANDARD_START_FEN, 'e4', 1);
    const m2 = makeMoveNode(m1.fenAfter, 'e5', 2);
    const m3 = makeMoveNode(m2.fenAfter, 'Nf3', 3);

    state = applyBoardMove(state, m1);
    state = applyBoardMove(state, m2);
    state = applyBoardMove(state, m3);
    expect(state.mainMoves).toHaveLength(3);
    expect(state.branch).toBeNull();

    // Go back to ply 1 and play c5 (Sicilian) as a temporary variation
    state = navigateToPly(state, 1);
    const alt2 = makeMoveNode(m1.fenAfter, 'c5', 2);
    state = applyBoardMove(state, alt2);
    expect(state.branch?.branchPly).toBe(1);
    expect(state.mainMoves[1]?.san).toBe('e5');

    // Step back to ply 1 -> returns to original mainline (e4 e5 Nf3)
    state = navigateToPly(state, 1);
    expect(state.branch).toBeNull();
    state = navigateToPly(state, 2);
    expect(getCurrentMove(state)?.san).toBe('e5');

    // Direct mainline jump also clears branch
    state = navigateToPly(state, 1);
    state = applyBoardMove(state, alt2);
    state = navigateToMainlinePly(state, 3);
    expect(state.branch).toBeNull();
    expect(getCurrentMove(state)?.san).toBe('Nf3');
  });
});
