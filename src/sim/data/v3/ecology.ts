import type { BiomeId } from '../v2/biomes';
import type { EntityFaction } from '../../entities/entityTable';
import { validateMonsterPack } from '../../v3/packLoader';
import wave1Monsters from './packs/wave1/monsters.json';

export type EcologyRole =
  | 'passive_fauna'
  | 'predator'
  | 'bloodline_beast'
  | 'faction_patrol';

export interface SpeciesDef {
  readonly id: string;
  readonly name: string;
  readonly role: EcologyRole;
  readonly biomes: readonly BiomeId[];
  readonly minTier: number;
  readonly maxTier: number;
  readonly hp: number;
  readonly atk: number;
  readonly def: number;
  readonly speed: number;
  readonly faction: EntityFaction;
}

/**
 * Eight originalized species spanning passive fauna, predators, Bloodline Beasts,
 * and wandering faction patrols across all v2/v3 tactical biomes.
 */
const STARTER_SPECIES_V3: Readonly<Record<string, SpeciesDef>> = {
  spirit_hare: {
    id: 'spirit_hare',
    name: 'Spirit Hare',
    role: 'passive_fauna',
    biomes: ['spirit_valley', 'misty_forest'],
    minTier: 0.0,
    maxTier: 3.0,
    hp: 12,
    atk: 2,
    def: 0,
    speed: 12,
    faction: 'beast',
  },
  mist_stag: {
    id: 'mist_stag',
    name: 'Mist Stag',
    role: 'passive_fauna',
    biomes: ['misty_forest', 'spirit_valley'],
    minTier: 0.0,
    maxTier: 4.0,
    hp: 24,
    atk: 4,
    def: 1,
    speed: 11,
    faction: 'beast',
  },
  gorge_jackal: {
    id: 'gorge_jackal',
    name: 'Gorge Jackal',
    role: 'predator',
    biomes: ['crimson_gorge', 'spirit_valley'],
    minTier: 0.0,
    maxTier: 5.0,
    hp: 30,
    atk: 7,
    def: 2,
    speed: 10,
    faction: 'beast',
  },
  ruins_stalker: {
    id: 'ruins_stalker',
    name: 'Ruins Stalker',
    role: 'predator',
    biomes: ['ancient_ruins', 'misty_forest'],
    minTier: 0.5,
    maxTier: 6.0,
    hp: 36,
    atk: 9,
    def: 3,
    speed: 9,
    faction: 'beast',
  },
  crimson_wyrmling: {
    id: 'crimson_wyrmling',
    name: 'Crimson Wyrmling',
    role: 'bloodline_beast',
    biomes: ['crimson_gorge', 'ancient_ruins'],
    minTier: 1.0,
    maxTier: 8.0,
    hp: 58,
    atk: 14,
    def: 5,
    speed: 11,
    faction: 'beast',
  },
  frost_phoenix_hatchling: {
    id: 'frost_phoenix_hatchling',
    name: 'Frost Phoenix Hatchling',
    role: 'bloodline_beast',
    biomes: ['spirit_valley', 'misty_forest', 'ancient_ruins'],
    minTier: 1.0,
    maxTier: 9.0,
    hp: 52,
    atk: 13,
    def: 4,
    speed: 13,
    faction: 'beast',
  },
  sect_outer_patrol: {
    id: 'sect_outer_patrol',
    name: 'Sect Outer Patrol',
    role: 'faction_patrol',
    biomes: ['spirit_valley', 'crimson_gorge', 'ancient_ruins'],
    minTier: 0.0,
    maxTier: 6.0,
    hp: 34,
    atk: 8,
    def: 4,
    speed: 10,
    faction: 'sect',
  },
  abyssal_fog_hound: {
    id: 'abyssal_fog_hound',
    name: 'Abyssal Fog Hound',
    role: 'predator',
    biomes: ['misty_forest', 'ancient_ruins', 'crimson_gorge'],
    minTier: 0.5,
    maxTier: 7.0,
    hp: 40,
    atk: 10,
    def: 2,
    speed: 12,
    faction: 'rogue',
  },
};

export const SPECIES_V3: Readonly<Record<string, SpeciesDef>> = validateMonsterPack(
  wave1Monsters,
  STARTER_SPECIES_V3,
).species;
