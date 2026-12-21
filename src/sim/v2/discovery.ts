import { appendChronicle, type WorldState } from './state';

export const MINUTES_PER_YEAR = 525_600;

export const DISCOVERY_FLAGS = {
  // B1: Pure Mortal
  MORTAL_AWARENESS: 'MORTAL_AWARENESS',
  // B2: Anomaly / Rumor
  FIRST_HARDSHIP_SKILL: 'FIRST_HARDSHIP_SKILL',
  FIRST_ANOMALY_SEEN: 'FIRST_ANOMALY_SEEN',
  FIRST_RUMOR_HEARD: 'FIRST_RUMOR_HEARD',
  CAMP_LEARNED: 'CAMP_LEARNED',
  // B3: Qi & Sensing
  QI_SENSED: 'QI_SENSED',
  APPRAISAL_SENSE: 'APPRAISAL_SENSE',
  LIFESPAN_AWARE: 'LIFESPAN_AWARE',
  EFFICIENCY_AWARE: 'EFFICIENCY_AWARE',
  // B4: First Path & Techs
  FIRST_MANUAL_FOUND: 'FIRST_MANUAL_FOUND',
  PATH_AWAKENED: 'PATH_AWAKENED',
  FOUNDATION_AWARE: 'FOUNDATION_AWARE',
  DEVIATION_RISK_KNOWN: 'DEVIATION_RISK_KNOWN',
  COMBAT_ENGAGED: 'COMBAT_ENGAGED',
  // B5: Craft / Form. / Blood
  CRAFTING_DISCOVERED: 'CRAFTING_DISCOVERED',
  FORMATION_DISCOVERED: 'FORMATION_DISCOVERED',
  DIGESTION_AWARE: 'DIGESTION_AWARE',
  BLOODLINE_AWAKENED: 'BLOODLINE_AWAKENED',
  // B6: Map & Network
  LOCAL_LANDMARK_FOUND: 'LOCAL_LANDMARK_FOUND',
  MAP_ACQUIRED: 'MAP_ACQUIRED',
  NPC_NETWORK_KNOWN: 'NPC_NETWORK_KNOWN',
  WORLD_ARCS_ACTIVE: 'WORLD_ARCS_ACTIVE',
  // B7: Upper Planes
  ASTRAL_PERCEPTION: 'ASTRAL_PERCEPTION',
  PLANE_BREACH_KNOWN: 'PLANE_BREACH_KNOWN',
  POWER_RANK_KNOWN: 'POWER_RANK_KNOWN',
  // B8: Legacy
  LEGACY_ARCHIVE_UNLOCKED: 'LEGACY_ARCHIVE_UNLOCKED',
} as const;

export type DiscoveryFlagId = (typeof DISCOVERY_FLAGS)[keyof typeof DISCOVERY_FLAGS];

export function hasFlag(world: WorldState, flag: DiscoveryFlagId): boolean {
  const flags = world.discoveryFlags;
  return flags !== undefined && flags[flag] !== undefined;
}

export function unlockFlag(
  world: WorldState,
  flag: DiscoveryFlagId,
  summary: string,
): WorldState {
  if (hasFlag(world, flag)) {
    return world;
  }
  const minute = world.worldMinutes ?? 0;
  const withFlag: WorldState = {
    ...world,
    discoveryFlags: {
      ...(world.discoveryFlags ?? {}),
      [flag]: minute,
    },
  };
  return appendChronicle(withFlag, {
    kind: 'discovery',
    message: summary,
    worldMinutes: minute,
  });
}

export function computeAgeYears(world: WorldState): number {
  const startAge = world.cultivator.startingAgeYears ?? world.cultivator.ageYears;
  const birthMin = world.cultivator.birthWorldMinutes ?? 0;
  const currentMin = world.worldMinutes ?? 0;
  const age = startAge + (currentMin - birthMin) / MINUTES_PER_YEAR;
  return age < 0 ? 0 : age;
}

export function deriveVeteranDiscoveryFlags(
  world: WorldState,
): Partial<Record<DiscoveryFlagId, number>> {
  const at = world.worldMinutes ?? 0;
  const flags: Partial<Record<DiscoveryFlagId, number>> = {
    [DISCOVERY_FLAGS.MORTAL_AWARENESS]: at,
  };

  if (world.cultivator.realmIndex >= 1 || world.cultivator.activePaths.length > 0) {
    flags[DISCOVERY_FLAGS.QI_SENSED] = at;
    flags[DISCOVERY_FLAGS.APPRAISAL_SENSE] = at;
    flags[DISCOVERY_FLAGS.LIFESPAN_AWARE] = at;
    flags[DISCOVERY_FLAGS.EFFICIENCY_AWARE] = at;
    flags[DISCOVERY_FLAGS.PATH_AWAKENED] = at;
    flags[DISCOVERY_FLAGS.FOUNDATION_AWARE] = at;
    flags[DISCOVERY_FLAGS.DEVIATION_RISK_KNOWN] = at;
    flags[DISCOVERY_FLAGS.CAMP_LEARNED] = at;
  }

  if (world.cultivator.knownAbilities.length > 1) {
    flags[DISCOVERY_FLAGS.FIRST_MANUAL_FOUND] = at;
    flags[DISCOVERY_FLAGS.COMBAT_ENGAGED] = at;
  }

  if (world.cultivator.bloodlineId !== null) {
    flags[DISCOVERY_FLAGS.BLOODLINE_AWAKENED] = at;
  }

  if (world.cultivator.digestionProgress > 0) {
    flags[DISCOVERY_FLAGS.DIGESTION_AWARE] = at;
  }

  if (Object.values(world.protoSkills).some((s) => s.xp > 0 || s.rank > 0)) {
    flags[DISCOVERY_FLAGS.FIRST_HARDSHIP_SKILL] = at;
  }

  if (world.activeArcs.length > 0) {
    flags[DISCOVERY_FLAGS.WORLD_ARCS_ACTIVE] = at;
  }

  if (world.notableNpcs.some((n) => n.memories.length > 0)) {
    flags[DISCOVERY_FLAGS.NPC_NETWORK_KNOWN] = at;
  }

  if (world.currentPlane > 0) {
    flags[DISCOVERY_FLAGS.ASTRAL_PERCEPTION] = at;
    flags[DISCOVERY_FLAGS.PLANE_BREACH_KNOWN] = at;
    flags[DISCOVERY_FLAGS.POWER_RANK_KNOWN] = at;
    flags[DISCOVERY_FLAGS.MAP_ACQUIRED] = at;
  }

  if (world.legacyArchive.length > 0 || world.generation > 1) {
    flags[DISCOVERY_FLAGS.LEGACY_ARCHIVE_UNLOCKED] = at;
  }

  return flags;
}
