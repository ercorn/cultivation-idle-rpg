import { describe, expect, it } from 'vitest';
import {
  DISCOVERY_FLAGS,
  computeAgeYears,
  deriveVeteranDiscoveryFlags,
  hasFlag,
  unlockFlag,
  type DiscoveryFlagId,
} from '../../../src/sim/v2/discovery';
import { validateWorldState } from '../../../src/sim/v2/invariants';
import { migrateWorldState, serializeWorldState } from '../../../src/sim/v2/migrate';
import { createInitialWorldState, type WorldState } from '../../../src/sim/v2/state';

const MINUTES_PER_YEAR = 525_600;

describe('DISCOVERY_FLAGS catalog', () => {
  it('defines all 26 exact DiscoveryFlagId constants from spec §3.1', () => {
    const expectedIds: DiscoveryFlagId[] = [
      'MORTAL_AWARENESS',
      'FIRST_HARDSHIP_SKILL',
      'FIRST_ANOMALY_SEEN',
      'FIRST_RUMOR_HEARD',
      'CAMP_LEARNED',
      'QI_SENSED',
      'APPRAISAL_SENSE',
      'LIFESPAN_AWARE',
      'EFFICIENCY_AWARE',
      'FIRST_MANUAL_FOUND',
      'PATH_AWAKENED',
      'FOUNDATION_AWARE',
      'DEVIATION_RISK_KNOWN',
      'COMBAT_ENGAGED',
      'CRAFTING_DISCOVERED',
      'FORMATION_DISCOVERED',
      'DIGESTION_AWARE',
      'BLOODLINE_AWAKENED',
      'LOCAL_LANDMARK_FOUND',
      'MAP_ACQUIRED',
      'NPC_NETWORK_KNOWN',
      'WORLD_ARCS_ACTIVE',
      'ASTRAL_PERCEPTION',
      'PLANE_BREACH_KNOWN',
      'POWER_RANK_KNOWN',
      'LEGACY_ARCHIVE_UNLOCKED',
    ];
    expect(Object.keys(DISCOVERY_FLAGS)).toHaveLength(26);
    expect(Object.values(DISCOVERY_FLAGS).sort()).toEqual([...expectedIds].sort());
  });
});

describe('unlockFlag & hasFlag', () => {
  it('unlocks a flag with worldMinutes timestamp, appends ChronicleEntry, and preserves COW purity', () => {
    const base = createInitialWorldState(1234);
    const state: WorldState = {
      ...base,
      worldMinutes: 90,
      discoveryFlags: undefined,
    };
    const prevChronicleLen = state.chronicle.length;

    expect(hasFlag(state, DISCOVERY_FLAGS.QI_SENSED)).toBe(false);

    const next = unlockFlag(state, DISCOVERY_FLAGS.QI_SENSED, 'You felt a thread of cold Qi.');
    expect(next).not.toBe(state);
    expect(hasFlag(state, DISCOVERY_FLAGS.QI_SENSED)).toBe(false);
    expect(state.discoveryFlags).toBeUndefined();
    expect(state.chronicle).toHaveLength(prevChronicleLen);

    expect(hasFlag(next, DISCOVERY_FLAGS.QI_SENSED)).toBe(true);
    expect(next.discoveryFlags?.[DISCOVERY_FLAGS.QI_SENSED]).toBe(90);
    expect(next.chronicle).toHaveLength(prevChronicleLen + 1);
    const entry = next.chronicle[next.chronicle.length - 1];
    expect(entry?.kind).toBe('discovery');
    expect(entry?.message).toBe('You felt a thread of cold Qi.');
    expect(entry?.worldMinutes).toBe(90);
  });

  it('defaults worldMinutes to 0 when unlocking on a state without worldMinutes', () => {
    const state = createInitialWorldState(1234);
    const next = unlockFlag(state, DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN, 'A stone hums softly.');
    expect(next.discoveryFlags?.[DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN]).toBe(0);
    expect(next.chronicle[next.chronicle.length - 1]?.worldMinutes).toBe(0);
  });

  it('is idempotent and returns the same state reference if flag is already unlocked', () => {
    const state: WorldState = {
      ...createInitialWorldState(1234),
      worldMinutes: 45,
      discoveryFlags: {},
    };
    const first = unlockFlag(state, DISCOVERY_FLAGS.CAMP_LEARNED, 'You bank the embers.');
    const later: WorldState = { ...first, worldMinutes: 500 };
    const second = unlockFlag(later, DISCOVERY_FLAGS.CAMP_LEARNED, 'Duplicate summary.');

    expect(second).toBe(later);
    expect(second.discoveryFlags?.[DISCOVERY_FLAGS.CAMP_LEARNED]).toBe(45);
    expect(second.chronicle).toHaveLength(first.chronicle.length);
  });
});

