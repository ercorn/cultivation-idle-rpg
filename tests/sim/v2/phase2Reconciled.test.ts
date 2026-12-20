import { describe, expect, it } from 'vitest';
import { TerrainId } from '../../../src/sim/data/v2/surfaces';
import { StatusBit, spawnEntity } from '../../../src/sim/entities/entityTable';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { migrateWorldState, serializeWorldState } from '../../../src/sim/v2/migrate';
import { stepWorldOffline } from '../../../src/sim/v2/offline';
import { createInitialWorldState } from '../../../src/sim/v2/state';
import { stepTurn } from '../../../src/sim/v2/turn';
import { getOrCreateChunk, worldToChunk } from '../../../src/sim/world/chunk';

describe('v2 Phase 2 Reconciled Systems', () => {
  it('ISSTH: Wind Pennant boosts movement at Mortal realm and breakthrough sets foundationQuality', () => {
    let state = createInitialWorldState(101, 1000);
    const startMove = state.turnEconomy.movePoints;
    state = stepTurn(state, { type: 'USE_ITEM', itemId: 'wind_pennant' });
    expect(state.turnEconomy.movePoints).toBe(startMove + 3);

    // Raise comprehension to threshold (Mortal -> Qi Condensation requires 20 in REALMS_V2[1] or 55)
    state = {
      ...state,
      cultivator: {
        ...state.cultivator,
        comprehension: state.cultivator.comprehensionCap,
      },
    };
    const next = stepTurn(state, { type: 'ATTEMPT_BREAKTHROUGH' } as never);
    expect(next.cultivator.realmIndex).toBe(1);
    expect((next.cultivator as { foundationQuality: number }).foundationQuality).toBeGreaterThan(0);
    expect(next.entities.slots[0]!.qiCap).toBeGreaterThan(state.entities.slots[0]!.qiCap);
    expect(next.cultivator.lifespanYears).toBeGreaterThan(state.cultivator.lifespanYears);
    validateWorldState(next);
  });

  it('AWE: Undying slip unlocks body_tempering & emperor_fist with backlash, evolution, and sky vortex anomaly', () => {
    let state = createInitialWorldState(202, 1000);
    const p = state.entities.slots[0]!;
    const spawned = spawnEntity(state.entities, {
      kind: 'spirit_boar',
      faction: 'beast',
      wx: p.wx + 1,
      wy: p.wy,
      hp: 80,
      maxHp: 80,
      qi: 0,
      qiCap: 0,
      stamina: 50,
      maxStamina: 50,
      atk: 4,
      def: 1,
      speed: 8,
      ownerSlot: null,
    });
    state = {
      ...state,
      entities: spawned!.table,
    };

    state = stepTurn(state, { type: 'USE_ITEM', itemId: 'undying_skin_slip' });
    expect(state.camp.discoveredPractices).toContain('body_tempering');
    expect(state.cultivator.knownAbilities).toContain('emperor_fist');

    // Cast emperor_fist -> heavy damage + backlash (hp < maxHp, Wounded bit, stamina drain)
    const afterFist = stepTurn(state, {
      type: 'USE_ABILITY',
      abilityId: 'emperor_fist',
      targetWx: p.wx + 1,
      targetWy: p.wy,
    });
    const pAfter = afterFist.entities.slots[0]!;
    expect(pAfter.hp).toBeLessThan(p.hp);
    expect(pAfter.hp).toBeGreaterThanOrEqual(1);
    expect((pAfter.statusMask & StatusBit.Wounded) !== 0).toBe(true);
    expect(pAfter.stamina).toBeLessThan(p.stamina);
    expect(afterFist.entities.slots[spawned!.slotIndex]!.hp).toBeLessThan(80);

    // Offline body_tempering advances bodyStage and spawns causal WorldAnomaly
    const campState = stepTurn(state, { type: 'SET_CAMP_PRACTICE', practiceId: 'body_tempering' });
    const offline = stepWorldOffline(campState, 24 * 3600);
    expect((offline.state.cultivator as { bodyStage: number }).bodyStage).toBeGreaterThan(0);
    expect(offline.state.weather.activeAnomaly).not.toBeNull();

    // At bodyStage >= 3, using emperor_fist evolves it into sovereign_fist
    const readyToEvolve = {
      ...afterFist,
      turnEconomy: { ...afterFist.turnEconomy, hasAction: true },
      cultivator: {
        ...afterFist.cultivator,
        bodyStage: 3,
      } as typeof afterFist.cultivator,
    };
    const evolved = stepTurn(readyToEvolve, {
      type: 'USE_ABILITY',
      abilityId: 'emperor_fist',
      targetWx: p.wx + 1,
      targetWy: p.wy,
    });
    expect(evolved.cultivator.knownAbilities).toContain('sovereign_fist');
    expect(evolved.chronicle.some((e) => e.kind === 'discovery')).toBe(true);
  });

  it('LoTM: Seer Elixir raises instability & unlocks digest; acting ability advances digestion', () => {
    let state = createInitialWorldState(303, 1000);
    state = {
      ...state,
      inventory: {
        ...state.inventory,
        items: { ...state.inventory.items, seer_elixir: 1 },
      },
    };
    state = stepTurn(state, { type: 'USE_ITEM', itemId: 'seer_elixir' });
    expect(state.cultivator.instability).toBeGreaterThanOrEqual(25);
    expect(state.camp.discoveredPractices).toContain('digest');

    const beforeInstab = state.cultivator.instability;
    const afterObserve = stepTurn(state, { type: 'OBSERVE_TILE' } as never);
    expect((afterObserve.cultivator as { digestionProgress: number }).digestionProgress).toBeGreaterThan(0);
    expect(afterObserve.cultivator.instability).toBeLessThan(beforeInstab);
  });

  it('WMW & ToMA: Serpent bloodline grants swift innate spell + beast suppression; OBSERVE_TILE raises comprehension', () => {
    let state = createInitialWorldState(404, 1000);
    const p = state.entities.slots[0]!;
    const pos = worldToChunk(p.wx, p.wy);
    const ch = getOrCreateChunk(state.chunks, state.worldSeed, pos.cx, pos.cy);
    ch.terrain[pos.idx] = TerrainId.SpiritVein;

    const afterObs = stepTurn(state, { type: 'OBSERVE_TILE' } as never);
    expect(afterObs.cultivator.comprehension).toBeGreaterThan(state.cultivator.comprehension);
    expect(afterObs.protoSkills.observation.xp).toBeGreaterThan(0);

    const withVial = {
      ...afterObs,
      inventory: {
        ...afterObs.inventory,
        items: { ...afterObs.inventory.items, serpent_blood_vial: 1 },
      },
    };
    const awakened = stepTurn(withVial, { type: 'USE_ITEM', itemId: 'serpent_blood_vial' });
    expect((awakened.cultivator as { bloodlineId: string | null }).bloodlineId).toBe('kemoyin_serpent');
    expect((awakened.cultivator as { bloodlinePurity: number }).bloodlinePurity).toBeGreaterThanOrEqual(15);
    expect(awakened.cultivator.knownAbilities).toContain('serpent_gaze');
  });

  it('migrates legacy v2 saves missing Phase 2 fields cleanly', () => {
    const serialized = serializeWorldState(createInitialWorldState(505, 1000)) as unknown as Record<string, unknown>;
    const legacyCult = { ...(serialized.cultivator as Record<string, unknown>) };
    delete legacyCult.foundationQuality;
    delete legacyCult.bodyStage;
    delete legacyCult.bloodlineId;
    delete legacyCult.bloodlinePurity;
    delete legacyCult.digestionProgress;
    const legacy = { ...serialized, cultivator: legacyCult };

    const migrated = migrateWorldState(legacy);
    expect((migrated.cultivator as { foundationQuality: number }).foundationQuality).toBe(0);
    expect((migrated.cultivator as { bodyStage: number }).bodyStage).toBe(0);
    expect((migrated.cultivator as { bloodlinePurity: number }).bloodlinePurity).toBe(0);
    expect((migrated.cultivator as { digestionProgress: number }).digestionProgress).toBe(0);
    validateWorldState(migrated);
  });
});
