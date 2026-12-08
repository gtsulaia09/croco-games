/**
 * Match configuration: the preset, the role counts chosen by the host, each role's options, the
 * day / night rules and the phase timers. Strict schemas with defaults: `{}` is a valid Classic
 * Mafia config that scales with the number of players.
 *
 * `roles: null` means "automatic": the preset is dealt for however many players sit at the table
 * when the match starts. As soon as the host changes a count the config holds explicit counts
 * (preset "custom" or the preset it started from), and those must add up to the players exactly.
 */
import { z } from "zod";
import { FACTIONS, ROLE_IDS, ROLES, defaultRoleOptions, role, type Faction, type RoleId, type RoleOptionValues } from "./roles";

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 16;

export const PRESETS = ["classic", "extended", "city", "full", "custom"] as const;
export type Preset = (typeof PRESETS)[number];

const roleIdSchema = z.string().refine((id) => ROLE_IDS.includes(id), "unknown_role");
const countSchema = z.number().int().min(0).max(MAX_PLAYERS);

/** Per-role options: every role with options gets a strict object with its defaults. */
const roleOptionsShape: Record<string, z.ZodType> = {};
for (const id of ROLE_IDS) {
  const specs = ROLES[id]!.options;
  if (!specs?.length) continue;
  const fields: Record<string, z.ZodType> = {};
  for (const o of specs) {
    if (o.kind === "boolean") fields[o.key] = z.boolean().default(o.default);
    else if (typeof o.default === "number") fields[o.key] = z.union(o.values.map((v) => z.literal(v as number)) as unknown as [z.ZodLiteral<number>, z.ZodLiteral<number>]).default(o.default);
    else fields[o.key] = z.enum(o.values as [string, ...string[]]).default(o.default);
  }
  roleOptionsShape[id] = z.strictObject(fields).prefault({});
}

export const mafiaRulesSchema = z
  .strictObject({
    /** What happens on the first night: the Mafia only meet; investigators may also check; or a full night. */
    firstNight: z.enum(["introduction", "investigations", "full"]).default("introduction"),
    /** Open table talk with a timer, or one speech per player in turn (nominations during your speech). */
    discussion: z.enum(["open", "turns"]).default("open"),
    /** Nominations each player may make per day. */
    nominationLimit: z.number().int().min(1).max(3).default(1),
    selfNomination: z.boolean().default(false),
    /** Each nominee gets a timed defence speech before the vote. */
    defense: z.boolean().default(true),
    /**
     * Ballots are always sealed while the vote runs (only how many have voted is shown). When the vote
     * is resolved, "open" publishes who voted for whom; "secret" publishes the counts only.
     */
    voting: z.enum(["open", "secret"]).default("open"),
    allowVoteChange: z.boolean().default(false),
    allowAbstain: z.boolean().default(true),
    /** "plurality": most votes is enough; "majority": more than half of the living voters' weight. */
    majority: z.enum(["plurality", "majority"]).default("plurality"),
    /** A tie after the vote: revote between the tied (then nobody), nobody, all tied, or a random one. */
    tie: z.enum(["revote", "none", "all", "random"]).default("revote"),
    /** What the table learns about an eliminated player. */
    reveal: z.enum(["none", "faction", "role"]).default("none"),
    /** How the Mafia (and the Triad) choose their target: the Don / Boss decides, most votes, or all must agree. */
    mafiaKill: z.enum(["leader", "plurality", "unanimous"]).default("leader"),
    /** A heal (or a Lover's night) stops every attack on that player, or only one. */
    healStopsAll: z.boolean().default(true),
    /** Eliminated players talk to each other in a dead-only chat. */
    deadChat: z.boolean().default(true),
    /** Eliminated players see every role (they can no longer talk to the living). */
    deadSeeRoles: z.boolean().default(false),
    /** The town must also eliminate hostile killers (Maniac, Black Widow) to win. */
    townMustKillNeutrals: z.boolean().default(true),
    /** Rounds in a row without anyone eliminated before the match ends in a draw. */
    stalemateRounds: z.number().int().min(2).max(10).default(4),
    /**
     * The night and the open discussion always run to the end of their timer, even when everyone is
     * done early (a minimum phase length; at night it also hides how quickly the roles acted).
     */
    fullTimers: z.boolean().default(false),
  })
  .prefault({});
export type MafiaRules = z.infer<typeof mafiaRulesSchema>;

