/**
 * The game sounds, synthesised with Web Audio (no audio files): soft sine notes with gentle
 * attacks and puffs of low-passed noise (no bright clicks or high partials). Each recipe schedules its nodes from `t0` on the given output and returns its
 * length in seconds. Every sound is under a second and uses a handful of nodes, so they stay cheap
 * on low-end phones.
 */

export type SoundName =
  | "tap"
  | "card"
  | "deal"
  | "trick"
  | "trickMine"
  | "dice"
  | "checker"
  | "hit"
  | "tile"
  | "chip"
  | "turn"
  | "win"
  | "lose";

export const SOUND_NAMES: readonly SoundName[] = ["tap", "card", "deal", "trick", "trickMine", "dice", "checker", "hit", "tile", "chip", "turn", "win", "lose"];

/** What a recipe needs from the audio context (a subset, so tests can pass a fake). */
export type AudioLike = Pick<BaseAudioContext, "createGain" | "createOscillator" | "createBufferSource" | "createBiquadFilter" | "createBuffer" | "sampleRate">;

export interface Kit {
  ctx: AudioLike;
  out: AudioNode;
  /** One shared second of white noise. */
  noise: AudioBuffer;
  /** Small random number in [-1, 1) for natural variation. */
  jitter(): number;
}

/** A soft pitched note: a gentle attack (no click) and an exponential fade. */
function tone(kit: Kit, t: number, freq: number, dur: number, peak: number, glideTo?: number, attack = 0.012): void {
  const { ctx, out } = kit;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(peak, t + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(env).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** A puff of low-passed noise: the soft body of a card, a felt swoosh, a wooden knock. */
function puff(kit: Kit, t: number, dur: number, peak: number, cutoff: number, sweepTo?: number): void {
  const { ctx, out } = kit;
  const src = ctx.createBufferSource();
  src.buffer = kit.noise;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(cutoff, t);
  if (sweepTo) lp.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  lp.Q.value = 0.5;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.02, dur / 3));
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(lp).connect(env).connect(out);
  // Start somewhere in the shared buffer so repeated sounds are not identical.
  src.start(t, Math.abs(kit.jitter()) * 0.8, dur + 0.02);
}

/** A soft wooden "thock" (checkers, tiles, dice). */
function knock(kit: Kit, t: number, freq: number, peak: number): void {
  tone(kit, t, freq, 0.12, peak, freq * 0.72, 0.006);
  puff(kit, t, 0.05, peak * 0.5, 900);
}

export const RECIPES: Record<SoundName, (kit: Kit, t: number) => number> = {
  tap(kit, t) {
    tone(kit, t, 520 + kit.jitter() * 15, 0.07, 0.07, 440, 0.006);
    return 0.08;
  },
  card(kit, t) {
    puff(kit, t, 0.09, 0.2, 1300 + kit.jitter() * 150);
    tone(kit, t, 150, 0.07, 0.05, 95, 0.006);
    return 0.1;
  },
  deal(kit, t) {
    for (let i = 0; i < 3; i++) puff(kit, t + i * 0.07, 0.07, 0.14, 1500 + kit.jitter() * 150);
    return 0.24;
  },
  trick(kit, t) {
    puff(kit, t, 0.32, 0.13, 420, 1300);
    return 0.34;
  },
  trickMine(kit, t) {
    puff(kit, t, 0.32, 0.13, 420, 1300);
    tone(kit, t + 0.14, 783.99, 0.4, 0.05, undefined, 0.03);
    return 0.56;
  },
  dice(kit, t) {
    [0, 0.08, 0.15, 0.25].forEach((at, i) => knock(kit, t + at + kit.jitter() * 0.01, 300 + kit.jitter() * 40, 0.13 - i * 0.02));
    return 0.4;
  },
  checker(kit, t) {
    knock(kit, t, 300 + kit.jitter() * 15, 0.15);
    return 0.13;
  },
  hit(kit, t) {
    knock(kit, t, 260, 0.17);
    knock(kit, t + 0.1, 210, 0.14);
    return 0.24;
  },
  tile(kit, t) {
    knock(kit, t, 420 + kit.jitter() * 20, 0.13);
    return 0.13;
  },
  chip(kit, t) {
    tone(kit, t, 1318.5 + kit.jitter() * 20, 0.18, 0.045, undefined, 0.004);
    tone(kit, t + 0.05, 1174.7 + kit.jitter() * 20, 0.2, 0.035, undefined, 0.004);
    return 0.26;
  },
  turn(kit, t) {
    tone(kit, t, 523.25, 0.32, 0.07, undefined, 0.025);
    tone(kit, t + 0.13, 659.25, 0.42, 0.06, undefined, 0.025);
    return 0.56;
  },
  win(kit, t) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(kit, t + i * 0.13, f, i === 3 ? 0.8 : 0.45, 0.065, undefined, 0.02));
    return 1;
  },
  lose(kit, t) {
    [392, 349.23, 311.13].forEach((f, i) => tone(kit, t + i * 0.18, f, 0.45, 0.055, undefined, 0.025));
    return 0.82;
  },
};

/**
 * Shortest gap between two plays of the same sound, in ms. Fast bot sequences and reconnect
 * snapshots would otherwise stack the same click many times.
 */
export const MIN_GAP_MS: Record<SoundName, number> = {
  tap: 60,
  card: 70,
  deal: 250,
  trick: 300,
  trickMine: 300,
  dice: 300,
  checker: 70,
  hit: 150,
  tile: 80,
  chip: 90,
  turn: 600,
  win: 2000,
  lose: 2000,
};
