/**
 * Role secrecy: what each seat may see. A seat sees its own role and knowledge; Mafia / Triad
 * members see their team; a Henchman sees the Mafia (by option); the Sergeant and the
 * Sheriff / Commissioner see each other; everyone sees what was announced (a revealed Mayor,
 * reveals on death by rule, an executed Suicide, a Politician's immunity, a Nuclear blast).
 * Eliminated players see every role only when the ruleset says so. Spectators see public
 * information only. Everything is revealed when the match is over.
 */
import type { ChatPolicy } from "../../core/engine";
import { optionsOf } from "./config";
import { DAY_PHASES, actorsOf, participants } from "./game";
import { nightAbilities, targetOptions } from "./night";
import { abilitiesOf, canVoteToday, channelOf, meets, teamOf, usesLeft } from "./players";
import { hasPassive, role, type Faction, type RoleId } from "./roles";
import type { AbilityView, MafiaState, MafiaView, PlayerView, YouView } from "./types";
import { eligibleVoters, nominationOptions, nominationsLeft } from "./voting";

/** Phases in which who has finished is public (it says nothing about roles). */
const PUBLIC_PROGRESS = new Set(["morning", "discussion", "nomination", "voting"]);

/** The role of `target` as `viewer` knows it, or null. */
export function knownRole(s: MafiaState, viewer: number | null, target: number): RoleId | null {
  const t = s.players[target]!;
  if (s.phase === "over") return t.role;
  const v = viewer !== null ? s.players[viewer] : undefined;
  if (v && !v.alive && s.config.rules.deadSeeRoles) return t.role;
  if (v && v.seat === target) return t.role;
  // Announced in public.
  if (t.role === "mayor" && t.revealed) return t.role;
  if (t.jesterWon) return t.role;
  if (!t.alive && s.config.rules.reveal === "role") return t.role;
  if (s.log.some((e) => (e.kind === "immunity" || e.kind === "nuclear") && e.seat === target)) return t.role;
  if (!v) return null;
  // Teams that meet know each other.
  const team = teamOf(s, target);
  if (team && team !== "town" && team === teamOf(s, v.seat) && meets(s, v.seat) && meets(s, target)) return t.role;
  // The Henchman knows the Mafia (one way).
  if (hasPassive(v.role, "promote") && optionsOf(s.config, v.role)["knowsMafia"] && team === "mafia" && meets(s, target)) return t.role;
  // The Sergeant and the investigators work together.
  if (hasPassive(v.role, "inherit") && (t.role === "sheriff" || t.role === "commissioner")) return t.role;
  if ((v.role === "sheriff" || v.role === "commissioner") && hasPassive(t.role, "inherit")) return t.role;
  return null;
}

function knownFaction(s: MafiaState, viewer: number | null, target: number, known: RoleId | null): Faction | null {
  if (known) return role(known).faction;
  const t = s.players[target]!;
  if (!t.alive && s.config.rules.reveal === "faction") return role(t.role).faction;
  void viewer;
  return null;
}

/** The spectators' channel during a match. */
export const SPECTATORS = "spectators";

/** Table chat rights (see `GameEngine.chatPolicy`). Voice follows the same channels (the room's voice zones). */
export function chatPolicy(s: MafiaState, seat: number | null): ChatPolicy {
  if (s.phase === "over") return { send: "public", read: [] };
  const night = s.phase === "night" || s.phase === "intro";
  // Spectators talk among themselves: the living never read them, so they cannot help or hint.
  if (seat === null || !s.players[seat]) return { send: SPECTATORS, read: [SPECTATORS] };
  const p = s.players[seat]!;
  const rules = s.config.rules;
  if (!p.alive) {
    const read = rules.deadChat ? ["dead"] : [];
    if (s.phase === "last_words" && s.executed.includes(seat)) return { send: "public", read };
    return { send: rules.deadChat ? "dead" : null, read };
  }
  const channel = channelOf(s, seat);
  const read = channel ? [channel] : [];
  if (night) return { send: channel, read };
  if (p.silenced) return { send: null, read };
  switch (s.phase) {
    case "discussion":
      return { send: rules.discussion === "open" || s.queue[s.turn] === seat ? "public" : null, read };
    case "defense":
      return { send: s.queue[s.turn] === seat ? "public" : null, read };
    case "last_words":
      return { send: null, read };
    default:
      return { send: "public", read };
  }
}

