import { create } from "zustand";

/**
 * Game sound level, per device, kept in localStorage. Storage can be blocked (private mode): the
 * default then applies for this visit and the choice still works until the page is closed.
 */
export const SOUND_KEY = "corpo.game.sound";

export type SoundLevel = "on" | "quiet" | "off";

export const SOUND_LEVELS: readonly SoundLevel[] = ["on", "quiet", "off"];

/** Master gain for each level. */
export const LEVEL_GAIN: Record<SoundLevel, number> = { on: 0.8, quiet: 0.3, off: 0 };

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function isSoundLevel(value: unknown): value is SoundLevel {
  return value === "on" || value === "quiet" || value === "off";
}

export function readLevel(storage: KeyValueStore | null = defaultStorage()): SoundLevel {
  try {
    const v = storage?.getItem(SOUND_KEY);
    return isSoundLevel(v) ? v : "on";
  } catch {
    return "on";
  }
}

export function writeLevel(level: SoundLevel, storage: KeyValueStore | null = defaultStorage()): void {
  try {
    storage?.setItem(SOUND_KEY, level);
  } catch {
    // Not persisted; the level still applies for this visit.
  }
}

/** The toggle's order: on → quiet → off → on. */
export function nextLevel(level: SoundLevel): SoundLevel {
  return SOUND_LEVELS[(SOUND_LEVELS.indexOf(level) + 1) % SOUND_LEVELS.length]!;
}

interface SoundPrefs {
  level: SoundLevel;
  setLevel(level: SoundLevel): void;
  /** Moves to the next level and returns it. */
  cycle(): SoundLevel;
}

export const useSoundPrefs = create<SoundPrefs>((set, get) => ({
  level: readLevel(),
  setLevel(level) {
    writeLevel(level);
    set({ level });
  },
  cycle() {
    const level = nextLevel(get().level);
    get().setLevel(level);
    return level;
  },
}));
