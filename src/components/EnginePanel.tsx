import React from 'react';
import { Cpu, Layers, Pause, Play, Settings2, Terminal } from 'lucide-react';
import type { EngineLine } from '@/types/chess';
import type { EngineBackendId, EngineConfig, EngineStatus } from '@/types/engine';
import { formatEvalScore } from '@/engines/uciParser';

interface EnginePanelProps {
  config: EngineConfig;
  status: EngineStatus;
  engineLabel: string;
  errorMessage: string | null;
  liveEnabled: boolean;
  depth: number;
  nodes?: number;
  nps?: number;
  lines: EngineLine[];
  onSwitchBackend: (backend: EngineBackendId) => void;
  onUpdateConfig: (patch: Partial<EngineConfig>) => void;
  onToggleLive: () => void;
  onOpenLocalSettings: () => void;
  onPlayPvMove: (uci: string) => void;
}

function formatCompactNum(n?: number): string {
  if (!n || n <= 0) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export const EnginePanel: React.FC<EnginePanelProps> = ({
  config,
  status,
  engineLabel,
  errorMessage,
  liveEnabled,
  depth,
  nodes,
  nps,
  lines,
  onSwitchBackend,
  onUpdateConfig,
  onToggleLive,
  onOpenLocalSettings,
  onPlayPvMove,
}) => {
  const statusLabel =
    status === 'analyzing'
      ? `Analyzing d${depth}`
      : status === 'loading'
        ? 'Initializing WASM…'
        : status === 'ready'
          ? `Ready${depth > 0 ? ` • d${depth}` : ''}`
          : status === 'error'
            ? 'Engine Error'
            : 'Idle';

  return (
    <section className="sakura-card" aria-label="Engine selector and evaluation lines">
      <div className="sakura-card-header">
        <div className="sakura-card-title">
          <Cpu size={15} />
          <span>Engine Core</span>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onToggleLive}
            title={liveEnabled ? 'Pause live evaluation' : 'Resume live evaluation'}
          >
            {liveEnabled ? <Pause size={13} /> : <Play size={13} />}
            <span>{liveEnabled ? 'Live On' : 'Paused'}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onOpenLocalSettings}
            title="Configure Local .exe / UCI Engine Bridge"
          >
            <Settings2 size={13} />
          </button>
        </div>
      </div>

      <div className="sakura-card-body">
        {/* 3-way Engine Selector */}
        <div className="engine-tabs" role="tablist" aria-label="Select chess engine">
          <button
            type="button"
            role="tab"
            aria-selected={config.backend === 'shinsou-wasm'}
            className={`engine-tab${config.backend === 'shinsou-wasm' ? ' active' : ''}`}
            onClick={() => onSwitchBackend('shinsou-wasm')}
          >
            <span className="engine-tab-name">Shinsou</span>
            <span className="engine-tab-sub">shinsou/ WASM</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={config.backend === 'stockfish-19-wasm'}
            className={`engine-tab${config.backend === 'stockfish-19-wasm' ? ' active' : ''}`}
            onClick={() => onSwitchBackend('stockfish-19-wasm')}
          >
            <span className="engine-tab-name">Stockfish 19</span>
            <span className="engine-tab-sub">Browser WASM</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={config.backend === 'local-uci'}
            className={`engine-tab${config.backend === 'local-uci' ? ' active' : ''}`}
            onClick={() => onSwitchBackend('local-uci')}
          >
            <span className="engine-tab-name">Local UCI</span>
            <span className="engine-tab-sub">.exe / Bridge</span>
          </button>
        </div>

        {/* Status & Telemetry */}
        <div className="engine-status-row">
          <span className="status-pill">
            <span className={`status-dot ${status}`} />
            <span>{engineLabel}</span>
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.73rem' }}>
            {statusLabel}
            {nps ? ` • ${formatCompactNum(nps)} n/s` : ''}
            {!nps && nodes ? ` • ${formatCompactNum(nodes)} nodes` : ''}
          </span>
        </div>

        {/* Engine depth / MultiPV controls */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: config.backend === 'shinsou-wasm' ? '1fr 1fr' : '1fr 1fr',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
            <span>
              Depth:{' '}
              <strong style={{ color: 'var(--sakura-200)', fontFamily: 'var(--font-mono)' }}>
                {config.depth}
              </strong>
            </span>
            <input
              type="range"
              min={6}
              max={30}
              value={config.depth}
              onChange={(e) => onUpdateConfig({ depth: Number(e.target.value) })}
              style={{ accentColor: 'var(--sakura-500)' }}
            />
          </label>

          {config.backend === 'shinsou-wasm' ? (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
              <span>
                Think Time:{' '}
                <strong style={{ color: 'var(--sakura-200)', fontFamily: 'var(--font-mono)' }}>
                  {(config.shinsouTimeMs / 1000).toFixed(1)}s
                </strong>
              </span>
              <input
                type="range"
                min={500}
                max={20000}
                step={500}
                value={config.shinsouTimeMs}
                onChange={(e) => onUpdateConfig({ shinsouTimeMs: Number(e.target.value) })}
                style={{ accentColor: 'var(--sakura-500)' }}
              />
            </label>
          ) : (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
              <span>
                Lines (MultiPV):{' '}
                <strong style={{ color: 'var(--sakura-200)', fontFamily: 'var(--font-mono)' }}>
                  {config.multiPv}
                </strong>
              </span>
              <input
                type="range"
                min={1}
                max={4}
                value={config.multiPv}
                onChange={(e) => onUpdateConfig({ multiPv: Number(e.target.value) })}
                style={{ accentColor: 'var(--sakura-500)' }}
              />
            </label>
          )}
        </div>

        {/* Error banner (with quick bridge setup button when local-uci fails) */}
        {errorMessage && (
          <div className="alert-banner error">
            <div>{errorMessage}</div>
            {config.backend === 'local-uci' && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 8 }}
                onClick={onOpenLocalSettings}
              >
                <Terminal size={13} />
                <span>Configure Local UCI Bridge</span>
              </button>
            )}
          </div>
        )}

        {/* Principal Variation Lines */}
        <div className="pv-list">
          {lines.length === 0 ? (
            <div
              style={{
                fontSize: '0.77rem',
                color: 'var(--text-muted)',
                padding: '6px 4px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Layers size={13} />
              <span>
                {liveEnabled
                  ? 'Waiting for evaluation lines…'
                  : 'Live engine paused — click Live On to evaluate.'}
              </span>
            </div>
          ) : (
            lines.map((line) => {
              const whiteAdv =
                line.score.mate !== null ? line.score.mate >= 0 : line.score.cp >= 0;
              const topUci = line.pvUci[0];
              return (
                <button
                  key={line.multipv}
                  type="button"
                  className="pv-row"
                  onClick={() => topUci && onPlayPvMove(topUci)}
                  title="Click to play the top move of this line"
                >
                  <span className={`pv-score ${whiteAdv ? 'white-adv' : 'black-adv'}`}>
                    {formatEvalScore(line.score)}
                  </span>
                  <span className="pv-moves">
                    {line.pvSan.length > 0 ? line.pvSan.slice(0, 8).join(' ') : line.pvUci.join(' ')}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
};
