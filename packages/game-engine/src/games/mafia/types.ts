import { z } from "zod";
import type { MafiaConfig } from "./config";
import type { Faction, RoleId, Team } from "./roles";

export const PHASES = ["intro", "morning", "discussion", "nomination", "defense", "voting", "last_words", "revenge", "night", "over"] as const;
export type Phase = (typeof PHASES)[number];

/** Why a player left the game. Recorded for every death. */
export type DeathCause =
  | "mafia"
  | "triad"
  | "maniac"
  | "shot"
  | "kamikaze"
  | "kamikaze_self"
  | "bodyguard"
  | "counter"
  | "poison"
  | "vote"
  | "nuclear"
  | "revenge";

export interface PlayerState {
  seat: number;
  /** Current role (the Sergeant and the Henchman keep theirs; see `inherited` / `promoted`). */
  role: RoleId;
  alive: boolean;
  /** Extra lives (Lucky) and execution immunities (Politician) left. */
  lives: number;
  immunity: number;
  /** Uses spent per ability key. */
  used: Record<string, number>;
  /** Doctor: last night's patient (no repeat by default), heals on self so far. */
  lastHeal: number | null;
  selfHeals: number;
  /** Black Widow's poison: dies at the end of day `due` ("day") or in night `due` ("night") unless cured. */
  poison: { by: number; at: "day" | "night"; due: number } | null;
  infected: boolean;
  /** Effects for the current day, set by the night: the vote copies the Hypnotist's; no chat / vote; no vote. */
  hypnotizedBy: number | null;
  silenced: boolean;
  voteBanned: boolean;
  /** Mayor revealed in public (vote weight applies). */
  revealed: boolean;
  /** Sergeant took over the investigation; Henchman joined the Mafia's kill. */
  inherited: boolean;
  promoted: boolean;
  /** Side that eliminated this player ("town" = the day vote), for Ghost / Avenger. */
  killedBy: Team | "neutral" | null;
  death: { day: number; cause: DeathCause } | null;
  /** Suicide (Jester) was executed by the vote. */
  jesterWon: boolean;
  /** Avenger's revenge hit the side that eliminated them. */
  revengeHit: boolean;
}

/** What a seat learned privately (investigations, effects on them). */
export interface Knowledge {
  night: number;
  kind:
    | "faction"
    | "role"
    | "sheriff"
    | "killer"
    | "compare"
    | "track"
    | "watch"
    | "witness"
    | "predict"
    | "sleepwalk"
    | "blocked"
    | "inherit"
    | "promoted"
    | "silenced"
    | "vote_banned"
    | "lucky"
    | "shared";
  targets?: number[];
  /** "red" / "black", a role id, a faction, a boolean, or seats. */
  result?: string | boolean | number[] | null;
  /** For results shared with the Sergeant: who found it. */
  from?: number;
}

/** Public table log (everyone sees it). */
export type LogEntry =
  | { kind: "night_falls"; night: number }
  | { kind: "morning"; day: number }
  | { kind: "death"; day: number; seat: number; when: "night" | "day"; reveal: RoleId | Faction | null }
  | { kind: "quiet_night"; day: number }
  | { kind: "nominated"; day: number; by: number; target: number }
  | { kind: "no_nominees"; day: number }
  | { kind: "vote"; day: number; round: number; tallies: Record<number, number>; executed: number[]; tie: boolean; ballots: Record<number, number | null> | null }
  | { kind: "pardon"; day: number; seat: number }
  | { kind: "immunity"; day: number; seat: number }
  | { kind: "nuclear"; day: number; seat: number; victims: number[] }
  | { kind: "revenge"; day: number; seat: number; target: number }
  | { kind: "mayor"; day: number; seat: number }
  | { kind: "jester"; day: number; seat: number }
  | { kind: "silenced"; day: number; seat: number; how: "silenced" | "vote_banned" }
  | { kind: "host"; command: string }
  | { kind: "stalemate" };

/** One acted ability in a night, kept for the end-of-match history. */
export interface NightAct {
  seat: number;
  role: RoleId;
  ability: string;
  targets: number[];
  /** Cancelled by a block (Escort) or a roadblock (Biker). */
  blocked: boolean;
}

export interface MatchHistory {
  nights: Array<{ night: number; acts: NightAct[]; kills: Array<{ team: Team; target: number | null; shooter: number | null }> }>;
  votes: Array<{ day: number; round: number; ballots: Record<number, number | null>; tallies: Record<number, number>; executed: number[] }>;
  deaths: Array<{ seat: number; day: number; when: "night" | "day"; cause: DeathCause; by: Team | "neutral" | null }>;
}

export interface MatchResultInfo {
  /** Winning sides ("town", "mafia", "triad") and neutral roles that won on their own. */
  sides: Array<Team | RoleId>;
  winners: number[];
  draw: boolean;
  reason: string;
}

export interface VoteState {
  round: number;
  candidates: number[];
  /** voter seat → candidate (null = abstained). */
  ballots: Record<number, number | null>;
  /** Judge's secret pardon this vote. */
  pardon: number | null;
}

