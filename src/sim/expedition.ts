import { ENEMIES_TABLE, SECRET_REALMS } from './data/secretRealms';
import { validateGameState } from './invariants';
import { appendLog } from './log';
import { nextUint32 } from './rng';
import type { ExpeditionNode, ExpeditionNodeType, ExpeditionState, GameState } from './state';

function pickFromPool(pool: readonly string[], rngState: number): [string, number] {
  const [next, val] = nextUint32(rngState);
  const idx = val % pool.length;
  return [pool[idx] ?? pool[0]!, next];
}

function rollNodeType(rngState: number, allowSpirit: boolean): [ExpeditionNodeType, number] {
  const [next, val] = nextUint32(rngState);
  const roll = val % 100;
  if (roll < 45) return ['BeastLair', next];
  if (roll < 70) return ['DaoMonument', next];
  if (roll < 88 || !allowSpirit) return ['AncientRuin', next];
  return ['SpiritVein', next];
}

function labelForNode(type: ExpeditionNodeType, enemyId: string | null): string {
  if (type === 'BeastLair' || type === 'RealmBoss') {
    const enemyName = enemyId ? ENEMIES_TABLE[enemyId]?.name : undefined;
    return enemyName ?? (type === 'RealmBoss' ? 'Realm Guardian' : 'Beast Lair');
  }
  switch (type) {
    case 'DaoMonument':
      return 'Ancient Dao Stele';
    case 'AncientRuin':
      return 'Forgotten Ruin';
    case 'SpiritVein':
      return 'Luminous Spirit Vein';
  }
}

export function generateExpedition(
  realmId: string,
  rngState: number,
): { expedition: ExpeditionState; nextRng: number } {
  const realm = SECRET_REALMS[realmId];
  if (!realm) {
    throw new Error(`Unknown Secret Realm: ${realmId}`);
  }

  let rng = rngState;
  const nodes: ExpeditionNode[] = [];

  for (let layer = 0; layer < 3; layer++) {
    const count = 2;
    for (let i = 0; i < count; i++) {
      let type: ExpeditionNodeType;
      if (layer === 0 && i === 0) {
        type = 'BeastLair';
      } else {
        [type, rng] = rollNodeType(rng, layer > 0);
      }

      let enemyId: string | null = null;
      if (type === 'BeastLair') {
        [enemyId, rng] = pickFromPool(realm.enemyPool, rng);
      }

      const nextIds =
        layer < 2 ? [`n${layer + 1}_0`, `n${layer + 1}_1`] : ['n3_0'];

      nodes.push({
        id: `n${layer}_${i}`,
        layer,
        type,
        label: labelForNode(type, enemyId),
        nextIds,
        visited: false,
        enemyId,
      });
    }
  }

  nodes.push({
    id: 'n3_0',
    layer: 3,
    type: 'RealmBoss',
    label: labelForNode('RealmBoss', realm.bossId),
    nextIds: [],
    visited: false,
    enemyId: realm.bossId,
  });

  return {
    expedition: {
      realmId,
      nodes,
      currentNodeId: null,
      combat: null,
      completed: false,
    },
    nextRng: rng,
  };
}

export function getAvailableNodeIds(expedition: ExpeditionState): string[] {
  if (expedition.combat || expedition.completed) {
    return [];
  }
  if (expedition.currentNodeId === null) {
    return expedition.nodes.filter((n) => n.layer === 0 && !n.visited).map((n) => n.id);
  }
  const current = expedition.nodes.find((n) => n.id === expedition.currentNodeId);
  if (!current) {
    return [];
  }
  return current.nextIds.filter((id) => {
    const target = expedition.nodes.find((n) => n.id === id);
    return target != null && !target.visited;
  });
}

