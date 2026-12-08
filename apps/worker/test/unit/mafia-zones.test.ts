/**
 * Communication zones with the real Mafia rules: who hears (voice, camera) and reads (chat) whom
 * in the waiting room, by day, at night, among the dead, the spectators and in breakout rooms.
 * These are the rules RoomVoice enforces at the SFU (pull refusal + forced close on change).
 */
import { describe, expect, it } from "vitest";
import { mafiaEngine, newGame, newPlayer, parseConfig, type MafiaAction, type MafiaState, type RoleId } from "@corpo/game-engine/games/mafia";
import { seededRng } from "@corpo/game-engine/testing";
import { canHear, chatRights, zoneOf, type Zone, type ZoneContext } from "../../src/room/zones";

const NOW = 1_700_000_000_000;
const ROLES: RoleId[] = ["don", "mafia", "doctor", "sheriff", "citizen", "citizen", "citizen"];
// u0..u6 sit at seats 0..6; "spec" watches.
const users = ROLES.map((_, i) => `u${i}`);
const SPEC = "spec";

function deal(rules: Record<string, unknown> = {}): MafiaState {
  const counts: Record<string, number> = {};
  for (const r of ROLES) counts[r] = (counts[r] ?? 0) + 1;
  const config = parseConfig({ preset: "custom", roles: counts, rules });
  const s = newGame(config, ROLES.length, { rng: seededRng(1), now: NOW });
  s.players = ROLES.map((r, i) => newPlayer(i, r, config));
  return s;
}

function act(s: MafiaState, seat: number, a: Omit<MafiaAction, "phase">): MafiaState {
  const res = mafiaEngine.apply(s, seat, { ...a, phase: s.phaseId } as MafiaAction, { rng: seededRng(2), now: NOW });
  if (!res.ok) throw new Error(res.error);
  return res.state;
}

/** Everyone still awaited presses ready until `phase` begins. */
function until(s: MafiaState, phase: MafiaState["phase"]): MafiaState {
  let state = s;
  for (let i = 0; i < 40 && state.phase !== phase; i++) {
    const id = state.phaseId;
    for (const seat of mafiaEngine.actors(state)) if (state.phaseId === id) state = act(state, seat, { type: "ready" } as Omit<MafiaAction, "phase">);
  }
  expect(state.phase).toBe(phase);
  return state;
}

function zones(state: MafiaState | null, breakouts: Record<string, string> = {}): (u: string) => Zone {
  const ctx: ZoneContext = {
    playing: state !== null,
    policy: (seat) => (state ? mafiaEngine.chatPolicy!(state, seat) : null),
    breakoutOf: (u) => breakouts[u] ?? null,
  };
  return (u) => zoneOf(ctx, u, u === SPEC ? { seat: null, spectator: true } : { seat: Number(u.slice(1)), spectator: false });
}

const hears = (z: (u: string) => Zone, a: string, b: string) => canHear(z(a), z(b));
const audibleTo = (z: (u: string) => Zone, listener: string) => [...users, SPEC].filter((u) => u !== listener && hears(z, listener, u));

describe("communication zones (Mafia)", () => {
  it("waiting room: everyone hears everyone", () => {
    const z = zones(null);
    for (const a of users) for (const b of users) if (a !== b) expect(hears(z, a, b)).toBe(true);
  });

  it("day: the living talk at the table; spectators listen but are never heard", () => {
    const s = until(deal(), "discussion");
    const z = zones(s);
    for (const a of users) for (const b of users) if (a !== b) expect(hears(z, a, b)).toBe(true);
    for (const u of users) {
      expect(hears(z, SPEC, u)).toBe(true);
      expect(hears(z, u, SPEC)).toBe(false);
    }
    expect(chatRights(z(SPEC))).toEqual({ send: "spectators", read: ["spectators"] });
  });

  it("night: the Mafia hear only each other; the town hears nobody and nobody hears the town", () => {
    const s = until(until(deal(), "discussion"), "night");
    const z = zones(s);
    expect(z("u0").speak).toBe("mafia");
    expect(audibleTo(z, "u0")).toEqual(["u1"]);
    expect(audibleTo(z, "u1")).toEqual(["u0"]);
    for (const town of ["u2", "u3", "u4", "u5", "u6"]) {
      expect(z(town).speak).toBeNull();
      expect(audibleTo(z, town)).toEqual([]);
      for (const other of users) expect(hears(z, other, town)).toBe(false);
    }
    // Spectators hear nothing at night either: nobody speaks at the table.
    expect(audibleTo(z, SPEC)).toEqual([]);
  });

  it("the very first night (introduction) already opens the Mafia room", () => {
    const z = zones(deal());
    expect(audibleTo(z, "u0")).toEqual(["u1"]);
    expect(audibleTo(z, "u4")).toEqual([]);
  });

  it("from a town player's point of view everyone at night looks the same (no hint who is Mafia)", () => {
    const s = until(until(deal(), "discussion"), "night");
    const z = zones(s);
    for (const town of ["u2", "u3", "u4"]) {
      const view = users.filter((u) => u !== town).map((u) => hears(z, town, u));
      expect(new Set(view)).toEqual(new Set([false]));
    }
  });

  it("the dead hear the living table and each other; the living never hear the dead", () => {
    let s = until(deal({ firstNight: "full" }), "intro");
    s = act(s, 0, { type: "target", ability: "kill", targets: [4] } as Omit<MafiaAction, "phase">);
    s = until(s, "discussion");
    expect(s.players[4]!.alive).toBe(false);
    const z = zones(s);
    expect(z("u4").speak).toBe("dead");
    for (const living of ["u0", "u1", "u2", "u3", "u5", "u6"]) {
      expect(hears(z, "u4", living)).toBe(true);
      expect(hears(z, living, "u4")).toBe(false);
    }
    expect(chatRights(z("u4"))).toEqual({ send: "dead", read: ["dead"] });
  });

  it("the Ghost Lounge can be switched off: then the dead are silent", () => {
    let s = until(deal({ firstNight: "full", deadChat: false }), "intro");
    s = act(s, 0, { type: "target", ability: "kill", targets: [4] } as Omit<MafiaAction, "phase">);
    s = until(s, "discussion");
    const z = zones(s);
    expect(z("u4").speak).toBeNull();
    expect(hears(z, "u4", "u2")).toBe(true);
  });

  it("breakout rooms: members hear only their own room; the main room hears none of them", () => {
    const s = until(deal(), "discussion");
    const z = zones(s, { u0: "b1", u2: "b1", u3: "b2", u4: "b2" });
    expect(audibleTo(z, "u0")).toEqual(["u2"]);
    expect(audibleTo(z, "u3")).toEqual(["u4"]);
    for (const main of ["u1", "u5", "u6", SPEC]) {
      for (const b of ["u0", "u2", "u3", "u4"]) expect(hears(z, main, b)).toBe(false);
    }
    expect(hears(z, "u0", "u5")).toBe(false);
    expect(chatRights(z("u0"))).toEqual({ send: "breakout:b1", read: ["breakout:b1"] });
  });
});
