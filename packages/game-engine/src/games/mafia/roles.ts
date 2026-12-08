/**
 * RoleRegistry — every Mafia role as data: faction, team, abilities (with their resolution effect,
 * targeting rules and usage limits), passive traits, investigation appearance, win condition and
 * the role's own options. The engine, the night resolver, the victory check, the bots and the UI
 * read roles only through this registry, so a new role is one new entry (plus its text), not a
 * change to the game engine.
 *
 * Many of these roles exist in different Mafia rulesets with different powers. The behaviour
 * chosen here is documented per role in docs/games/rules/mafia.md ("Corpo implementation"); where
 * rulesets disagree on something important, the role has an option instead of a silent mix.
 */

export const FACTIONS = ["town", "mafia", "triad", "neutral"] as const;
export type Faction = (typeof FACTIONS)[number];

/** Teams that win together and (Mafia, Triad) meet at night. Neutral roles have no team. */
export type Team = "town" | "mafia" | "triad";

/** What a night ability does when it resolves (see night.ts for the order). */
export type NightEffect =
  | "team_kill"
  | "kill"
  | "kamikaze"
  | "heal"
  | "guard"
  | "block"
  | "roadblock"
  | "predict"
  | "vote_ban"
  | "silence"
  | "check_faction"
  | "check_role"
  | "check_sheriff"
  | "check_killer"
  | "compare"
  | "track"
  | "watch"
  | "witness"
  | "disguise"
  | "frame"
  | "cleanse"
  | "poison"
  | "hypnotize"
  | "infect";

/** Day abilities: Mayor's reveal, Judge's pardon (during the vote), Avenger's revenge (after death). */
export type DayEffect = "reveal" | "pardon" | "revenge";

/** Passive traits read by the engine at the moment they matter. */
export type Passive = "lucky" | "immunity" | "tiebreak" | "inherit" | "promote" | "sleepwalk" | "jester" | "ghost" | "nuclear" | "avenger";

export type WinCondition =
  /** Wins with its team (town, mafia, triad). */
  | "team"
  /** Last killer standing: alive with at most one other player and no other killing side left. */
  | "solo_killer"
  /** Wins (alone) when executed by the day vote. */
  | "jester"
  /** Wins with whoever wins, if alive at the end. */
  | "survive"
  /** Wins when the living players are infected (all others, or half, by option). */
  | "infect"
  /** Wins alive at the end, or when the side that eliminated them does not win. */
  | "ghost"
  /** Wins alive at the end, or when their revenge hit the side that eliminated them. */
  | "avenger";

export interface AbilityDef {
  /** Key unique within the role, sent by the client (e.g. "kill", "check", "shoot"). */
  key: string;
  effect: NightEffect | DayEffect;
  when: "night" | "day" | "death";
  /** Number of players to choose. */
  targets: 1 | 2;
  /** May the role choose itself. */
  self: boolean;
  /** Target restriction relative to the role's team. */
  targetTeam?: "own" | "other";
  /** Uses per match; undefined = unlimited. */
  uses?: number;
  /** Abilities in the same group are exclusive within one night (e.g. check OR shoot). */
  group?: string;
  /** Usable while the role is dead (Ghost). */
  whileDead?: boolean;
}

export type RoleOptionSpec =
  | { key: string; kind: "select"; values: readonly (string | number)[]; default: string | number }
  | { key: string; kind: "boolean"; default: boolean };

export type RoleOptionValues = Record<string, string | number | boolean>;

export interface RoleDef {
  id: string;
  faction: Faction;
  /** Team the role wins with (neutral roles: null, they win alone). */
  team: Team | null;
  /** Icon key for the UI (see apps/web MafiaIcons). */
  icon: string;
  /** Sheriff-style checks see this role as black (criminal) unless a Lawyer disguises it. */
  black: boolean;
  /** Has a killing ability (Prosecutor's check, hostile-killer rules). */
  killer: boolean;
  /** Night chat and the shared kill: members of this team meet at night. */
  meets: boolean;
  /** Leads the team's night kill when the "leader" kill rule is on (Don, Triad Boss). */
  leader?: boolean;
  /** Counts as an investigator for the Don's "investigators" check and the Sergeant. */
  investigator?: boolean;
  /** At most this many copies in a match. */
  maxCopies: number;
  abilities(options: RoleOptionValues): AbilityDef[];
  passives?: Passive[];
  win: WinCondition;
  options?: RoleOptionSpec[];
  /** Roles that must also be in the match for this one to make sense (at least one of them). */
  requires?: string[];
  /** Order inside its faction in the role picker. */
  order: number;
}

