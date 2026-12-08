/**
 * NightActionResolver — resolves every night choice at once, server-side, in a fixed order so the
 * result never depends on who clicked first:
 *
 *   1. blocks      Escort (cancels all of the target's night actions; "lover" mode also protects),
 *                  Biker (cancels the target's killing actions). Blocks themselves cannot be blocked.
 *   2. modifiers   Priest's blessing (cures poison / infection, shields from tonight's status
 *                  effects), Lawyer's defence (target looks innocent), Informer's frame (target
 *                  looks guilty; a defended player stays innocent).
 *   3. protection  Doctor's heal, Bodyguard's guard, Chess Player's prediction.
 *   4. attacks     the Mafia / Triad shared kill, Maniac, Sheriff / Commissioner shots, Kamikaze;
 *                  status effects for the next day: poison, infection, hypnosis, silence, vote bans.
 *   5. results     investigations see the modifiers; Spy / Psychoanalyst / Homeless see the visits.
 *   6. deaths      predictions stop Mafia attacks; a Bodyguard takes every attack on the guarded
 *                  player (and may strike back); a heal (or the Lover's night) stops all attacks —
 *                  or one, by rule; a Lucky player's extra life stops what is left. Each player dies
 *                  at most once, with the first remaining attack as the recorded cause.
 */
import type { Rng } from "../../core/rng";
import { optionsOf } from "./config";
import { abilitiesOf, eliminate, isKiller, meets, teamMembers, teamOf, usesLeft } from "./players";
import { hasPassive, role, type AbilityDef, type NightEffect, type Team } from "./roles";
import type { DeathCause, Knowledge, MafiaState, NightAct } from "./types";

/** Resolution order of night effects (lower first). Exported for the rules document and tests. */
export const EFFECT_PRIORITY: Record<NightEffect, number> = {
  block: 10,
  roadblock: 10,
  cleanse: 20,
  disguise: 20,
  frame: 20,
  heal: 30,
  guard: 30,
  predict: 30,
  team_kill: 40,
  kill: 40,
  kamikaze: 40,
  poison: 45,
  infect: 45,
  hypnotize: 45,
  silence: 45,
  vote_ban: 45,
  check_faction: 50,
  check_role: 50,
  check_sheriff: 50,
  check_killer: 50,
  compare: 50,
  track: 50,
  watch: 50,
  witness: 55,
};

const INVESTIGATIONS = new Set<string>(["check_faction", "check_role", "check_sheriff", "check_killer", "compare", "track", "watch", "witness"]);
const KILLING = new Set<string>(["team_kill", "kill", "kamikaze", "poison"]);

/** Whether a night effect may be used tonight (the first night follows the `firstNight` rule). */
export function allowedTonight(state: MafiaState, effect: string): boolean {
  if (state.night > 0) return true;
  const rule = state.config.rules.firstNight;
  if (rule === "full") return true;
  return rule === "investigations" && INVESTIGATIONS.has(effect);
}

/** Two seats are on the same side for targeting rules only when both meet at night (a Henchman stays a stranger). */
function sameTeam(state: MafiaState, a: number, b: number): boolean {
  const t = teamOf(state, a);
  return t !== null && t !== "town" && t === teamOf(state, b) && meets(state, a) && meets(state, b);
}

/** Seats an ability of `seat` may target right now. */
export function targetOptions(state: MafiaState, seat: number, a: AbilityDef): number[] {
  const p = state.players[seat]!;
  const doctor = a.effect === "heal" ? optionsOf(state.config, p.role) : null;
  return state.players
    .filter((t) => {
      if (!t.alive) return false;
      if (t.seat === seat && !a.self) return false;
      if (a.targetTeam === "own" && t.seat !== seat && !sameTeam(state, seat, t.seat)) return false;
      if (a.targetTeam === "other" && sameTeam(state, seat, t.seat)) return false;
      if (doctor) {
        if (t.seat === seat && doctor["selfHeal"] === "once" && p.selfHeals >= 1) return false;
        if (!doctor["repeat"] && p.lastHeal === t.seat) return false;
      }
      return true;
    })
    .map((t) => t.seat);
}

