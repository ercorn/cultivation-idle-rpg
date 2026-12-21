// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  synthAudio,
  type AudioBus,
  type FeedbackTier,
} from '../../src/ui/audio/synthAudio';

const ALL_TIERS: FeedbackTier[] = [
  'ambient',
  'minor',
  'combat',
  'heavy',
  'discovery',
  'breakthrough',
];

const ALL_BUSES: AudioBus[] = ['master', 'music', 'sfx', 'ambience', 'ui'];

describe('synthAudio (jsdom safe no-op without AudioContext)', () => {
  it('safely handles unlock, playTier, setVolume, setMuted, and isMuted without AudioContext', () => {
    expect(typeof globalThis.AudioContext).toBe('undefined');

    expect(() => synthAudio.unlock()).not.toThrow();

    for (const tier of ALL_TIERS) {
      expect(() => synthAudio.playTier(tier)).not.toThrow();
    }

    for (const bus of ALL_BUSES) {
      expect(() => synthAudio.setVolume(bus, -0.5)).not.toThrow();
      expect(() => synthAudio.setVolume(bus, 0)).not.toThrow();
      expect(() => synthAudio.setVolume(bus, 0.5)).not.toThrow();
      expect(() => synthAudio.setVolume(bus, 1.5)).not.toThrow();
    }

    expect(() => synthAudio.setMuted(true)).not.toThrow();
    expect(synthAudio.isMuted()).toBe(true);

    expect(() => synthAudio.playTier('breakthrough')).not.toThrow();

    expect(() => synthAudio.setMuted(false)).not.toThrow();
    expect(synthAudio.isMuted()).toBe(false);
  });
});