const teamKill: AbilityDef = { key: "kill", effect: "team_kill", when: "night", targets: 1, self: false, targetTeam: "other" };
const none = (): AbilityDef[] => [];
const one = (a: AbilityDef) => () => [a];

const ROLE_LIST: RoleDef[] = [
  // ───────────────────────────── Town (red) ─────────────────────────────
  { id: "citizen", faction: "town", team: "town", icon: "citizen", black: false, killer: false, meets: false, maxCopies: 16, abilities: none, win: "team", order: 0 },
  {
    id: "sheriff",
    faction: "town",
    team: "town",
    icon: "sheriff",
    black: false,
    killer: false,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: (o) => [
      { key: "check", effect: "check_faction", when: "night", targets: 1, self: false, group: "act" },
      ...(o["canShoot"] ? [{ key: "shoot", effect: "kill", when: "night", targets: 1, self: false, group: "act" } as AbilityDef] : []),
    ],
    options: [{ key: "canShoot", kind: "boolean", default: false }],
    win: "team",
    order: 1,
  },
  {
    id: "commissioner",
    faction: "town",
    team: "town",
    icon: "commissioner",
    black: false,
    killer: true,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: () => [
      { key: "check", effect: "check_faction", when: "night", targets: 1, self: false, group: "act" },
      { key: "shoot", effect: "kill", when: "night", targets: 1, self: false, group: "act" },
    ],
    win: "team",
    order: 2,
  },
  {
    id: "sergeant",
    faction: "town",
    team: "town",
    icon: "sergeant",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["inherit"],
    requires: ["sheriff", "commissioner"],
    win: "team",
    order: 3,
  },
  {
    id: "doctor",
    faction: "town",
    team: "town",
    icon: "doctor",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: (o) => [{ key: "heal", effect: "heal", when: "night", targets: 1, self: o["selfHeal"] !== "never" }],
    options: [
      { key: "selfHeal", kind: "select", values: ["never", "once", "always"], default: "once" },
      { key: "repeat", kind: "boolean", default: false },
    ],
    win: "team",
    order: 4,
  },
  {
    id: "bodyguard",
    faction: "town",
    team: "town",
    icon: "bodyguard",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "guard", effect: "guard", when: "night", targets: 1, self: false }),
    options: [{ key: "counter", kind: "boolean", default: false }],
    win: "team",
    order: 5,
  },
  {
    id: "escort",
    faction: "town",
    team: "town",
    icon: "escort",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "visit", effect: "block", when: "night", targets: 1, self: false }),
    options: [{ key: "mode", kind: "select", values: ["block", "lover"], default: "block" }],
    win: "team",
    order: 6,
  },
  {
    id: "beauty",
    faction: "town",
    team: "town",
    icon: "beauty",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "charm", effect: "vote_ban", when: "night", targets: 1, self: false }),
    win: "team",
    order: 7,
  },
  {
    id: "journalist",
    faction: "town",
    team: "town",
    icon: "journalist",
    black: false,
    killer: false,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: one({ key: "compare", effect: "compare", when: "night", targets: 2, self: false }),
    win: "team",
    order: 8,
  },
  {
    id: "detective",
    faction: "town",
    team: "town",
    icon: "detective",
    black: false,
    killer: false,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: one({ key: "check", effect: "check_role", when: "night", targets: 1, self: false }),
    options: [{ key: "result", kind: "select", values: ["role", "faction"], default: "role" }],
    win: "team",
    order: 9,
  },
  {
    id: "prosecutor",
    faction: "town",
    team: "town",
    icon: "prosecutor",
    black: false,
    killer: false,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: one({ key: "check", effect: "check_killer", when: "night", targets: 1, self: false }),
    win: "team",
    order: 10,
  },
  {
    id: "judge",
    faction: "town",
    team: "town",
    icon: "judge",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: (o) => [{ key: "pardon", effect: "pardon", when: "day", targets: 1, self: true, uses: Number(o["uses"] ?? 1) }],
    options: [{ key: "uses", kind: "select", values: [1, 2], default: 1 }],
    win: "team",
    order: 11,
  },
  {
    id: "priest",
    faction: "town",
    team: "town",
    icon: "priest",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "bless", effect: "cleanse", when: "night", targets: 1, self: true }),
    win: "team",
    order: 12,
  },
  {
    id: "psychoanalyst",
    faction: "town",
    team: "town",
    icon: "psychoanalyst",
    black: false,
    killer: false,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: one({ key: "session", effect: "track", when: "night", targets: 1, self: false }),
    win: "team",
    order: 13,
  },
  {
    id: "spy",
    faction: "town",
    team: "town",
    icon: "spy",
    black: false,
    killer: false,
    meets: false,
    investigator: true,
    maxCopies: 1,
    abilities: one({ key: "watch", effect: "watch", when: "night", targets: 1, self: false }),
    win: "team",
    order: 14,
  },
  {
    id: "politician",
    faction: "town",
    team: "town",
    icon: "politician",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["immunity"],
    options: [{ key: "immunity", kind: "select", values: [1, 2], default: 1 }],
    win: "team",
    order: 15,
  },
  {
    id: "mayor",
    faction: "town",
    team: "town",
    icon: "mayor",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: () => [{ key: "reveal", effect: "reveal", when: "day", targets: 1, self: true, uses: 1 }],
    options: [{ key: "voteWeight", kind: "select", values: [2, 3], default: 2 }],
    win: "team",
    order: 16,
  },
  {
    id: "leader",
    faction: "town",
    team: "town",
    icon: "leader",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["tiebreak"],
    win: "team",
    order: 17,
  },
  {
    id: "kamikaze",
    faction: "town",
    team: "town",
    icon: "kamikaze",
    black: false,
    killer: true,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "strike", effect: "kamikaze", when: "night", targets: 1, self: false, uses: 1 }),
    win: "team",
    order: 18,
  },
  {
    id: "lucky",
    faction: "town",
    team: "town",
    icon: "lucky",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["lucky"],
    options: [{ key: "lives", kind: "select", values: [1, 2], default: 1 }],
    win: "team",
    order: 19,
  },
  {
    id: "biker",
    faction: "town",
    team: "town",
    icon: "biker",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "ride", effect: "roadblock", when: "night", targets: 1, self: false }),
    win: "team",
    order: 20,
  },
  {
    id: "sleepwalker",
    faction: "town",
    team: "town",
    icon: "sleepwalker",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["sleepwalk"],
    win: "team",
    order: 21,
  },
  {
    id: "homeless",
    faction: "town",
    team: "town",
    icon: "homeless",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "sleep", effect: "witness", when: "night", targets: 1, self: false }),
    win: "team",
    order: 22,
  },
  {
    id: "chess_player",
    faction: "town",
    team: "town",
    icon: "chess_player",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "predict", effect: "predict", when: "night", targets: 1, self: true }),
    win: "team",
    order: 23,
  },

  // ───────────────────────────── Mafia (black) ─────────────────────────────
  { id: "mafia", faction: "mafia", team: "mafia", icon: "mafia", black: true, killer: true, meets: true, maxCopies: 6, abilities: () => [teamKill], win: "team", order: 0 },
  {
    id: "don",
    faction: "mafia",
    team: "mafia",
    icon: "don",
    black: true,
    killer: true,
    meets: true,
    leader: true,
    maxCopies: 1,
    abilities: () => [teamKill, { key: "check", effect: "check_sheriff", when: "night", targets: 1, self: false, targetTeam: "other" }],
    options: [{ key: "checks", kind: "select", values: ["sheriff", "investigators"], default: "sheriff" }],
    win: "team",
    order: 1,
  },
  {
    id: "lawyer",
    faction: "mafia",
    team: "mafia",
    icon: "lawyer",
    black: true,
    killer: true,
    meets: true,
    maxCopies: 1,
    abilities: () => [teamKill, { key: "defend", effect: "disguise", when: "night", targets: 1, self: true, targetTeam: "own" }],
    win: "team",
    order: 2,
  },
  {
    id: "informer",
    faction: "mafia",
    team: "mafia",
    icon: "informer",
    black: true,
    killer: true,
    meets: true,
    maxCopies: 1,
    abilities: () => [teamKill, { key: "frame", effect: "frame", when: "night", targets: 1, self: false, targetTeam: "other" }],
    win: "team",
    order: 3,
  },
  {
    id: "blackmailer",
    faction: "mafia",
    team: "mafia",
    icon: "blackmailer",
    black: true,
    killer: true,
    meets: true,
    maxCopies: 1,
    abilities: () => [teamKill, { key: "silence", effect: "silence", when: "night", targets: 1, self: false, targetTeam: "other" }],
    win: "team",
    order: 4,
  },
  {
    id: "henchman",
    faction: "mafia",
    team: "mafia",
    icon: "henchman",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["promote"],
    options: [{ key: "knowsMafia", kind: "boolean", default: true }],
    requires: ["mafia", "don", "lawyer", "informer", "blackmailer"],
    win: "team",
    order: 5,
  },
  {
    id: "triad_boss",
    faction: "triad",
    team: "triad",
    icon: "triad_boss",
    black: true,
    killer: true,
    meets: true,
    leader: true,
    maxCopies: 1,
    abilities: () => [teamKill],
    win: "team",
    order: 0,
  },
  {
    id: "triad_member",
    faction: "triad",
    team: "triad",
    icon: "triad_member",
    black: true,
    killer: true,
    meets: true,
    maxCopies: 4,
    abilities: () => [teamKill],
    requires: ["triad_boss"],
    win: "team",
    order: 1,
  },

  // ───────────────────────────── Neutral ─────────────────────────────
  {
    id: "maniac",
    faction: "neutral",
    team: null,
    icon: "maniac",
    black: false,
    killer: true,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "kill", effect: "kill", when: "night", targets: 1, self: false }),
    win: "solo_killer",
    order: 0,
  },
  {
    id: "suicide",
    faction: "neutral",
    team: null,
    icon: "suicide",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["jester"],
    options: [{ key: "endsGame", kind: "boolean", default: false }],
    win: "jester",
    order: 1,
  },
  {
    id: "black_widow",
    faction: "neutral",
    team: null,
    icon: "black_widow",
    black: false,
    killer: true,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "poison", effect: "poison", when: "night", targets: 1, self: false }),
    options: [{ key: "delay", kind: "select", values: ["day", "night"], default: "day" }],
    win: "solo_killer",
    order: 2,
  },
  {
    id: "hypnotist",
    faction: "neutral",
    team: null,
    icon: "hypnotist",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "hypnotize", effect: "hypnotize", when: "night", targets: 1, self: false }),
    win: "survive",
    order: 3,
  },
  {
    id: "patient_zero",
    faction: "neutral",
    team: null,
    icon: "patient_zero",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "infect", effect: "infect", when: "night", targets: 1, self: false }),
    options: [{ key: "goal", kind: "select", values: ["all", "half"], default: "all" }],
    win: "infect",
    order: 4,
  },
  {
    id: "ghost",
    faction: "neutral",
    team: null,
    icon: "ghost",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: one({ key: "haunt", effect: "vote_ban", when: "night", targets: 1, self: false, whileDead: true }),
    passives: ["ghost"],
    win: "ghost",
    order: 5,
  },
  {
    id: "nuclear_man",
    faction: "neutral",
    team: null,
    icon: "nuclear_man",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: none,
    passives: ["nuclear"],
    options: [{ key: "radius", kind: "select", values: [1, 2], default: 1 }],
    win: "survive",
    order: 6,
  },
  {
    id: "avenger",
    faction: "neutral",
    team: null,
    icon: "avenger",
    black: false,
    killer: false,
    meets: false,
    maxCopies: 1,
    abilities: () => [{ key: "revenge", effect: "revenge", when: "death", targets: 1, self: false, uses: 1 }],
    passives: ["avenger"],
    win: "avenger",
    order: 7,
  },
];

