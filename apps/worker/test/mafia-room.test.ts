/**
 * Mafia at the room layer: roles stay secret per socket, the Mafia's night chat reaches only the
 * Mafia, the town cannot talk at night, only the host controls the match, and a setup whose
 * role count does not fit the table cannot start.
 */
import { describe, expect, it } from "vitest";
import { env, runInDurableObject } from "cloudflare:test";
import { attach, msgId, openRoomSocket, player, type Client } from "./helpers";

const roles = { mafia: 1, sheriff: 1, citizen: 2 };

const baseRoom = {
  gameType: "mafia",
  name: "Mafia room",
  visibility: "public",
  maxPlayers: 4,
  allowSpectators: true,
  bots: 0,
  botDifficulty: "easy",
  turnSeconds: 30,
  autoStart: false,
  chatEnabled: true,
  allowInvites: true,
  gameConfig: { preset: "custom", roles },
};

const stateOf = (roomId: string) =>
  runInDurableObject(env.ROOM.get(env.ROOM.idFromName(roomId)), async (instance) => (instance as unknown as { game: { state: { players: Array<{ role: string }> } } }).game.state);

async function connect(c: Client, roomId: string) {
  const { res } = await openRoomSocket(c, roomId);
  expect(res.status).toBe(101);
  const h = attach(res.webSocket!);
  await h.next((m) => m.type === "hello");
  return h;
}

async function table(prefix: string, gameConfig: Record<string, unknown> = baseRoom.gameConfig) {
  const clients = await Promise.all([0, 1, 2, 3].map((i) => player(`${prefix}_${i}`)));
  const created = await clients[0]!.json("POST", "/api/rooms", { ...baseRoom, gameConfig });
  expect(created.status).toBe(201);
  const roomId = created.body.id as string;
  for (const c of clients.slice(1)) expect((await c.json("POST", `/api/rooms/${roomId}/join`, {})).status).toBe(200);
  const sockets = [];
  for (const c of clients) sockets.push(await connect(c, roomId));
  return { roomId, sockets };
}

async function started(prefix: string) {
  const t = await table(prefix);
  t.sockets[0]!.send({ type: "room.start", id: msgId() });
  const frames = await Promise.all(t.sockets.map((h) => h.next((m) => m.type === "game")));
  return { ...t, frames };
}

