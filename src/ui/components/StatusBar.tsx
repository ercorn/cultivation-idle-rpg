import { useMemo } from 'react';
import { BIOMES_TABLE } from '../../sim/data/v2/biomes';
import { REALMS_V2 } from '../../sim/data/v2/realms';
import { getEfficiencyPct } from '../../sim/entities/skills';
import type { WorldState } from '../../sim/v2/state';
import { getMacroRegionSummary, getOrBuildMacroAtlas } from '../../sim/v3/worldBridge';

interface StatusBarProps {
  world: WorldState;
}

function computePowerRank(world: WorldState): number {
  const realm = REALMS_V2[world.cultivator.realmIndex] ?? REALMS_V2[0]!;
  const skillSum = Object.values(world.protoSkills).reduce((acc, s) => acc + s.rank, 0);
  const reduction = world.cultivator.comprehension * 150 + skillSum * 420;
  return Math.max(1, realm.powerRankBase - reduction);
}

export function StatusBar({ world }: StatusBarProps) {
  const player = world.entities.slots[0]!;
  const realm = REALMS_V2[world.cultivator.realmIndex] ?? REALMS_V2[0]!;
  const effPct = getEfficiencyPct(player.stamina, player.maxStamina, world.protoSkills.famine.rank);
  const powerRank = computePowerRank(world);
  const atlas = useMemo(() => getOrBuildMacroAtlas(world.worldSeed), [world.worldSeed]);
  const region = useMemo(
    () => getMacroRegionSummary(atlas, player.wx, player.wy),
    [atlas, player.wx, player.wy],
  );
  const regionDist = region.nearestSite
    ? Math.round(
        Math.hypot(region.nearestSite.mx - region.mx, region.nearestSite.my - region.my),
      )
    : null;
  const tacticalBiomeName = BIOMES_TABLE[region.tacticalBiome]?.name ?? 'Wilds';

  return (
    <header className="sticky top-0 z-20 border-b border-ink-border bg-obsidian/95 px-3 py-2 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-gold/40 bg-ink px-2 py-0.5 font-semibold text-gold">
              {realm.name}
            </span>
            <span className="font-mono text-parchment-muted">
              Power Rank <strong className="text-parchment">#{powerRank.toLocaleString()}</strong>
            </span>
            <span className="rounded border border-ink-border bg-ink px-2 py-0.5 text-parchment-muted">
              {world.weather.kind} · {world.weather.temperatureC}°C
            </span>
            {world.currentPlane === 0 && region.nearestSite && (
              <span className="rounded border border-jade/30 bg-ink px-2 py-0.5 text-[11px] text-jade">
                {tacticalBiomeName} · {region.nearestSite.name} ({regionDist}m)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 font-mono text-parchment-muted">
            <span>
              Age{' '}
              <strong className="text-parchment">
                {world.cultivator.ageYears.toFixed(1)}/{world.cultivator.lifespanYears}y
              </strong>
            </span>
            <span>
              Turn <strong className="text-parchment">{world.worldTick}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-6">
          <MetricPill label="HP" value={`${player.hp}/${player.maxHp}`} tone="text-jade" />
          <MetricPill label="Qi" value={`${player.qi}/${player.qiCap}`} tone="text-gold" />
          <MetricPill
            label="Stamina"
            value={`${player.stamina}/${player.maxStamina}`}
            tone="text-parchment"
          />
          <MetricPill
            label="eff%"
            value={`${effPct}%`}
            tone={effPct < 60 ? 'text-crimson' : 'text-jade'}
          />
          <MetricPill
            label="Hunger"
            value={`${world.cultivator.hunger}/${world.cultivator.maxHunger}`}
            tone={world.cultivator.hunger <= 20 ? 'text-crimson' : 'text-parchment-muted'}
          />
          <MetricPill
            label="Comp / Inst"
            value={`${world.cultivator.comprehension} / ${world.cultivator.instability}%`}
            tone={world.cultivator.instability >= 50 ? 'text-crimson' : 'text-gold'}
          />
        </div>
      </div>
    </header>
  );
}

function MetricPill({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="flex items-center justify-between rounded border border-ink-border bg-ink px-2 py-1">
      <span className="text-parchment-muted">{label}</span>
      <span className={`font-mono font-semibold ${tone}`}>{value}</span>
    </div>
  );
}