export interface MafiaState {
  config: MafiaConfig;
  players: PlayerState[];
  /** Role counts dealt (public: the table knows the setup). */
  dealt: Record<RoleId, number>;
  phase: Phase;
  /** Increases at every phase change; actions name it (stale actions are refused). */
  phaseId: number;
  day: number;
  night: number;
  endsAt: number | null;
  paused: { remaining: number } | null;
  /** Seats that finished the current phase (ready, voted, ended their speech). */
  done: boolean[];
  /** Night choices: seat → ability key → targets. */
  choices: Record<number, Record<string, number[]>>;
  /** Today's nominations and nominees (in nomination order). */
  nominations: Array<{ by: number; target: number }>;
  nominees: number[];
  /** Speaking queue of the current phase (turns discussion, defence) and its position. */
  queue: number[];
  turn: number;
  vote: VoteState | null;
  /** Players executed today (last words). */
  executed: number[];
  /** Dead Avengers waiting to take their revenge, and where the day goes on after it. */
  revenge: number[];
  afterRevenge: "discussion" | "dusk" | "night";
  /** What each seat learned privately. */
  knowledge: Knowledge[][];
  log: LogEntry[];
  history: MatchHistory;
  /** Consecutive day + night rounds without anyone eliminated. */
  quietRounds: number;
  eliminatedThisRound: boolean;
  result: MatchResultInfo | null;
  startedAt: number;
  finishedAt: number | null;
}

const seat = z.number().int().min(0).max(15);
const phase = z.number().int().min(0).max(100_000);
const abilityKey = z.string().regex(/^[a-z_]{1,20}$/);

export const mafiaActionSchema = z.discriminatedUnion("type", [
  /** Finish the current phase: seen the role, ready to vote on, end the speech, go to sleep; in a vote: no vote. */
  z.strictObject({ type: z.literal("ready"), phase }),
  /** Choose (or clear, with no targets) the targets of a night ability. */
  z.strictObject({ type: z.literal("target"), phase, ability: abilityKey, targets: z.array(seat).max(2) }),
  z.strictObject({ type: z.literal("nominate"), phase, target: seat }),
  /** Vote for a candidate, or abstain (null). */
  z.strictObject({ type: z.literal("vote"), phase, target: seat.nullable() }),
  /** Day abilities: Mayor's reveal, Judge's pardon, Avenger's revenge. */
  z.strictObject({ type: z.literal("ability"), phase, ability: abilityKey, targets: z.array(seat).max(2) }),
]);
export type MafiaAction = z.infer<typeof mafiaActionSchema>;

// ───────────────────────────── view ─────────────────────────────

export interface AbilityView {
  key: string;
  effect: string;
  when: "night" | "day" | "death";
  targets: 1 | 2;
  /** Seats this ability may choose right now. */
  options: number[];
  /** Uses left (null = unlimited). */
  usesLeft: number | null;
  group?: string;
  /** Usable in the current phase. */
  usable: boolean;
}

export interface PlayerView {
  seat: number;
  alive: boolean;
  /** Role known to this viewer (own, teammates, revealed, end of match), or null. */
  role: RoleId | null;
  /** Faction known to this viewer when the role is not (e.g. reveal "faction"). */
  faction: Faction | null;
  mayor: boolean;
  silenced: boolean;
  voteBanned: boolean;
  nominated: boolean;
  /** Finished the current phase (only shown in public phases: voting, nomination, morning, discussion). */
  done: boolean | null;
}

export interface YouView {
  seat: number;
  role: RoleId;
  faction: Faction;
  team: Team | null;
  alive: boolean;
  done: boolean;
  abilities: AbilityView[];
  choices: Record<string, number[]>;
  /** Teammates' night kill choices (Mafia / Triad), seat → target. */
  teamChoices: Record<number, number | null>;
  knowledge: Knowledge[];
  canVote: boolean;
  canNominate: boolean;
  nominationsLeft: number;
  myVote: number | null | undefined;
  chat: { send: string | null; read: string[] };
  lives: number;
  immunity: number;
}

export interface MafiaView {
  phase: Phase;
  phaseId: number;
  day: number;
  night: number;
  endsAt: number | null;
  paused: boolean;
  players: PlayerView[];
  dealt: Record<RoleId, number>;
  config: Pick<MafiaConfig, "preset" | "rules" | "timers" | "roleOptions">;
  nominees: number[];
  speaker: number | null;
  queue: number[];
  vote: {
    round: number;
    candidates: number[];
    cast: number;
    eligible: number;
    tallies: Record<number, number> | null;
    ballots: Record<number, number | null> | null;
  } | null;
  executed: number[];
  revenge: number[];
  log: LogEntry[];
  you: YouView | null;
  result: MatchResultInfo | null;
  /** End of match only: everything that happened. */
  summary: {
    roles: RoleId[];
    knowledge: Knowledge[][];
    history: MatchHistory;
    durationMs: number;
  } | null;
}
