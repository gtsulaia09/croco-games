/**
 * Phase-timed games (Mafia): the room's timing (`schedulePhase`) and the host-control rule, in
 * plain Node. The engine's own phases, timers and host commands are covered in game-engine.
 */
import { describe, expect, it } from "vitest";
import type { ClientRoomMessage } from "@corpo/shared";
import { roomCommandDenied, type Actor } from "../../src/room/policy";
import { IDLE_BOT_DELAY_MS, PHASE_BOT_DELAY_MS, schedulePhase } from "../../src/room/turn";
import { bot, game, human, member, NOW, room, user } from "./fixtures";

describe("phase scheduling", () => {
  it("uses the phase deadline for everyone and times the bots only when one is awaited", () => {
    const r = room([human(0, "u_a"), human(1, "u_b"), bot(2)]);
    const g = game();
    schedulePhase(r, g, [0, 1], NOW + 45_000, NOW);
    expect(g).toMatchObject({ deadline: NOW + 45_000, botActAt: null });
    schedulePhase(r, g, [0, 1, 2], NOW + 45_000, NOW);
    expect(g).toMatchObject({ deadline: NOW + 45_000, botActAt: NOW + PHASE_BOT_DELAY_MS });
  });

  it("keeps the bots' time within a phase and gives a new phase a fresh delay", () => {
    const r = room([human(0, "u_a"), bot(1)]);
    const g = game();
    schedulePhase(r, g, [0, 1], NOW + 45_000, NOW);
    schedulePhase(r, g, [0, 1], NOW + 45_000, NOW + 1_000);
    expect(g.botActAt).toBe(NOW + PHASE_BOT_DELAY_MS);
    schedulePhase(r, g, [0, 1], NOW + 90_000, NOW + 50_000);
    expect(g.botActAt).toBe(NOW + 50_000 + PHASE_BOT_DELAY_MS);
  });

  it("never times bots past the phase end, and slows them when nobody watches", () => {
    const g = game();
    schedulePhase(room([human(0, "u_a"), bot(1)]), g, [1], NOW + 1_000, NOW);
    expect(g.botActAt).toBe(NOW + 1_000);
    const idle = game();
    schedulePhase(room([human(0, "u_a", { connected: false }), bot(1)]), idle, [1], NOW + 60_000, NOW);
    expect(idle.botActAt).toBe(NOW + IDLE_BOT_DELAY_MS);
  });

  it("a seat a bot took over is played by the bot; a paused phase has no timer at all", () => {
    const r = room([human(0, "u_a", { botControlled: true }), human(1, "u_b")]);
    const g = game();
    schedulePhase(r, g, [0], NOW + 30_000, NOW);
    expect(g.botActAt).toBe(NOW + PHASE_BOT_DELAY_MS);
    schedulePhase(r, g, [], null, NOW + 2_000);
    expect(g).toMatchObject({ deadline: null, botActAt: null });
  });
});

describe("host controls of a running match", () => {
  const msg: ClientRoomMessage = { type: "game.host", id: "msg_1", command: "pause" };
  const table = () => {
    const r = room([human(0, "u_host"), human(1, "u_p"), bot(2)]);
    r.members["u_admin"] = { ...member("u_admin", null), user: user("u_admin", true) };
    return r;
  };
  const as = (r: ReturnType<typeof table>, userId: string, siteAdmin = false): Actor => ({ userId, member: r.members[userId]!, isHost: r.hostId === userId, siteAdmin });

  it("only the host or a site admin may use them, and only while the match runs", () => {
    const r = table();
    expect(roomCommandDenied(r, as(r, "u_host"), msg, true)).toBeNull();
    expect(roomCommandDenied(r, as(r, "u_admin", true), msg, true)).toBeNull();
    expect(roomCommandDenied(r, as(r, "u_p"), msg, true)).toBe("forbidden");
    expect(roomCommandDenied(r, as(r, "u_host"), msg, false)).toBe("invalid_state");
  });

  it("the protocol accepts only the known commands", async () => {
    const { clientRoomMessageSchema } = await import("@corpo/shared");
    expect(clientRoomMessageSchema.safeParse({ type: "game.host", id: "msg_00001", command: "restart" }).success).toBe(true);
    expect(clientRoomMessageSchema.safeParse({ type: "game.host", id: "msg_00001", command: "reveal_all" }).success).toBe(false);
  });
});