export const mafiaTimersSchema = z
  .strictObject({
    intro: z.number().int().min(10).max(120).default(25),
    morning: z.number().int().min(5).max(60).default(10),
    discussion: z.number().int().min(30).max(600).default(180),
    speech: z.number().int().min(15).max(180).default(45),
    nomination: z.number().int().min(10).max(120).default(30),
    defense: z.number().int().min(10).max(120).default(30),
    voting: z.number().int().min(10).max(120).default(45),
    lastWords: z.number().int().min(5).max(120).default(20),
    night: z.number().int().min(15).max(180).default(60),
    revenge: z.number().int().min(10).max(60).default(20),
  })
  .prefault({});
export type MafiaTimers = z.infer<typeof mafiaTimersSchema>;

export const mafiaConfigSchema = z.strictObject({
  preset: z.enum(PRESETS).default("classic"),
  /** Explicit role counts, or null to deal the preset for the table size. */
  roles: z.partialRecord(roleIdSchema, countSchema).nullable().default(null),
  roleOptions: z.strictObject(roleOptionsShape).prefault({}),
  rules: mafiaRulesSchema,
  timers: mafiaTimersSchema,
});

export interface MafiaConfig {
  preset: Preset;
  roles: Partial<Record<RoleId, number>> | null;
  roleOptions: Record<RoleId, RoleOptionValues>;
  rules: MafiaRules;
  timers: MafiaTimers;
}

export function parseConfig(raw: unknown = {}): MafiaConfig {
  return mafiaConfigSchema.parse(raw) as MafiaConfig;
}

export function optionsOf(config: MafiaConfig, id: RoleId): RoleOptionValues {
  return { ...defaultRoleOptions(id), ...(config.roleOptions[id] ?? {}) };
}

// ───────────────────────────── presets ─────────────────────────────

type Counts = Record<RoleId, number>;

function add(counts: Counts, id: RoleId, n = 1): void {
  if (n > 0) counts[id] = (counts[id] ?? 0) + n;
}

/** Fill `slots` with the roles in `order` (one each, skipping roles that need more players), rest with `filler`. */
function fill(counts: Counts, slots: number, order: Array<[RoleId, number]>, players: number, filler: RoleId, keep = 0): void {
  let left = slots;
  for (const [id, minPlayers] of order) {
    if (left <= keep) break;
    if (players < minPlayers) continue;
    add(counts, id);
    left--;
  }
  add(counts, filler, left);
}

/** The criminals at a table of `players`: a third of the table, at least one. */
export function criminalCount(players: number): number {
  return Math.max(1, Math.floor(players / 3));
}

/** Role counts of a preset for a table size (Custom starts from Classic). */
export function presetRoles(preset: Preset, players: number): Counts {
  const counts: Counts = {};
  const criminals = criminalCount(players);
  switch (preset) {
    case "classic":
    case "custom": {
      // Classic sports Mafia: 10 players = 6 citizens, 2 mafia, the Don, the Sheriff.
      if (criminals >= 2) {
        add(counts, "don");
        add(counts, "mafia", criminals - 1);
      } else add(counts, "mafia");
      add(counts, "sheriff");
      add(counts, "citizen", players - criminals - 1);
      return counts;
    }
    case "extended": {
      // 10 players = 3 citizens, 2 mafia, the Don, Sheriff, Doctor, Detective, Bodyguard.
      if (criminals >= 2) {
        add(counts, "don");
        add(counts, "mafia", criminals - 1);
      } else add(counts, "mafia");
      fill(counts, players - criminals, [["sheriff", 0], ["doctor", 0], ["detective", 0], ["bodyguard", 0]], players, "citizen");
      return counts;
    }
    case "city": {
      const neutrals: RoleId[] = [];
      if (players >= 9) neutrals.push("maniac");
      if (players >= 12) neutrals.push("suicide");
      for (const id of neutrals) add(counts, id);
      fill(counts, criminals, [["don", 0], ["lawyer", 7], ["blackmailer", 10]], players, "mafia");
      fill(
        counts,
        players - criminals - neutrals.length,
        [["sheriff", 0], ["doctor", 0], ["escort", 6], ["journalist", 8], ["mayor", 9], ["sergeant", 11], ["bodyguard", 12]],
        players,
        "citizen",
        1,
      );
      return counts;
    }
    case "full": {
      const neutrals: RoleId[] = [];
      if (players >= 8) neutrals.push("maniac");
      if (players >= 10) neutrals.push("suicide");
      if (players >= 12) neutrals.push("ghost");
      if (players >= 15) neutrals.push("avenger");
      for (const id of neutrals) add(counts, id);
      const triad = players >= 13 ? 2 : 0;
      if (triad) {
        add(counts, "triad_boss");
        add(counts, "triad_member", triad - 1);
      }
      fill(counts, criminals - triad, [["don", 0], ["lawyer", 6], ["informer", 9], ["blackmailer", 11], ["henchman", 14]], players, "mafia");
      fill(
        counts,
        players - criminals - neutrals.length,
        [
          ["sheriff", 0],
          ["doctor", 0],
          ["detective", 6],
          ["escort", 7],
          ["bodyguard", 8],
          ["journalist", 9],
          ["priest", 10],
          ["mayor", 11],
          ["spy", 12],
          ["judge", 13],
          ["lucky", 14],
          ["leader", 15],
          ["sergeant", 16],
        ],
        players,
        "citizen",
        1,
      );
      return counts;
    }
  }
}