function abilityViews(s: MafiaState, seat: number): AbilityView[] {
  const p = s.players[seat]!;
  const night = s.phase === "night" || s.phase === "intro";
  const usableNight = night ? nightAbilities(s, seat) : [];
  return abilitiesOf(s, seat).map((a) => {
    let options: number[] = [];
    let usable = false;
    if (a.when === "night") {
      usable = usableNight.some((u) => u.key === a.key);
      options = usable ? targetOptions(s, seat, a) : [];
    } else if (a.effect === "reveal") usable = p.alive && !p.revealed && DAY_PHASES.has(s.phase) && usesLeft(p, a) !== 0;
    else if (a.effect === "pardon") usable = p.alive && s.phase === "voting" && s.vote?.pardon === null && usesLeft(p, a) !== 0;
    else if (a.effect === "revenge") {
      usable = s.phase === "revenge" && s.revenge.includes(seat);
      options = usable ? s.players.filter((o) => o.alive && o.seat !== seat).map((o) => o.seat) : [];
    }
    return { key: a.key, effect: a.effect, when: a.when, targets: a.targets, options, usesLeft: usesLeft(p, a), ...(a.group ? { group: a.group } : {}), usable };
  });
}

function youView(s: MafiaState, seat: number): YouView {
  const p = s.players[seat]!;
  const def = role(p.role);
  const night = s.phase === "night" || s.phase === "intro";
  const teamChoices: Record<number, number | null> = {};
  if (night && meets(s, seat) && p.alive) {
    for (const mate of s.players) {
      if (!mate.alive || mate.seat === seat || !meets(s, mate.seat) || teamOf(s, mate.seat) !== teamOf(s, seat)) continue;
      const kill = nightAbilities(s, mate.seat).find((a) => a.effect === "team_kill");
      teamChoices[mate.seat] = kill ? (s.choices[mate.seat]?.[kill.key]?.[0] ?? null) : null;
    }
  }
  const voting = s.phase === "voting" && s.vote !== null;
  const nominating = s.phase === "nomination" || (s.phase === "discussion" && s.config.rules.discussion === "turns" && s.queue[s.turn] === seat);
  return {
    seat,
    role: p.role,
    faction: def.faction,
    team: def.team,
    alive: p.alive,
    done: !actorsOf(s).includes(seat),
    abilities: abilityViews(s, seat),
    choices: { ...(s.choices[seat] ?? {}) },
    teamChoices,
    knowledge: [...s.knowledge[seat]!],
    canVote: voting && canVoteToday(s, seat) && (!(seat in s.vote!.ballots) || s.config.rules.allowVoteChange),
    canNominate: nominating && nominationOptions(s, seat).length > 0 && participants(s).includes(seat),
    nominationsLeft: nominationsLeft(s, seat),
    myVote: voting ? s.vote!.ballots[seat] : undefined,
    chat: chatPolicy(s, seat),
    lives: p.lives,
    immunity: p.immunity,
  };
}

export function buildView(s: MafiaState, seat: number | null): MafiaView {
  const viewer = seat !== null && s.players[seat] ? seat : null;
  const actors = new Set(actorsOf(s));
  const progress = PUBLIC_PROGRESS.has(s.phase);
  const players: PlayerView[] = s.players.map((p) => {
    const known = knownRole(s, viewer, p.seat);
    return {
      seat: p.seat,
      alive: p.alive,
      role: known,
      faction: knownFaction(s, viewer, p.seat, known),
      mayor: p.role === "mayor" && p.revealed,
      silenced: p.alive && DAY_PHASES.has(s.phase) && p.silenced,
      voteBanned: p.alive && DAY_PHASES.has(s.phase) && p.voteBanned,
      nominated: s.nominees.includes(p.seat),
      done: progress && participants(s).includes(p.seat) ? !actors.has(p.seat) : null,
    };
  });
  const vote = s.vote && (s.phase === "voting" || s.phase === "defense")
    ? (() => {
        const v = s.vote!;
        // Ballots stay sealed until the vote is resolved: only how many have voted is public. The
        // result (counts, and the names when voting is "open") is published in the log afterwards.
        return {
          round: v.round,
          candidates: [...v.candidates],
          cast: Object.keys(v.ballots).length,
          eligible: eligibleVoters(s).length,
          tallies: null,
          ballots: null,
        };
      })()
    : null;
  return {
    phase: s.phase,
    phaseId: s.phaseId,
    day: s.day,
    night: s.night,
    endsAt: s.endsAt,
    paused: s.paused !== null,
    players,
    dealt: { ...s.dealt },
    config: { preset: s.config.preset, rules: s.config.rules, timers: s.config.timers, roleOptions: s.config.roleOptions },
    nominees: [...s.nominees],
    speaker: s.phase === "discussion" || s.phase === "defense" ? (s.queue[s.turn] ?? null) : null,
    queue: [...s.queue],
    vote,
    executed: [...s.executed],
    revenge: [...s.revenge],
    log: s.log.slice(-120),
    you: viewer !== null ? youView(s, viewer) : null,
    result: s.result,
    summary:
      s.phase === "over"
        ? { roles: s.players.map((p) => p.role), knowledge: s.knowledge.map((k) => [...k]), history: s.history, durationMs: (s.finishedAt ?? s.startedAt) - s.startedAt }
        : null,
  };
}
