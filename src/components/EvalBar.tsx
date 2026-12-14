import React from 'react';
import type { Color, EvalScore } from '@/types/chess';
import { formatEvalScore } from '@/engines/uciParser';

interface EvalBarProps {
  score: EvalScore;
  orientation: Color;
  isAnalyzing?: boolean;
}

/**
 * Converts a White-POV score to the percentage height of the White bar (0..100).
 * Uses a smooth sigmoid so small advantages are clearly legible and mate fills 100%.
 */
function scoreToWhitePercent(score: EvalScore): number {
  if (score.mate !== null) {
    return score.mate > 0 ? 100 : 0;
  }
  const winProb = 1 / (1 + Math.exp(-0.00368208 * score.cp));
  return Math.max(4, Math.min(96, winProb * 100));
}

export const EvalBar: React.FC<EvalBarProps> = ({ score, orientation, isAnalyzing }) => {
  const whitePct = scoreToWhitePercent(score);
  const label = formatEvalScore(score);
  const whiteWinning = score.mate !== null ? score.mate > 0 : score.cp >= 0;

  // When White is at the bottom (default), White fills from the bottom up.
  // When Black is at the bottom (flipped), White fills from the top down.
  const whiteFillStyle: React.CSSProperties =
    orientation === 'w'
      ? { bottom: 0, height: `${whitePct}%` }
      : { top: 0, height: `${whitePct}%` };

  const labelOnBottom =
    (orientation === 'w' && whiteWinning) || (orientation === 'b' && !whiteWinning);

  const labelColor = whiteWinning ? '#1b1422' : '#f7eef3';

  return (
    <div
      className="eval-bar-shell"
      role="meter"
      aria-label="Position evaluation"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct * 2 - 100)}
      title={`Evaluation: ${label} (${whiteWinning ? 'White' : 'Black'} edge)${isAnalyzing ? ' • analyzing' : ''}`}
    >
      <div className="eval-bar-white-fill" style={whiteFillStyle} />
      <div className="eval-bar-midline" />
      <div
        className={`eval-bar-label ${labelOnBottom ? 'bottom' : 'top'}`}
        style={{ color: labelColor }}
      >
        {label}
      </div>
    </div>
  );
};
