import { useState } from 'react';
import type { GameAction } from '../../sim/dispatch';
import type { GameState } from '../../sim/state';
import { exportSaveString, importSaveString } from '../../storage/exportImport';

interface DaoLogTabProps {
  state: GameState;
  send: (action: GameAction) => void;
  replaceState: (next: GameState) => void;
}

export function DaoLogTab({ state, send, replaceState }: DaoLogTabProps) {
  const [saveText, setSaveText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleExport = () => {
    const encoded = exportSaveString(state);
    setSaveText(encoded);
    setStatusMsg('Exported current save string below.');
  };

  const handleImport = () => {
    try {
      const parsed = importSaveString(saveText);
      replaceState(parsed);
      setStatusMsg('Imported save successfully.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to import save');
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="space-y-4">
        <div className="rounded-lg border border-ink-border bg-ink p-4">
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-gold uppercase">
            Wheel of Samsara
          </h2>
          <p className="text-xs text-parchment-muted">
            Lives lived: <strong className="text-parchment">{state.samsara.lives}</strong> ·
            Permanent Dao Insights:{' '}
            <strong className="text-jade">{state.samsara.daoInsights}</strong> (+
            {state.samsara.daoInsights * 5}% Comprehension rate)
          </p>
          <p className="mt-2 text-xs text-parchment-muted">
            Reincarnating resets your realm, body, and bag, but preserves Dao Insights and discovered scriptures.
          </p>
          <button
            type="button"
            onClick={() => send({ type: 'TRIGGER_SAMSARA' })}
            className="mt-3 rounded border border-crimson/60 bg-crimson/15 px-3 py-1.5 text-xs font-semibold text-crimson"
          >
            Enter Samsara
          </button>
        </div>

        <div className="rounded-lg border border-ink-border bg-ink p-4">
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-gold uppercase">
            Save Export &amp; Import
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="rounded border border-jade/60 px-3 py-1 text-xs font-medium text-jade"
            >
              Export Save
            </button>
            <button
              type="button"
              onClick={handleImport}
              className="rounded border border-gold/60 px-3 py-1 text-xs font-medium text-gold"
            >
              Import Save
            </button>
          </div>
          <textarea
            value={saveText}
            onChange={(e) => setSaveText(e.target.value)}
            placeholder="Paste CIRPG1:... save string here"
            rows={3}
            className="mt-2 w-full rounded border border-ink-border bg-obsidian p-2 font-mono text-xs text-parchment"
          />
          {statusMsg && <p className="mt-1 text-xs text-jade">{statusMsg}</p>}
        </div>
      </section>

      <section className="rounded-lg border border-ink-border bg-ink p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-gold uppercase">
          Chronicle Log
        </h2>
        <div className="max-h-96 space-y-1.5 overflow-y-auto pr-1 text-xs">
          {[...state.log].reverse().map((entry, idx) => (
            <div
              key={`${entry.tick}-${idx}`}
              className={`rounded border border-ink-border/60 bg-obsidian/60 px-2.5 py-1.5 ${
                entry.kind === 'warning'
                  ? 'text-crimson'
                  : entry.kind === 'breakthrough'
                    ? 'text-gold'
                    : entry.kind === 'loot'
                      ? 'text-jade'
                      : 'text-parchment'
              }`}
            >
              <span className="mr-2 font-mono text-[10px] text-parchment-muted">
                [{Math.floor(entry.tick)}s]
              </span>
              {entry.message}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