/** The role counts a match with this config deals at a table of `players`. */
export function resolveRoles(config: MafiaConfig, players: number): Counts {
  if (!config.roles) return presetRoles(config.preset, players);
  const out: Counts = {};
  for (const [id, n] of Object.entries(config.roles)) if (n && n > 0) out[id] = n;
  return out;
}

// ───────────────────────────── setup validation ─────────────────────────────

export interface SetupSummary {
  players: number;
  selected: number;
  remaining: number;
  byFaction: Record<Faction, number>;
  /** Problems that block the start. */
  errors: string[];
  /** Balance concerns: shown to the host, who may start anyway. */
  warnings: string[];
}

function abilityEffects(id: RoleId, config: MafiaConfig): string[] {
  return role(id)
    .abilities(optionsOf(config, id))
    .map((a) => a.effect);
}

/**
 * Checks role counts against the table: blocking errors (counts that do not add up, impossible or
 * already-decided setups) and balance warnings. Shared by the engine (start refusal), the room and
 * the lobby UI, so they always agree.
 */
export function summarizeSetup(config: MafiaConfig, players: number): SetupSummary {
  const counts = resolveRoles(config, players);
  const byFaction = Object.fromEntries(FACTIONS.map((f) => [f, 0])) as Record<Faction, number>;
  let selected = 0;
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const [id, n] of Object.entries(counts)) {
    const def = ROLES[id];
    if (!def) continue;
    selected += n;
    byFaction[def.faction] += n;
    if (n > def.maxCopies) errors.push(`too_many:${id}`);
  }
  if (players < MIN_PLAYERS || players > MAX_PLAYERS) errors.push("table_size");
  if (selected !== players) errors.push(selected < players ? "too_few_roles" : "too_many_roles");
  for (const [id, n] of Object.entries(counts)) {
    const req = ROLES[id]?.requires;
    if (n > 0 && req && !req.some((r) => (counts[r] ?? 0) > 0)) errors.push(`requires:${id}`);
  }
  const killers = Object.entries(counts).filter(([id, n]) => n > 0 && abilityEffects(id, config).some((e) => e === "team_kill" || e === "kill" || e === "poison"));
  const criminalKillers = killers.filter(([id]) => ROLES[id]!.faction !== "town");
  if (criminalKillers.length === 0) errors.push("no_threat");
  const mafia = (counts["mafia"] ?? 0) + Object.entries(counts).filter(([id]) => id !== "mafia" && ROLES[id]?.team === "mafia").reduce((s, [, n]) => s + n, 0);
  const triad = byFaction.triad;
  const others = selected - mafia - triad;
  // A side that already has parity at the start would win before anyone plays.
  if (selected === players && ((mafia > 0 && triad === 0 && mafia >= selected - mafia) || (triad > 0 && mafia === 0 && triad >= selected - triad))) errors.push("decided");

  if (selected === players && players > 0) {
    const criminalShare = (mafia + triad) / players;
    if (criminalShare > 0.4) warnings.push("too_many_criminals");
    if (players >= 8 && criminalShare < 0.2) warnings.push("too_few_criminals");
    if (byFaction.neutral / players > 0.25) warnings.push("many_neutrals");
    const hasInvestigator = Object.entries(counts).some(([id, n]) => n > 0 && ROLES[id]!.faction === "town" && abilityEffects(id, config).some((e) => e.startsWith("check_") || e === "compare"));
    if (!hasInvestigator && others > 0) warnings.push("no_investigator");
    if (killers.filter(([id]) => ROLES[id]!.win === "solo_killer").length > 1) warnings.push("many_solo_killers");
    if (triad > 0 && mafia === 0) warnings.push("triad_without_mafia");
  }
  return { players, selected, remaining: players - selected, byFaction, errors, warnings };
}

/** First blocking problem of this config at a table of `players`, as a room error code, or null. */
export function setupIssue(config: MafiaConfig, players: number): string | null {
  const summary = summarizeSetup(config, players);
  if (!summary.errors.length) return null;
  return summary.errors.some((e) => e === "too_few_roles" || e === "too_many_roles") ? "mafia_role_count" : "mafia_invalid_roles";
}
