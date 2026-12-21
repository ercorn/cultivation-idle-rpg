export type FeedbackTier =
  | 'ambient'
  | 'minor'
  | 'combat'
  | 'heavy'
  | 'discovery'
  | 'breakthrough';

export type AudioBus = 'master' | 'music' | 'sfx' | 'ambience' | 'ui';

export interface SynthAudioApi {
  unlock(): void;
  playTier(tier: FeedbackTier): void;
  setVolume(bus: AudioBus, slider01: number): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
}

interface AudioGraph {
  ctx: AudioContext;
  limiter: DynamicsCompressorNode;
  master: GainNode;
  musicDuck: GainNode;
  music: GainNode;
  sfx: GainNode;
  ambience: GainNode;
  ui: GainNode;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function sliderToGain(slider01: number): number {
  const s = clamp01(slider01);
  return s * s;
}

function semitoneJitter(): number {
  return Math.pow(2, (Math.random() * 2 - 1) / 12);
}

const DEFAULT_VOLUMES: Record<AudioBus, number> = {
  master: 0.75,
  music: 0.5,
  sfx: 0.7,
  ambience: 0.45,
  ui: 0.55,
};

let graph: AudioGraph | null = null;
let muted = false;
const volumes: Record<AudioBus, number> = { ...DEFAULT_VOLUMES };

function hasAudioContext(): boolean {
  return typeof AudioContext !== 'undefined';
}

function applyBusGain(target: AudioGraph, bus: AudioBus): void {
  const now = target.ctx.currentTime;
  const effective = bus === 'master' && muted ? 0 : sliderToGain(volumes[bus]);
  target[bus].gain.setTargetAtTime(effective, now, 0.015);
}

function ensureGraph(): AudioGraph | null {
  if (!hasAudioContext()) return null;
  if (graph) return graph;

  try {
    const ctx = new AudioContext();

    // Brickwall-style peak limiter targeting <= -1 dBTP
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -1;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.08;
    limiter.connect(ctx.destination);

    // Master <- MusicDuck <- Music; Master <- SFX, Ambience, UI
    const master = ctx.createGain();
    master.connect(limiter);

    const musicDuck = ctx.createGain();
    musicDuck.gain.value = 1;
    musicDuck.connect(master);

    const music = ctx.createGain();
    music.connect(musicDuck);

    const sfx = ctx.createGain();
    sfx.connect(master);

    const ambience = ctx.createGain();
    ambience.connect(master);

    const ui = ctx.createGain();
    ui.connect(master);

    graph = { ctx, limiter, master, musicDuck, music, sfx, ambience, ui };

    (Object.keys(volumes) as AudioBus[]).forEach((bus) => {
      applyBusGain(graph!, bus);
    });

    return graph;
  } catch {
    return null;
  }
}

function duckMusic(g: AudioGraph, depth: number, holdSec: number): void {
  const now = g.ctx.currentTime;
  const gain = g.musicDuck.gain;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(depth, now + 0.03);
  gain.setTargetAtTime(1, now + 0.03 + holdSec, 0.18);
}

function playTone(
  g: AudioGraph,
  dest: GainNode,
  freqHz: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType,
  startOffsetSec = 0,
  endFreqHz?: number,
): void {
  const t0 = g.ctx.currentTime + startOffsetSec;
  const osc = g.ctx.createOscillator();
  const env = g.ctx.createGain();

  osc.type = type;
  const startFreq = freqHz * semitoneJitter();
  osc.frequency.setValueAtTime(startFreq, t0);
  if (endFreqHz !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, endFreqHz * semitoneJitter()),
      t0 + durationSec,
    );
  }

  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.012, durationSec * 0.2));
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

  osc.connect(env);
  env.connect(dest);
  osc.start(t0);
  osc.stop(t0 + durationSec + 0.02);
}

export const synthAudio: SynthAudioApi = {
  unlock(): void {
    const g = ensureGraph();
    if (!g) return;
    if (g.ctx.state === 'suspended') {
      void g.ctx.resume().catch(() => {});
    }
  },

  playTier(tier: FeedbackTier): void {
    if (muted) return;
    const g = ensureGraph();
    if (!g || g.ctx.state === 'suspended') return;

    switch (tier) {
      case 'ambient':
        playTone(g, g.ambience, 110, 0.09, 0.045, 'triangle', 0, 72);
        break;
      case 'minor':
        playTone(g, g.ui, 520, 0.075, 0.08, 'sine', 0, 390);
        break;
      case 'combat':
        playTone(g, g.sfx, 180, 0.11, 0.22, 'sawtooth', 0, 58);
        playTone(g, g.sfx, 95, 0.09, 0.18, 'square', 0, 42);
        break;
      case 'heavy':
        duckMusic(g, 0.45, 0.25);
        playTone(g, g.sfx, 140, 0.22, 0.3, 'sawtooth', 0, 38);
        playTone(g, g.sfx, 72, 0.24, 0.26, 'triangle', 0.01, 28);
        break;
      case 'discovery':
        duckMusic(g, 0.55, 0.55);
        playTone(g, g.sfx, 440, 0.32, 0.14, 'sine', 0);
        playTone(g, g.sfx, 659.25, 0.42, 0.12, 'triangle', 0.09);
        playTone(g, g.sfx, 880, 0.55, 0.11, 'sine', 0.18);
        break;
      case 'breakthrough':
        duckMusic(g, 0.3, 0.9);
        playTone(g, g.sfx, 220, 0.75, 0.2, 'triangle', 0, 440);
        playTone(g, g.sfx, 329.63, 0.7, 0.16, 'sine', 0.12, 659.25);
        playTone(g, g.sfx, 554.37, 0.85, 0.14, 'sine', 0.26, 880);
        break;
    }
  },

  setVolume(bus: AudioBus, slider01: number): void {
    volumes[bus] = clamp01(slider01);
    if (graph) {
      applyBusGain(graph, bus);
    }
  },

  setMuted(nextMuted: boolean): void {
    muted = nextMuted;
    if (graph) {
      applyBusGain(graph, 'master');
    }
  },

  isMuted(): boolean {
    return muted;
  },
};
