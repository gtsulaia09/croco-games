import { randomId } from "@croco/security";
import type { NotificationDto, PublicUser } from "@croco/shared";
import { run } from "./db";
import type { Env } from "./env";

export function lobbyStub(env: Pick<Env, "LOBBY">) {
  return env.LOBBY.get(env.LOBBY.idFromName("global"));
}

/** Kinds stored in D1 (others are push-only to protect the free-tier write quota). */
const PERSISTED = new Set<NotificationDto["kind"]>(["friend_request", "friend_accepted", "game_invitation", "invitation_accepted", "match_completed", "announcement"]);

export async function notify(
  env: Env,
  userId: string,
  kind: NotificationDto["kind"],
  actor: PublicUser | null,
  data: NotificationDto["data"],
): Promise<void> {
  const dto: NotificationDto = { id: randomId("n"), kind, createdAt: Date.now(), read: false, ...(actor ? { actor } : {}), data };
  if (PERSISTED.has(kind)) {
    await run(
      env.DB,
      "INSERT INTO notifications (id, user_id, kind, actor_id, data_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      dto.id,
      userId,
      kind,
      actor?.id ?? null,
      JSON.stringify(data),
      dto.createdAt,
    );
  }
  try {
    await lobbyStub(env).push(userId, dto);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "notification_push_failed", kind, error: String(e) }));
  }
}

/**
 * Per-recipient id of one platform broadcast: a shared random base plus the start of the user id,
 * so D1 (INSERT … SELECT) and the lobby (live push) derive the same id without a lookup.
 * Always `n_` + 26..32 alphanumerics (matches `notificationIdSchema`).
 */
export function broadcastNotificationId(base: string, userId: string): string {
  return `n_${base}${userId.slice(2, 24)}`;
}

/**
 * Stores one announcement for every active player in a single statement and pushes it live to
 * every open lobby socket. Returns how many players received a stored copy.
 */
export async function broadcastAnnouncement(env: Pick<Env, "DB" | "LOBBY">, data: { title: string; text: string }): Promise<{ stored: number; live: number }> {
  const base = randomId("n", 10).slice(2);
  const createdAt = Date.now();
  const payload: NotificationDto["data"] = { title: data.title, text: data.text, scope: "all" };
  const res = await run(
    env.DB,
    `INSERT OR IGNORE INTO notifications (id, user_id, kind, actor_id, data_json, created_at)
     SELECT 'n_' || ? || substr(u.id, 3, 22), u.id, 'announcement', NULL, ?, ?
     FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.status = 'active'`,
    base,
    JSON.stringify(payload),
    createdAt,
  );
  let live = 0;
  try {
    live = await lobbyStub(env).broadcast(base, { kind: "announcement", createdAt, read: false, data: payload });
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "announcement_push_failed", error: String(e) }));
  }
  return { stored: res.meta.changes ?? 0, live };
}