/** Night abilities a seat may use in the current night (alive, uses left, allowed tonight; Ghost while dead). */
export function nightAbilities(state: MafiaState, seat: number): AbilityDef[] {
  const p = state.players[seat]!;
  return abilitiesOf(state, seat).filter(
    (a) => a.when === "night" && (a.whileDead ? !p.alive : p.alive) && usesLeft(p, a) !== 0 && allowedTonight(state, a.effect) && targetOptions(state, seat, a).length > 0,
  );
}

/** A team's shared night target from its members' choices under the `mafiaKill` rule. */
export function teamTarget(state: MafiaState, team: Team): { target: number | null; voters: Array<{ seat: number; target: number }> } {
  const members = teamMembers(state, team).filter((s) => nightAbilities(state, s).some((a) => a.effect === "team_kill"));
  const voters: Array<{ seat: number; target: number }> = [];
  for (const s of members) {
    const ability = nightAbilities(state, s).find((a) => a.effect === "team_kill")!;
    const t = state.choices[s]?.[ability.key]?.[0];
    if (t !== undefined && targetOptions(state, s, ability).includes(t)) voters.push({ seat: s, target: t });
  }
  if (!voters.length) return { target: null, voters };
  const rule = state.config.rules.mafiaKill;
  if (rule === "unanimous") {
    const first = voters[0]!.target;
    return { target: voters.length === members.length && voters.every((v) => v.target === first) ? first : null, voters };
  }
  if (rule === "leader") {
    const lead = voters.find((v) => role(state.players[v.seat]!.role).leader);
    if (lead) return { target: lead.target, voters };
  }
  const count = new Map<number, number>();
  for (const v of voters) count.set(v.target, (count.get(v.target) ?? 0) + 1);
  const max = Math.max(...count.values());
  const top = [...count.entries()].filter(([, c]) => c === max).map(([t]) => t);
  return { target: top.length === 1 ? top[0]! : null, voters };
}

interface Act {
  seat: number;
  ability: AbilityDef;
  targets: number[];
}

interface Attack {
  target: number;
  by: number;
  cause: DeathCause;
  /** Shared Mafia / Triad kill (a Chess Player's prediction stops the Mafia's). */
  team?: Team;
}

function learn(state: MafiaState, seat: number, k: Omit<Knowledge, "night">): void {
  state.knowledge[seat]!.push({ night: state.night, ...k });
}

/**
 * Resolves the current night in place: statuses, investigations, deaths. The caller checks for a
 * winner afterwards. `rng` is used only by the Sleepwalker's wandering.
 */
