/**
 * VictoryConditionEngine — checked after every elimination batch (night, execution, dusk poison,
 * revenge) and at the end of each round:
 *  - Mafia (or Triad): at least as many members alive as everyone else, with no other killing
 *    side left (another criminal team or a hostile killer keeps the game going);
 *  - Town: no Mafia and no Triad alive (and no Maniac / Black Widow, by rule);
 *  - Maniac / Black Widow: alive with at most one other player and no criminal team left;
 *  - Patient Zero: the living players are infected (all others, or half by option);
 *  - Suicide: executed by the vote (ends the game only by option; otherwise an individual win);
 *  - a draw: nobody alive, two hostile killers left facing each other, or the stalemate rule.
 * Individual neutral wins (Hypnotist, Nuclear Man, Ghost, Avenger, Suicide) are added to whoever won.
 */
import { optionsOf } from "./config";
import { living, teamOf } from "./players";
import { role, type RoleId, type Team } from "./roles";
import type { MafiaState, MatchResultInfo } from "./types";

function result(state: MafiaState, sides: Array<Team | RoleId>, draw: boolean, reason: string): MatchResultInfo {
  const winners: number[] = [];
  for (const p of state.players) {
    const def = role(p.role);
    let won = false;
    switch (def.win) {
      case "team":
        won = def.team !== null && sides.includes(def.team);
        break;
      case "solo_killer":
      case "infect":
        won = p.alive && sides.includes(p.role);
        break;
      case "jester":
        won = p.jesterWon;
        break;
      case "survive":
        won = p.alive;
        break;
      case "ghost":
        won = p.alive || (p.killedBy !== null && p.killedBy !== "neutral" && !sides.includes(p.killedBy));
        break;
      case "avenger":
        won = p.alive || p.revengeHit;
        break;
    }
    if (won) winners.push(p.seat);
  }
  const individual = state.players.filter((p) => winners.includes(p.seat) && role(p.role).team === null && !sides.includes(p.role)).map((p) => p.role);
  return { sides: [...sides, ...new Set(individual)], winners, draw, reason };
}

export function checkVictory(state: MafiaState): MatchResultInfo | null {
  const rules = state.config.rules;
  const alive = living(state);
  if (alive.length === 0) return result(state, [], true, "everyone_dead");

  const jester = state.players.find((p) => p.jesterWon);
  if (jester && optionsOf(state.config, jester.role)["endsGame"]) return result(state, [jester.role], false, "jester");

  const pz = alive.find((p) => role(p.role).win === "infect");
  if (pz) {
    const others = alive.filter((p) => p.seat !== pz.seat);
    const infected = others.filter((p) => p.infected).length;
    const goal = optionsOf(state.config, pz.role)["goal"];
    if (others.length > 0 && (goal === "half" ? infected * 2 >= others.length : infected === others.length)) return result(state, [pz.role], false, "infection");
  }

  const mafia = alive.filter((p) => teamOf(state, p.seat) === "mafia").length;
  const triad = alive.filter((p) => teamOf(state, p.seat) === "triad").length;
  const solos = alive.filter((p) => role(p.role).win === "solo_killer");
  const town = alive.filter((p) => teamOf(state, p.seat) === "town").length;

  if (mafia > 0 && triad === 0 && solos.length === 0 && mafia >= alive.length - mafia) return result(state, ["mafia"], false, "mafia_parity");
  if (triad > 0 && mafia === 0 && solos.length === 0 && triad >= alive.length - triad) return result(state, ["triad"], false, "triad_parity");
  if (solos.length === 1 && mafia === 0 && triad === 0 && alive.length <= 2) return result(state, [solos[0]!.role], false, "last_killer");
  if (mafia === 0 && triad === 0 && (solos.length === 0 || !rules.townMustKillNeutrals)) {
    return town > 0 ? result(state, ["town"], false, "town_cleared") : result(state, [], true, "no_town");
  }
  const killingSides = (mafia > 0 ? 1 : 0) + (triad > 0 ? 1 : 0) + solos.length;
  if (alive.length <= 2 && killingSides >= 2) return result(state, [], true, "standoff");
  if (state.quietRounds >= rules.stalemateRounds) return result(state, [], true, "stalemate");
  return null;
}

/** Placements for the room: winners first (1), everyone else second; a draw without winners puts everyone first. */
export function placementsOf(state: MafiaState): number[] {
  const winners = state.result?.winners ?? [];
  if (winners.length === 0) return state.players.map(() => 1);
  return state.players.map((p) => (winners.includes(p.seat) ? 1 : 2));
}
