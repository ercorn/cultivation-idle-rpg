import { isTerrainWalkable } from '../data/v2/surfaces';
import {
  MAX_ENTITIES,
  despawnEntity,
  getEntitySlotAt,
  spawnEntity,
} from '../entities/entityTable';
import { grantSkillXp } from '../entities/skills';
import { nextUint32 } from '../rng';
import { cloneChunksMap, getOrCreateChunk, worldToChunk } from '../world/chunk';
import { computeVisibility } from '../world/los';
import { stepWeather } from '../world/weather';
import { validateWorldState } from './invariants';
import { appendChronicle, type WorldState } from './state';
import { advanceActiveArcs, maybeSpawnWorldArc } from '../v3/arcs';
import { tickNotableNpcsOffline } from '../v3/npcs';

const SECONDS_PER_HOUR = 3600;
const MAX_OFFLINE_HOURS = 24 * 7;
const HOURS_PER_YEAR = 24 * 365;

export function stepWorldOffline(
  state: WorldState,
  elapsedSeconds: number,
): { state: WorldState; simulatedHours: number; eventsLogged: number } {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds < SECONDS_PER_HOUR) {
    return { state, simulatedHours: 0, eventsLogged: 0 };
  }

  const hours = Math.min(MAX_OFFLINE_HOURS, Math.floor(elapsedSeconds / SECONDS_PER_HOUR));
  let current: WorldState = {
    ...state,
    chunks: cloneChunksMap(state.chunks),
  };
  let eventsLogged = 0;

  // Anchor player at Sanctuary Camp during offline simulation
  const p0 = current.entities.slots[0]!;
  if (p0.wx !== current.camp.wx || p0.wy !== current.camp.wy) {
    const slots = [...current.entities.slots];
    slots[0] = { ...p0, wx: current.camp.wx, wy: current.camp.wy };
    current = {
      ...current,
      entities: { ...current.entities, slots },
    };
  }

  for (let h = 0; h < hours; h++) {
    if (current.cultivator.ageYears >= current.cultivator.lifespanYears) {
      break;
    }

    const player = current.entities.slots[0]!;
    const slots = [...current.entities.slots];
    let nextQi = player.qi;
    let nextHp = Math.min(player.maxHp, player.hp + 4);
    let nextStam = Math.min(player.maxStamina, player.stamina + 10);
    let nextComp = current.cultivator.comprehension;
    let nextInstab = current.cultivator.instability;
    let nextBodyStage = current.cultivator.bodyStage;
    let nextAnomaly = current.weather.activeAnomaly;
    let nextItems = current.inventory.items;
    let nextSkills = current.protoSkills;
    let rng = current.rngState;

    const practice = current.camp.practiceId;
    if (practice === 'rest') {
      nextHp = Math.min(player.maxHp, player.hp + 10);
      nextStam = Math.min(player.maxStamina, player.stamina + 25);
      nextInstab = Math.max(0, nextInstab - 2);
    } else if (practice === 'forage') {
      let r: number;
      [rng, r] = nextUint32(rng);
      if (r % 2 === 0) {
        const id = r % 4 === 0 ? 'spirit_herb' : 'wild_fruit';
        nextItems = { ...nextItems, [id]: (nextItems[id] ?? 0) + 1 };
        nextSkills = grantSkillXp(nextSkills, 'foraging', 3).skills;
      }
    } else if (practice === 'qi_breathing' && current.camp.discoveredPractices.includes('qi_breathing')) {
      const cPos = worldToChunk(current.camp.wx, current.camp.wy);
      const cChunk = getOrCreateChunk(current.chunks, current.worldSeed, cPos.cx, cPos.cy, current.currentPlane);
      const density = cChunk.qiDensity[cPos.idx] ?? 30;
      nextQi = Math.min(player.qiCap, nextQi + 2 + Math.floor(density / 25));
      nextInstab = Math.max(0, nextInstab - 1);
    } else if (practice === 'body_tempering' && current.camp.discoveredPractices.includes('body_tempering')) {
      nextHp = Math.min(player.maxHp, player.hp + 6);
      nextStam = Math.max(0, Math.min(player.maxStamina, player.stamina + 4));
      if (h % 8 === 7 && nextBodyStage < 4) {
        nextBodyStage += 1;
        nextAnomaly = {
          kind: 'Body Tempering Sky Vortex',
          epicenterWx: current.camp.wx,
          epicenterWy: current.camp.wy,
          radiusTiles: 16,
          ttlHours: 6,
        };
      }
    } else if (practice === 'digest' && current.camp.discoveredPractices.includes('digest')) {
      nextComp = Math.min(current.cultivator.comprehensionCap, nextComp + 1);
      nextInstab = Math.max(0, nextInstab - 3);
    }

    slots[0] = {
      ...player,
      hp: nextHp,
      stamina: nextStam,
      qi: nextQi,
    };

    // Weather step
    const wStep = stepWeather(current.weather, rng);
    rng = wStep.nextRng;

    let nextTable = { ...current.entities, slots };

    // Recycle distant or excess entities so EntityTable stays bounded
    if (nextTable.activeCount > 32) {
      for (let i = 1; i < MAX_ENTITIES; i++) {
        const e = nextTable.slots[i];
        if (!e) continue;
        const dist = Math.abs(e.wx - current.camp.wx) + Math.abs(e.wy - current.camp.wy);
        if (dist > 20 || nextTable.activeCount > 64) {
          nextTable = despawnEntity(nextTable, i);
          if (nextTable.activeCount <= 24) break;
        }
      }
    }

    // Emergent world events every ~6 hours
    let eventRoll: number;
    [rng, eventRoll] = nextUint32(rng);
    let nextWeather = nextAnomaly
      ? { ...wStep.weather, activeAnomaly: nextAnomaly }
      : wStep.weather;
    let nextChronicleState = {
      ...current,
      rngState: rng,
      worldTick: current.worldTick + 1,
      cultivator: {
        ...current.cultivator,
        ageYears: Math.min(
          current.cultivator.lifespanYears,
          current.cultivator.ageYears + 1 / HOURS_PER_YEAR,
        ),
        comprehension: nextComp,
        instability: nextInstab,
        bodyStage: nextBodyStage,
      },
      protoSkills: nextSkills,
      inventory: { ...current.inventory, items: nextItems },
      entities: nextTable,
      weather: nextWeather,
    };

    if (eventRoll % 8 === 0) {
      let rOff: number;
      [rng, rOff] = nextUint32(rng);
      const ex = current.camp.wx + ((rOff % 25) - 12);
      const ey = current.camp.wy + (((rOff >>> 5) % 25) - 12);
      nextChronicleState = { ...nextChronicleState, rngState: rng };

      if (eventRoll % 16 === 0 && !nextWeather.activeAnomaly) {
        nextChronicleState = {
          ...nextChronicleState,
          weather: {
            ...nextWeather,
            activeAnomaly: {
              kind: 'Distant Tribulation Shockwave',
              epicenterWx: ex,
              epicenterWy: ey,
              radiusTiles: 18,
              ttlHours: 6,
            },
          },
        };
        nextChronicleState = appendChronicle(nextChronicleState, {
          kind: 'weather',
          message: `Thunder rumbles from (${ex}, ${ey}) — a distant cultivator braved a Tribulation.`,
          wx: ex,
          wy: ey,
        });
        eventsLogged++;
      } else if (nextChronicleState.entities.activeCount < MAX_ENTITIES - 4) {
        const ePos = worldToChunk(ex, ey);
        const eChunk = getOrCreateChunk(nextChronicleState.chunks, nextChronicleState.worldSeed, ePos.cx, ePos.cy);
        const walkable = isTerrainWalkable(eChunk.terrain[ePos.idx]!);
        const unoccupied = getEntitySlotAt(nextChronicleState.entities, ex, ey) === -1;
        const spawned =
          walkable && unoccupied
            ? spawnEntity(nextChronicleState.entities, {
                kind: eventRoll % 3 === 0 ? 'rogue_cultivator' : 'spirit_boar',
                faction: eventRoll % 3 === 0 ? 'rogue' : 'beast',
                wx: ex,
                wy: ey,
                hp: 36,
                maxHp: 36,
                qi: 10,
                qiCap: 10,
                stamina: 60,
                maxStamina: 60,
                atk: 7,
                def: 2,
                speed: 10,
                ownerSlot: null,
              })
            : null;
        if (spawned) {
          nextChronicleState = {
            ...nextChronicleState,
            entities: spawned.table,
          };
          nextChronicleState = appendChronicle(nextChronicleState, {
            kind: 'info',
            message: `Tracks spotted near (${ex}, ${ey}) while you practiced at camp.`,
            wx: ex,
            wy: ey,
          });
          eventsLogged++;
        }
      }
    }

    current = nextChronicleState;
  }

  // Advance emergent story arcs & autonomous Tier 2 NPCs across the elapsed offline window
  const preArcChronicleLen = current.chronicle.length;
  current = advanceActiveArcs(current, hours);
  eventsLogged += Math.max(0, current.chronicle.length - preArcChronicleLen);
  if (hours >= 6) {
    const autoArc = maybeSpawnWorldArc(current, current.rngState);
    current = { ...autoArc.state, rngState: autoArc.rngState };
    if (autoArc.spawned) {
      eventsLogged++;
    }
  }
  const npcTick = tickNotableNpcsOffline(current.notableNpcs, hours, current.rngState);
  current = {
    ...current,
    notableNpcs: npcTick.npcs,
    rngState: npcTick.rngState,
  };
  for (const msg of npcTick.events) {
    current = appendChronicle(current, { kind: 'info', message: msg });
    eventsLogged++;
  }

  computeVisibility(current.chunks, current.worldSeed, current.camp.wx, current.camp.wy, 7, current.currentPlane);
  validateWorldState(current);

  return {
    state: current,
    simulatedHours: hours,
    eventsLogged,
  };
}