export function resolveNight(state: MafiaState, rng: Rng): void {
  const night = state.night;
  const rules = state.config.rules;
  const acts: Act[] = [];
  for (const p of state.players) {
    for (const a of nightAbilities(state, p.seat)) {
      if (a.effect === "team_kill") continue;
      const t = state.choices[p.seat]?.[a.key];
      if (!t || t.length !== a.targets || (a.targets === 2 && t[0] === t[1])) continue;
      const options = targetOptions(state, p.seat, a);
      if (!t.every((x) => options.includes(x))) continue;
      acts.push({ seat: p.seat, ability: a, targets: [...t] });
    }
  }
  acts.sort((x, y) => EFFECT_PRIORITY[x.ability.effect as NightEffect] - EFFECT_PRIORITY[y.ability.effect as NightEffect] || x.seat - y.seat);

  // 1. Blocks (not blockable themselves).
  const blocked = new Set<number>();
  const roadblocked = new Set<number>();
  const loverProtected = new Set<number>();
  for (const act of acts) {
    const t = act.targets[0]!;
    if (act.ability.effect === "block") {
      blocked.add(t);
      if (optionsOf(state.config, state.players[act.seat]!.role)["mode"] === "lover") loverProtected.add(t);
    } else if (act.ability.effect === "roadblock") roadblocked.add(t);
  }
  const cancelled = (seat: number, effect: string) => effect !== "block" && effect !== "roadblock" && (blocked.has(seat) || (roadblocked.has(seat) && KILLING.has(effect)));
  for (const s of blocked) if (state.players[s]!.alive) learn(state, s, { kind: "blocked" });

  // The shared kills: the target by the team's rule, carried out by an unblocked member who chose it.
  const teamKills: Array<{ team: Team; target: number | null; shooter: number | null }> = [];
  for (const team of ["mafia", "triad"] as const) {
    const members = teamMembers(state, team);
    if (!members.length) continue;
    const { target, voters } = teamTarget(state, team);
    if (target === null) {
      if (voters.length) teamKills.push({ team, target: null, shooter: null });
      continue;
    }
    const free = (s: number) => !cancelled(s, "team_kill");
    const chose = voters.filter((v) => v.target === target).map((v) => v.seat);
    const leader = chose.find((s) => role(state.players[s]!.role).leader && free(s));
    const shooter = leader ?? chose.find(free) ?? members.find((s) => free(s) && nightAbilities(state, s).some((a) => a.effect === "team_kill")) ?? null;
    teamKills.push({ team, target, shooter });
  }

  const record: NightAct[] = acts.map((a) => ({ seat: a.seat, role: state.players[a.seat]!.role, ability: a.ability.key, targets: a.targets, blocked: cancelled(a.seat, a.ability.effect) }));
  for (const p of state.players) {
    const kill = nightAbilities(state, p.seat).find((a) => a.effect === "team_kill");
    const t = kill ? state.choices[p.seat]?.[kill.key] : undefined;
    if (kill && t?.length) record.push({ seat: p.seat, role: p.role, ability: kill.key, targets: [...t], blocked: cancelled(p.seat, "team_kill") });
  }
  state.history.nights.push({ night, acts: record, kills: teamKills });

  const live = acts.filter((a) => !cancelled(a.seat, a.ability.effect));
  for (const a of live) {
    const p = state.players[a.seat]!;
    if (a.ability.uses !== undefined) p.used[a.ability.key] = (p.used[a.ability.key] ?? 0) + 1;
  }

  // 2. Modifiers.
  const blessed = new Set<number>();
  const disguised = new Set<number>();
  const framed = new Set<number>();
  for (const a of live) {
    const t = a.targets[0]!;
    if (a.ability.effect === "cleanse") {
      blessed.add(t);
      const target = state.players[t]!;
      target.poison = null;
      target.infected = false;
    } else if (a.ability.effect === "disguise") disguised.add(t);
    else if (a.ability.effect === "frame") framed.add(t);
  }

  // 3. Protection.
  const healed = new Set<number>(loverProtected);
  const guards = new Map<number, number[]>();
  const predictions = new Map<number, number[]>();
  for (const a of live) {
    const t = a.targets[0]!;
    const p = state.players[a.seat]!;
    if (a.ability.effect === "heal") {
      healed.add(t);
      p.lastHeal = t;
      if (t === a.seat) p.selfHeals += 1;
      state.players[t]!.poison = null;
    } else if (a.ability.effect === "guard") guards.set(t, [...(guards.get(t) ?? []), a.seat]);
    else if (a.ability.effect === "predict") predictions.set(t, [...(predictions.get(t) ?? []), a.seat]);
  }
  // A Doctor who chose nobody keeps no "last patient" (no-repeat applies to consecutive heals).
  for (const p of state.players) if (p.alive && !live.some((a) => a.seat === p.seat && a.ability.effect === "heal")) p.lastHeal = null;

  // 4. Attacks and next-day effects.
  const attacks: Attack[] = [];
  const selfDeaths: number[] = [];
  for (const k of teamKills) if (k.target !== null && k.shooter !== null) attacks.push({ target: k.target, by: k.shooter, cause: k.team === "triad" ? "triad" : "mafia", team: k.team });
  for (const a of live) {
    const t = a.targets[0]!;
    const target = state.players[t]!;
    const shielded = blessed.has(t);
    switch (a.ability.effect) {
      case "kill":
        // A neutral killer (Maniac) or a town gun (Sheriff / Commissioner shot).
        attacks.push({ target: t, by: a.seat, cause: role(state.players[a.seat]!.role).faction === "neutral" ? "maniac" : "shot" });
        break;
      case "kamikaze":
        attacks.push({ target: t, by: a.seat, cause: "kamikaze" });
        selfDeaths.push(a.seat);
        break;
      case "poison":
        if (!shielded && !healed.has(t)) {
          const delay = optionsOf(state.config, state.players[a.seat]!.role)["delay"] === "night" ? "night" : "day";
          target.poison = { by: a.seat, at: delay, due: night + 1 };
        }
        break;
      case "infect":
        if (!shielded) target.infected = true;
        break;
      case "hypnotize":
        if (!shielded) target.hypnotizedBy = a.seat;
        break;
      case "silence":
        if (!shielded) {
          target.silenced = true;
          learn(state, t, { kind: "silenced" });
        }
        break;
      case "vote_ban":
        if (!shielded) {
          target.voteBanned = true;
          learn(state, t, { kind: "vote_banned" });
        }
        break;
      default:
        break;
    }
  }

  // 5. Investigations and observations.
  const visits = new Map<number, Set<number>>();
  const visitedBy = new Map<number, number[]>();
  const visit = (from: number, to: number) => {
    if (from === to) return;
    if (!visits.has(to)) visits.set(to, new Set());
    visits.get(to)!.add(from);
    visitedBy.set(from, [...(visitedBy.get(from) ?? []), to]);
  };
  for (const a of live) for (const t of a.targets) visit(a.seat, t);
  for (const k of teamKills) if (k.target !== null && k.shooter !== null) visit(k.shooter, k.target);
  for (const p of state.players) {
    if (!p.alive || !hasPassive(p.role, "sleepwalk") || blocked.has(p.seat)) continue;
    const others = state.players.filter((o) => o.alive && o.seat !== p.seat);
    if (!others.length) continue;
    const to = others[rng.int(others.length)]!.seat;
    visit(p.seat, to);
    learn(state, p.seat, { kind: "sleepwalk", targets: [to], result: looksBlack(to) ? "black" : "red" });
  }

  function looksBlack(seat: number): boolean {
    if (disguised.has(seat)) return false;
    if (framed.has(seat)) return true;
    return role(state.players[seat]!.role).black;
  }
  function apparentFaction(seat: number): string {
    if (disguised.has(seat)) return "town";
    if (framed.has(seat)) return "mafia";
    return role(state.players[seat]!.role).faction;
  }

  for (const a of live) {
    const t = a.targets[0]!;
    const by = state.players[a.seat]!;
    switch (a.ability.effect) {
      case "check_faction": {
        const result = looksBlack(t) ? "black" : "red";
        learn(state, a.seat, { kind: "faction", targets: [t], result });
        // The Sergeant works with the Sheriff / Commissioner and hears every check.
        if (!by.inherited) {
          for (const s of state.players) if (s.alive && hasPassive(s.role, "inherit") && !s.inherited) learn(state, s.seat, { kind: "shared", targets: [t], result, from: a.seat });
        }
        break;
      }
      case "check_role": {
        const mode = optionsOf(state.config, by.role)["result"];
        const result = mode === "faction" ? apparentFaction(t) : disguised.has(t) ? "citizen" : framed.has(t) ? "mafia" : state.players[t]!.role;
        learn(state, a.seat, { kind: "role", targets: [t], result });
        break;
      }
      case "check_sheriff": {
        const mode = optionsOf(state.config, by.role)["checks"];
        const target = state.players[t]!;
        const result = mode === "investigators" ? Boolean(role(target.role).investigator || target.inherited) : target.role === "sheriff" || target.role === "commissioner";
        learn(state, a.seat, { kind: "sheriff", targets: [t], result });
        break;
      }
      case "check_killer":
        learn(state, a.seat, { kind: "killer", targets: [t], result: disguised.has(t) ? false : framed.has(t) ? true : isKiller(state, t) });
        break;
      case "compare": {
        const [x, y] = a.targets as [number, number];
        learn(state, a.seat, { kind: "compare", targets: [x, y], result: apparentFaction(x) === apparentFaction(y) });
        break;
      }
      case "track":
        learn(state, a.seat, { kind: "track", targets: [t], result: [...new Set(visitedBy.get(t) ?? [])] });
        break;
      case "watch":
        learn(state, a.seat, { kind: "watch", targets: [t], result: [...(visits.get(t) ?? [])].filter((v) => v !== a.seat).sort((m, n) => m - n) });
        break;
      default:
        break;
    }
  }

  // 6. Deaths.
  const original = [...attacks];
  let pending = [...attacks];
  // Predictions: a Chess Player who foresaw the Mafia's target stops that attack and learns the shooter.
  for (const a of live) {
    if (a.ability.effect !== "predict") continue;
    const t = a.targets[0]!;
    const hit = pending.find((x) => x.target === t && x.team === "mafia");
    learn(state, a.seat, { kind: "predict", targets: [t], result: hit ? [hit.by] : null });
    if (hit) pending = pending.filter((x) => !(x.target === t && x.team === "mafia"));
  }
  // Bodyguards: the first guard takes every attack on the guarded player and may strike back once.
  const redirected: Attack[] = [];
  for (const target of [...new Set(pending.map((x) => x.target))].sort((m, n) => m - n)) {
    const guard = (guards.get(target) ?? []).find((g) => state.players[g]!.alive && g !== target);
    if (guard === undefined) continue;
    const onTarget = pending.filter((x) => x.target === target);
    pending = pending.filter((x) => x.target !== target);
    for (const x of onTarget) redirected.push({ target: guard, by: x.by, cause: "bodyguard" });
    if (optionsOf(state.config, state.players[guard]!.role)["counter"] && onTarget[0]) redirected.push({ target: onTarget[0].by, by: guard, cause: "counter" });
  }
  pending.push(...redirected);

  const deaths = new Map<number, { cause: DeathCause; by: number | null }>();
  for (const target of [...new Set(pending.map((x) => x.target))].sort((m, n) => m - n)) {
    let onTarget = pending.filter((x) => x.target === target);
    if (healed.has(target)) onTarget = rules.healStopsAll ? [] : onTarget.slice(1);
    const p = state.players[target]!;
    if (onTarget.length && p.lives > 0) {
      p.lives -= 1;
      onTarget = [];
      learn(state, target, { kind: "lucky" });
    }
    if (onTarget.length) deaths.set(target, { cause: onTarget[0]!.cause, by: onTarget[0]!.by });
  }
  for (const s of selfDeaths) if (!deaths.has(s)) deaths.set(s, { cause: "kamikaze_self", by: s });
  // Poison that was set to work at night.
  for (const p of state.players) {
    if (p.alive && p.poison?.at === "night" && p.poison.due === night && !deaths.has(p.seat)) deaths.set(p.seat, { cause: "poison", by: p.poison.by });
  }
  // The Homeless saw who came to kill at the house they slept at.
  for (const a of live) {
    if (a.ability.effect !== "witness") continue;
    const t = a.targets[0]!;
    const atk = original.find((x) => x.target === t);
    learn(state, a.seat, { kind: "witness", targets: [t], result: atk ? [atk.by] : null });
  }

  for (const [seat, d] of [...deaths.entries()].sort((x, y) => x[0] - y[0])) eliminate(state, seat, d.cause, d.by);
}

/** Who is still choosing at night (for bots and the table's "everyone is ready" check). */
export function nightParticipants(state: MafiaState): number[] {
  return state.players.filter((p) => p.alive || nightAbilities(state, p.seat).length > 0).map((p) => p.seat);
}

export { teamOf, teamMembers };
