/**
 * PlayerStateManager — who is alive, which team a seat plays for right now, which abilities it
 * may use, and the one place where players are eliminated (with the cause recorded and every
 * death-triggered effect applied: Avenger's revenge, Sergeant's inheritance, Henchman's promotion,
 * the public reveal the ruleset allows).
 */
import { optionsOf } from "./config";
import { hasPassive, role, ROLES, type AbilityDef, type Team } from "./roles";
import type { DeathCause, MafiaState, PlayerState } from "./types";

export function living(state: MafiaState): PlayerState[] {
  return state.players.filter((p) => p.alive);
}

export function isAlive(state: MafiaState, seat: number): boolean {
  return state.players[seat]?.alive ?? false;
}

/** Team a seat wins with (neutral roles: null). */
export function teamOf(state: MafiaState, seat: number): Team | null {
  return role(state.players[seat]!.role).team;
}

/** Whether the seat takes part in its team's night meeting and shared kill right now. */
export function meets(state: MafiaState, seat: number): boolean {
  const p = state.players[seat]!;
  const def = role(p.role);
  return def.meets || (p.promoted && def.team === "mafia");
}

/** The night channel of a seat ("mafia", "triad") if it meets, else null. */
export function channelOf(state: MafiaState, seat: number): string | null {
  const team = teamOf(state, seat);
  return meets(state, seat) && team && team !== "town" ? team : null;
}

/** Seats of the team that meet at night (alive only unless `all`). */
export function teamMembers(state: MafiaState, team: Team, all = false): number[] {
  return state.players.filter((p) => (all || p.alive) && teamOf(state, p.seat) === team && meets(state, p.seat)).map((p) => p.seat);
}

const INHERITED_CHECK: AbilityDef = { key: "check", effect: "check_faction", when: "night", targets: 1, self: false };
const PROMOTED_KILL: AbilityDef = { key: "kill", effect: "team_kill", when: "night", targets: 1, self: false, targetTeam: "other" };

/** Every ability a seat has (any phase), with role options and inherited / promoted powers. */
export function abilitiesOf(state: MafiaState, seat: number): AbilityDef[] {
  const p = state.players[seat]!;
  const list = role(p.role).abilities(optionsOf(state.config, p.role));
  if (p.inherited) list.push(INHERITED_CHECK);
  if (p.promoted) list.push(PROMOTED_KILL);
  return list;
}

export function usesLeft(p: PlayerState, a: AbilityDef): number | null {
  return a.uses === undefined ? null : Math.max(0, a.uses - (p.used[a.key] ?? 0));
}

/** Whether the seat's role (as it plays now) can kill: the Prosecutor's check. */
export function isKiller(state: MafiaState, seat: number): boolean {
  return abilitiesOf(state, seat).some((a) => a.effect === "team_kill" || a.effect === "kill" || a.effect === "kamikaze" || a.effect === "poison");
}

/** Side that a cause of death belongs to (Ghost / Avenger win conditions). */
export function sideOfCause(state: MafiaState, cause: DeathCause, by: number | null): Team | "neutral" | null {
  if (cause === "vote") return "town";
  if (by === null) return null;
  return teamOf(state, by) ?? "neutral";
}

/**
 * Eliminates `seat` (no-op when already dead) and applies everything a death triggers. `by` is
 * the seat responsible (attacker, voter side), used for Ghost / Avenger. Returns true if they died.
 */
export function eliminate(state: MafiaState, seat: number, cause: DeathCause, by: number | null): boolean {
  const p = state.players[seat];
  if (!p || !p.alive) return false;
  p.alive = false;
  p.killedBy = sideOfCause(state, cause, by);
  p.death = { day: state.day, cause };
  p.poison = null;
  state.eliminatedThisRound = true;
  const when = state.phase === "night" || state.phase === "intro" ? "night" : "day";
  state.history.deaths.push({ seat, day: state.day, when, cause, by: p.killedBy });
  const reveal = state.config.rules.reveal;
  state.log.push({
    kind: "death",
    day: state.day,
    seat,
    when,
    reveal: reveal === "role" ? p.role : reveal === "faction" ? role(p.role).faction : null,
  });
  if (hasPassive(p.role, "avenger") && (p.used["revenge"] ?? 0) === 0) state.revenge.push(seat);
  afterDeath(state);
  return true;
}

/** Sergeant takes over the investigation when no Sheriff / Commissioner lives; Henchman joins the kill when no killing Mafia lives. */
function afterDeath(state: MafiaState): void {
  const investigatorAlive = state.players.some((p) => p.alive && (p.role === "sheriff" || p.role === "commissioner"));
  if (!investigatorAlive) {
    for (const p of state.players) {
      if (p.alive && hasPassive(p.role, "inherit") && !p.inherited) {
        p.inherited = true;
        state.knowledge[p.seat]!.push({ night: state.night, kind: "inherit" });
      }
    }
  }
  const mafiaKillerAlive = state.players.some((p) => p.alive && ROLES[p.role]!.team === "mafia" && meets(state, p.seat));
  if (!mafiaKillerAlive) {
    for (const p of state.players) {
      if (p.alive && hasPassive(p.role, "promote") && !p.promoted) {
        p.promoted = true;
        state.knowledge[p.seat]!.push({ night: state.night, kind: "promoted" });
      }
    }
  }
}

/** Day vote weight of a seat (revealed Mayor counts more). */
export function voteWeight(state: MafiaState, seat: number): number {
  const p = state.players[seat]!;
  if (p.role === "mayor" && p.revealed) return Number(optionsOf(state.config, "mayor")["voteWeight"] ?? 2);
  return 1;
}

/** May vote / nominate today: alive, not silenced (Blackmailer) or charmed / haunted. */
export function canVoteToday(state: MafiaState, seat: number): boolean {
  const p = state.players[seat];
  return Boolean(p && p.alive && !p.silenced && !p.voteBanned);
}

/** Living neighbours of a seat around the table, `radius` on each side (Nuclear Man). */
export function neighbours(state: MafiaState, seat: number, radius: number): number[] {
  const n = state.players.length;
  const out: number[] = [];
  for (const dir of [1, -1]) {
    let found = 0;
    for (let k = 1; k < n && found < radius; k++) {
      const s = (((seat + dir * k) % n) + n) % n;
      if (s === seat) break;
      if (state.players[s]!.alive && !out.includes(s)) {
        out.push(s);
        found++;
      }
    }
  }
  return out;
}