export const ROLE_IDS = ROLE_LIST.map((r) => r.id) as readonly string[];
export type RoleId = string;

export const ROLES: Readonly<Record<RoleId, RoleDef>> = Object.freeze(Object.fromEntries(ROLE_LIST.map((r) => [r.id, r])));

export function isRoleId(id: unknown): id is RoleId {
  return typeof id === "string" && Object.hasOwn(ROLES, id);
}

export function role(id: RoleId): RoleDef {
  const r = ROLES[id];
  if (!r) throw new Error(`unknown Mafia role ${id}`);
  return r;
}

/** Roles of a faction in picker order. */
export function rolesOf(faction: Faction): RoleDef[] {
  return ROLE_LIST.filter((r) => r.faction === faction).sort((a, b) => a.order - b.order);
}

/** Default option values of a role. */
export function defaultRoleOptions(id: RoleId): RoleOptionValues {
  return Object.fromEntries((role(id).options ?? []).map((o) => [o.key, o.default]));
}

/** Night chat channel of a team that meets ("mafia", "triad"), or null. */
export function teamChannel(def: RoleDef): string | null {
  return def.meets && def.team && def.team !== "town" ? def.team : null;
}

export function hasPassive(id: RoleId, passive: Passive): boolean {
  return role(id).passives?.includes(passive) ?? false;
}
