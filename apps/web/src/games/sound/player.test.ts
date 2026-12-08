import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundPlayer, voicesForDevice, type PlayerContext, type PlayerDeps } from "./player";
import { MIN_GAP_MS, RECIPES, SOUND_NAMES, type Kit } from "./recipes";

/** A Web Audio stand-in that counts the nodes the recipes create. */
function fakeContext(state: AudioContextState = "suspended") {
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
  const created = { oscillators: 0, sources: 0, gains: 0 };
  const node = () => {
    const n: Record<string, unknown> = { connect: (to: unknown) => to, disconnect: vi.fn() };
    return n;
  };
  const ctx = {
    state,
    currentTime: 0,
    sampleRate: 8000,
    destination: node(),
    // Like the browser: the context runs a moment after resume() is called.
    resume: vi.fn(() =>
      Promise.resolve().then(() => {
        ctx.state = "running";
      }),
    ),
    createGain: () => {
      created.gains++;
      return { ...node(), gain: param() };
    },
    createOscillator: () => {
      created.oscillators++;
      return { ...node(), type: "sine", frequency: param(), start: vi.fn(), stop: vi.fn() };
    },
    createBufferSource: () => {
      created.sources++;
      return { ...node(), buffer: null, start: vi.fn(), stop: vi.fn() };
    },
    createBiquadFilter: () => ({ ...node(), type: "lowpass", frequency: param(), Q: param() }),
    createBuffer: (_channels: number, length: number) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
  };
  return { ctx: ctx as unknown as PlayerContext & { state: AudioContextState }, created, raw: ctx };
}

function setup(overrides: Partial<PlayerDeps> = {}) {
  const fake = fakeContext();
  let clock = 1000;
  let gain = 1;
  let hidden = false;
  const createContext = vi.fn(() => fake.ctx);
  const player = new SoundPlayer({
    createContext,
    gain: () => gain,
    now: () => clock,
    hidden: () => hidden,
    maxVoices: 3,
    random: () => 0.5,
    ...overrides,
  });
  return {
    player,
    fake,
    createContext,
    tick: (ms: number) => (clock += ms),
    setGain: (g: number) => (gain = g),
    setHidden: (h: boolean) => (hidden = h),
    run: async () => {
      player.unlock();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe("SoundPlayer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("creates nothing and plays nothing before a user gesture unlocks audio", () => {
    const s = setup();
    expect(s.player.play("card")).toBe(false);
    expect(s.createContext).not.toHaveBeenCalled();
  });

  it("plays once the context runs after unlock", async () => {
    const s = setup();
    s.player.unlock();
    // Still resuming: dropped, not queued.
    expect(s.player.play("card")).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(s.player.ready).toBe(true);
    expect(s.player.play("card")).toBe(true);
    expect(s.fake.created.sources).toBeGreaterThan(0);
    expect(s.createContext).toHaveBeenCalledTimes(1);
  });

  it("resumes a context the system interrupted", async () => {
    const s = setup();
    await s.run();
    s.fake.raw.state = "suspended";
    expect(s.player.play("card")).toBe(false);
    await s.run();
    expect(s.player.play("card")).toBe(true);
  });

  it("is silent when muted or when the page is hidden", async () => {
    const s = setup();
    await s.run();
    s.setGain(0);
    expect(s.player.play("chip")).toBe(false);
    s.setGain(1);
    s.setHidden(true);
    expect(s.player.play("chip")).toBe(false);
    s.setHidden(false);
    expect(s.player.play("chip")).toBe(true);
  });

  it("never repeats a sound within its minimum gap", async () => {
    const s = setup();
    await s.run();
    expect(s.player.play("card")).toBe(true);
    expect(s.player.play("card")).toBe(false);
    s.tick(MIN_GAP_MS.card - 1);
    expect(s.player.play("card")).toBe(false);
    s.tick(1);
    expect(s.player.play("card")).toBe(true);
  });

  it("caps how many sounds ring at once (a flood of bot moves is dropped)", async () => {
    const s = setup({ maxVoices: 2 });
    await s.run();
    expect(s.player.play("win")).toBe(true);
    expect(s.player.play("dice")).toBe(true);
    expect(s.player.play("card")).toBe(false);
    // Once the earlier sounds have finished, new ones play again.
    s.tick(1000);
    expect(s.player.play("card")).toBe(true);
  });

  it("plays a delayed sound later", async () => {
    const s = setup();
    await s.run();
    expect(s.player.play("trick", { delay: 500 })).toBe(true);
    const before = s.fake.created.sources;
    vi.advanceTimersByTime(499);
    expect(s.fake.created.sources).toBe(before);
    vi.advanceTimersByTime(1);
    expect(s.fake.created.sources).toBeGreaterThan(before);
  });

  it("gives up quietly when Web Audio is unavailable", () => {
    const s = setup({ createContext: () => null });
    s.player.unlock();
    s.player.unlock();
    expect(s.player.play("card")).toBe(false);
  });
});

describe("recipes", () => {
  it("every sound builds and is short", () => {
    const { ctx } = fakeContext("running");
    const kit: Kit = { ctx, out: ctx.createGain() as unknown as AudioNode, noise: ctx.createBuffer(1, 8000, 8000), jitter: () => 0 };
    for (const name of SOUND_NAMES) {
      const seconds = RECIPES[name](kit, 0);
      expect(seconds, name).toBeGreaterThan(0);
      expect(seconds, name).toBeLessThanOrEqual(1);
      expect(MIN_GAP_MS[name], name).toBeGreaterThan(0);
    }
  });
});

describe("voicesForDevice", () => {
  it("allows fewer voices on weak devices", () => {
    expect(voicesForDevice({ hardwareConcurrency: 2 })).toBe(3);
    expect(voicesForDevice({ hardwareConcurrency: 8, deviceMemory: 1 })).toBe(3);
    expect(voicesForDevice({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(6);
    expect(voicesForDevice(undefined)).toBe(6);
  });
});
