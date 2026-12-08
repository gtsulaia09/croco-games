/**
 * Ending a user's live connections. Tickets are only issued to valid sessions, but WebSockets that
 * are already open live on (heartbeats keep them up). Whenever an account loses access — suspension,
 * "sign out everywhere", a revoked device, deletion — its open sockets are closed as well.
 */
import { GAME_TYPES, WS_CLOSE } from "@corpo/shared";
import { one } from "./db";
import type { Env } from "./env";
import { lobbyStub } from "./notify";
import { gameChatStub } from "./routes/chat";

export async function disconnectUserEverywhere(env: Pick<Env, "DB" | "ROOM" | "LOBBY" | "GAME_CHAT">, userId: string, code: number = WS_CLOSE.unauthorized, reason = "session ended"): Promise<void> {
  const tasks: Promise<unknown>[] = [lobbyStub(env).disconnectUser(userId, code, reason)];
  for (const game of GAME_TYPES) tasks.push(gameChatStub(env, game).disconnectUser(userId, code, reason));
  const room = await one<{ room_id: string }>(env.DB, "SELECT room_id FROM room_members WHERE user_id = ? AND left_at IS NULL", userId);
  if (room) tasks.push(env.ROOM.get(env.ROOM.idFromName(room.room_id)).disconnectUser(userId, code, reason));
  const results = await Promise.allSettled(tasks);
  for (const r of results) if (r.status === "rejected") console.error(JSON.stringify({ level: "error", msg: "disconnect_failed", user: userId, error: String(r.reason).slice(0, 200) }));
}
