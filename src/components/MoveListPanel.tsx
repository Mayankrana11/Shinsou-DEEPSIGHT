import React, { useMemo } from 'react';
import { BookOpen, CornerDownLeft, GitBranch, Sparkles, Square, BarChart3 } from 'lucide-react';
import type { GameMetadata, GameReviewSummary, MoveNode } from '@/types/chess';
import type { ExplorationBranch } from '@/state/gameTimeline';
import { CLASSIFICATION_META, CLASSIFICATION_ORDER } from '@/analysis/classifier';
import { detectOpeningNameFromHistory, formatOpeningName } from '@/analysis/openingBook';
import { ClassificationBadge } from './ClassificationBadge';

interface MoveListPanelProps {
  mainMoves: MoveNode[];
  branch: ExplorationBranch | null;
  currentPly: number;
  metadata: GameMetadata;
  summary: GameReviewSummary | null;
  isReviewing: boolean;
  reviewProgress: number;
  playerEloCalibration: number;
  onChangeEloCalibration: (elo: number) => void;
  onSelectMainlinePly: (ply: number) => void;
  onSelectBranchPly: (ply: number) => void;
  onExitBranch: () => void;
  onStartReview: () => void;
  onCancelReview: () => void;
}

export const MoveListPanel: React.FC<MoveListPanelProps> = ({
  mainMoves,
  branch,
  currentPly,
  metadata,
  summary,
  isReviewing,
  reviewProgress,
  playerEloCalibration,
  onChangeEloCalibration,
  onSelectMainlinePly,
  onSelectBranchPly,
  onExitBranch,
  onStartReview,
  onCancelReview,
}) => {
  const isInBranch = branch !== null && currentPly > branch.branchPly;
  const currentMove: MoveNode | null = isInBranch
    ? (branch.moves[currentPly - branch.branchPly - 1] ?? null)
    : currentPly > 0
      ? (mainMoves[currentPly - 1] ?? null)
      : null;

  const currentAnalysis = currentMove?.analysis;
  const currentClassMeta = currentAnalysis
    ? CLASSIFICATION_META[currentAnalysis.classification]
    : null;

  // Group original mainline moves into full-move pairs for Chess.com-style 2-column display
  const moveRows = useMemo(() => {
    const rows: Array<{ moveNumber: number; white?: MoveNode; black?: MoveNode }> = [];
    for (const m of mainMoves) {
      if (m.color === 'w') {
        rows.push({ moveNumber: m.moveNumber, white: m });
      } else {
        const last = rows[rows.length - 1];
        if (last && !last.black && last.moveNumber === m.moveNumber) {
          last.black = m;
        } else {
          rows.push({ moveNumber: m.moveNumber, black: m });
        }
      }
    }
    return rows;
  }, [mainMoves]);

  // Build evaluation sparkline points from the original mainline game
  const evalGraphPoints = useMemo(() => {
    const analyzed = mainMoves.filter((m) => m.analysis);
    if (analyzed.length === 0) return null;

    const coords = mainMoves.map((m, idx) => {
      const score = m.analysis?.evalAfter;
      let norm = 0.5;
      if (score) {
        if (score.mate !== null) {
          norm = score.mate > 0 ? 0.96 : 0.04;
        } else {
          norm = 1 / (1 + Math.exp(-0.00368208 * score.cp));
        }
      }
      const x = mainMoves.length === 1 ? 50 : (idx / (mainMoves.length - 1)) * 100;
      const y = (1 - norm) * 100;
      return { ply: m.ply, x, y, hasAnalysis: Boolean(score) };
    });

    const polyPoints = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPoints = `0,100 ${polyPoints} 100,100`;
    const highlightPly = branch ? branch.branchPly : currentPly;
    const currentPoint =
      highlightPly > 0 && highlightPly <= coords.length ? coords[highlightPly - 1] : null;

    return { coords, polyPoints, areaPoints, currentPoint };
  }, [mainMoves, currentPly, branch]);

  // Dynamically resolve the most specific opening/variation name up to the current ply
  // (evolving as the game enters sub-lines like Queen's Gambit -> Accepted / Declined / Slav),
  // with NO ECO code prefix (e.g. "Queen's Gambit Declined" instead of "D30 Queen's Gambit Declined").
  const openingDisplay = useMemo(() => {
    const activeLine = isInBranch && branch
      ? [...mainMoves.slice(0, branch.branchPly), ...branch.moves]
      : mainMoves;
    const playedSlice = activeLine.slice(0, Math.min(currentPly, activeLine.length));
    const sanHistory = playedSlice.map((m) => m.san);

    // 1. Live Lichess / analyzed opening name at the latest ply <= currentPly
    let analyzedHit: { name: string; ply: number } | null = null;
    for (let i = playedSlice.length - 1; i >= 0; i--) {
      const cleaned = formatOpeningName(playedSlice[i]?.analysis?.openingName);
      if (cleaned) {
        analyzedHit = { name: cleaned, ply: i + 1 };
        break;
      }
    }

    // 2. Local progressive opening tree (continues refining past move 4 into Semi-Slav, Najdorf, etc.)
    const localHit = detectOpeningNameFromHistory(sanHistory);

    if (localHit?.name && analyzedHit) {
      // Prefer whichever matched deeper into the line (or more specific variation name on tie)
      if (localHit.matchedPly > analyzedHit.ply) return localHit.name;
      if (analyzedHit.ply > localHit.matchedPly) return analyzedHit.name;
      return analyzedHit.name.length >= localHit.name.length ? analyzedHit.name : localHit.name;
    }
    if (localHit?.name) return localHit.name;
    if (analyzedHit) return analyzedHit.name;

    if (!isInBranch && currentPly > 0) {
      return formatOpeningName(metadata.opening) ?? null;
    }
    return null;
  }, [mainMoves, currentPly, branch, isInBranch, metadata.opening]);

  return (
    <section className="sakura-card" aria-label="Move list and game classification">
      <div className="sakura-card-header">
        <div className="sakura-card-title">
          <Sparkles size={15} />
          <span>DeepSight Review</span>
        </div>

        {isReviewing ? (
          <button type="button" className="btn btn-sm" onClick={onCancelReview}>
            <Square size={12} />
            <span>Stop ({Math.round(reviewProgress * 100)}%)</span>
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={mainMoves.length === 0}
            onClick={onStartReview}
            title="Run full-game move classification with the currently selected engine"
          >
            <BarChart3 size={13} />
            <span>Analyze Game</span>
          </button>
        )}
      </div>

      <div className="sakura-card-body">
        {/* Progress bar during batch analysis */}
        {isReviewing && (
          <div className="progress-track" aria-label="Game review progress">
            <div
              className="progress-fill"
              style={{ width: `${Math.max(4, Math.round(reviewProgress * 100))}%` }}
            />
          </div>
        )}

        {/* Active Exploration Variation Strip (Non-Destructive) */}
        {branch && (
          <div className="branch-banner" aria-label="Temporary exploration variation">
            <div className="branch-banner-header">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <GitBranch size={13} />
                <strong>
                  Exploring line (step ← to ply {branch.branchPly} to resume game)
                </strong>
              </span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onExitBranch}
                title="Discard custom moves and return to the original game"
              >
                <CornerDownLeft size={12} />
                <span>Resume Game</span>
              </button>
            </div>
            <div className="branch-moves-row">
              {branch.moves.map((m) => (
                <button
                  key={m.ply}
                  type="button"
                  className={`branch-move-pill${currentPly === m.ply ? ' current' : ''}`}
                  onClick={() => onSelectBranchPly(m.ply)}
                >
                  <span>
                    {m.color === 'w' ? `${m.moveNumber}. ` : m.ply === branch.branchPly + 1 ? `${m.moveNumber}… ` : ''}
                    {m.san}
                  </span>
                  {m.analysis ? (
                    <ClassificationBadge type={m.analysis.classification} variant="inline" />
                  ) : (
                    <span className="move-badge-pending">…</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Opening theory banner */}
        {openingDisplay && (
          <div className="opening-banner">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <BookOpen size={13} />
              <strong>{openingDisplay}</strong>
            </span>
          </div>
        )}

        {/* Evaluation Graph Sparkline */}
        {evalGraphPoints && (
          <svg
            className="eval-graph-svg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-label="Evaluation graph across game"
          >
            <line
              x1="0"
              y1="50"
              x2="100"
              y2="50"
              stroke="rgba(244,151,182,0.28)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <polygon points={evalGraphPoints.areaPoints} fill="rgba(247,238,243,0.16)" />
            <polyline
              points={evalGraphPoints.polyPoints}
              fill="none"
              stroke="#f497b6"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            {evalGraphPoints.currentPoint && (
              <line
                x1={evalGraphPoints.currentPoint.x}
                y1="0"
                x2={evalGraphPoints.currentPoint.x}
                y2="100"
                stroke="#f6c96e"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        )}

        {/* Selected Move Classification Callout */}
        {currentMove && currentAnalysis && currentClassMeta && (
          <div
            className="move-explanation-box"
            style={{ borderLeftColor: currentClassMeta.bgColor }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <ClassificationBadge type={currentAnalysis.classification} variant="inline" />
              <strong>
                {currentMove.san} is {currentClassMeta.label}
              </strong>
              <span
                style={{
                  marginLeft: 'auto',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.72rem',
                  color: 'var(--text-muted)',
                }}
              >
                EP Δ {(currentAnalysis.epLoss * -100).toFixed(1)}%
              </span>
            </div>
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.77rem' }}>
              {currentAnalysis.reason || currentClassMeta.description}
              {currentAnalysis.bestMoveSan &&
                currentAnalysis.bestMoveSan !== currentMove.san &&
                currentAnalysis.classification !== 'book' && (
                  <span style={{ color: 'var(--sakura-200)' }}>
                    {' '}
                    Best was <strong>{currentAnalysis.bestMoveSan}</strong>.
                  </span>
                )}
            </div>
          </div>
        )}

        {/* Rating-aware Brilliant calibration */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: '0.73rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>Brilliant Rating Calibration</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="range"
              min={800}
              max={2600}
              step={100}
              value={playerEloCalibration}
              onChange={(e) => onChangeEloCalibration(Number(e.target.value))}
              style={{ width: 96, accentColor: 'var(--sakura-500)' }}
              aria-label="Player Elo rating calibration for Brilliant detection"
            />
            <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--sakura-200)', minWidth: 34 }}>
              {playerEloCalibration}
            </span>
          </div>
        </div>

        {/* 2-Column Original Mainline Move List (always preserved!) */}
        <div className="move-list-scroll" role="list" aria-label="Game moves">
          {moveRows.length === 0 ? (
            <div
              style={{
                padding: '16px 8px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.8rem',
              }}
            >
              Play moves on the 2D board or click <strong>Import</strong> to load a FEN, PGN,
              Chess.com, or Lichess game.
            </div>
          ) : (
            moveRows.map((row) => (
              <div key={`${row.moveNumber}-${row.white?.ply ?? row.black?.ply}`} className="move-pair-row">
                <span className="move-pair-num">{row.moveNumber}.</span>

                {[row.white, row.black].map((m, idx) => {
                  if (!m) return <div key={idx} />;
                  const isCurrentMainline = !isInBranch && currentPly === m.ply;
                  const isBranchAnchor = isInBranch && branch?.branchPly === m.ply;
                  return (
                    <button
                      key={m.ply}
                      type="button"
                      className={`move-chip${isCurrentMainline ? ' current' : ''}${isBranchAnchor ? ' branch-anchor' : ''}`}
                      onClick={() => onSelectMainlinePly(m.ply)}
                    >
                      <span>{m.san}</span>
                      {m.analysis ? (
                        <ClassificationBadge
                          type={m.analysis.classification}
                          variant="inline"
                        />
                      ) : (
                        <span className="move-badge-pending" title="Evaluating move…">
                          …
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Game Review Summary Table (All 11 Classifications) */}
        {summary && summary.completedPlies > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border-subtle)' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '0.78rem',
              }}
            >
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                Accuracy ({summary.completedPlies}/{summary.totalPlies} plies)
              </span>
              <div style={{ display: 'flex', gap: 10 }}>
                <span className="player-accuracy-pill">W {summary.whiteAccuracy.toFixed(1)}%</span>
                <span className="player-accuracy-pill">B {summary.blackAccuracy.toFixed(1)}%</span>
              </div>
            </div>

            <div className="classification-grid">
              {CLASSIFICATION_ORDER.map((cls) => {
                const meta = CLASSIFICATION_META[cls];
                const wCount = summary.whiteCounts[cls];
                const bCount = summary.blackCounts[cls];
                return (
                  <div key={cls} className="classification-stat">
                    <span className="classification-stat-left">
                      <ClassificationBadge type={cls} variant="stat" />
                      <span style={{ color: 'var(--text-secondary)' }}>{meta.label}</span>
                    </span>
                    <span className="classification-counts">
                      <span style={{ color: '#f9f3f6' }}>{wCount}</span>
                      <span style={{ color: 'var(--text-muted)' }}>/</span>
                      <span style={{ color: '#c8b8c9' }}>{bCount}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
