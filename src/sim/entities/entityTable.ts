export const MAX_ENTITIES = 256;

export const StatusBit = {
  None: 0,
  Burning: 1 << 0,
  Wet: 1 << 1,
  Shocked: 1 << 2,
  Chilled: 1 << 3,
  Obscured: 1 << 4,
  Wounded: 1 << 5,
} as const;

export type EntityFaction = 'player' | 'beast' | 'rogue' | 'sect' | 'summon';

export interface EntityIntent {
  kind: 'idle' | 'move' | 'attack' | 'cast';
  targetWx: number;
  targetWy: number;
  label: string;
}

export interface EntitySlot {
  id: number;
  kind: string;
  faction: EntityFaction;
  wx: number;
  wy: number;
  hp: number;
  maxHp: number;
  qi: number;
  qiCap: number;
  stamina: number;
  maxStamina: number;
  atk: number;
  def: number;
  speed: number;
  statusMask: number;
  intent: EntityIntent;
  ownerSlot: number | null;
}

export interface EntityTable {
  slots: (EntitySlot | null)[];
  nextId: number;
  activeCount: number;
}

export type NewEntitySpec = Omit<EntitySlot, 'id' | 'statusMask' | 'intent'> & {
  statusMask?: number;
  intent?: EntityIntent;
};

export function createEntityTable(): EntityTable {
  const slots: (EntitySlot | null)[] = new Array<EntitySlot | null>(MAX_ENTITIES).fill(null);
  slots[0] = {
    id: 0,
    kind: 'player',
    faction: 'player',
    wx: 0,
    wy: 0,
    hp: 60,
    maxHp: 60,
    qi: 0,
    qiCap: 50,
    stamina: 100,
    maxStamina: 100,
    atk: 6,
    def: 2,
    speed: 10,
    statusMask: StatusBit.None,
    intent: { kind: 'idle', targetWx: 0, targetWy: 0, label: 'Ready' },
    ownerSlot: null,
  };
  return {
    slots,
    nextId: 1,
    activeCount: 1,
  };
}

export function spawnEntity(
  table: EntityTable,
  spec: NewEntitySpec,
): { table: EntityTable; slotIndex: number } | null {
  let freeIdx = -1;
  for (let i = 1; i < MAX_ENTITIES; i++) {
    if (table.slots[i] === null) {
      freeIdx = i;
      break;
    }
  }
  if (freeIdx === -1) {
    return null;
  }

  const nextSlots = [...table.slots];
  nextSlots[freeIdx] = {
    ...spec,
    id: table.nextId,
    statusMask: spec.statusMask ?? StatusBit.None,
    intent: spec.intent ?? { kind: 'idle', targetWx: spec.wx, targetWy: spec.wy, label: 'Wandering' },
  };
  return {
    table: {
      slots: nextSlots,
      nextId: table.nextId + 1,
      activeCount: table.activeCount + 1,
    },
    slotIndex: freeIdx,
  };
}

export function despawnEntity(table: EntityTable, slotIndex: number): EntityTable {
  if (slotIndex <= 0 || slotIndex >= MAX_ENTITIES || table.slots[slotIndex] === null) {
    return table;
  }
  const nextSlots = [...table.slots];
  nextSlots[slotIndex] = null;
  return {
    ...table,
    slots: nextSlots,
    activeCount: Math.max(1, table.activeCount - 1),
  };
}

export function getEntityAt(table: EntityTable, wx: number, wy: number): EntitySlot | null {
  for (let i = 0; i < MAX_ENTITIES; i++) {
    const e = table.slots[i];
    if (e && e.wx === wx && e.wy === wy && e.hp > 0) {
      return e;
    }
  }
  return null;
}

export function getEntitySlotAt(table: EntityTable, wx: number, wy: number): number {
  for (let i = 0; i < MAX_ENTITIES; i++) {
    const e = table.slots[i];
    if (e && e.wx === wx && e.wy === wy && e.hp > 0) {
      return i;
    }
  }
  return -1;
}
