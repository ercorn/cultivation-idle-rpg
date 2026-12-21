import { ABILITIES_TABLE } from '../../sim/data/v2/abilities';
import { ABILITIES_V3 } from '../../sim/data/v3/abilities';
import { REALMS_V2 } from '../../sim/data/v2/realms';
import { DISCOVERY_FLAGS, hasFlag } from '../../sim/v2/discovery';
import type { WorldState } from '../../sim/v2/state';
import type { PlayerTurnAction } from '../../sim/v2/turn';
import type { SpeedMultiplier } from '../useWorldEngine';

interface ActionBarProps {
  world: WorldState;
  armedAbilityId: string | null;
  onArmAbility: (abilityId: string | null) => void;
  onAction: (action: PlayerTurnAction) => void;
  speedMultiplier?: SpeedMultiplier;
  onChangeSpeed?: (next: SpeedMultiplier) => void;
  onStopWait?: () => void;
}

const SPEED_OPTIONS: readonly SpeedMultiplier[] = [0.5, 1, 2];

function hasNearbyHostile(world: WorldState): boolean {
  const player = world.entities.slots[0];
  if (!player) return false;
  for (let i = 1; i < world.entities.slots.length; i++) {
    const e = world.entities.slots[i];
    if (!e || e.hp <= 0) continue;
    if (e.faction === 'player' || e.faction === 'summon') continue;
    if (Math.max(Math.abs(e.wx - player.wx), Math.abs(e.wy - player.wy)) <= 5) {
      return true;
    }
  }
  return false;
}

export function ActionBar({
  world,
  armedAbilityId,
  onArmAbility,
  onAction,
  speedMultiplier = 1,
  onChangeSpeed,
  onStopWait,
}: ActionBarProps) {
  const player = world.entities.slots[0]!;
  const pathAwakened = hasFlag(world, DISCOVERY_FLAGS.PATH_AWAKENED);
  const combatEngaged = hasFlag(world, DISCOVERY_FLAGS.COMBAT_ENGAGED);
  const campLearned = hasFlag(world, DISCOVERY_FLAGS.CAMP_LEARNED);

  // Beat 1: hide abilities completely. Show learned abilities once PATH_AWAKENED,
  // or basic_strike when COMBAT_ENGAGED and a hostile is nearby.
  const visibleAbilities = pathAwakened
    ? world.cultivator.knownAbilities
        .map((id) => ABILITIES_TABLE[id])
        .filter((def): def is NonNullable<typeof def> => Boolean(def))
        .slice(0, 4)
    : combatEngaged && hasNearbyHostile(world) && ABILITIES_TABLE.basic_strike
      ? [ABILITIES_TABLE.basic_strike]
      : [];

  const handleStopWait = () => {
    onArmAbility(null);
    if (onStopWait) {
      onStopWait();
    } else {
      onAction({ type: 'WAIT' });
    }
  };

  return (
    <section className="rounded border border-ink-border bg-ink p-2.5">
      {armedAbilityId && (
        <div className="mb-2 flex items-center justify-between text-[11px] text-gold">
          <span>
            Targeting{' '}
            {armedAbilityId.startsWith('v3:')
              ? ABILITIES_V3[armedAbilityId.slice(3)]?.name ?? armedAbilityId.slice(3)
              : ABILITIES_TABLE[armedAbilityId]?.name ?? armedAbilityId}{' '}
            — tap tile
          </span>
          <button
            type="button"
            onClick={() => onArmAbility(null)}
            className="rounded border border-ink-border px-1.5 py-0.5 text-[10px] text-parchment-muted hover:text-parchment"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {visibleAbilities.map((ability, idx) => {
          const isArmed = armedAbilityId === ability.id;
          return (
            <button
              key={ability.id}
              type="button"
              onClick={() => {
                if (ability.range === 0) {
                  onArmAbility(null);
                  onAction({
                    type: 'USE_ABILITY',
                    abilityId: ability.id,
                    targetWx: player.wx,
                    targetWy: player.wy,
                  });
                } else {
                  onArmAbility(isArmed ? null : ability.id);
                }
              }}
              className={`rounded border px-2.5 py-1.5 text-xs transition ${
                isArmed
                  ? 'border-gold bg-gold/20 text-gold'
                  : 'border-ink-border bg-obsidian text-parchment hover:border-jade/60'
              }`}
            >
              <span className="mr-1 font-mono text-[10px] text-parchment-muted">[{idx + 1}]</span>
              {ability.name}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onAction({ type: 'FORAGE_TILE' })}
          className="rounded border border-jade/40 bg-obsidian px-2.5 py-1.5 text-xs text-jade hover:border-jade"
        >
          Forage
        </button>

        <button
          type="button"
          onClick={() => onAction({ type: 'OBSERVE_TILE' })}
          className="rounded border border-jade/30 bg-obsidian px-2.5 py-1.5 text-xs text-parchment hover:border-jade"
        >
          Observe
        </button>

        <button
          type="button"
          onClick={() => onAction({ type: 'WAIT' })}
          className="rounded border border-ink-border bg-obsidian px-2.5 py-1.5 text-xs text-parchment-muted hover:text-parchment"
        >
          Rest
        </button>

        {pathAwakened &&
          (() => {
            const nextRealm = REALMS_V2[world.cultivator.realmIndex + 1];
            const req = nextRealm
              ? Math.min(nextRealm.requiredComprehension, world.cultivator.comprehensionCap)
              : Infinity;
            if (!nextRealm || world.cultivator.comprehension < req) return null;
            return (
              <button
                type="button"
                onClick={() => onAction({ type: 'ATTEMPT_BREAKTHROUGH' })}
                className="rounded border border-gold bg-gold/20 px-2.5 py-1.5 text-xs font-semibold text-gold hover:bg-gold/30"
              >
                Breakthrough
              </button>
            );
          })()}

        {campLearned && (
          <button
            type="button"
            onClick={() => onAction({ type: 'SET_CAMP_HERE' })}
            className="rounded border border-ink-border bg-obsidian px-2.5 py-1.5 text-xs text-parchment-muted hover:text-parchment"
          >
            Set Camp
          </button>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <div className="flex items-center overflow-hidden rounded border border-ink-border bg-obsidian text-[11px]">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => onChangeSpeed?.(opt)}
                className={`px-2 py-1 font-mono transition ${
                  speedMultiplier === opt
                    ? 'bg-gold/20 text-gold'
                    : 'text-parchment-muted hover:text-parchment'
                }`}
              >
                {opt}×
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleStopWait}
            className="rounded border border-gold/50 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold hover:bg-gold/20"
          >
            Stop / Wait
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-1 text-[11px] sm:hidden">
        <span className="mr-1 text-parchment-muted">Step:</span>
        {(
          [
            ['←', -1, 0],
            ['↑', 0, -1],
            ['↓', 0, 1],
            ['→', 1, 0],
          ] as const
        ).map(([label, dx, dy]) => (
          <button
            key={label}
            type="button"
            onClick={() => onAction({ type: 'MOVE', dx, dy })}
            className="rounded border border-ink-border bg-obsidian px-2.5 py-1 font-mono text-parchment"
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
