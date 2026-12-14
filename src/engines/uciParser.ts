import { Chess } from 'chess.js';
import type { Color, EngineLine, EvalScore } from '@/types/chess';

const FILES = 'abcdefgh';
const SHINSOU_MATE_THRESHOLD = 90000;
const SHINSOU_MATE_BASE = 100000;

export function getTurnFromFen(fen: string): Color {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

/**
 * Normalize a side-to-move centipawn or mate score to White's perspective.
 */
export function normalizeScoreToWhite(
  rawScore: EvalScore,
  sideToMove: Color
): EvalScore {
  const sign = sideToMove === 'w' ? 1 : -1;
  return {
    cp: rawScore.cp * sign,
    mate: rawScore.mate === null ? null : rawScore.mate * sign,
  };
}

/**
 * Convert a sequence of UCI moves (e.g. ['e2e4', 'e7e5']) into SAN notation
 * starting from the given FEN.
 */
export function uciListToSan(fen: string, pvUci: string[]): string[] {
  const chess = new Chess();
  try {
    chess.load(fen);
  } catch {
    return pvUci;
  }

  const sanList: string[] = [];
  for (const uci of pvUci) {
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sanList.push(move.san);
    } catch {
      break;
    }
  }
  return sanList;
}

export interface ParsedShinsouOutput {
  bestMoveUci: string | null;
  score: EvalScore;
  depth: number;
  nodes: number;
}

/**
 * Parse raw Shinsou WASM `search_position` string output:
 * `"fromRow,fromCol,toRow,toCol,promo,score,depth,nodes"`
 * where row 0 = rank 8, row 7 = rank 1, col 0 = file a, col 7 = file h.
 * Score is returned from side-to-move POV and normalized here to White POV.
 */
export function parseShinsouOutput(
  raw: string,
  sideToMove: Color
): ParsedShinsouOutput {
  const parts = raw.trim().split(',');
  if (parts.length < 8) {
    throw new Error(`Unexpected Shinsou engine output: "${raw}"`);
  }

  const fromRow = Number.parseInt(parts[0] ?? '-1', 10);
  const fromCol = Number.parseInt(parts[1] ?? '-1', 10);
  const toRow = Number.parseInt(parts[2] ?? '-1', 10);
  const toCol = Number.parseInt(parts[3] ?? '-1', 10);
  const promoRaw = (parts[4] ?? '-').trim().toLowerCase();
  const rawScore = Number.parseInt(parts[5] ?? '0', 10);
  const depth = Math.max(0, Number.parseInt(parts[6] ?? '0', 10) || 0);
  const nodes = Math.max(0, Number.parseInt(parts[7] ?? '0', 10) || 0);

  let bestMoveUci: string | null = null;
  if (
    fromRow >= 0 && fromRow <= 7 &&
    fromCol >= 0 && fromCol <= 7 &&
    toRow >= 0 && toRow <= 7 &&
    toCol >= 0 && toCol <= 7
  ) {
    const fromSq = `${FILES[fromCol]}${8 - fromRow}`;
    const toSq = `${FILES[toCol]}${8 - toRow}`;
    const promo = ['q', 'r', 'b', 'n'].includes(promoRaw) ? promoRaw : '';
    bestMoveUci = `${fromSq}${toSq}${promo}`;
  }

  let stmScore: EvalScore;
  if (Math.abs(rawScore) >= SHINSOU_MATE_THRESHOLD) {
    const pliesToMate = Math.max(1, SHINSOU_MATE_BASE - Math.abs(rawScore));
    const mateMoves = Math.max(1, Math.ceil(pliesToMate / 2));
    const mateSign = rawScore >= 0 ? 1 : -1;
    stmScore = {
      cp: mateSign * 10000,
      mate: mateSign * mateMoves,
    };
  } else {
    stmScore = {
      cp: Number.isFinite(rawScore) ? rawScore : 0,
      mate: null,
    };
  }

  return {
    bestMoveUci,
    score: normalizeScoreToWhite(stmScore, sideToMove),
    depth,
    nodes,
  };
}

/**
 * Parse a standard UCI `info ...` line into an EngineLine normalized to White POV.
 * Returns null if the line does not carry a score and PV (e.g. currmove/string lines).
 */
export function parseUciInfoLine(
  line: string,
  fen: string
): EngineLine | null {
  if (!line.startsWith('info ')) return null;
  if (
    line.includes(' string ') ||
    line.includes(' currmove ') ||
    line.includes(' lowerbound') ||
    line.includes(' upperbound')
  ) {
    return null;
  }

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let nodes: number | undefined;
  let nps: number | undefined;
  let scoreCp: number | null = null;
  let scoreMate: number | null = null;
  let pvStartIndex = -1;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      depth = Number.parseInt(tokens[++i] ?? '0', 10) || 0;
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      multipv = Number.parseInt(tokens[++i] ?? '1', 10) || 1;
    } else if (tok === 'nodes' && i + 1 < tokens.length) {
      nodes = Number.parseInt(tokens[++i] ?? '0', 10) || 0;
    } else if (tok === 'nps' && i + 1 < tokens.length) {
      nps = Number.parseInt(tokens[++i] ?? '0', 10) || 0;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[i + 1];
      const val = Number.parseInt(tokens[i + 2] ?? '0', 10);
      if (kind === 'cp' && Number.isFinite(val)) {
        scoreCp = val;
        scoreMate = null;
        i += 2;
      } else if (kind === 'mate' && Number.isFinite(val)) {
        scoreMate = val;
        scoreCp = val >= 0 ? 10000 : -10000;
        i += 2;
      }
    } else if (tok === 'pv') {
      pvStartIndex = i + 1;
      break;
    }
  }

  if (scoreCp === null && scoreMate === null) return null;
  if (pvStartIndex === -1 || pvStartIndex >= tokens.length) return null;

  const pvUci = tokens.slice(pvStartIndex).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
  if (pvUci.length === 0) return null;

  const sideToMove = getTurnFromFen(fen);
  const score = normalizeScoreToWhite(
    { cp: scoreCp ?? 0, mate: scoreMate },
    sideToMove
  );

  return {
    multipv,
    depth,
    score,
    nodes,
    nps,
    pvUci,
    pvSan: uciListToSan(fen, pvUci),
  };
}

export function parseUciBestMove(line: string): string | null {
  if (!line.startsWith('bestmove ')) return null;
  const parts = line.trim().split(/\s+/);
  const move = parts[1];
  if (!move || move === '(none)' || move === '0000') return null;
  return move;
}

export function formatEvalScore(score: EvalScore): string {
  if (score.mate !== null) {
    const sign = score.mate > 0 ? '+' : '-';
    return `${sign}M${Math.abs(score.mate)}`;
  }
  const pawns = score.cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}
