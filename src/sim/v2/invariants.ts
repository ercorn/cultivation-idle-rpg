import { REALMS_V2 } from '../data/v2/realms';
import { MAX_ENTITIES } from '../entities/entityTable';
import { assertSim } from '../invariants';
import { assertFiniteNonNegative } from '../invariantsHelpers';
import { MAX_CHRONICLE_ENTRIES, type WorldState } from './state';

export function validateWorldState(state: WorldState): void {
  assertSim(state.version === 2, 'invalid v2 version');
  assertSim(Number.isInteger(state.worldSeed) && state.worldSeed > 0, 'worldSeed must be > 0');
  assertSim(Number.isInteger(state.rngState) && state.rngState > 0, 'rngState must be > 0');
  assertFiniteNonNegative(state.worldTick, 'worldTick');
  assertFiniteNonNegative(state.lastSavedAtMs, 'lastSavedAtMs');

  const c = state.cultivator;
  assertFiniteNonNegative(c.ageYears, 'ageYears');
  assertSim(Number.isFinite(c.lifespanYears) && c.lifespanYears > 0, 'lifespanYears must be > 0');
  assertSim(c.ageYears <= c.lifespanYears + 1e-6, 'ageYears cannot exceed lifespanYears');
  assertSim(
    Number.isInteger(c.realmIndex) && c.realmIndex >= 0 && c.realmIndex < REALMS_V2.length,
    'realmIndex out of bounds',
  );
  assertFiniteNonNegative(c.comprehension, 'comprehension');
  assertSim(c.comprehension <= c.comprehensionCap + 1e-6, 'comprehension exceeds cap');
  assertSim(c.instability >= 0 && c.instability <= 100, 'instability out of [0,100]');
  assertFiniteNonNegative(c.hunger, 'hunger');
  assertSim(c.hunger <= c.maxHunger + 1e-6, 'hunger exceeds maxHunger');
  assertFiniteNonNegative(c.weaponDurability, 'weaponDurability');
  assertFiniteNonNegative(c.armorDurability, 'armorDurability');

  assertSim(state.entities.slots.length === MAX_ENTITIES, 'entity slots length mismatch');
  const player = state.entities.slots[0];
  assertSim(player !== null && player !== undefined, 'player slot 0 missing');
  assertFiniteNonNegative(player.hp, 'player.hp');
  assertSim(player.hp <= player.maxHp + 1e-6, 'player.hp exceeds maxHp');
  assertFiniteNonNegative(player.stamina, 'player.stamina');
  assertSim(player.stamina <= player.maxStamina + 1e-6, 'player.stamina exceeds maxStamina');

  for (let i = 1; i < MAX_ENTITIES; i++) {
    const slot = state.entities.slots[i];
    if (slot) {
      assertFiniteNonNegative(slot.hp, `entity[${i}].hp`);
      assertSim(slot.hp <= slot.maxHp + 1e-6, `entity[${i}].hp exceeds maxHp`);
    }
  }

  assertFiniteNonNegative(state.inventory.spiritStones, 'spiritStones');
  for (const [id, qty] of Object.entries(state.inventory.items)) {
    assertSim(Number.isInteger(qty) && qty >= 0, `item ${id} invalid qty`);
  }
  assertSim(state.chronicle.length <= MAX_CHRONICLE_ENTRIES, 'chronicle exceeds max entries');
}