describe('computeAgeYears', () => {
  it('computes age from startingAgeYears and (worldMinutes - birthWorldMinutes) / 525_600', () => {
    const base = createInitialWorldState(1234);
    const state: WorldState = {
      ...base,
      worldMinutes: MINUTES_PER_YEAR * 2.5,
      cultivator: {
        ...base.cultivator,
        startingAgeYears: 16,
        birthWorldMinutes: 0,
      },
    };
    expect(computeAgeYears(state)).toBeCloseTo(18.5, 6);
  });

  it('supports reincarnation offset without rewinding worldMinutes', () => {
    const base = createInitialWorldState(1234);
    const reincarnated: WorldState = {
      ...base,
      worldMinutes: MINUTES_PER_YEAR * 101,
      cultivator: {
        ...base.cultivator,
        startingAgeYears: 16,
        birthWorldMinutes: MINUTES_PER_YEAR * 100,
      },
    };
    expect(computeAgeYears(reincarnated)).toBeCloseTo(17, 6);
  });

  it('falls back to ageYears when startingAgeYears is omitted and clamps at >= 0', () => {
    const base = createInitialWorldState(1234);
    const legacy: WorldState = {
      ...base,
      worldMinutes: 0,
      cultivator: {
        ...base.cultivator,
        ageYears: 42,
      },
    };
    expect(computeAgeYears(legacy)).toBe(42);

    const negative: WorldState = {
      ...base,
      worldMinutes: 0,
      cultivator: {
        ...base.cultivator,
        startingAgeYears: 1,
        birthWorldMinutes: MINUTES_PER_YEAR * 10,
      },
    };
    expect(computeAgeYears(negative)).toBe(0);
  });
});

