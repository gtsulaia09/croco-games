/**
 * Who may do what at a table (`src/room/policy.ts`), in plain Node. The workerd suites (rooms,
 * security-hardening …) cover the same rules end to end through real sockets.
 */
import { describe, expect, it } from "vitest";
import type { ClientRoomMessage } from "@corpo/shared";
import { roomCommandDenied, type Actor } from "../../src/room/policy";
import { emptySeat, type RoomData } from "../../src/room/state";
import { bot, human, member, room, user } from "./fixtures";

const id = "msg_1";

/** Host u_host at seat 0, player u_p at seat 1, a bot at seat 2, spectator u_s; waiting for the match. */
function table(extra: Partial<RoomData> = {}): RoomData {
  const r = room([human(0, "u_host"), human(1, "u_p"), bot(2), emptySeat(3)], { phase: "waiting", ...extra });
  r.members["u_s"] = member("u_s", null);
  r.members["u_admin"] = { ...member("u_admin", null), user: user("u_admin", true) };
  return r;
}

const as = (r: RoomData, userId: string, siteAdmin = false): Actor => ({ userId, member: r.members[userId]!, isHost: r.hostId === userId, siteAdmin });
const check = (r: RoomData, a: Actor, msg: ClientRoomMessage, matchRunning = false) => roomCommandDenied(r, a, msg, matchRunning);

describe("room command policy", () => {
  it("lets anyone ping, sync and leave", () => {
    const r = table();
    for (const type of ["ping", "sync", "room.leave"] as const) expect(check(r, as(r, "u_s"), { type, id })).toBeNull();
  });

  it("refuses chat when the table chat is off or the member is muted at the table", () => {
    const r = table();
    expect(check(r, as(r, "u_p"), { type: "chat.send", id, text: "hi" })).toBeNull();
    r.members["u_p"]!.muted = true;
    expect(check(r, as(r, "u_p"), { type: "chat.send", id, text: "hi" })).toBe("muted");
    r.settings.chatEnabled = false;
    expect(check(r, as(r, "u_p"), { type: "chat.send", id, text: "hi" })).toBe("chat_disabled");
  });

  it("lets only the host start the match or change its settings, and settings only before it", () => {
    const r = table();
    expect(check(r, as(r, "u_p"), { type: "room.start", id })).toBe("forbidden");
    expect(check(r, as(r, "u_p", true), { type: "room.start", id })).toBe("forbidden");
    expect(check(r, as(r, "u_host"), { type: "room.start", id })).toBeNull();
    expect(check(r, as(r, "u_p"), { type: "room.updateSettings", id, settings: {} })).toBe("forbidden");
    expect(check(r, as(r, "u_host"), { type: "room.updateSettings", id, settings: {} })).toBeNull();
    r.phase = "playing";
    expect(check(r, as(r, "u_host"), { type: "room.updateSettings", id, settings: {} })).toBe("invalid_state");
  });

  it("lets the host and site admins manage bots, before the match only", () => {
    const r = table();
    expect(check(r, as(r, "u_p"), { type: "room.addBot", id, difficulty: "easy" })).toBe("forbidden");
    expect(check(r, as(r, "u_host"), { type: "room.addBot", id, difficulty: "easy" })).toBeNull();
    expect(check(r, as(r, "u_admin", true), { type: "room.addBot", id, difficulty: "easy" })).toBeNull();
    expect(check(r, as(r, "u_host"), { type: "room.removeBot", id, seat: 2 })).toBeNull();
    expect(check(r, as(r, "u_host"), { type: "room.removeBot", id, seat: 1 })).toBe("invalid_target");
    expect(check(r, as(r, "u_host"), { type: "room.removeBot", id, seat: 8 })).toBe("invalid_target");
    r.phase = "playing";
    expect(check(r, as(r, "u_host"), { type: "room.addBot", id, difficulty: "easy" })).toBe("invalid_state");
    expect(check(r, as(r, "u_host"), { type: "room.removeBot", id, seat: 2 })).toBe("invalid_state");
  });

  it("lets a seated player get ready or move to an empty seat before the match", () => {
    const r = table();
    expect(check(r, as(r, "u_p"), { type: "room.ready", id, ready: true })).toBeNull();
    expect(check(r, as(r, "u_s"), { type: "room.ready", id, ready: true })).toBe("invalid_state");
    expect(check(r, as(r, "u_p"), { type: "room.seat", id, seat: 3 })).toBeNull();
    expect(check(r, as(r, "u_p"), { type: "room.seat", id, seat: 2 })).toBe("invalid_target");
    expect(check(r, as(r, "u_s"), { type: "room.seat", id, seat: 3 })).toBe("invalid_state");
    r.phase = "playing";
    expect(check(r, as(r, "u_p"), { type: "room.ready", id, ready: true })).toBe("invalid_state");
    expect(check(r, as(r, "u_p"), { type: "room.seat", id, seat: 3 })).toBe("invalid_state");
  });

  it("never lets a host kick during a match (that would hand the opponent a rated win); site admins may", () => {
    const r = table();
    expect(check(r, as(r, "u_host"), { type: "room.kick", id, userId: "u_p" })).toBeNull();
    expect(check(r, as(r, "u_p"), { type: "room.kick", id, userId: "u_host" })).toBe("forbidden");
    expect(check(r, as(r, "u_host"), { type: "room.kick", id, userId: "u_host" })).toBe("forbidden");
    expect(check(r, as(r, "u_host"), { type: "room.kick", id, userId: "u_gone" })).toBe("invalid_target");
    r.phase = "playing";
    expect(check(r, as(r, "u_host"), { type: "room.kick", id, userId: "u_p" })).toBe("invalid_state");
    expect(check(r, as(r, "u_admin", true), { type: "room.kick", id, userId: "u_p" })).toBeNull();
  });

  it("protects site admins from being kicked or muted at a table", () => {
    const r = table();
    expect(check(r, as(r, "u_host"), { type: "room.kick", id, userId: "u_admin" })).toBe("forbidden");
    expect(check(r, as(r, "u_host"), { type: "room.mute", id, userId: "u_admin", muted: true })).toBe("invalid_target");
    expect(check(r, as(r, "u_host"), { type: "room.mute", id, userId: "u_p", muted: true })).toBeNull();
    expect(check(r, as(r, "u_p"), { type: "room.mute", id, userId: "u_host", muted: true })).toBe("forbidden");
  });

  it("hands the host role only to a seated member", () => {
    const r = table();
    expect(check(r, as(r, "u_host"), { type: "room.transferHost", id, userId: "u_p" })).toBeNull();
    expect(check(r, as(r, "u_host"), { type: "room.transferHost", id, userId: "u_s" })).toBe("invalid_target");
    expect(check(r, as(r, "u_p"), { type: "room.transferHost", id, userId: "u_p" })).toBe("forbidden");
  });

  it("accepts game actions only from a seat its owner plays in a running match", () => {
    const r = table({ phase: "playing" });
    const action: ClientRoomMessage = { type: "game.action", id, rev: 0, action: {} };
    expect(check(r, as(r, "u_p"), action, true)).toBeNull();
    expect(check(r, as(r, "u_p"), action, false)).toBe("invalid_state");
    expect(check(r, as(r, "u_s"), action, true)).toBe("invalid_state");
    r.seats[1]!.botControlled = true;
    expect(check(r, as(r, "u_p"), action, true)).toBe("invalid_state");
    r.seats[1]!.botControlled = false;
    r.seats[1]!.forfeited = true;
    expect(check(r, as(r, "u_p"), action, true)).toBe("invalid_state");
  });
});
