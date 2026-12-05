import { BODY_VOLUMES, getBodyRankXpRequired } from '../../sim/data/body';
import type { GameAction } from '../../sim/dispatch';
import type { BodyVolumeId, GameState } from '../../sim/state';

interface BodyBloodTabProps {
  state: GameState;
  send: (action: GameAction) => void;
}

const VOLUME_ORDER: readonly BodyVolumeId[] = ['skin', 'strength', 'tendons', 'bones', 'blood'];

export function BodyBloodTab({ state, send }: BodyBloodTabProps) {
  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-ink-border bg-ink p-4">
        <h2 className="mb-1 text-sm font-semibold tracking-wide text-gold uppercase">
          The Undying Codex (5-Part Body Tempering)
        </h2>
        <p className="mb-4 text-xs text-parchment-muted">
          Refine flesh, tendons, bones, and blood using Spirit Stones and Feral Beast Cores.
        </p>

        <div className="grid gap-3 md:grid-cols-2">
          {VOLUME_ORDER.map((volId) => {
            const def = BODY_VOLUMES[volId];
            const prog = state.body[volId];
            const req = getBodyRankXpRequired(volId, prog.rank);
            const isTraining =
              state.idle.activity === 'temper_body' && (state.idle.targetId ?? 'skin') === volId;
            const pct = Math.min(100, (prog.xp / req) * 100);

            return (
              <div
                key={volId}
                className={`rounded border p-3 ${
                  isTraining ? 'border-jade bg-jade/10' : 'border-ink-border bg-obsidian/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-parchment">
                      {def.name} <span className="text-gold">Rank {prog.rank}</span>
                    </div>
                    <div className="text-xs text-jade">{def.focusLabel}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      send({ type: 'SET_ACTIVITY', activity: 'temper_body', targetId: volId })
                    }
                    className="rounded border border-jade/60 px-2.5 py-1 text-xs font-medium text-jade"
                  >
                    {isTraining ? 'Training...' : 'Train'}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-parchment-muted">{def.description}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-parchment-muted">
                  <span>
                    XP: {Math.floor(prog.xp)} / {req}
                  </span>
                  <span>
                    Rank-up cost: {def.stoneCostPerStep} Stones, {def.coreCostPerRank} Cores
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-obsidian">
                  <div className="h-full bg-jade" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-ink-border bg-ink/70 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-parchment">Bloodline Synthesis</h3>
            <span className="rounded border border-gold/40 px-2 py-0.5 text-[10px] text-gold">
              Phase 2 Preview
            </span>
          </div>
          <p className="mt-1.5 text-xs text-parchment-muted">
            Extract primordial beast essences, shatter Blood Shackles, and awaken instant-cast Innate Spells.
          </p>
        </div>

        <div className="rounded-lg border border-ink-border bg-ink/70 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-parchment">Mystic Pathways &amp; Digestion</h3>
            <span className="rounded border border-gold/40 px-2 py-0.5 text-[10px] text-gold">
              Phase 2 Preview
            </span>
          </div>
          <p className="mt-1.5 text-xs text-parchment-muted">
            Discover Sequence Potions in Ancient Ruins and digest their Residual Will through matching actions.
          </p>
        </div>
      </section>
    </div>
  );
}