describe('deriveVeteranDiscoveryFlags', () => {
  it('always sets MORTAL_AWARENESS and derives nothing else for a blank mortal state', () => {
    const base = createInitialWorldState(1234);
    const mortal: WorldState = {
      ...base,
      worldMinutes: 30,
      currentPlane: 0,
      generation: 1,
      legacyArchive: [],
      activeArcs: [],
      cultivator: {
        ...base.cultivator,
        realmIndex: 0,
        activePaths: [],
        knownAbilities: ['basic_strike'],
        bloodlineId: null,
        digestionProgress: 0,
      },
      notableNpcs: base.notableNpcs.map((n) => ({ ...n, memories: [] })),
    };

    const flags = deriveVeteranDiscoveryFlags(mortal);
    expect(Object.keys(flags)).toEqual([DISCOVERY_FLAGS.MORTAL_AWARENESS]);
    expect(flags[DISCOVERY_FLAGS.MORTAL_AWARENESS]).toBe(30);
  });

  it('derives all spec §3.1 rules accurately', () => {
    const base = createInitialWorldState(1234);
    const baseMortal: WorldState = {
      ...base,
      worldMinutes: 120,
      currentPlane: 0,
      generation: 1,
      legacyArchive: [],
      activeArcs: [],
      cultivator: {
        ...base.cultivator,
        realmIndex: 0,
        activePaths: [],
        knownAbilities: ['basic_strike'],
        bloodlineId: null,
        digestionProgress: 0,
      },
      notableNpcs: base.notableNpcs.map((n) => ({ ...n, memories: [] })),
    };

    // realmIndex >= 1 or activePaths.length > 0
    const pathFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      cultivator: { ...baseMortal.cultivator, activePaths: ['orthodox_qi'] },
    });
    for (const f of [
      DISCOVERY_FLAGS.QI_SENSED,
      DISCOVERY_FLAGS.APPRAISAL_SENSE,
      DISCOVERY_FLAGS.LIFESPAN_AWARE,
      DISCOVERY_FLAGS.EFFICIENCY_AWARE,
      DISCOVERY_FLAGS.PATH_AWAKENED,
      DISCOVERY_FLAGS.FOUNDATION_AWARE,
      DISCOVERY_FLAGS.DEVIATION_RISK_KNOWN,
      DISCOVERY_FLAGS.CAMP_LEARNED,
    ]) {
      expect(pathFlags[f]).toBe(120);
    }

    const realmFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      cultivator: { ...baseMortal.cultivator, realmIndex: 1 },
    });
    expect(realmFlags[DISCOVERY_FLAGS.QI_SENSED]).toBe(120);
    expect(realmFlags[DISCOVERY_FLAGS.PATH_AWAKENED]).toBe(120);

    // knownAbilities.length > 1
    const combatFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      cultivator: { ...baseMortal.cultivator, knownAbilities: ['basic_strike', 'shove'] },
    });
    expect(combatFlags[DISCOVERY_FLAGS.FIRST_MANUAL_FOUND]).toBe(120);
    expect(combatFlags[DISCOVERY_FLAGS.COMBAT_ENGAGED]).toBe(120);

    // bloodlineId !== null
    const bloodFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      cultivator: { ...baseMortal.cultivator, bloodlineId: 'azure_wolf' },
    });
    expect(bloodFlags[DISCOVERY_FLAGS.BLOODLINE_AWAKENED]).toBe(120);

    // digestionProgress > 0
    const digestFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      cultivator: { ...baseMortal.cultivator, digestionProgress: 12 },
    });
    expect(digestFlags[DISCOVERY_FLAGS.DIGESTION_AWARE]).toBe(120);

    // protoSkills xp > 0 or rank > 0
    const skillKey = Object.keys(baseMortal.protoSkills)[0] as keyof WorldState['protoSkills'];
    const skillFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      protoSkills: {
        ...baseMortal.protoSkills,
        [skillKey]: { rank: 0, xp: 5 },
      },
    });
    expect(skillFlags[DISCOVERY_FLAGS.FIRST_HARDSHIP_SKILL]).toBe(120);

    // activeArcs.length > 0
    const arcFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      activeArcs: [
        {
          id: 'arc-1',
          arcDefId: 'def-1',
          stageIndex: 0,
          elapsedHours: 0,
          mx: 10,
          my: 10,
        },
      ],
    });
    expect(arcFlags[DISCOVERY_FLAGS.WORLD_ARCS_ACTIVE]).toBe(120);

    // notableNpcs with memories
    const firstNpc = baseMortal.notableNpcs[0]!;
    const npcFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      notableNpcs: [
        {
          ...firstNpc,
          memories: [{ tick: 1, kind: 'greet', summary: 'Met at the gate.' }],
        },
      ],
    });
    expect(npcFlags[DISCOVERY_FLAGS.NPC_NETWORK_KNOWN]).toBe(120);

    // currentPlane > 0
    const planeFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      currentPlane: 1,
    });
    for (const f of [
      DISCOVERY_FLAGS.ASTRAL_PERCEPTION,
      DISCOVERY_FLAGS.PLANE_BREACH_KNOWN,
      DISCOVERY_FLAGS.POWER_RANK_KNOWN,
      DISCOVERY_FLAGS.MAP_ACQUIRED,
    ]) {
      expect(planeFlags[f]).toBe(120);
    }

    // legacyArchive.length > 0 || generation > 1
    const legacyGenFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      generation: 2,
    });
    expect(legacyGenFlags[DISCOVERY_FLAGS.LEGACY_ARCHIVE_UNLOCKED]).toBe(120);

    const legacyArcFlags = deriveVeteranDiscoveryFlags({
      ...baseMortal,
      legacyArchive: [
        {
          generation: 1,
          peakTier: 2,
          ageYears: 80,
          causeOfDeath: 'old age',
          finalWx: 0,
          finalWy: 0,
          primaryPath: 'orthodox_qi',
        },
      ],
    });
    expect(legacyArcFlags[DISCOVERY_FLAGS.LEGACY_ARCHIVE_UNLOCKED]).toBe(120);
  });
});

