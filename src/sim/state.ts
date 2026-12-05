import { normalizeSeed } from './rng';

export const CURRENT_STATE_VERSION = 1;
export const MAX_LOG_ENTRIES = 100;
export const MAX_EQUIPPED_GONGFA = 3;

export type FoundationGrade = 'none' | 'flawed' | 'earth' | 'heaven' | 'perfect';
export type BodyVolumeId = 'skin' | 'strength' | 'tendons' | 'bones' | 'blood';
export type IdleActivity = 'meditate' | 'study' | 'temper_body' | 'alchemy' | 'digest' | 'farm_realm';
export type RealmStage = number;

export interface BodyVolumeProgress {
  rank: number;
  xp: number;
}

export interface AstralSoulBond {
  gateIndex: number;
  soulId: string;
  layer: number;
}

export type ExpeditionNodeType = 'BeastLair' | 'DaoMonument' | 'AncientRuin' | 'SpiritVein' | 'RealmBoss';

export interface ExpeditionNode {
  id: string;
  layer: number;
  type: ExpeditionNodeType;
  label: string;
  nextIds: string[];
  visited: boolean;
  enemyId: string | null;
}

export interface CombatEnemy {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  speed: number;
  isBoss: boolean;
}

export interface CombatState {
  enemy: CombatEnemy;
  turn: number;
  cooldowns: Record<string, number>;
  lastActionSummary: string;
}

export interface ExpeditionState {
  realmId: string;
  nodes: ExpeditionNode[];
  currentNodeId: string | null;
  combat: CombatState | null;
  completed: boolean;
}

export type LogKind = 'info' | 'breakthrough' | 'combat' | 'warning' | 'loot';

export interface LogEntry {
  tick: number;
  kind: LogKind;
  message: string;
}

export interface GameState {
  version: number;
  rngState: number;
  tickCount: number;
  lastSavedAtMs: number;
  cultivator: {
    ageYears: number;
    lifespanYears: number;
    realmIndex: number;
    subStage: RealmStage;
    qi: number;
    qiCap: number;
    comprehension: number;
    comprehensionCap: number;
    instability: number;
    foundationGrade: FoundationGrade;
    foundationWoundedTicks: number;
    hp: number;
    maxHp: number;
  };
  body: Record<BodyVolumeId, BodyVolumeProgress>;
  bloodline: {
    activeId: string | null;
    purity: number;
    shackleCap: number;
    unlockedInnateSpells: string[];
  };
  pathway: {
    pathwayId: string | null;
    sequence: number;
    digestionPct: number;
    residualWill: number;
  };
  astral: {
    openGates: number;
    bondedSouls: AstralSoulBond[];
  };
  idle: {
    activity: IdleActivity;
    targetId: string | null;
    progressSeconds: number;
  };
  inventory: {
    spiritStones: number;
    items: Record<string, number>;
    equippedGongfaIds: string[];
    artifactId: string | null;
  };
  expedition: ExpeditionState | null;
  clearedRealms: Record<string, { clears: number; gambitEnabled: boolean }>;
  samsara: {
    lives: number;
    daoInsights: number;
    unlockedDiscoveries: string[];
  };
  log: LogEntry[];
}

export function createInitialState(seed = 0x517cc1b7, savedAtMs = 0): GameState {
  return {
    version: CURRENT_STATE_VERSION,
    rngState: normalizeSeed(seed),
    tickCount: 0,
    lastSavedAtMs: savedAtMs,
    cultivator: {
      ageYears: 16,
      lifespanYears: 100,
      realmIndex: 0,
      subStage: 0,
      qi: 0,
      qiCap: 100,
      comprehension: 0,
      comprehensionCap: 50,
      instability: 0,
      foundationGrade: 'none',
      foundationWoundedTicks: 0,
      hp: 100,
      maxHp: 100,
    },
    body: {
      skin: { rank: 0, xp: 0 },
      strength: { rank: 0, xp: 0 },
      tendons: { rank: 0, xp: 0 },
      bones: { rank: 0, xp: 0 },
      blood: { rank: 0, xp: 0 },
    },
    bloodline: {
      activeId: null,
      purity: 0,
      shackleCap: 0,
      unlockedInnateSpells: [],
    },
    pathway: {
      pathwayId: null,
      sequence: 9,
      digestionPct: 0,
      residualWill: 0,
    },
    astral: {
      openGates: 0,
      bondedSouls: [],
    },
    idle: {
      activity: 'meditate',
      targetId: null,
      progressSeconds: 0,
    },
    inventory: {
      spiritStones: 20,
      items: {
        spirit_herb: 4,
        beast_core: 2,
        healing_pill: 1,
      },
      equippedGongfaIds: ['longevity_qi_art'],
      artifactId: null,
    },
    expedition: null,
    clearedRealms: {},
    samsara: {
      lives: 0,
      daoInsights: 0,
      unlockedDiscoveries: [],
    },
    log: [
      {
        tick: 0,
        kind: 'info',
        message: 'You awaken with faint spiritual awareness. Breathe Qi and seek the Dao.',
      },
    ],
  };
}
