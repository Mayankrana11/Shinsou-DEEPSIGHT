import React from 'react';
import { Palette, X } from 'lucide-react';
import { useNativeDialog } from '@/hooks/useNativeDialog';
import {
  ASSET_SLOT_SPECS,
  BOARD_THEMES,
  PIECE_SETS,
  type BoardThemeId,
  type PieceSetId,
} from '@/theme/assets';

interface ThemeModalProps {
  isOpen: boolean;
  boardThemeId: BoardThemeId;
  pieceSetId: PieceSetId;
  showArrows: boolean;
  onChangeBoardTheme: (id: BoardThemeId) => void;
  onChangePieceSet: (id: PieceSetId) => void;
  onToggleShowArrows: () => void;
  onClose: () => void;
}

export const ThemeModal: React.FC<ThemeModalProps> = ({
  isOpen,
  boardThemeId,
  pieceSetId,
  showArrows,
  onChangeBoardTheme,
  onChangePieceSet,
  onToggleShowArrows,
  onClose,
}) => {
  const dialogRef = useNativeDialog(isOpen, onClose);

  return (
    <dialog
      ref={dialogRef}
      className="sakura-dialog"
      aria-labelledby="theme-dialog-title"
      closedby="any"
    >
      <div className="dialog-header">
        <h1 id="theme-dialog-title">
          <Palette size={17} />
          <span>Sakura Theme & Visual Assets</span>
        </h1>
        <button
          type="button"
          className="btn btn-icon btn-sm"
          aria-label="Close theme dialog"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>

      <div className="dialog-body">
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--sakura-200)', marginBottom: 8 }}>
            2D Board Palette
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            {Object.values(BOARD_THEMES).map((theme) => (
              <button
                key={theme.id}
                type="button"
                className={`engine-tab${boardThemeId === theme.id ? ' active' : ''}`}
                style={{ flexDirection: 'row', justifyContent: 'flex-start', padding: '9px 10px', gap: 10 }}
                onClick={() => onChangeBoardTheme(theme.id)}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 5,
                    overflow: 'hidden',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gridTemplateRows: '1fr 1fr',
                    border: '1px solid rgba(255,255,255,0.2)',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ background: theme.lightSquare }} />
                  <span style={{ background: theme.darkSquare }} />
                  <span style={{ background: theme.darkSquare }} />
                  <span style={{ background: theme.lightSquare }} />
                </div>
                <div style={{ textAlign: 'left' }}>
                  <div className="engine-tab-name">{theme.name}</div>
                  <div className="engine-tab-sub">{theme.japaneseLabel}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--sakura-200)', marginBottom: 6 }}>
            2D Piece Set
          </div>
          <select
            className="field-select"
            value={pieceSetId}
            onChange={(e) => onChangePieceSet(e.target.value as PieceSetId)}
          >
            {Object.values(PIECE_SETS).map((set) => (
              <option key={set.id} value={set.id}>
                {set.name}
              </option>
            ))}
          </select>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.83rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={showArrows}
            onChange={onToggleShowArrows}
            style={{ accentColor: 'var(--sakura-500)' }}
          />
          <span>Show Engine Evaluation Arrows on 2D Board</span>
        </label>

        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--sakura-200)', marginBottom: 6 }}>
            Custom 2D Visual Asset Slots (see <code>docs/ASSET_SPEC.md</code>)
          </div>
          <div style={{ maxHeight: 190, overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 6 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.73rem' }}>
              <thead>
                <tr style={{ background: 'rgba(244,151,182,0.08)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 8px' }}>Slot</th>
                  <th style={{ padding: '6px 8px' }}>Dimensions</th>
                  <th style={{ padding: '6px 8px' }}>Ratio</th>
                  <th style={{ padding: '6px 8px' }}>Format</th>
                </tr>
              </thead>
              <tbody>
                {ASSET_SLOT_SPECS.map((slot) => (
                  <tr key={slot.key} style={{ borderTop: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '5px 8px' }}>{slot.label}</td>
                    <td style={{ padding: '5px 8px', fontFamily: 'var(--font-mono)' }}>
                      {slot.width}×{slot.height}
                    </td>
                    <td style={{ padding: '5px 8px', fontFamily: 'var(--font-mono)' }}>{slot.aspectRatio}</td>
                    <td style={{ padding: '5px 8px', color: 'var(--text-muted)' }}>{slot.format}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
};
