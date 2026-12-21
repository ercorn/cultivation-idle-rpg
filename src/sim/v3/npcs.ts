import { nextUint32, normalizeSeed } from '../rng';

export const MAX_NOTABLE_NPCS = 24;
export const MAX_NPC_MEMORIES = 16;

export type NpcTrait = 'stoic' | 'ambitious' | 'curious' | 'mercantile' | 'wary' | 'kind';
export type NpcInteractionKind = 'greet' | 'spar' | 'gift' | 'trade';

export interface NpcMemoryEntry {
  readonly tick: number;
  readonly kind: NpcInteractionKind;
  readonly summary: string;
}

export interface Tier1Npc {
  readonly id: string;
  readonly name: string;
  readonly role: 'merchant' | 'guard' | 'disciple' | 'villager';
  readonly faction: string;
  readonly mood: 'calm' | 'busy' | 'anxious';
}

export interface NotableNpc {
  readonly id: string;
  readonly name: string;
  readonly role: 'rival' | 'mentor' | 'alchemist' | 'scholar' | 'elder';
  readonly faction: string;
  readonly trait: NpcTrait;
  readonly goal: string;
  readonly powerTier: number;
  readonly favor: number; // [-100, 100]
  readonly grudge: number; // [0, 100]
  readonly memories: readonly NpcMemoryEntry[];
  readonly mx: number;
  readonly my: number;
}

const FIRST_NAMES = ['Lin', 'Shen', 'Bai', 'Qiu', 'Mo', 'Su', 'Rui', 'Wen', 'An', 'Zhe'] as const;
const LAST_NAMES = ['Yan', 'Chen', 'Gu', 'Lan', 'Huo', 'Ning', 'Luo', 'Pei', 'Song', 'Tang'] as const;
const T1_ROLES = ['merchant', 'guard', 'disciple', 'villager'] as const;
const T1_MOODS = ['calm', 'busy', 'anxious'] as const;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function generateTier1Npc(worldSeed: number, salt: number, faction: string): Tier1Npc {
  let rng = normalizeSeed(worldSeed ^ Math.imul(salt | 0, 0x85ebca6b));
  let r1: number;
  let r2: number;
  let r3: number;
  let r4: number;
  [rng, r1] = nextUint32(rng);
  [rng, r2] = nextUint32(rng);
  [rng, r3] = nextUint32(rng);
  [rng, r4] = nextUint32(rng);
  return {
    id: `t1_${salt}`,
    name: `${FIRST_NAMES[r1 % FIRST_NAMES.length]} ${LAST_NAMES[r2 % LAST_NAMES.length]}`,
    role: T1_ROLES[r3 % T1_ROLES.length]!,
    faction,
    mood: T1_MOODS[r4 % T1_MOODS.length]!,
  };
}

export function generateTier1Dialogue(
  npc: Tier1Npc,
  weatherKind: string,
  activeArcCount: number,
): string {
  const rumor =
    activeArcCount > 0
      ? `Word travels fast — ${activeArcCount} major event(s) stir across the continent.`
      : 'Quiet days along the road, though old ruins rarely stay still for long.';
  return `[${npc.name}, ${npc.role}] Mind the ${weatherKind} weather. ${rumor}`;
}

export function seedInitialNotableNpcs(worldSeed: number): NotableNpc[] {
  const seed = normalizeSeed(worldSeed);
  const [r1, v1] = nextUint32(seed ^ 0x1111);
  const [r2, v2] = nextUint32(r1 ^ 0x2222);
  const [, v3] = nextUint32(r2 ^ 0x3333);

  return [
    {
      id: 'npc_rival_1',
      name: `${FIRST_NAMES[v1 % FIRST_NAMES.length]} ${LAST_NAMES[(v1 >>> 4) % LAST_NAMES.length]}`,
      role: 'rival',
      faction: 'Cloudspire Sect',
      trait: 'ambitious',
      goal: 'Reach Foundation before the next sect trial',
      powerTier: 0.5,
      favor: 0,
      grudge: 10,
      memories: [],
      mx: 128,
      my: 126,
    },
    {
      id: 'npc_mentor_1',
      name: `${FIRST_NAMES[v2 % FIRST_NAMES.length]} ${LAST_NAMES[(v2 >>> 4) % LAST_NAMES.length]}`,
      role: 'mentor',
      faction: 'Twin-Bank Stronghold',
      trait: 'stoic',
      goal: 'Preserve orthodox meridian manuals',
      powerTier: 2.5,
      favor: 20,
      grudge: 0,
      memories: [],
      mx: 129,
      my: 129,
    },
    {
      id: 'npc_alchemist_1',
      name: `${FIRST_NAMES[v3 % FIRST_NAMES.length]} ${LAST_NAMES[(v3 >>> 4) % LAST_NAMES.length]}`,
      role: 'alchemist',
      faction: 'Axiom Citadel',
      trait: 'curious',
      goal: 'Catalog bloodline purification catalysts',
      powerTier: 1.5,
      favor: 5,
      grudge: 0,
      memories: [],
      mx: 126,
      my: 128,
    },
  ];
}

