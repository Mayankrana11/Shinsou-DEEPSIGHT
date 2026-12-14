import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Terminal, WifiOff, X } from 'lucide-react';
import { useNativeDialog } from '@/hooks/useNativeDialog';
import type { EngineConfig, LocalEngineProfile } from '@/types/engine';
import { probeLocalBridge } from '@/engines/localUciAdapter';

interface LocalEngineModalProps {
  isOpen: boolean;
  config: EngineConfig;
  onClose: () => void;
  onSaveAndConnect: (patch: Partial<EngineConfig>) => void;
}

export const LocalEngineModal: React.FC<LocalEngineModalProps> = ({
  isOpen,
  config,
  onClose,
  onSaveAndConnect,
}) => {
  const dialogRef = useNativeDialog(isOpen, onClose);
  const [bridgeUrl, setBridgeUrl] = useState(config.localBridgeUrl);
  const [selectedId, setSelectedId] = useState(config.localEngineId);
  const [customPath, setCustomPath] = useState(config.localCustomPath);
  const [threads, setThreads] = useState(config.threads);
  const [hashMb, setHashMb] = useState(config.hashMb);

  const [checking, setChecking] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState<boolean | null>(null);
  const [profiles, setProfiles] = useState<Array<LocalEngineProfile & { available?: boolean }>>([]);
  const [probeError, setProbeError] = useState<string | null>(null);

  const testBridge = async (urlToTest: string) => {
    setChecking(true);
    setProbeError(null);
    const res = await probeLocalBridge(urlToTest);
    setBridgeConnected(res.connected);
    setProfiles(res.engines as Array<LocalEngineProfile & { available?: boolean }>);
    if (!res.connected) {
      setProbeError(res.error || 'Could not reach bridge.');
    }
    setChecking(false);
  };

  useEffect(() => {
    if (isOpen) {
      setBridgeUrl(config.localBridgeUrl);
      setSelectedId(config.localEngineId);
      setCustomPath(config.localCustomPath);
      setThreads(config.threads);
      setHashMb(config.hashMb);
      void testBridge(config.localBridgeUrl);
    }
  }, [isOpen, config]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAndConnect({
      backend: 'local-uci',
      localBridgeUrl: bridgeUrl.trim() || 'ws://127.0.0.1:8787',
      localEngineId: selectedId,
      localCustomPath: customPath.trim(),
      threads,
      hashMb,
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="sakura-dialog"
      aria-labelledby="local-engine-title"
      closedby="any"
    >
      <div className="dialog-header">
        <h1 id="local-engine-title">
          <Terminal size={17} />
          <span>Local Engine (.exe / Custom UCI Bridge)</span>
        </h1>
        <button
          type="button"
          className="btn btn-icon btn-sm"
          aria-label="Close local engine dialog"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="dialog-body">
        <div className="alert-banner info">
          Standard browser sandboxes cannot execute local <code>.exe</code> binaries directly.
          Shinsou DeepSight includes a lightweight localhost-only UCI bridge (<code>127.0.0.1:8787</code>)
          that lets you run native <strong>Stockfish</strong>, <strong>Torch</strong>,{' '}
          <strong>Shinsou CLI</strong>, or any UCI engine at full CPU speed.
        </div>

        {/* Bridge URL & Test */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="bridge-url-input" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Local UCI Bridge WebSocket URL
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="bridge-url-input"
              type="text"
              className="field-input"
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              onClick={() => void testBridge(bridgeUrl)}
              disabled={checking}
              style={{ flexShrink: 0 }}
            >
              <RefreshCw size={13} />
              <span>{checking ? 'Testing…' : 'Test'}</span>
            </button>
          </div>
          {bridgeConnected === true && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.77rem', color: '#86efac' }}>
              <CheckCircle2 size={14} />
              <span>Bridge connected! {profiles.length} configured profile(s) discovered.</span>
            </div>
          )}
          {bridgeConnected === false && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.77rem', color: '#fca5a5' }}>
              <WifiOff size={14} />
              <span>{probeError || 'Bridge not running on localhost.'}</span>
            </div>
          )}
        </div>

        {/* Configured Engine Profiles */}
        {profiles.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor="local-profile-select" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Registered Engine Profile (<code>bridge/engines.local.json</code>)
            </label>
            <select
              id="local-profile-select"
              className="field-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              <option value="">— Use Custom Executable Path Below —</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.available ? '(Ready)' : '(Path missing)'}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Direct Custom Executable Path */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="custom-exe-path" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Direct Engine Executable Path (overrides profile if filled)
          </label>
          <input
            id="custom-exe-path"
            type="text"
            className="field-input"
            placeholder="C:\ChessEngines\stockfish\stockfish-windows-x86-64-avx2.exe"
            value={customPath}
            onChange={(e) => setCustomPath(e.target.value)}
          />
        </div>

        {/* Threads & Hash */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            <span>UCI Threads: <strong style={{ color: 'var(--sakura-200)' }}>{threads}</strong></span>
            <input
              type="range"
              min={1}
              max={32}
              value={threads}
              onChange={(e) => setThreads(Number(e.target.value))}
              style={{ accentColor: 'var(--sakura-500)' }}
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            <span>Hash Size (MB): <strong style={{ color: 'var(--sakura-200)' }}>{hashMb} MB</strong></span>
            <input
              type="range"
              min={16}
              max={2048}
              step={16}
              value={hashMb}
              onChange={(e) => setHashMb(Number(e.target.value))}
              style={{ accentColor: 'var(--sakura-500)' }}
            />
          </label>
        </div>

        {/* Setup Quickstart */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--sakura-200)' }}>
            Quick Local Bridge Setup
          </div>
          <pre className="code-block">{`# 1. Start the local UCI bridge in your Shinsou DeepSight folder:
npm run bridge

# 2. (Optional) Copy bridge/engines.example.json -> bridge/engines.local.json
#    and set paths to your stockfish.exe, torch.exe, or shinsou.exe.`}</pre>
        </div>

        <div className="dialog-footer" style={{ margin: '6px -20px -18px' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save & Connect Local Engine
          </button>
        </div>
      </form>
    </dialog>
  );
};
