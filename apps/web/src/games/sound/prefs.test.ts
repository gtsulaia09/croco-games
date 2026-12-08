import { afterEach, describe, expect, it, vi } from "vitest";
import { LEVEL_GAIN, nextLevel, readLevel, SOUND_KEY, writeLevel } from "./prefs";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("sound level persistence", () => {
  it("defaults to on when nothing is stored", () => {
    expect(readLevel(memoryStorage())).toBe("on");
    expect(readLevel(null)).toBe("on");
  });

  it("reads back what was written", () => {
    const storage = memoryStorage();
    writeLevel("off", storage);
    expect(storage.data.get(SOUND_KEY)).toBe("off");
    expect(readLevel(storage)).toBe("off");
    writeLevel("quiet", storage);
    expect(readLevel(storage)).toBe("quiet");
  });

  it("ignores unknown stored values", () => {
    expect(readLevel(memoryStorage({ [SOUND_KEY]: "loud" }))).toBe("on");
  });

  it("survives blocked storage (private mode)", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(readLevel(blocked)).toBe("on");
    expect(() => writeLevel("off", blocked)).not.toThrow();
  });

  it("cycles on → quiet → off → on", () => {
    expect(nextLevel("on")).toBe("quiet");
    expect(nextLevel("quiet")).toBe("off");
    expect(nextLevel("off")).toBe("on");
  });

  it("mutes at the off level", () => {
    expect(LEVEL_GAIN.off).toBe(0);
    expect(LEVEL_GAIN.quiet).toBeGreaterThan(0);
    expect(LEVEL_GAIN.quiet).toBeLessThan(LEVEL_GAIN.on);
  });
});

describe("useSoundPrefs store", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("loads the stored level and persists each change", async () => {
    const storage = memoryStorage({ [SOUND_KEY]: "quiet" });
    vi.stubGlobal("localStorage", storage);
    vi.resetModules();
    const { useSoundPrefs } = await import("./prefs");
    expect(useSoundPrefs.getState().level).toBe("quiet");
    expect(useSoundPrefs.getState().cycle()).toBe("off");
    expect(storage.data.get(SOUND_KEY)).toBe("off");
    useSoundPrefs.getState().setLevel("on");
    expect(storage.data.get(SOUND_KEY)).toBe("on");
    expect(useSoundPrefs.getState().level).toBe("on");
  });
});
