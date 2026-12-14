export type Color = 'w' | 'b';

export type MoveClassification =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bgColor: string;
  textColor: string;
  description: string;
}

export interface EvalScore {
  /** Centipawn score normalized to White's perspective (+ favors White, - favors Black). */
  cp: number;
  /** Mate in N moves from White's perspective (+N White mates in N, -N Black mates in N). Null if not mate. */
  mate: number | null;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  score: EvalScore;
  nodes?: number;
  nps?: number;
  /** Space-separated UCI moves from the analyzed position (e.g. ['e2e4', 'e7e5', 'g1f3']). */
  pvUci: string[];
  /** Human-readable SAN conversion of the PV. */
  pvSan: string[];
}

export interface MoveNode {
  /** 1-based ply index (0 is the initial position, stored separately). */
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  captured?: string;
  isCheck: boolean;
  isCheckmate: boolean;
  legalMoveCountBefore: number;
  comment?: string;
  /** Engine evaluation & classification attached after analysis. */
  analysis?: MoveAnalysis;
}

export interface MoveAnalysis {
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  /** Best move UCI recommended by the engine before this move was played. */
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  /** Expected points (0..1) from the mover's perspective before and after the move. */
  epBefore: number;
  epAfter: number;
  epLoss: number;
  classification: MoveClassification;
  openingName?: string;
  openingEco?: string;
  reason?: string;
  depth: number;
}

export interface GameMetadata {
  event?: string;
  site?: string;
  date?: string;
  white: string;
  black: string;
  whiteElo?: number;
  blackElo?: number;
  result?: string;
  eco?: string;
  opening?: string;
  sourceUrl?: string;
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteCounts: Record<MoveClassification, number>;
  blackCounts: Record<MoveClassification, number>;
  completedPlies: number;
  totalPlies: number;
}

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
  kind?: 'engine' | 'best' | 'user';
}
