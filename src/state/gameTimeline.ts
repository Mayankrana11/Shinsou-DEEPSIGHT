import type { MoveAnalysis, MoveNode } from '@/types/chess';

export interface ExplorationBranch {
  /** 0-based ply on `mainMoves` where the exploration line diverged. */
  branchPly: number;
  /** Temporary self-played moves starting at ply `branchPly + 1`. */
  moves: MoveNode[];
}

export interface GameTimelineState {
  startFen: string;
  mainMoves: MoveNode[];
  /** True when loaded from PGN / online game so even moves after the final ply stay non-destructive. */
  isImportedGame: boolean;
  /** Temporary user exploration branch; auto-clears when navigating back to <= branchPly. */
  branch: ExplorationBranch | null;
  /** Current ply cursor (0 = startFen, 1..N = after move N). */
  currentPly: number;
}

export function createInitialTimeline(startFen: string): GameTimelineState {
  return {
    startFen,
    mainMoves: [],
    isImportedGame: false,
    branch: null,
    currentPly: 0,
  };
}

export function createImportedTimeline(
  startFen: string,
  moves: MoveNode[],
  isImportedGame: boolean
): GameTimelineState {
  return {
    startFen,
    mainMoves: moves,
    isImportedGame,
    branch: null,
    currentPly: moves.length,
  };
}

/**
 * Returns the active move sequence currently being viewed:
 * either the mainline, or `mainMoves[0..branchPly)` followed by `branch.moves`.
 */
export function getActiveMoves(state: GameTimelineState): MoveNode[] {
  if (!state.branch) return state.mainMoves;
  return [...state.mainMoves.slice(0, state.branch.branchPly), ...state.branch.moves];
}

export function getCurrentMove(state: GameTimelineState): MoveNode | null {
  if (state.currentPly <= 0) return null;
  const active = getActiveMoves(state);
  return active[state.currentPly - 1] ?? null;
}

export function getCurrentFen(state: GameTimelineState): string {
  return getCurrentMove(state)?.fenAfter ?? state.startFen;
}

/**
 * Steps within the active timeline.
 * Whenever an exploration branch is active and the user navigates back to `branchPly`
 * (or earlier), the exploration branch is automatically discarded and the original
 * mainline resumes seamlessly.
 */
export function navigateToPly(
  state: GameTimelineState,
  targetPly: number
): GameTimelineState {
  const activeLen = getActiveMoves(state).length;
  const clamped = Math.max(0, Math.min(activeLen, targetPly));

  if (state.branch && clamped <= state.branch.branchPly) {
    return {
      ...state,
      branch: null,
      currentPly: clamped,
    };
  }

  return {
    ...state,
    currentPly: clamped,
  };
}

/**
 * Navigates directly to a ply on the original mainline, exiting any active exploration branch.
 */
export function navigateToMainlinePly(
  state: GameTimelineState,
  targetPly: number
): GameTimelineState {
  const clamped = Math.max(0, Math.min(state.mainMoves.length, targetPly));
  return {
    ...state,
    branch: null,
    currentPly: clamped,
  };
}

/**
 * Applies a user move played on the 2D board without destroying the original mainline game.
 * - Playing the exact next move on the mainline steps forward.
 * - Deviating from the mainline (or playing past the end of an imported game) opens/extends
 *   an exploration branch anchored at `branchPly`, leaving `mainMoves` completely untouched.
 */
export function applyBoardMove(
  state: GameTimelineState,
  newNode: MoveNode
): GameTimelineState {
  // Already inside an exploration branch
  if (state.branch) {
    const offset = state.currentPly - state.branch.branchPly;
    if (offset >= 0 && state.branch.moves[offset]?.uci === newNode.uci) {
      return {
        ...state,
        currentPly: state.currentPly + 1,
      };
    }

    const prefix = offset > 0 ? state.branch.moves.slice(0, offset) : [];
    const nextBranchMoves = [...prefix, { ...newNode, ply: state.branch.branchPly + prefix.length + 1 }];
    return {
      ...state,
      branch: {
        branchPly: state.branch.branchPly,
        moves: nextBranchMoves,
      },
      currentPly: state.branch.branchPly + nextBranchMoves.length,
    };
  }

  // On mainline: if user played the exact next mainline move, just advance
  const existingNext = state.mainMoves[state.currentPly];
  if (existingNext && existingNext.uci === newNode.uci) {
    return {
      ...state,
      currentPly: state.currentPly + 1,
    };
  }

  // Branch off non-destructively whenever diverging before the end of mainMoves
  // OR whenever extending past the end of an imported game
  const shouldBranch =
    state.currentPly < state.mainMoves.length ||
    (state.isImportedGame && state.mainMoves.length > 0);

  if (shouldBranch) {
    const branchNode: MoveNode = { ...newNode, ply: state.currentPly + 1 };
    return {
      ...state,
      branch: {
        branchPly: state.currentPly,
        moves: [branchNode],
      },
      currentPly: state.currentPly + 1,
    };
  }

  // Blank/scratch analysis board at the end of mainMoves: append to mainline
  const appended: MoveNode = { ...newNode, ply: state.mainMoves.length + 1 };
  return {
    ...state,
    mainMoves: [...state.mainMoves, appended],
    currentPly: state.mainMoves.length + 1,
  };
}

/**
 * Attaches an engine MoveAnalysis cleanly onto either the exploration branch
 * (if ply > branchPly) or the mainline without touching the other.
 */
export function attachAnalysisToTimeline(
  state: GameTimelineState,
  ply: number,
  expectedUci: string,
  analysis: MoveAnalysis
): GameTimelineState {
  if (ply <= 0) return state;

  if (state.branch && ply > state.branch.branchPly) {
    const idx = ply - state.branch.branchPly - 1;
    const target = state.branch.moves[idx];
    if (!target || target.uci !== expectedUci) return state;

    const nextBranchMoves = [...state.branch.moves];
    nextBranchMoves[idx] = { ...target, analysis };
    return {
      ...state,
      branch: {
        ...state.branch,
        moves: nextBranchMoves,
      },
    };
  }

  const idx = ply - 1;
  const target = state.mainMoves[idx];
  if (!target || target.uci !== expectedUci) return state;

  const nextMainMoves = [...state.mainMoves];
  nextMainMoves[idx] = { ...target, analysis };
  return {
    ...state,
    mainMoves: nextMainMoves,
  };
}