export function recordNpcInteraction(
  npc: NotableNpc,
  kind: NpcInteractionKind,
  tick: number,
): { npc: NotableNpc; reply: string } {
  let favorDelta = 0;
  let grudgeDelta = 0;
  let summary = '';
  let reply = '';

  switch (kind) {
    case 'greet':
      favorDelta = 3;
      summary = 'Exchanged brief greetings.';
      reply =
        npc.grudge >= 30
          ? `"I haven't forgotten our last clash, yet I'll hear you out."`
          : npc.favor >= 30
            ? `"Good to see your spirit steady, fellow traveler."`
            : `"Well met. Stay alert on the roads."`;
      break;
    case 'gift':
      favorDelta = 12;
      grudgeDelta = -6;
      summary = 'Offered herbs and spirit tokens.';
      reply = `"A thoughtful gesture. I will remember this favor."`;
      break;
    case 'trade':
      favorDelta = 5;
      summary = 'Traded supplies and local rumors.';
      reply = `"Fair exchange. May these supplies carry you through the storm."`;
      break;
    case 'spar':
      favorDelta = 4;
      grudgeDelta = 8;
      summary = 'Crossed hands in a spirited spar.';
      reply = `"Sharp footwork! Next time I won't hold back."`;
      break;
  }

  const nextFavor = clamp(npc.favor + favorDelta, -100, 100);
  const nextGrudge = clamp(npc.grudge + grudgeDelta, 0, 100);
  const nextMemories = [...npc.memories, { tick, kind, summary }];
  const trimmed =
    nextMemories.length > MAX_NPC_MEMORIES
      ? nextMemories.slice(nextMemories.length - MAX_NPC_MEMORIES)
      : nextMemories;

  return {
    npc: {
      ...npc,
      favor: nextFavor,
      grudge: nextGrudge,
      memories: trimmed,
    },
    reply,
  };
}

export function tickNotableNpcsOffline(
  npcs: readonly NotableNpc[],
  hoursElapsed: number,
  rngState: number,
): { npcs: NotableNpc[]; rngState: number; events: string[] } {
  const hrs = Number.isFinite(hoursElapsed) && hoursElapsed > 0 ? hoursElapsed : 0;
  if (hrs < 6 || npcs.length === 0) {
    return { npcs: [...npcs], rngState, events: [] };
  }

  let rng = normalizeSeed(rngState);
  const events: string[] = [];
  const nextNpcs = npcs.map((npc) => {
    let roll: number;
    [rng, roll] = nextUint32(rng);
    if (roll % 100 < 20 && npc.powerTier < 10.0) {
      const gain = Math.min(0.2, Number((hrs * 0.005).toFixed(3)));
      const nextTier = clamp(Number((npc.powerTier + gain).toFixed(3)), 0, 10);
      if (nextTier > npc.powerTier) {
        events.push(`${npc.name} (${npc.role}) quietly advanced to Tier ${nextTier.toFixed(1)}.`);
        return { ...npc, powerTier: nextTier };
      }
    }
    return npc;
  });

  return { npcs: nextNpcs, rngState: rng, events };
}

const NEARBY_NPC_OFFSETS: readonly (readonly [number, number])[] = [
  [2, 1],
  [-2, 2],
  [1, -2],
  [-3, -1],
  [3, -2],
  [-1, 3],
];

/**
 * Deterministically maps an upfront-seeded Notable NPC onto a visible tactical
 * tile coordinate around the starting Sanctuary clearing.
 */
export function getNotableNpcBoardCoord(
  npc: NotableNpc,
  index: number,
): { wx: number; wy: number } {
  if (index >= 0 && index < NEARBY_NPC_OFFSETS.length) {
    const [dx, dy] = NEARBY_NPC_OFFSETS[index]!;
    return { wx: dx, wy: dy };
  }
  return {
    wx: (npc.mx - 128) * 2,
    wy: (npc.my - 128) * 2,
  };
}

export function getNotableNpcAtTile(
  npcs: readonly NotableNpc[],
  wx: number,
  wy: number,
): NotableNpc | null {
  for (let i = 0; i < npcs.length; i++) {
    const npc = npcs[i]!;
    const c = getNotableNpcBoardCoord(npc, i);
    if (c.wx === wx && c.wy === wy) {
      return npc;
    }
  }
  return null;
}
