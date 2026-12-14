import React, { useRef, useState } from 'react';
import { FileUp, Globe, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { useNativeDialog } from '@/hooks/useNativeDialog';
import {
  fetchOnlineGame,
  parseFenInput,
  parsePgnInput,
  SAMPLE_OPERA_GAME_PGN,
  type ImportedGame,
} from '@/importers/gameImporters';

type ImportTab = 'fen' | 'pgn' | 'url';

interface ImportModalProps {
  isOpen: boolean;
  localBridgeUrl: string;
  onClose: () => void;
  onImport: (game: ImportedGame & { orientation?: 'w' | 'b' }) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  localBridgeUrl,
  onClose,
  onImport,
}) => {
  const dialogRef = useNativeDialog(isOpen, onClose);
  const [activeTab, setActiveTab] = useState<ImportTab>('pgn');
  const [fenText, setFenText] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [urlText, setUrlText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fenFileRef = useRef<HTMLInputElement>(null);
  const pgnFileRef = useRef<HTMLInputElement>(null);

  const handleFileRead = async (
    file: File | undefined,
    mode: 'fen' | 'pgn'
  ) => {
    if (!file) return;
    setError(null);
    try {
      const content = await file.text();
      if (mode === 'fen') {
        setFenText(content.trim());
        const imported = parseFenInput(content);
        onImport(imported);
        onClose();
      } else {
        setPgnText(content);
        const imported = parsePgnInput(content);
        onImport(imported);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read uploaded file.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      if (activeTab === 'fen') {
        const imported = parseFenInput(fenText);
        onImport(imported);
        onClose();
        return;
      }

      if (activeTab === 'pgn') {
        const imported = parsePgnInput(pgnText);
        onImport(imported);
        onClose();
        return;
      }

      setLoading(true);
      const imported = await fetchOnlineGame(urlText, { localBridgeUrl });
      onImport(imported);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import position or game.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="sakura-dialog"
      aria-labelledby="import-dialog-title"
      closedby="any"
    >
      <div className="dialog-header">
        <h1 id="import-dialog-title">
          <Upload size={17} />
          <span>Import Position or Game</span>
        </h1>
        <button
          type="button"
          className="btn btn-icon btn-sm"
          aria-label="Close import dialog"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="dialog-body">
        <div className="tab-strip" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pgn'}
            className={`tab-pill${activeTab === 'pgn' ? ' active' : ''}`}
            onClick={() => {
              setActiveTab('pgn');
              setError(null);
            }}
          >
            PGN Paste / File
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'fen'}
            className={`tab-pill${activeTab === 'fen' ? ' active' : ''}`}
            onClick={() => {
              setActiveTab('fen');
              setError(null);
            }}
          >
            FEN Paste / File
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'url'}
            className={`tab-pill${activeTab === 'url' ? ' active' : ''}`}
            onClick={() => {
              setActiveTab('url');
              setError(null);
            }}
          >
            Chess.com / Lichess URL
          </button>
        </div>

        {/* Hidden OS File Explorer inputs */}
        <input
          ref={fenFileRef}
          type="file"
          accept=".fen,.txt,text/plain"
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleFileRead(e.target.files?.[0], 'fen');
            e.target.value = '';
          }}
        />
        <input
          ref={pgnFileRef}
          type="file"
          accept=".pgn,.txt,application/x-chess-pgn,text/plain"
          style={{ display: 'none' }}
          onChange={(e) => {
            void handleFileRead(e.target.files?.[0], 'pgn');
            e.target.value = '';
          }}
        />

        {activeTab === 'fen' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <label htmlFor="fen-input" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Paste FEN string or upload a <code>.fen</code> / <code>.txt</code> file:
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => fenFileRef.current?.click()}
              >
                <FileUp size={13} />
                <span>Browse .fen File</span>
              </button>
            </div>

            <input
              id="fen-input"
              type="text"
              className="field-input"
              autoFocus
              placeholder="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
              value={fenText}
              onChange={(e) => setFenText(e.target.value)}
            />
          </div>
        )}

        {activeTab === 'pgn' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label htmlFor="pgn-input" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Paste PGN text or upload a <code>.pgn</code> file:
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setPgnText(SAMPLE_OPERA_GAME_PGN)}
                >
                  <Sparkles size={13} />
                  <span>Load Opera Game</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => pgnFileRef.current?.click()}
                >
                  <FileUp size={13} />
                  <span>Browse .pgn File</span>
                </button>
              </div>
            </div>

            <textarea
              id="pgn-input"
              className="field-textarea"
              autoFocus
              placeholder={'[Event "Casual Game"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 ...'}
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
            />
          </div>
        )}

        {activeTab === 'url' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label htmlFor="url-input" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Paste a public <strong>Lichess.org</strong> or <strong>Chess.com</strong> game link:
            </label>
            <input
              id="url-input"
              type="url"
              className="field-input"
              autoFocus
              placeholder="https://lichess.org/xxxxxxxx  or  https://www.chess.com/game/live/123456789"
              value={urlText}
              onChange={(e) => setUrlText(e.target.value)}
            />
            <div className="alert-banner info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 3 }}>
                <Globe size={13} />
                <span>Supported Online Links</span>
              </div>
              Lichess games load directly via the public Lichess Export API. Chess.com live/daily
              links load through the Vite dev proxy or the Local Bridge (<code>npm run bridge</code>).
            </div>
          </div>
        )}

        {error && <div className="alert-banner error">{error}</div>}

        <div className="dialog-footer" style={{ margin: '6px -20px -18px' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading && <Loader2 size={14} className="spin" />}
            <span>{loading ? 'Fetching Game…' : 'Load into Board'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
};
