import { ALCHEMY_RECIPES, ITEMS_TABLE } from '../../sim/data/items';
import type { GameAction } from '../../sim/dispatch';
import type { GameState } from '../../sim/state';

interface AlchemyGearTabProps {
  state: GameState;
  send: (action: GameAction) => void;
}

export function AlchemyGearTab({ state, send }: AlchemyGearTabProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-lg border border-ink-border bg-ink p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-gold uppercase">
          Pill Furnace (Alchemy)
        </h2>
        <div className="space-y-3">
          {ALCHEMY_RECIPES.map((recipe) => {
            const active =
              state.idle.activity === 'alchemy' &&
              (state.idle.targetId ?? ALCHEMY_RECIPES[0]!.id) === recipe.id;
            const pct = active
              ? Math.min(100, (state.idle.progressSeconds / recipe.durationTicks) * 100)
              : 0;
            const canAfford =
              state.inventory.spiritStones >= recipe.spiritStoneCost &&
              recipe.ingredients.every(
                (ing) => (state.inventory.items[ing.itemId] ?? 0) >= ing.count,
              );

            return (
              <div
                key={recipe.id}
                className={`rounded border p-3 ${
                  active ? 'border-jade bg-jade/10' : 'border-ink-border bg-obsidian/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-parchment">{recipe.name}</div>
                    <div className="mt-0.5 text-[11px] text-parchment-muted">
                      Cost: {recipe.spiritStoneCost} Stones,{' '}
                      {recipe.ingredients
                        .map((i) => `${i.count}x ${ITEMS_TABLE[i.itemId]?.name ?? i.itemId}`)
                        .join(', ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() =>
                      send({ type: 'SET_ACTIVITY', activity: 'alchemy', targetId: recipe.id })
                    }
                    className="rounded border border-jade/60 px-2.5 py-1 text-xs font-medium text-jade disabled:opacity-40"
                  >
                    {active ? 'Brewing...' : 'Brew'}
                  </button>
                </div>
                {active && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-obsidian">
                    <div className="h-full bg-jade transition-all" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-lg border border-ink-border bg-ink p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-gold uppercase">
          Storage Pouch
        </h2>
        <div className="space-y-2">
          {Object.entries(ITEMS_TABLE).map(([id, def]) => {
            const qty = state.inventory.items[id] ?? 0;
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-2 rounded border border-ink-border bg-obsidian/60 px-3 py-2"
              >
                <div>
                  <div className="text-sm text-parchment">
                    {def.name} <span className="font-mono text-gold">x{qty}</span>
                  </div>
                  <div className="text-[11px] text-parchment-muted">{def.description}</div>
                </div>
                {def.category === 'pill' && (
                  <button
                    type="button"
                    disabled={qty <= 0 || state.expedition?.combat != null}
                    onClick={() => send({ type: 'CONSUME_PILL', itemId: id })}
                    className="shrink-0 rounded border border-gold/50 px-2.5 py-1 text-xs text-gold disabled:opacity-40"
                  >
                    {state.expedition?.combat != null ? 'In Combat' : 'Consume'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
