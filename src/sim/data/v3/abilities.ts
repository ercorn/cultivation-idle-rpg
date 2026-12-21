import { SurfaceId, TerrainId } from '../v2/surfaces';
import { StatusBit } from '../../entities/entityTable';
import type { AbilityV3Def } from '../../v3/effectVm';
import { validateContentPack } from '../../v3/packLoader';
import wave1Abilities from './packs/wave1/abilities.json';

/**
 * Starter originalized v3 ability pack demonstrating every EffectOp primitive
 * across the 7 unified traditions.
 */
const STARTER_ABILITIES_V3: Readonly<Record<string, AbilityV3Def>> = {
  meridian_sword_arc: {
    id: 'meridian_sword_arc',
    name: 'Meridian Sword Arc',
    pathId: 'orthodox_qi',
    minTier: 0.0,
    tags: ['qi'],
    slot: 'action',
    targeting: { shape: 'single', range: 3, requiresLoS: true },
    costs: { qi: 6, stamina: 4 },
    ops: [
      { op: 'DAMAGE', amount: 10, element: 'qi', scaleAttr: 'atk' },
      { op: 'DISPLACE', mode: 'knockback', distance: 1 },
    ],
  },
  cinder_rune_field: {
    id: 'cinder_rune_field',
    name: 'Cinder Rune Field',
    pathId: 'arcane_cognitive',
    minTier: 0.0,
    tags: ['arcane', 'formation'],
    slot: 'action',
    targeting: { shape: 'ring', range: 4, requiresLoS: true },
    costs: { qi: 8, stamina: 5 },
    ops: [
      { op: 'SPAWN_SURFACE', surface: SurfaceId.Fire, ttl: 4, radius: 1 },
      { op: 'ALTER_TERRAIN', terrain: TerrainId.RuinFloor, radius: 0 },
    ],
  },
  whispered_gaze: {
    id: 'whispered_gaze',
    name: 'Whispered Gaze',
    pathId: 'pathway_sequence',
    minTier: 0.0,
    tags: ['eldritch'],
    slot: 'action',
    targeting: { shape: 'single', range: 4, requiresLoS: true },
    costs: { stamina: 6 },
    ops: [
      { op: 'DAMAGE', amount: 8, element: 'mental' },
      { op: 'SEAL_OR_STEAL', mode: 'seal', turns: 2 },
      { op: 'SELF_BACKLASH', instabilityDelta: 4 },
    ],
  },
  crimson_sovereign_fist: {
    id: 'crimson_sovereign_fist',
    name: 'Crimson Sovereign Fist',
    pathId: 'body_tempering',
    minTier: 0.0,
    tags: ['flesh', 'totem'],
    slot: 'action',
    targeting: { shape: 'single', range: 1, requiresLoS: true },
    costs: { stamina: 10 },
    ops: [
      { op: 'DAMAGE', amount: 16, element: 'physical', scaleAttr: 'atk' },
      { op: 'APPLY_STATUS', status: 'Wounded', bit: StatusBit.Wounded },
      { op: 'SELF_BACKLASH', hpCost: 4, staminaCost: 6 },
    ],
  },
  star_step_blink: {
    id: 'star_step_blink',
    name: 'Star-Step Blink',
    pathId: 'astral_constellation',
    minTier: 0.0,
    tags: ['astral', 'qi'],
    slot: 'swift',
    targeting: { shape: 'single', range: 4, requiresLoS: false },
    costs: { qi: 5, stamina: 4 },
    ops: [
      { op: 'DISPLACE', mode: 'blink', distance: 4 },
      { op: 'AURA_SUPPRESS', radius: 3, tierAdvantageRequired: 0 },
    ],
  },
  spirit_blade_projection: {
    id: 'spirit_blade_projection',
    name: 'Spirit Blade Projection',
    pathId: 'orthodox_qi',
    minTier: 0.0,
    tags: ['qi', 'formation'],
    slot: 'action',
    targeting: { shape: 'single', range: 2, requiresLoS: true },
    costs: { qi: 10, stamina: 6 },
    ops: [
      {
        op: 'SUMMON_ENTITY',
        kind: 'spirit_blade',
        hp: 16,
        atk: 6,
        def: 2,
        speed: 12,
        maxActiveForOwner: 2,
      },
      { op: 'CLEANSE_STATUS', bit: StatusBit.Chilled },
    ],
  },
};

export const ABILITIES_V3: Readonly<Record<string, AbilityV3Def>> = validateContentPack(
  wave1Abilities,
  STARTER_ABILITIES_V3,
).abilities;
