import { useEffect, useState } from 'react';
import type { WorldState } from '../../sim/v2/state';
import { exportWorldString, importWorldString } from '../../storage/exportImport';
import { synthAudio } from '../audio/synthAudio';
import type { SpeedMultiplier } from '../useWorldEngine';

interface SettingsModalProps {
  world: WorldState;
  reducedMotion: boolean;
  speedMultiplier: SpeedMultiplier;
  onToggleReducedMotion: (next: boolean) => void;
  onChangeSpeed: (next: SpeedMultiplier) => void;
  onReplaceWorld: (next: WorldState) => void;
  onResetWorld: () => void;
  onClose: () => void;
}

const SPEED_OPTIONS: readonly SpeedMultiplier[] = [0.5, 1, 2];

export function SettingsModal({
  world,
  reducedMotion,
  speedMultiplier,
  onToggleReducedMotion,
  onChangeSpeed,
  onReplaceWorld,
  onResetWorld,
  onClose,
}: SettingsModalProps) {
  const [saveString, setSaveString] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [muted, setMuted] = useState(() => synthAudio.isMuted());
  const [masterVol, setMasterVol] = useState(0.75);
  const [sfxVol, setSfxVol] = useState(0.7);
  const [uiVol, setUiVol] = useState(0.55);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleExport = () => {
    try {
      setImportError(null);
      setSaveString(exportWorldString(world));
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to export save');
    }
  };

  const handleImport = () => {
    try {
      const parsed = importWorldString(saveString);
      setImportError(null);
      onReplaceWorld(parsed);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Invalid save string');
    }
  };

  const handleMuteToggle = (next: boolean) => {
    setMuted(next);
    synthAudio.setMuted(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-md space-y-3 rounded border border-ink-border bg-obsidian p-4 text-xs text-parchment shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-ink-border pb-2">
          <h2 id="settings-modal-title" className="text-sm font-semibold text-gold">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-ink-border px-2 py-0.5 text-[11px] text-parchment-muted hover:text-parchment"
          >
            Close
          </button>
        </div>

        <div className="space-y-2 rounded border border-ink-border bg-ink p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-medium text-parchment">Pace</span>
            <div className="flex gap-1">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChangeSpeed(opt)}
                  className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                    speedMultiplier === opt
                      ? 'border-gold bg-gold/20 text-gold'
                      : 'border-ink-border bg-obsidian text-parchment-muted hover:text-parchment'
                  }`}
                >
                  {opt}×
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between pt-1">
            <span className="font-medium text-parchment">Reduced Motion</span>
            <input
              type="checkbox"
              aria-label="Reduced Motion"
              checked={reducedMotion}
              onChange={(e) => onToggleReducedMotion(e.target.checked)}
              className="accent-jade"
            />
          </label>
        </div>

        <div className="space-y-2 rounded border border-ink-border bg-ink p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-parchment">Audio</span>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-parchment-muted">
              <input
                type="checkbox"
                aria-label="Mute Audio"
                checked={muted}
                onChange={(e) => handleMuteToggle(e.target.checked)}
                className="accent-gold"
              />
              Mute
            </label>
          </div>
          <VolumeSlider
            label="Master"
            value={masterVol}
            onChange={(v) => {
              setMasterVol(v);
              synthAudio.setVolume('master', v);
            }}
          />
          <VolumeSlider
            label="SFX"
            value={sfxVol}
            onChange={(v) => {
              setSfxVol(v);
              synthAudio.setVolume('sfx', v);
            }}
          />
          <VolumeSlider
            label="UI"
            value={uiVol}
            onChange={(v) => {
              setUiVol(v);
              synthAudio.setVolume('ui', v);
            }}
          />
        </div>

        <div className="space-y-1.5 rounded border border-ink-border bg-ink p-2.5">
          <div className="font-semibold text-parchment">Export / Import (CIRPG2:)</div>
          <textarea
            value={saveString}
            onChange={(e) => setSaveString(e.target.value)}
            rows={2}
            placeholder="Paste CIRPG2: save string..."
            className="w-full rounded border border-ink-border bg-obsidian p-1.5 font-mono text-[11px] text-parchment"
          />
          {importError && <p className="text-[11px] text-crimson">{importError}</p>}
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button
              type="button"
              onClick={handleExport}
              className="rounded border border-jade/50 px-2 py-1 text-[11px] text-jade hover:bg-jade/10"
            >
              Export Save
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="rounded border border-gold/50 px-2 py-1 text-[11px] text-gold hover:bg-gold/10"
            >
              Import Save
            </button>
            <button
              type="button"
              onClick={() => {
                onResetWorld();
                onClose();
              }}
              className="ml-auto rounded border border-crimson/50 px-2 py-1 text-[11px] text-crimson hover:bg-crimson/10"
            >
              Reset World
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function VolumeSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-[11px] text-parchment-muted">
      <span className="w-12">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 accent-jade"
      />
      <span className="w-8 text-right font-mono">{Math.round(value * 100)}%</span>
    </label>
  );
}
