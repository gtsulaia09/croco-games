/**
 * Who may do what at a table: the checks a room message must pass before the room changes
 * anything. Pure (room state + message in, error code out), so the rules are unit-tested in plain
 * Node; `RoomDO.handle` runs them first and then only performs the change.
 *
 * Checks that need I/O or mutable limiter state stay in the Durable Object: the chat flood limiter,
 * the account's platform-wide mute / suspension (D1), the game config schema, room capacity,
 * action idempotency and revision.
 */
import type { ClientRoomMessage } from "@corpo/shared";
import type { MemberData, RoomData } from "./state";

export interface Actor {
  userId: string;
  member: MemberData;
  /** The table's creator (or whoever the host role was handed to). */
  isHost: boolean;
  /** A site administrator sitting at the table: manages players and bots like the host and moderates during a match. */
  siteAdmin: boolean;
}

/** The error code that refuses `msg` from `actor`, or null when the room may go ahead. */
export function roomCommandDenied(room: RoomData, actor: Actor, msg: ClientRoomMessage, matchRunning: boolean): string | null {
  const { member, isHost, siteAdmin, userId } = actor;
  const canManage = isHost || siteAdmin;
  switch (msg.type) {
    case "chat.send":
      if (!room.settings.chatEnabled) return "chat_disabled";
      if (member.muted) return "muted";
      return null;
    case "room.ready":
      return room.phase !== "waiting" || member.seat === null ? "invalid_state" : null;
    case "room.start":
      return isHost ? null : "forbidden";
    case "room.addBot":
      if (!canManage) return "forbidden";
      return room.phase !== "waiting" ? "invalid_state" : null;
    case "room.removeBot": {
      if (!canManage) return "forbidden";
      if (room.phase !== "waiting") return "invalid_state";
      const seat = room.seats[msg.seat];
      return !seat || seat.kind !== "bot" ? "invalid_target" : null;
    }
    case "room.seat": {
      // Before the match: sit down at another empty seat (choosing a partner in team games).
      if (room.phase !== "waiting" || member.seat === null || member.spectator) return "invalid_state";
      const target = room.seats[msg.seat];
      return !target || target.kind !== "empty" ? "invalid_target" : null;
    }
    case "room.kick": {
      if (!canManage || msg.userId === userId) return "forbidden";
      // Removing a player from a running match forfeits their seat (last place, rated). A host
      // could use that to hand an opponent a loss, so during a match only site admins
      // (moderation) may remove players.
      if (room.phase === "playing" && !siteAdmin) return "invalid_state";
      const target = room.members[msg.userId];
      if (!target) return "invalid_target";
      return target.user.badges.admin ? "forbidden" : null;
    }
    case "room.mute": {
      if (!canManage || msg.userId === userId) return "forbidden";
      const target = room.members[msg.userId];
      return !target || target.user.badges.admin ? "invalid_target" : null;
    }
    case "room.transferHost": {
      if (!isHost) return "forbidden";
      const target = room.members[msg.userId];
      return !target || target.spectator ? "invalid_target" : null;
    }
    case "room.updateSettings":
      if (!isHost) return "forbidden";
      return room.phase !== "waiting" ? "invalid_state" : null;
    case "room.lock":
      return canManage ? null : "forbidden";
    case "room.hand":
      // Lowering someone else's hand is moderation.
      if (msg.userId !== undefined && msg.userId !== userId) return canManage && !msg.raised ? null : "forbidden";
      return member.spectator ? "invalid_state" : null;
    case "room.react":
      return null;
    case "breakout.open":
    case "breakout.move":
    case "breakout.close":
      if (!canManage) return "forbidden";
      if (room.settings.breakouts === false) return "breakouts_disabled";
      return room.phase === "finished" ? "invalid_state" : null;
    case "game.host":
      // Pause, skip, extend or restart the running match: the table's host, or a site admin moderating.
      if (!canManage) return "forbidden";
      return matchRunning ? null : "invalid_state";
    case "game.action": {
      if (member.seat === null || !matchRunning) return "invalid_state";
      const seat = room.seats[member.seat]!;
      // A bot is playing this seat (forfeited, or taken over after a disconnect).
      return seat.botControlled || seat.forfeited ? "invalid_state" : null;
    }
    default:
      // ping, sync, room.leave: always allowed; voice messages: checked by RoomVoice.
      return null;
  }
}
