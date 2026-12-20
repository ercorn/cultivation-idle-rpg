import { describe, expect, it } from 'vitest';
import {
  MAX_NPC_MEMORIES,
  generateTier1Dialogue,
  generateTier1Npc,
  recordNpcInteraction,
  seedInitialNotableNpcs,
  tickNotableNpcsOffline,
} from '../../../src/sim/v3/npcs';

describe('v3 Tier 1 & Tier 2 programmatic NPCs', () => {
  it('generates deterministic Tier 1 NPCs and weather/arc-grounded dialogue', () => {
    const a = generateTier1Npc(123, 1, 'Cloudspire Sect');
    const b = generateTier1Npc(123, 1, 'Cloudspire Sect');
    expect(a).toEqual(b);

    const line = generateTier1Dialogue(a, 'misty', 2);
    expect(line).toContain(a.name);
    expect(line).toContain('misty');
    expect(line).toContain('2');
  });

  it('seeds 3 Tier 2 notable NPCs and clamps favor/grudge/memory graph', () => {
    const npcs = seedInitialNotableNpcs(456);
    expect(npcs.length).toBe(3);

    let npc = npcs[0]!;
    for (let i = 0; i < MAX_NPC_MEMORIES + 5; i++) {
      const res = recordNpcInteraction(npc, i % 2 === 0 ? 'gift' : 'spar', i);
      npc = res.npc;
      expect(res.reply.length).toBeGreaterThan(0);
    }
    expect(npc.memories.length).toBe(MAX_NPC_MEMORIES);
    expect(npc.favor).toBeGreaterThanOrEqual(-100);
    expect(npc.favor).toBeLessThanOrEqual(100);
    expect(npc.grudge).toBeGreaterThanOrEqual(0);
    expect(npc.grudge).toBeLessThanOrEqual(100);
  });

  it('progresses notable NPCs offline without exceeding powerTier 10.0', () => {
    const npcs = seedInitialNotableNpcs(789);
    const res = tickNotableNpcsOffline(npcs, 48, 789);
    expect(res.npcs.length).toBe(npcs.length);
    for (const n of res.npcs) {
      expect(n.powerTier).toBeGreaterThanOrEqual(0);
      expect(n.powerTier).toBeLessThanOrEqual(10.0);
    }
  });
});