export function stepExpeditionNode(state: GameState, nodeId: string): GameState {
  const exp = state.expedition;
  if (!exp || exp.combat || exp.completed) {
    return state;
  }

  const available = getAvailableNodeIds(exp);
  if (!available.includes(nodeId)) {
    return appendLog(state, {
      kind: 'warning',
      message: 'That node is not reachable from your current position.',
    });
  }

  const node = exp.nodes.find((n) => n.id === nodeId);
  if (!node) {
    return state;
  }

  const updatedNodes = exp.nodes.map((n) =>
    n.id === nodeId ? { ...n, visited: true } : n,
  );

  let next: GameState = {
    ...state,
    expedition: {
      ...exp,
      nodes: updatedNodes,
      currentNodeId: nodeId,
    },
  };

  if (node.type === 'DaoMonument') {
    const gain = 12;
    const nextComp = Math.min(next.cultivator.comprehensionCap, next.cultivator.comprehension + gain);
    next = {
      ...next,
      cultivator: { ...next.cultivator, comprehension: nextComp },
    };
    next = appendLog(next, {
      kind: 'info',
      message: `Contemplated an Ancient Dao Stele (+${gain} Comprehension).`,
    });
  } else if (node.type === 'SpiritVein') {
    const qiGain = 30;
    const heal = Math.round(next.cultivator.maxHp * 0.35);
    next = {
      ...next,
      cultivator: {
        ...next.cultivator,
        qi: Math.min(next.cultivator.qiCap, next.cultivator.qi + qiGain),
        hp: Math.min(next.cultivator.maxHp, next.cultivator.hp + heal),
      },
    };
    next = appendLog(next, {
      kind: 'info',
      message: `Absorbed a Luminous Spirit Vein (+${qiGain} Qi, +${heal} HP).`,
    });
  } else if (node.type === 'AncientRuin') {
    const [rNext, roll] = nextUint32(next.rngState);
    const stones = 10 + (roll % 16);
    const realm = SECRET_REALMS[exp.realmId];
    const items = { ...next.inventory.items };
    const bonusItem = roll % 2 === 0 ? 'spirit_herb' : 'beast_core';
    items[bonusItem] = (items[bonusItem] ?? 0) + 1;

    const discoveries = [...next.samsara.unlockedDiscoveries];
    let discoveryMsg = '';
    if (realm?.gongfaRewardId && !discoveries.includes(realm.gongfaRewardId) && roll % 3 === 0) {
      discoveries.push(realm.gongfaRewardId);
      discoveryMsg = ` Discovered scripture scroll!`;
    }

    next = {
      ...next,
      rngState: rNext,
      inventory: {
        ...next.inventory,
        spiritStones: next.inventory.spiritStones + stones,
        items,
      },
      samsara: {
        ...next.samsara,
        unlockedDiscoveries: discoveries,
      },
    };
    next = appendLog(next, {
      kind: 'loot',
      message: `Looted a Forgotten Ruin (+${stones} Spirit Stones, +1 ${bonusItem}).${discoveryMsg}`,
    });
  } else if (node.type === 'BeastLair' || node.type === 'RealmBoss') {
    const enemyDef = node.enemyId ? ENEMIES_TABLE[node.enemyId] : undefined;
    if (!enemyDef) {
      throw new Error(`Missing enemy definition for node ${node.id}`);
    }
    next = {
      ...next,
      expedition: {
        ...next.expedition!,
        combat: {
          enemy: {
            id: enemyDef.id,
            name: enemyDef.name,
            hp: enemyDef.hp,
            maxHp: enemyDef.hp,
            atk: enemyDef.atk,
            def: enemyDef.def,
            speed: enemyDef.speed,
            isBoss: enemyDef.isBoss,
          },
          turn: 1,
          cooldowns: {},
          lastActionSummary: `Encountered ${enemyDef.name}!`,
        },
      },
    };
    next = appendLog(next, {
      kind: 'combat',
      message: `Entered combat with ${enemyDef.name}!`,
    });
  }

  validateGameState(next);
  return next;
}
