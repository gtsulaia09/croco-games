/**
 * Mafia bots. A bot knows only its own seat's view: its role, its team, what it learned at night
 * and what was said in public. It follows its team (never targets or votes for a known teammate),
 * acts on its own investigations (a "black" check becomes a suspect, a "red" one is trusted) and
 * otherwise chooses at random. Easy bots pass more often and ignore what they learned.
 */
import type { BotInput } from "../../core/engine";
import type { Rng } from "../../core/rng";
import { ROLES } from "./roles";
import type { MafiaAction, MafiaView } from "./types";

function pickFrom<T>(items: readonly T[], rng: Rng): T | undefined {
  return items.length ? items[rng.int(items.length)] : undefined;
}

/** Seats this bot believes guilty / innocent from its own knowledge. */
function beliefs(view: MafiaView, smart: boolean): { guilty: Set<number>; innocent: Set<number>; mates: Set<number> } {
  const guilty = new Set<number>();
  const innocent = new Set<number>();
  const mates = new Set<number>();
  const you = view.you;
  if (!you) return { guilty, innocent, mates };
  for (const p of view.players) {
    if (p.seat === you.seat || !p.role) continue;
    // A known role on the bot's own side is a teammate (Mafia, Triad); a known town role is trusted.
    const team = ROLES[p.role]?.team ?? null;
    if (you.team && you.team !== "town" && team === you.team) mates.add(p.seat);
    else if (you.team === "town" && team === "town") innocent.add(p.seat);
  }
  if (!smart) return { guilty, innocent, mates };
  for (const k of you.knowledge) {
    const t = k.targets?.[0];
    if (t === undefined) continue;
    if ((k.kind === "faction" || k.kind === "shared" || k.kind === "sleepwalk") && k.result === "black") guilty.add(t);
    if ((k.kind === "faction" || k.kind === "shared" || k.kind === "sleepwalk") && k.result === "red") innocent.add(t);
    if (k.kind === "role" && typeof k.result === "string") {
      if ((ROLES[k.result]?.faction ?? k.result) === "town") innocent.add(t);
      else guilty.add(t);
    }
    if (k.kind === "killer" && k.result === true) guilty.add(t);
    if (k.kind === "witness" && Array.isArray(k.result)) for (const s of k.result) guilty.add(s);
  }
  return { guilty, innocent, mates };
}

export function mafiaBot({ view, legal, seat, difficulty, rng }: BotInput<MafiaView, MafiaAction>): MafiaAction {
  const ready = legal.find((a) => a.type === "ready");
  const fallback = ready ?? legal[0]!;
  const you = view.you;
  if (!you) return fallback;
  const smart = difficulty !== "easy";
  const { guilty, innocent, mates } = beliefs(view, smart);
  const criminal = you.team === "mafia" || you.team === "triad";

  if (view.phase === "night" || view.phase === "intro") {
    for (const ability of you.abilities) {
      if (!ability.usable || ability.when !== "night" || you.choices[ability.key]) continue;
      // Within an exclusive group (check OR shoot) one choice is enough.
      if (ability.group && you.abilities.some((o) => o.group === ability.group && you.choices[o.key])) continue;
      const options = legal.filter((a): a is Extract<MafiaAction, { type: "target" }> => a.type === "target" && a.ability === ability.key);
      if (!options.length) continue;
      // Easy bots sometimes skip; shooting town guns only fire at a known criminal.
      if (ability.effect === "kill" && !criminal && you.faction === "town") {
        const sure = options.find((a) => guilty.has(a.targets[0]!));
        if (sure) return sure;
        continue;
      }
      if (!smart && rng.int(4) === 0) continue;
      let preferred: typeof options = [];
      if (ability.effect === "team_kill") {
        // Follow a teammate's choice so the team agrees.
        const mateChoice = Object.values(you.teamChoices).find((t) => t !== null && t !== undefined);
        preferred = options.filter((a) => a.targets[0] === mateChoice);
      } else if (ability.effect === "heal" || ability.effect === "guard") {
        preferred = options.filter((a) => innocent.has(a.targets[0]!));
      } else if (ability.effect.startsWith("check_") || ability.effect === "watch" || ability.effect === "track") {
        const known = new Set(you.knowledge.flatMap((k) => k.targets ?? []));
        preferred = options.filter((a) => !known.has(a.targets[0]!));
      } else if (ability.effect === "disguise") {
        preferred = options.filter((a) => a.targets[0] !== seat);
      } else if (["block", "vote_ban", "silence", "roadblock", "frame", "hypnotize", "infect", "poison", "kamikaze"].includes(ability.effect)) {
        preferred = criminal ? options : options.filter((a) => guilty.has(a.targets[0]!));
        if (!criminal && !preferred.length && ability.effect === "kamikaze") continue;
      }
      return pickFrom(preferred.length ? preferred : options, rng)!;
    }
    return fallback;
  }

  if (view.phase === "revenge") {
    const options = legal.filter((a) => a.type === "ability");
    const best = options.filter((a) => a.type === "ability" && guilty.has(a.targets[0]!));
    return pickFrom(best.length ? best : options, rng) ?? fallback;
  }

  if (view.phase === "voting") {
    const reveal = legal.find((a) => a.type === "ability" && a.ability === "reveal");
    if (reveal && view.day >= 2 && rng.int(3) === 0) return reveal;
    const votes = legal.filter((a): a is Extract<MafiaAction, { type: "vote" }> => a.type === "vote" && a.target !== null);
    if (!votes.length) return legal.find((a) => a.type === "vote") ?? fallback;
    const notMates = votes.filter((a) => !mates.has(a.target!) && a.target !== seat);
    const suspects = notMates.filter((a) => guilty.has(a.target!));
    const trusted = notMates.filter((a) => !innocent.has(a.target!));
    return pickFrom(suspects.length ? suspects : trusted.length ? trusted : notMates.length ? notMates : votes, rng)!;
  }

  const nominations = legal.filter((a): a is Extract<MafiaAction, { type: "nominate" }> => a.type === "nominate");
  if (nominations.length && you.nominationsLeft > 0) {
    const suspects = nominations.filter((a) => guilty.has(a.target) && !mates.has(a.target));
    if (suspects.length) return pickFrom(suspects, rng)!;
    // Nominate someone now and then so the day has a vote.
    if (view.nominees.length === 0 || rng.int(3) === 0) {
      const options = nominations.filter((a) => !mates.has(a.target) && !innocent.has(a.target));
      const pick = pickFrom(options.length ? options : nominations, rng);
      if (pick && rng.int(2) === 0) return pick;
    }
  }
  return fallback;
}