describe('migrateWorldState & serializeWorldState (v4 additive fields)', () => {
  it('preserves legacy ageYears: 42 as startingAgeYears and derives discoveryFlags', () => {
    const base = createInitialWorldState(999);
    const legacyRaw = serializeWorldState({
      ...base,
      cultivator: {
        ...base.cultivator,
        ageYears: 42,
      },
    }) as unknown as Record<string, unknown>;
    delete legacyRaw.worldMinutes;
    delete legacyRaw.discoveryFlags;
    delete (legacyRaw.cultivator as Record<string, unknown>).startingAgeYears;
    delete (legacyRaw.cultivator as Record<string, unknown>).birthWorldMinutes;

    const migrated = migrateWorldState(legacyRaw);
    expect(migrated.version).toBe(2);
    expect(migrated.worldMinutes).toBe(0);
    expect(migrated.cultivator.birthWorldMinutes).toBe(0);
    expect(migrated.cultivator.startingAgeYears).toBe(42);
    expect(computeAgeYears(migrated)).toBe(42);
    expect(hasFlag(migrated, DISCOVERY_FLAGS.MORTAL_AWARENESS)).toBe(true);
    expect(hasFlag(migrated, DISCOVERY_FLAGS.QI_SENSED)).toBe(true);
    expect(hasFlag(migrated, DISCOVERY_FLAGS.FIRST_MANUAL_FOUND)).toBe(true);
  });

  it('round-trips all v4 additive fields cleanly through serializeWorldState and migrateWorldState', () => {
    const base = createInitialWorldState(777);
    const populated: WorldState = {
      ...base,
      worldMinutes: 1440,
      worldBundleId: 'frontier-v1',
      gravelyInjuredUntilMin: 2880,
      seclusionStreak: 2,
      discoveryFlags: {
        [DISCOVERY_FLAGS.MORTAL_AWARENESS]: 0,
        [DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN]: 60,
      },
      cultivator: {
        ...base.cultivator,
        startingAgeYears: 18,
        birthWorldMinutes: 0,
      },
      chronicle: [
        {
          tick: 1,
          kind: 'discovery',
          message: 'A humming stone revealed its edge.',
          worldMinutes: 60,
        },
      ],
    };

    const serialized = serializeWorldState(populated);
    const migrated = migrateWorldState(JSON.parse(JSON.stringify(serialized)));

    expect(migrated.worldMinutes).toBe(1440);
    expect(migrated.worldBundleId).toBe('frontier-v1');
    expect(migrated.gravelyInjuredUntilMin).toBe(2880);
    expect(migrated.seclusionStreak).toBe(2);
    expect(migrated.discoveryFlags).toEqual({
      [DISCOVERY_FLAGS.MORTAL_AWARENESS]: 0,
      [DISCOVERY_FLAGS.FIRST_ANOMALY_SEEN]: 60,
    });
    expect(migrated.cultivator.startingAgeYears).toBe(18);
    expect(migrated.cultivator.birthWorldMinutes).toBe(0);
    expect(migrated.chronicle[0]?.worldMinutes).toBe(60);
  });
});

describe('validateWorldState additive field invariants', () => {
  it('rejects negative worldMinutes', () => {
    const base = createInitialWorldState(1234);
    expect(() =>
      validateWorldState({ ...base, worldMinutes: -1 }),
    ).toThrow(/worldMinutes/);
  });

  it('rejects birthWorldMinutes > worldMinutes', () => {
    const base = createInitialWorldState(1234);
    expect(() =>
      validateWorldState({
        ...base,
        worldMinutes: 100,
        cultivator: { ...base.cultivator, birthWorldMinutes: 101 },
      }),
    ).toThrow(/birthWorldMinutes/);
  });

  it('rejects negative or non-integer seclusionStreak', () => {
    const base = createInitialWorldState(1234);
    expect(() =>
      validateWorldState({ ...base, seclusionStreak: -1 }),
    ).toThrow(/seclusionStreak/);
    expect(() =>
      validateWorldState({ ...base, seclusionStreak: 1.5 }),
    ).toThrow(/seclusionStreak/);
  });

  it('rejects invalid gravelyInjuredUntilMin, startingAgeYears, worldBundleId, and discoveryFlags', () => {
    const base = createInitialWorldState(1234);
    expect(() =>
      validateWorldState({ ...base, gravelyInjuredUntilMin: -5 }),
    ).toThrow(/gravelyInjuredUntilMin/);
    expect(() =>
      validateWorldState({
        ...base,
        cultivator: { ...base.cultivator, startingAgeYears: 0 },
      }),
    ).toThrow(/startingAgeYears/);
    expect(() =>
      validateWorldState({ ...base, worldBundleId: '   ' }),
    ).toThrow(/worldBundleId/);
    expect(() =>
      validateWorldState({
        ...base,
        discoveryFlags: { [DISCOVERY_FLAGS.MORTAL_AWARENESS]: -10 },
      }),
    ).toThrow(/discoveryFlags/);
  });
});