describe("Mafia rooms", () => {
  it("shows every player only their own role", async () => {
    const { roomId, frames } = await started("mafia_view");
    const state = await stateOf(roomId);
    for (const f of frames) {
      const seat = f.view.you.seat as number;
      expect(f.view.you.role).toBe(state.players[seat]!.role);
      const known = (f.view.players as Array<{ seat: number; role: string | null }>).filter((p) => p.role !== null).map((p) => p.seat);
      expect(known).toEqual([seat]);
    }
  });

  it("the Mafia talk privately at night; the town cannot talk", async () => {
    const { sockets, frames } = await started("mafia_chat");
    const mafiaAt = frames.findIndex((f) => f.view.you.role === "mafia");
    const townAt = frames.findIndex((f) => f.view.you.role !== "mafia");
    const secret = { type: "chat.send", id: msgId(), text: "we take the sheriff tonight" };
    sockets[mafiaAt]!.send(secret);
    const got = await sockets[mafiaAt]!.next((m) => m.type === "chat" && m.message.kind === "user");
    expect(got.message.channel).toBe("mafia");
    const blocked = { type: "chat.send", id: msgId(), text: "hello?" };
    sockets[townAt]!.send(blocked);
    expect((await sockets[townAt]!.next((m) => m.type === "error" && m.id === blocked.id)).code).toBe("chat_closed");
    // The town's sockets never received the Mafia's line.
    sockets[townAt]!.send({ type: "sync", id: msgId() });
    const hello = await sockets[townAt]!.next((m) => m.type === "hello");
    expect(JSON.stringify(hello.chat)).not.toContain("sheriff tonight");
  });

  it("only the host controls the match", async () => {
    const { sockets } = await started("mafia_host");
    const denied = { type: "game.host", id: msgId(), command: "pause" };
    sockets[1]!.send(denied);
    expect((await sockets[1]!.next((m) => m.type === "error" && m.id === denied.id)).code).toBe("forbidden");
    sockets[0]!.send({ type: "game.host", id: msgId(), command: "pause" });
    const paused = await sockets[1]!.next((m) => m.type === "game" && m.view.paused === true);
    expect(paused.deadline).toBeNull();
  });

  it("a town player cannot react, raise a hand or speak at night; the Mafia's reactions reach only the Mafia", async () => {
    const { sockets, frames } = await started("mafia_react");
    const mafiaAt = frames.findIndex((f) => f.view.you.role === "mafia");
    const townAt = frames.findIndex((f) => f.view.you.role !== "mafia");
    const react = { type: "room.react", id: msgId(), reaction: "laugh" };
    sockets[townAt]!.send(react);
    expect((await sockets[townAt]!.next((m) => m.type === "error" && m.id === react.id)).code).toBe("chat_closed");
    const hand = { type: "room.hand", id: msgId(), raised: true };
    sockets[townAt]!.send(hand);
    expect((await sockets[townAt]!.next((m) => m.type === "error" && m.id === hand.id)).code).toBe("chat_closed");
    // The Mafia (alone in this setup) sees their own reaction; nobody in the town receives it.
    sockets[mafiaAt]!.send({ type: "room.react", id: msgId(), reaction: "think" });
    await sockets[mafiaAt]!.next((m) => m.type === "react" && m.reaction === "think");
    sockets[townAt]!.send({ type: "ping", id: msgId() });
    const seen: string[] = [];
    await sockets[townAt]!.next((m) => {
      seen.push(m.type);
      return m.type === "pong";
    });
    expect(seen).not.toContain("react");
  });

  it("a locked table refuses new players", async () => {
    const host = await player("mafia_lock_0");
    const created = await host.json("POST", "/api/rooms", baseRoom);
    const roomId = created.body.id as string;
    const h = await connect(host, roomId);
    h.send({ type: "room.lock", id: msgId(), locked: true });
    await h.next((m) => m.type === "room" && m.room.locked === true);
    const late = await player("mafia_lock_1");
    const res = await late.json("POST", `/api/rooms/${roomId}/join`, {});
    expect(res.status).not.toBe(200);
    expect(res.body.error.code).toBe("room_locked");
  });

  it("breakout rooms are private: their chat never reaches the main room or another breakout", async () => {
    const { sockets } = await table("mafia_breakout");
    const ids = await Promise.all(sockets.map(async (h) => {
      h.send({ type: "sync", id: msgId() });
      return (await h.next((m) => m.type === "hello")).you.userId as string;
    }));
    sockets[0]!.send({ type: "breakout.open", id: msgId(), rooms: 2, capacity: 2, seconds: 60, assign: [{ userId: ids[0], room: 0 }, { userId: ids[1], room: 0 }, { userId: ids[2], room: 1 }, { userId: ids[3], room: 1 }] });
    await sockets[2]!.next((m) => m.type === "room" && m.room.breakouts?.rooms.length === 2);
    sockets[0]!.send({ type: "chat.send", id: msgId(), text: "room one secret" });
    const got = await sockets[1]!.next((m) => m.type === "chat" && m.message.kind === "user");
    expect(got.message.channel).toMatch(/^breakout:/);
    sockets[2]!.send({ type: "sync", id: msgId() });
    const other = await sockets[2]!.next((m) => m.type === "hello");
    expect(JSON.stringify(other.chat)).not.toContain("room one secret");
    // Closing the rooms brings everyone back to the table.
    sockets[0]!.send({ type: "breakout.close", id: msgId() });
    await sockets[3]!.next((m) => m.type === "room" && m.room.breakouts === null);
  });

  it("refuses to start when the roles do not fit the table", async () => {
    const { sockets } = await table("mafia_count", { preset: "custom", roles: { mafia: 1, citizen: 2 } });
    const start = { type: "room.start", id: msgId() };
    sockets[0]!.send(start);
    expect((await sockets[0]!.next((m) => m.type === "error" && m.id === start.id)).code).toBe("mafia_role_count");
  });
});
