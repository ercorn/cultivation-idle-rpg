import { getRealmDef, getSubStageLabel } from '../../sim/data/realms';
import type { GameState } from '../../sim/state';

interface HeaderStripProps {
  state: GameState;
}

export function HeaderStrip({ state }: HeaderStripProps) {
  const c = state.cultivator;
  const realm = getRealmDef(c.realmIndex);
  const subLabel = getSubStageLabel(c.realmIndex, c.subStage);
  const stability = Math.max(0, Math.round(100 - c.instability));
  const qiPct = Math.min(100, (c.qi / c.qiCap) * 100);
  const compPct = Math.min(100, (c.comprehension / c.comprehensionCap) * 100);

  return (
    <header className="sticky top-0 z-20 border-b border-ink-border bg-obsidian/95 px-3 py-2.5 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded border border-gold/40 bg-ink px-2 py-0.5 text-xs font-semibold text-gold">
              {realm.name} · {subLabel}
            </span>
            {c.foundationGrade !== 'none' && (
              <span className="rounded border border-jade/40 bg-ink px-2 py-0.5 text-[11px] capitalize text-jade">
                {c.foundationGrade} Foundation
              </span>
            )}
            {c.foundationWoundedTicks > 0 && (
              <span className="rounded border border-crimson/50 bg-crimson/15 px-2 py-0.5 text-[11px] text-crimson">
                Wounded ({Math.ceil(c.foundationWoundedTicks)}s)
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-parchment-muted">
            <span>
              Stones: <strong className="text-parchment">{state.inventory.spiritStones}</strong>
            </span>
            <span>
              Age:{' '}
              <strong className={c.ageYears >= c.lifespanYears ? 'text-crimson' : 'text-parchment'}>
                {c.ageYears.toFixed(1)}/{c.lifespanYears}y
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatBar
            label="HP"
            value={`${Math.floor(c.hp)}/${c.maxHp}`}
            pct={(c.hp / c.maxHp) * 100}
            barClass="bg-jade"
          />
          <StatBar
            label="Qi"
            value={`${Math.floor(c.qi)}/${c.qiCap}`}
            pct={qiPct}
            barClass="bg-gold"
          />
          <StatBar
            label="Comprehension"
            value={`${Math.floor(c.comprehension)}/${c.comprehensionCap}`}
            pct={compPct}
            barClass="bg-jade/80"
          />
          <StatBar
            label="Stability"
            value={`${stability}%`}
            pct={stability}
            barClass={c.instability >= 50 ? 'bg-crimson' : 'bg-parchment/70'}
          />
        </div>
      </div>
    </header>
  );
}

function StatBar({
  label,
  value,
  pct,
  barClass,
}: {
  label: string;
  value: string;
  pct: number;
  barClass: string;
}) {
  return (
    <div className="rounded border border-ink-border bg-ink px-2 py-1">
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="text-parchment-muted">{label}</span>
        <span className="font-mono text-parchment">{value}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-obsidian">
        <div
          className={`h-full transition-all duration-200 ${barClass}`}
          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        />
      </div>
    </div>
  );
}
