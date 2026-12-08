/**
 * Communication zones: who can hear (voice and camera) and read (table chat) whom, decided by the
 * server alone. Pure, so the rules are unit-tested in plain Node; RoomDO feeds it the room, the
 * running game's chat policy (`GameEngine.chatPolicy`) and the open breakout rooms.
 *
 * Every member has, at any moment,
 *   - one zone their voice / camera / messages reach (`speak`), or null when nobody may hear them;
 *   - the zones they hear and read (`hear`).
 * A listener receives a speaker's tracks only while `canHear(listener, speaker)`. RoomVoice
 * refuses every other pull and force-closes, at the SFU, every pull that stops being allowed when
 * the zones change (night falls, a player dies, a breakout room opens or closes).
 *
 * The zones:
 *   - "public"        the table (everyone in the waiting room; the living by day in a match);
 *   - team channels   "mafia" / "triad": the living members of a team that meets, at night;
 *   - "dead"          the Ghost Lounge: eliminated players (when the rules allow it);
 *   - "spectators"    spectators during a match (they hear the table but nobody hears them);
 *   - "breakout:<id>" a breakout room: its members hear and read only each other.
 * The dead and spectators also hear the public table (they watch the game), never the reverse.
 */
import type { ChatPolicy } from "@corpo/game-engine";

export const PUBLIC_ZONE = "public";
export const SPECTATOR_ZONE = "spectators";
const BREAKOUT_PREFIX = "breakout:";

export interface Zone {
  /** Where this member's voice, camera and messages go now; null = nobody may hear them. */
  speak: string | null;
  /** Zones this member hears and reads. */
  hear: readonly string[];
}

export interface ZoneMember {
  seat: number | null;
  spectator: boolean;
}

export interface ZoneContext {
  /** A match is running (otherwise everyone shares the public table). */
  playing: boolean;
  /** The running game's chat rights for a seat (null: spectators), or null when the game has none. */
  policy(seat: number | null): ChatPolicy | null;
  /** The open breakout room of a member, or null. */
  breakoutOf(userId: string): string | null;
}

export const breakoutZone = (id: string): string => `${BREAKOUT_PREFIX}${id}`;
export const isBreakoutZone = (zone: string | null | undefined): boolean => Boolean(zone?.startsWith(BREAKOUT_PREFIX));

export function zoneOf(ctx: ZoneContext, userId: string, member: ZoneMember): Zone {
  const breakout = ctx.breakoutOf(userId);
  if (breakout) {
    const zone = breakoutZone(breakout);
    return { speak: zone, hear: [zone] };
  }
  if (!ctx.playing) return { speak: PUBLIC_ZONE, hear: [PUBLIC_ZONE] };
  const seated = member.seat !== null && !member.spectator;
  const policy = ctx.policy(seated ? member.seat : null);
  if (!policy) {
    // A game without table rules: players talk at the table, spectators listen.
    return seated ? { speak: PUBLIC_ZONE, hear: [PUBLIC_ZONE] } : { speak: SPECTATOR_ZONE, hear: [PUBLIC_ZONE, SPECTATOR_ZONE] };
  }
  if (!seated) return { speak: SPECTATOR_ZONE, hear: unique([PUBLIC_ZONE, SPECTATOR_ZONE, ...policy.read]) };
  return { speak: policy.send, hear: unique([PUBLIC_ZONE, ...policy.read]) };
}

/** Whether `listener` may receive what `speaker` says / shows right now. */
export function canHear(listener: Zone, speaker: Zone): boolean {
  return speaker.speak !== null && listener.hear.includes(speaker.speak);
}

/**
 * Table chat rights derived from a zone: where messages go ("public" or a channel) and which
 * private channels may be read (the public table chat is always readable: it is the table's log).
 */
export function chatRights(zone: Zone): ChatPolicy {
  return { send: zone.speak, read: zone.hear.filter((z) => z !== PUBLIC_ZONE) };
}

function unique(list: string[]): string[] {
  return [...new Set(list)];
}
