import { LEVEL_GAIN, useSoundPrefs } from "./prefs";
import { MIN_GAP_MS, RECIPES, type AudioLike, type Kit, type SoundName } from "./recipes";

/** The audio context as the player uses it (a subset, so tests can pass a fake). */
export type PlayerContext = AudioLike & Pick<BaseAudioContext, "currentTime" | "destination" | "state"> & { resume(): Promise<void> };

export interface PlayerDeps {
  /** Creates the audio context; only ever called from a user gesture. Null when unsupported. */
  createContext(): PlayerContext | null;
  /** Master gain 0..1 for the current level (0 = muted). */
  gain(): number;
  /** Milliseconds clock (performance.now in the browser). */
  now(): number;
  /** True when the page is not visible (sounds are dropped, not queued). */
  hidden(): boolean;
  /** Most sounds allowed to ring at the same time. */
  maxVoices: number;
  random?(): number;
}

export interface PlayOptions {
  /** Start later (ms), e.g. a trick sweep after the hold. */
  delay?: number;
}

/**
 * Plays the game sounds. Nothing is created or played before `unlock()` runs from a user
 * gesture (browser autoplay rules); sounds asked for before that are dropped. Floods are
 * limited twice: the same sound never repeats within its minimum gap, and at most `maxVoices`
 * sounds ring at once (extra ones are dropped, not queued, so a burst of bot moves never
 * turns into a backlog).
 */
export class SoundPlayer {
  private ctx: PlayerContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private failed = false;
  private readonly last = new Map<SoundName, number>();
  /** End times (ms) of the sounds still ringing. */
  private voices: number[] = [];

  constructor(private readonly deps: PlayerDeps) {}

  /** True once the audio context exists and runs. */
  get ready(): boolean {
    return this.ctx?.state === "running";
  }

  /** Creates or resumes the audio context. Call from a user gesture. */
  unlock(): void {
    if (this.failed) return;
    if (!this.ctx) {
      try {
        this.ctx = this.deps.createContext();
      } catch {
        this.ctx = null;
      }
      if (!this.ctx) {
        this.failed = true;
        return;
      }
      this.master = this.ctx.createGain();
      // A gentle low-pass on everything keeps the sounds soft (no sharp highs).
      const soften = this.ctx.createBiquadFilter();
      soften.type = "lowpass";
      soften.frequency.value = 2400;
      soften.Q.value = 0.5;
      this.master.connect(soften).connect(this.ctx.destination);
      this.noise = makeNoise(this.ctx, this.deps.random ?? Math.random);
    }
    // "suspended" (autoplay) or Safari's "interrupted" (a call, the lock screen).
    if (this.ctx.state !== "running" && this.ctx.state !== "closed") void this.ctx.resume().catch(() => undefined);
  }

  /** Plays a sound now (or after `delay` ms). Returns false when it was dropped. */
  play(name: SoundName, options: PlayOptions = {}): boolean {
    if (options.delay && options.delay > 0) {
      if (!this.ready || this.deps.gain() <= 0) return false;
      setTimeout(() => this.play(name), options.delay);
      return true;
    }
    const ctx = this.ctx;
    const gain = this.deps.gain();
    if (!ctx || !this.master || !this.noise || ctx.state !== "running" || gain <= 0 || this.deps.hidden()) return false;
    const now = this.deps.now();
    const prev = this.last.get(name);
    if (prev !== undefined && now - prev < MIN_GAP_MS[name]) return false;
    this.voices = this.voices.filter((end) => end > now);
    if (this.voices.length >= this.deps.maxVoices) return false;

    this.master.gain.value = gain;
    const random = this.deps.random ?? Math.random;
    const kit: Kit = { ctx, out: this.master, noise: this.noise, jitter: () => random() * 2 - 1 };
    let seconds: number;
    try {
      seconds = RECIPES[name](kit, ctx.currentTime + 0.005);
    } catch {
      return false;
    }
    this.last.set(name, now);
    this.voices.push(now + seconds * 1000);
    return true;
  }
}

function makeNoise(ctx: AudioLike, random: () => number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = random() * 2 - 1;
  return buffer;
}

/** Fewer simultaneous sounds on weak devices (few cores or little memory). */
export function voicesForDevice(nav: { hardwareConcurrency?: number; deviceMemory?: number } | undefined): number {
  const cores = nav?.hardwareConcurrency ?? 4;
  const memory = nav?.deviceMemory ?? 4;
  return cores <= 2 || memory <= 2 ? 3 : 6;
}

type Ctor = new () => AudioContext;

function browserContext(): PlayerContext | null {
  if (typeof window === "undefined") return null;
  const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext) as Ctor | undefined;
  return AC ? new AC() : null;
}

/** The app's one game sound player. */
export const gameSound = new SoundPlayer({
  createContext: browserContext,
  gain: () => LEVEL_GAIN[useSoundPrefs.getState().level],
  now: () => (typeof performance === "undefined" ? Date.now() : performance.now()),
  hidden: () => typeof document !== "undefined" && document.hidden,
  maxVoices: voicesForDevice(typeof navigator === "undefined" ? undefined : (navigator as Navigator & { deviceMemory?: number })),
});

export function playSound(name: SoundName, options?: PlayOptions): boolean {
  return gameSound.play(name, options);
}

let unlockBound = false;

/**
 * Starts audio on a pointer or key press anywhere on the page (autoplay policy). Safe to call many
 * times. The listeners stay: once audio runs they cost a state check, and a later press resumes a
 * context the system suspended (a phone call on iOS, a backgrounded tab).
 */
export function bindSoundUnlock(): void {
  if (unlockBound || typeof window === "undefined") return;
  unlockBound = true;
  const unlock = () => {
    // Muted: create nothing (turning sound on is itself a click, which unlocks then).
    if (useSoundPrefs.getState().level !== "off" && !gameSound.ready) gameSound.unlock();
  };
  window.addEventListener("pointerdown", unlock, { passive: true, capture: true });
  window.addEventListener("keydown", unlock, { capture: true });
}
