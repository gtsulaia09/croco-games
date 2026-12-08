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

  it("refuses to start when the roles do not fit the table", async () => {
    const { sockets } = await table("mafia_count", { preset: "custom", roles: { mafia: 1, citizen: 2 } });
    const start = { type: "room.start", id: msgId() };
    sockets[0]!.send(start);
    expect((await sockets[0]!.next((m) => m.type === "error" && m.id === start.id)).code).toBe("mafia_role_count");
  });
});
