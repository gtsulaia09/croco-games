import { describe, expect, it } from "vitest";
import { seededRng, testCtx } from "../../testing";
import type { EngineContext } from "../../core/engine";
import {
  actorsOf,
  buildView,
  chatPolicy,
  checkVictory,
  forcePhase,
  mafiaEngine,
  newGame,
  newPlayer,
  nightAbilities,
  parseConfig,
  presetRoles,
  PRESETS,
  resolveRoles,
  ROLE_IDS,
  ROLES,
  rolesOf,
  setupIssue,
  summarizeSetup,
  type MafiaAction,
  type MafiaState,
  type RoleId,
} from "./index";

// ───────────────────────────── helpers ─────────────────────────────

type Act = MafiaAction extends infer A ? (A extends unknown ? Omit<A, "phase"> & { phase?: number } : never) : never;

const NOW = 1_700_000_000_000;
let clock = NOW;
const ctx = (seed = 1): EngineContext => ({ rng: seededRng(seed), now: clock });

function countsOf(roles: RoleId[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of roles) out[r] = (out[r] ?? 0) + 1;
  return out;
}

/** A match with `roles` dealt to seats in this exact order. */
function setup(roles: RoleId[], extra: Record<string, unknown> = {}): MafiaState {
  clock = NOW;
  const config = parseConfig({ preset: "custom", roles: countsOf(roles), ...extra });
  const s = newGame(config, roles.length, ctx());
  s.players = roles.map((r, i) => newPlayer(i, r, config));
  return s;
}

function act(s: MafiaState, seat: number, action: Act): MafiaState {
  const res = mafiaEngine.apply(s, seat, { phase: s.phaseId, ...action } as MafiaAction, ctx());
  if (!res.ok) throw new Error(`seat ${seat} ${JSON.stringify(action)} refused: ${res.error}`);
  return res.state;
}

function refused(s: MafiaState, seat: number, action: Act): string {
  const res = mafiaEngine.apply(s, seat, { phase: s.phaseId, ...action } as MafiaAction, ctx());
  if (res.ok) throw new Error(`expected refusal of ${JSON.stringify(action)}`);
  return res.error;
}

/** Everyone still awaited in the phase presses "ready" (what the timer does). */
function finishPhase(s: MafiaState): MafiaState {
  const phase = s.phaseId;
  let state = s;
  for (const seat of actorsOf(s)) if (state.phaseId === phase) state = act(state, seat, { type: "ready" });
  return state;
}

/** Plays phases with `ready` until the given phase starts. */
function until(s: MafiaState, phase: MafiaState["phase"], max = 30): MafiaState {
  let state = s;
  for (let i = 0; i < max && state.phase !== phase && state.phase !== "over"; i++) state = finishPhase(state);
  if (state.phase !== phase) throw new Error(`never reached ${phase} (at ${state.phase})`);
  return state;
}

/** One night with the given choices; returns the state at the next morning (or the end). */
function night(s: MafiaState, choices: Array<[seat: number, ability: string, targets: number[]]>): MafiaState {
  let state = s.phase === "night" ? s : until(s, "night");
  for (const [seat, ability, targets] of choices) state = act(state, seat, { type: "target", ability, targets });
  return finishPhase(state);
}

/** Nominates `target`, then everyone votes as given (others abstain); returns the state after the vote. */
function dayVote(s: MafiaState, nominee: number | number[], votes: Record<number, number | null>): MafiaState {
  let state = until(s, "nomination");
  const nominees = Array.isArray(nominee) ? nominee : [nominee];
  const nominators = actorsOf(state).filter((x) => !nominees.includes(x));
  nominees.forEach((n, i) => {
    state = act(state, nominators[i]!, { type: "nominate", target: n });
  });
  state = until(state, "voting");
  for (const [seat, target] of Object.entries(votes)) state = act(state, Number(seat), { type: "vote", target });
  return state.phase === "voting" ? finishPhase(state) : state;
}

const dead = (s: MafiaState) => s.players.filter((p) => !p.alive).map((p) => p.seat);
const knowledge = (s: MafiaState, seat: number) => s.knowledge[seat]!;

/** Plays a whole match like the room does: every awaited seat is a bot; returns the final state. */
function playOut(s0: MafiaState, seed: number, maxSteps = 20_000): MafiaState {
  const rng = seededRng(seed);
  let s = s0;
  for (let step = 0; step < maxSteps && !mafiaEngine.isOver(s); step++) {
    const actors = mafiaEngine.actors(s);
    expect(actors.length, `step ${step}: someone is awaited in ${s.phase}`).toBeGreaterThan(0);
    const seat = actors[step % actors.length]!;
    const legal = mafiaEngine.legalActions(s, seat);
    const action = mafiaEngine.bot({ view: mafiaEngine.view(s, seat), legal, seat, difficulty: step % 3 === 0 ? "easy" : "medium", rng });
    const res = mafiaEngine.apply(s, seat, action, { rng, now: clock });
    if (!res.ok) throw new Error(`bot ${seat} ${JSON.stringify(action)} refused in ${s.phase}: ${res.error}`);
    s = res.state;
  }
  return s;
}

function checkFinished(s: MafiaState): void {
  expect(s.phase).toBe("over");
  expect(s.result).not.toBeNull();
  // Every elimination is recorded exactly once, with a cause.
  const deaths = s.history.deaths.map((d) => d.seat);
  expect(new Set(deaths).size).toBe(deaths.length);
  expect(deaths.sort()).toEqual(dead(s).sort());
  const outcome = mafiaEngine.outcome(s);
  expect(outcome.placements).toHaveLength(s.players.length);
  expect(Math.min(...outcome.placements)).toBe(1);
}

// ───────────────────────────── registry and setup ─────────────────────────────

describe("role registry", () => {
  it("has the 24 town, 6 mafia, 2 triad and 8 neutral roles with complete definitions", () => {
    expect(rolesOf("town")).toHaveLength(24);
    expect(rolesOf("mafia")).toHaveLength(6);
    expect(rolesOf("triad")).toHaveLength(2);
    expect(rolesOf("neutral")).toHaveLength(8);
    for (const id of ROLE_IDS) {
      const r = ROLES[id]!;
      expect(r.id).toBe(id);
      expect(r.maxCopies).toBeGreaterThan(0);
      expect(Array.isArray(r.abilities({}))).toBe(true);
      expect(r.win).toBeTruthy();
    }
  });
});

describe("presets and role configuration", () => {
  it("Classic at 10 players: 6 citizens, 2 mafia, the Don and the Sheriff", () => {
    expect(presetRoles("classic", 10)).toEqual({ don: 1, mafia: 2, sheriff: 1, citizen: 6 });
  });

  it("Extended at 10 players: 3 citizens, 2 mafia, Don, Sheriff, Doctor, Detective, Bodyguard", () => {
    expect(presetRoles("extended", 10)).toEqual({ don: 1, mafia: 2, sheriff: 1, doctor: 1, detective: 1, bodyguard: 1, citizen: 3 });
  });

  it("every preset is a valid setup at every table size", () => {
    for (const preset of PRESETS) {
      for (let n = 4; n <= 16; n++) {
        const summary = summarizeSetup(parseConfig({ preset }), n);
        expect(summary.errors, `${preset} ${n}`).toEqual([]);
        expect(summary.selected).toBe(n);
      }
    }
  });

  it("explicit counts must match the players exactly", () => {
    const config = parseConfig({ preset: "custom", roles: { mafia: 2, sheriff: 1, citizen: 4 } });
    expect(setupIssue(config, 7)).toBeNull();
    expect(setupIssue(config, 8)).toBe("mafia_role_count");
    expect(setupIssue(config, 6)).toBe("mafia_role_count");
    expect(summarizeSetup(config, 8).remaining).toBe(1);
    expect(() => newGame(config, 8, testCtx())).toThrow("mafia_role_count");
  });

  it("refuses impossible setups and only warns about balance", () => {
    const issue = (roles: Record<string, number>, n: number) => summarizeSetup(parseConfig({ preset: "custom", roles }), n);
    expect(issue({ sheriff: 2, mafia: 1, citizen: 3 }, 6).errors).toContain("too_many:sheriff");
    expect(issue({ sergeant: 1, mafia: 1, citizen: 3 }, 5).errors).toContain("requires:sergeant");
    expect(issue({ citizen: 4, sheriff: 1 }, 5).errors).toContain("no_threat");
    expect(issue({ mafia: 2, citizen: 2 }, 4).errors).toContain("decided");
    const warned = issue({ mafia: 3, citizen: 3, sheriff: 1 }, 7);
    expect(warned.errors).toEqual([]);
    expect(warned.warnings).toContain("too_many_criminals");
    expect(issue({ mafia: 2, citizen: 6 }, 8).warnings).toContain("no_investigator");
  });

  it("rejects unknown roles and unknown options in the config", () => {
    expect(mafiaEngine.configSchema.safeParse({ roles: { wizard: 1 } }).success).toBe(false);
    expect(mafiaEngine.configSchema.safeParse({ rules: { tie: "coin" } }).success).toBe(false);
    expect(mafiaEngine.configSchema.safeParse({ roleOptions: { doctor: { selfHeal: "twice" } } }).success).toBe(false);
    expect(mafiaEngine.startIssue!(parseConfig({}), 10)).toBeNull();
  });
});

describe("role distribution", () => {
  it("deals exactly the configured roles, one per seat, and shuffles them", () => {
    const config = parseConfig({ preset: "extended" });
    const deals = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const s = newGame(config, 10, testCtx(seed));
      const dealt = countsOf(s.players.map((p) => p.role));
      expect(dealt).toEqual(resolveRoles(config, 10));
      expect(s.dealt).toEqual(dealt);
      deals.add(s.players.map((p) => p.role).join());
    }
    expect(deals.size).toBeGreaterThan(1);
  });

  it("a Classic-only match never contains a role that was not selected", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const s = newGame(parseConfig({ preset: "classic" }), 10, testCtx(seed));
      expect(new Set(s.players.map((p) => p.role))).toEqual(new Set(["citizen", "mafia", "don", "sheriff"]));
    }
  });
});

// ───────────────────────────── secrecy and chat ─────────────────────────────

describe("private role visibility", () => {
  const roles: RoleId[] = ["don", "mafia", "sheriff", "doctor", "citizen", "citizen"];

  it("a town player sees only their own role; the Mafia see each other; spectators see nothing", () => {
    const s = setup(roles);
    const citizen = buildView(s, 4);
    expect(citizen.players.filter((p) => p.role !== null).map((p) => p.seat)).toEqual([4]);
    expect(citizen.you!.role).toBe("citizen");
    const don = buildView(s, 0);
    expect(don.players.filter((p) => p.role !== null).map((p) => p.seat)).toEqual([0, 1]);
    const spectator = buildView(s, null);
    expect(spectator.you).toBeNull();
    expect(spectator.players.every((p) => p.role === null)).toBe(true);
    // Only the dealt counts (public setup) mention roles; no seat is linked to one.
    expect(JSON.stringify({ players: spectator.players, log: spectator.log })).not.toMatch(/"(don|sheriff|doctor|mafia)"/);
  });

  it("investigation results reach only the investigator", () => {
    let s = setup(roles, { rules: { firstNight: "full" } });
    s = night(s, [[2, "check", [0]]]);
    expect(knowledge(s, 2)).toContainEqual(expect.objectContaining({ kind: "faction", targets: [0], result: "black" }));
    for (const seat of [0, 1, 3, 4, 5]) expect(JSON.stringify(buildView(s, seat).you!.knowledge)).not.toContain('"faction"');
    const pub = buildView(s, null);
    expect(JSON.stringify({ players: pub.players, log: pub.log, you: pub.you })).not.toContain("black");
  });

  it("the dead see roles only when the ruleset allows it", () => {
    let s = setup(roles, { rules: { firstNight: "full" } });
    s = night(s, [[0, "kill", [4]]]);
    expect(s.players[4]!.alive).toBe(false);
    expect(buildView(s, 4).players.filter((p) => p.role).map((p) => p.seat)).toEqual([4]);
    let open = setup(roles, { rules: { firstNight: "full", deadSeeRoles: true } });
    open = night(open, [[0, "kill", [4]]]);
    expect(buildView(open, 4).players.every((p) => p.role !== null)).toBe(true);
  });

  it("a death reveals nothing, the faction or the role, by rule", () => {
    for (const [reveal, expected] of [["none", null], ["faction", "mafia"], ["role", "don"]] as const) {
      let s = setup(roles, { rules: { reveal } });
      s = dayVote(s, 0, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
      s = until(s, "night");
      const p = buildView(s, 4).players[0]!;
      expect(p.alive).toBe(false);
      expect(p.role ?? p.faction).toBe(expected);
    }
  });

  it("the match summary reveals every role only at the end", () => {
    const s = setup(roles);
    expect(buildView(s, 0).summary).toBeNull();
  });
});

describe("chat channels", () => {
  it("the Mafia talk privately at night; the town is asleep; the dead have their own chat", () => {
    let s = setup(["don", "mafia", "sheriff", "citizen", "citizen", "citizen"], { rules: { firstNight: "full" } });
    expect(chatPolicy(s, 0)).toEqual({ send: "mafia", read: ["mafia"] });
    expect(chatPolicy(s, 3)).toEqual({ send: null, read: [] });
    expect(chatPolicy(s, null).send).toBe("spectators");
    s = night(s, [[0, "kill", [3]]]);
    expect(s.phase).toBe("morning");
    expect(chatPolicy(s, 4)).toEqual({ send: "public", read: [] });
    expect(chatPolicy(s, 0)).toEqual({ send: "public", read: ["mafia"] });
    expect(chatPolicy(s, 3)).toEqual({ send: "dead", read: ["dead"] });
  });

  it("in turns mode only the speaker talks; silenced players cannot talk or vote", () => {
    let s = setup(["blackmailer", "mafia", "sheriff", "citizen", "citizen", "citizen", "citizen"], { rules: { discussion: "turns", firstNight: "full" } });
    s = night(s, [[0, "silence", [5]], [0, "kill", [6]]]);
    expect(s.players[5]!.silenced).toBe(true);
    s = until(s, "discussion");
    const speaker = s.queue[s.turn]!;
    for (const seat of [0, 1, 2, 3, 4]) expect(chatPolicy(s, seat).send).toBe(seat === speaker ? "public" : null);
    expect(chatPolicy(s, 5).send).toBeNull();
    expect(buildView(s, 2).players[5]!.silenced).toBe(true);
  });
});

// ───────────────────────────── first night ─────────────────────────────

describe("first night", () => {
  const roles: RoleId[] = ["don", "mafia", "sheriff", "doctor", "citizen", "citizen"];

  it("introduction: the Mafia meet, nobody can act or die", () => {
    const s = setup(roles);
    expect(s.phase).toBe("intro");
    for (let seat = 0; seat < 6; seat++) expect(nightAbilities(s, seat)).toEqual([]);
    expect(refused(s, 0, { type: "target", ability: "kill", targets: [4] })).toBe("no_ability");
    const after = finishPhase(s);
    expect(after.phase).toBe("morning");
    expect(dead(after)).toEqual([]);
    expect(after.log).toContainEqual({ kind: "quiet_night", day: 1 });
  });

  it("investigations: checks work but nobody can kill", () => {
    let s = setup(roles, { rules: { firstNight: "investigations" } });
    expect(nightAbilities(s, 2).map((a) => a.key)).toEqual(["check"]);
    expect(nightAbilities(s, 0).map((a) => a.key)).toEqual(["check"]);
    s = night(s, [[2, "check", [1]]]);
    expect(knowledge(s, 2)).toContainEqual(expect.objectContaining({ kind: "faction", result: "black" }));
  });

  it("full: the first night is a normal night", () => {
    const s = night(setup(roles, { rules: { firstNight: "full" } }), [[0, "kill", [4]]]);
    expect(dead(s)).toEqual([4]);
  });
});

// ───────────────────────────── night resolution ─────────────────────────────

describe("night action resolution", () => {
  const base = (roles: RoleId[], rules: Record<string, unknown> = {}, roleOptions: Record<string, unknown> = {}) =>
    setup(roles, { rules: { firstNight: "full", ...rules }, roleOptions });

  it("a Doctor's heal saves the Mafia's target", () => {
    const s = night(base(["mafia", "doctor", "citizen", "citizen", "citizen"]), [[0, "kill", [2]], [1, "heal", [2]]]);
    expect(dead(s)).toEqual([]);
  });

  it("an Escort who blocks the Doctor lets the kill through", () => {
    const s = night(base(["mafia", "doctor", "escort", "citizen", "citizen", "citizen"]), [[0, "kill", [3]], [1, "heal", [3]], [2, "visit", [1]]]);
    expect(dead(s)).toEqual([3]);
    expect(knowledge(s, 1)).toContainEqual(expect.objectContaining({ kind: "blocked" }));
  });

  it("an Escort who blocks the Maniac stops the attack", () => {
    const s = night(base(["mafia", "maniac", "escort", "citizen", "citizen", "citizen"]), [[1, "kill", [3]], [2, "visit", [1]]]);
    expect(dead(s)).toEqual([]);
  });

  it("a Biker stops only killing actions", () => {
    const s = night(base(["informer", "maniac", "biker", "sheriff", "citizen", "citizen"]), [[1, "kill", [3]], [2, "ride", [1]], [0, "frame", [4]], [3, "check", [4]]]);
    expect(dead(s)).toEqual([]);
    expect(knowledge(s, 3)).toContainEqual(expect.objectContaining({ kind: "faction", targets: [4], result: "black" }));
  });

  it("the Bodyguard dies in place of the guarded player", () => {
    const s = night(base(["mafia", "bodyguard", "citizen", "citizen", "citizen"]), [[0, "kill", [2]], [1, "guard", [2]]]);
    expect(dead(s)).toEqual([1]);
    expect(s.history.deaths[0]).toMatchObject({ seat: 1, cause: "bodyguard" });
  });

  it("a guarding Bodyguard with the counter option takes the shooter down too; a heal on the guard saves them", () => {
    let s = night(base(["mafia", "bodyguard", "citizen", "citizen", "citizen", "citizen", "citizen"], {}, { bodyguard: { counter: true } }), [[0, "kill", [2]], [1, "guard", [2]]]);
    expect(dead(s).sort()).toEqual([0, 1]);
    s = night(base(["mafia", "bodyguard", "doctor", "citizen", "citizen", "citizen"]), [[0, "kill", [3]], [1, "guard", [3]], [2, "heal", [1]]]);
    expect(dead(s)).toEqual([]);
  });

  it("a Lawyer's defence makes a Mafia member look innocent; an Informer's frame makes a citizen look guilty", () => {
    let s = night(base(["lawyer", "mafia", "sheriff", "citizen", "citizen", "citizen"]), [[0, "defend", [1]], [2, "check", [1]]]);
    expect(knowledge(s, 2).at(-1)).toMatchObject({ kind: "faction", targets: [1], result: "red" });
    s = night(base(["informer", "mafia", "sheriff", "citizen", "citizen", "citizen"]), [[0, "frame", [3]], [2, "check", [3]]]);
    expect(knowledge(s, 2).at(-1)).toMatchObject({ kind: "faction", targets: [3], result: "black" });
  });

  it("the Informer cannot frame a teammate; the Lawyer cannot defend an outsider", () => {
    const s = until(base(["lawyer", "informer", "mafia", "sheriff", "citizen", "citizen", "citizen", "citizen", "citizen"]), "night");
    expect(refused(s, 1, { type: "target", ability: "frame", targets: [2] })).toBe("invalid_target");
    expect(refused(s, 0, { type: "target", ability: "defend", targets: [4] })).toBe("invalid_target");
  });

  it("Mafia and Maniac attacking different players kill both", () => {
    const s = night(base(["mafia", "mafia", "maniac", "citizen", "citizen", "citizen", "citizen", "citizen"]), [[0, "kill", [3]], [1, "kill", [3]], [2, "kill", [4]]]);
    expect(dead(s).sort()).toEqual([3, 4]);
  });

  it("two attacks on one player: a heal stops both by default, only one with healStopsAll off; nobody dies twice", () => {
    const roles: RoleId[] = ["mafia", "maniac", "doctor", "citizen", "citizen", "citizen", "citizen"];
    let s = night(base(roles), [[0, "kill", [3]], [1, "kill", [3]], [2, "heal", [3]]]);
    expect(dead(s)).toEqual([]);
    s = night(base(roles, { healStopsAll: false }), [[0, "kill", [3]], [1, "kill", [3]], [2, "heal", [3]]]);
    expect(dead(s)).toEqual([3]);
    s = night(base(roles), [[0, "kill", [3]], [1, "kill", [3]]]);
    expect(s.history.deaths.filter((d) => d.seat === 3)).toHaveLength(1);
  });

  it("the Don decides the Mafia's target; without the Don the plurality decides; a split vote kills nobody", () => {
    const roles: RoleId[] = ["don", "mafia", "mafia", "citizen", "citizen", "citizen", "citizen", "citizen", "citizen"];
    let s = night(base(roles), [[0, "kill", [3]], [1, "kill", [4]], [2, "kill", [4]]]);
    expect(dead(s)).toEqual([3]);
    s = night(base(roles, { mafiaKill: "plurality" }), [[0, "kill", [3]], [1, "kill", [4]], [2, "kill", [4]]]);
    expect(dead(s)).toEqual([4]);
    s = night(base(roles, { mafiaKill: "unanimous" }), [[0, "kill", [3]], [1, "kill", [4]], [2, "kill", [4]]]);
    expect(dead(s)).toEqual([]);
  });

  it("the Doctor may not heal the same player two nights running, nor themselves twice (defaults)", () => {
    let s = night(base(["mafia", "doctor", "citizen", "citizen", "citizen", "citizen", "citizen"]), [[1, "heal", [1]]]);
    s = until(s, "night");
    const heal = nightAbilities(s, 1).find((a) => a.key === "heal")!;
    expect(refused(s, 1, { type: "target", ability: "heal", targets: [1] })).toBe("invalid_target");
    expect(heal).toBeDefined();
  });

  it("the Chess Player's prediction stops the Mafia and names the shooter", () => {
    const s = night(base(["mafia", "chess_player", "citizen", "citizen", "citizen"]), [[0, "kill", [2]], [1, "predict", [2]]]);
    expect(dead(s)).toEqual([]);
    expect(knowledge(s, 1).at(-1)).toMatchObject({ kind: "predict", result: [0] });
  });

  it("a Lucky player survives one attack", () => {
    let s = night(base(["mafia", "lucky", "citizen", "citizen", "citizen", "citizen", "citizen"]), [[0, "kill", [1]]]);
    expect(dead(s)).toEqual([]);
    s = night(s, [[0, "kill", [1]]]);
    expect(dead(s)).toEqual([1]);
  });

  it("the Kamikaze takes the target down and dies", () => {
    const s = night(base(["mafia", "kamikaze", "citizen", "citizen", "citizen", "citizen", "citizen"]), [[1, "strike", [0]]]);
    expect(dead(s).sort()).toEqual([0, 1]);
    expect(s.history.deaths.find((d) => d.seat === 1)!.cause).toBe("kamikaze_self");
  });
});

describe("investigations", () => {
  const night1 = (roles: RoleId[], choices: Array<[number, string, number[]]>, roleOptions = {}) => night(setup(roles, { rules: { firstNight: "full" }, roleOptions }), choices);

  it("the Sheriff sees red or black; the Don learns whether the target is the Sheriff", () => {
    const s = night1(["don", "mafia", "sheriff", "citizen", "citizen", "citizen"], [[2, "check", [3]], [0, "check", [2]]]);
    expect(knowledge(s, 2).at(-1)).toMatchObject({ result: "red" });
    expect(knowledge(s, 0).at(-1)).toMatchObject({ kind: "sheriff", targets: [2], result: true });
  });

  it("the Journalist compares two players; the Detective sees the role (or faction by option)", () => {
    let s = night1(["mafia", "journalist", "detective", "citizen", "citizen", "citizen"], [[1, "compare", [0, 3]], [2, "check", [0]]]);
    expect(knowledge(s, 1).at(-1)).toMatchObject({ kind: "compare", result: false });
    expect(knowledge(s, 2).at(-1)).toMatchObject({ kind: "role", result: "mafia" });
    s = night1(["mafia", "journalist", "detective", "citizen", "citizen", "citizen"], [[2, "check", [0]]], { detective: { result: "faction" } });
    expect(knowledge(s, 2).at(-1)).toMatchObject({ result: "mafia" });
  });

  it("the Spy sees who visited; the Psychoanalyst sees whom the target visited; the Homeless sees the attacker", () => {
    const s = night1(["mafia", "spy", "psychoanalyst", "homeless", "citizen", "citizen", "citizen"], [[0, "kill", [4]], [1, "watch", [4]], [2, "session", [0]], [3, "sleep", [4]]]);
    expect(knowledge(s, 1).at(-1)).toMatchObject({ kind: "watch", result: [0, 3] });
    expect(knowledge(s, 2).at(-1)).toMatchObject({ kind: "track", result: [4] });
    expect(knowledge(s, 3).at(-1)).toMatchObject({ kind: "witness", result: [0] });
  });

  it("the Sergeant hears the Sheriff's checks and takes over when the Sheriff dies", () => {
    let s = night1(["mafia", "mafia", "sheriff", "sergeant", "citizen", "citizen", "citizen", "citizen"], [[2, "check", [0]]]);
    expect(knowledge(s, 3).at(-1)).toMatchObject({ kind: "shared", result: "black", from: 2 });
    expect(buildView(s, 3).players[2]!.role).toBe("sheriff");
    s = night(s, [[0, "kill", [2]], [1, "kill", [2]]]);
    expect(s.players[3]!.inherited).toBe(true);
    s = until(s, "night");
    expect(nightAbilities(s, 3).map((a) => a.key)).toEqual(["check"]);
  });

  it("the Prosecutor learns whether the target can kill", () => {
    const s = night1(["mafia", "prosecutor", "maniac", "citizen", "citizen", "citizen", "citizen"], [[1, "check", [2]]]);
    expect(knowledge(s, 1).at(-1)).toMatchObject({ kind: "killer", result: true });
  });
});

// ───────────────────────────── voting ─────────────────────────────

describe("voting", () => {
  const roles: RoleId[] = ["mafia", "sheriff", "citizen", "citizen", "citizen", "citizen", "citizen"];

  it("the most votes executes", () => {
    const s = dayVote(setup(roles), 0, { 1: 0, 2: 0, 3: 0, 4: null });
    expect(dead(s)).toEqual([0]);
    expect(s.history.deaths[0]!.cause).toBe("vote");
    expect(s.phase).toBe("over");
    expect(s.result!.sides).toEqual(["town"]);
  });

  it("only nominees can receive votes; one vote each; no changes by default", () => {
    let s = dayVote(setup(roles), [0, 2], {});
    expect(dead(s)).toEqual([]); // nobody voted: nobody is executed
    s = setup(roles);
    s = until(s, "nomination");
    s = act(s, 1, { type: "nominate", target: 0 });
    s = until(s, "voting");
    expect(refused(s, 3, { type: "vote", target: 4 })).toBe("invalid_target");
    s = act(s, 3, { type: "vote", target: 0 });
    expect(refused(s, 3, { type: "vote", target: 0 })).toBe("vote_locked");
    expect(buildView(s, 5).vote).toMatchObject({ cast: 1, tallies: null, ballots: null });
  });

  it("ballots stay sealed until the vote is resolved, for voters, non-voters and spectators", () => {
    let s = setup(roles);
    s = until(s, "nomination");
    s = act(s, 1, { type: "nominate", target: 0 });
    s = until(s, "voting");
    s = act(s, 3, { type: "vote", target: 0 });
    s = act(s, 4, { type: "vote", target: null });
    for (const viewer of [0, 1, 3, 4, null]) {
      const v = buildView(s, viewer);
      expect(v.vote).toMatchObject({ cast: 2, tallies: null, ballots: null });
      // Nobody but the voter learns the ballot, not even from the public log.
      expect(JSON.stringify(v.log)).not.toContain('"kind":"vote"');
      if (viewer !== 3) expect(v.you?.myVote ?? undefined).not.toBe(0);
    }
    expect(buildView(s, 3).you!.myVote).toBe(0);
    s = finishPhase(s);
    // Resolved: with "open" voting the names are published.
    expect(s.log.find((e) => e.kind === "vote")).toMatchObject({ ballots: { 3: 0, 4: null } });
  });

  it("secret voting publishes the counts only", () => {
    const s = dayVote(setup(roles, { rules: { voting: "secret" } }), 0, { 1: 0, 2: 0, 3: null });
    const entry = s.log.find((e) => e.kind === "vote");
    expect(entry).toMatchObject({ ballots: null, tallies: { 0: 2 } });
  });

  it("a tie goes to a revote; a second tie executes nobody", () => {
    let s = dayVote(setup(roles), [0, 2], { 1: 0, 3: 0, 4: 2, 5: 2 });
    expect(s.phase === "defense" || s.phase === "voting").toBe(true);
    s = until(s, "voting");
    expect(s.vote!.round).toBe(2);
    for (const [v, t] of [[1, 0], [3, 0], [4, 2], [5, 2]] as const) s = act(s, v, { type: "vote", target: t });
    s = finishPhase(s);
    expect(dead(s)).toEqual([]);
  });

  it("tie rules: everyone tied, or a random one", () => {
    let s = dayVote(setup(roles, { rules: { tie: "all" } }), [0, 2], { 1: 0, 3: 0, 4: 2, 5: 2 });
    expect(dead(s).sort()).toEqual([0, 2]);
    s = dayVote(setup(roles, { rules: { tie: "random" } }), [3, 2], { 1: 3, 0: 3, 4: 2, 5: 2 });
    expect(dead(s)).toHaveLength(1);
  });

  it("the Leader breaks a tie; a revealed Mayor's vote counts double", () => {
    let s = dayVote(setup(["mafia", "leader", "citizen", "citizen", "citizen", "citizen", "citizen"]), [0, 2], { 1: 0, 3: 0, 4: 2, 5: 2 });
    expect(dead(s)).toEqual([0]);
    s = setup(["mafia", "mayor", "citizen", "citizen", "citizen", "citizen", "citizen"]);
    s = until(s, "nomination");
    s = act(s, 1, { type: "ability", ability: "reveal", targets: [] });
    expect(buildView(s, 3).players[1]).toMatchObject({ role: "mayor", mayor: true });
    s = act(s, 2, { type: "nominate", target: 0 });
    s = act(s, 3, { type: "nominate", target: 4 });
    s = until(s, "voting");
    for (const [v, t] of [[1, 0], [4, 4], [5, 4]] as const) s = act(s, v, { type: "vote", target: t });
    s = finishPhase(s);
    expect(s.log.find((e) => e.kind === "vote")).toMatchObject({ tallies: { 0: 2, 4: 2 } });
  });

  it("the majority rule needs more than half of the voters", () => {
    const s = dayVote(setup(roles, { rules: { majority: "majority" } }), 0, { 1: 0, 2: 0, 3: 0 });
    expect(dead(s)).toEqual([]);
  });

  it("players who miss the vote abstain when the timer runs out; abstaining early needs the rule", () => {
    let s = setup(roles, { rules: { allowAbstain: false } });
    s = until(s, "nomination");
    s = act(s, 1, { type: "nominate", target: 0 });
    s = until(s, "voting");
    expect(refused(s, 2, { type: "ready" })).toBe("abstain_not_allowed");
    expect(refused(s, 2, { type: "vote", target: null })).toBe("abstain_not_allowed");
    s = act(s, 2, { type: "vote", target: 0 });
    clock = s.endsAt!;
    for (const seat of actorsOf(s)) s = act(s, seat, mafiaEngine.timeoutAction(s, seat, ctx()));
    expect(dead(s)).toEqual([0]);
    expect(s.history.votes[0]!.ballots).toEqual({ 2: 0 });
  });

  it("the Judge's pardon cancels the execution once", () => {
    let s = setup(["mafia", "judge", "citizen", "citizen", "citizen", "citizen", "citizen"]);
    s = until(s, "nomination");
    s = act(s, 2, { type: "nominate", target: 3 });
    s = until(s, "voting");
    s = act(s, 1, { type: "ability", ability: "pardon", targets: [] });
    expect(buildView(s, 0).vote).not.toHaveProperty("pardon");
    for (const v of [0, 2, 4]) s = act(s, v, { type: "vote", target: 3 });
    s = finishPhase(s);
    expect(dead(s)).toEqual([]);
    expect(s.log.some((e) => e.kind === "pardon")).toBe(true);
    expect(s.players[1]!.used["pardon"]).toBe(1);
  });

  it("a hypnotized player's vote follows the Hypnotist's", () => {
    let s = setup(["mafia", "hypnotist", "citizen", "citizen", "citizen", "citizen", "citizen"], { rules: { firstNight: "full" } });
    s = night(s, [[1, "hypnotize", [2]]]);
    s = until(s, "nomination");
    s = act(s, 3, { type: "nominate", target: 0 });
    s = act(s, 4, { type: "nominate", target: 5 });
    s = until(s, "voting");
    for (const [v, t] of [[1, 5], [2, 0], [0, 5], [3, 0]] as const) s = act(s, v, { type: "vote", target: t });
    s = finishPhase(s);
    expect(s.log.find((e) => e.kind === "vote")).toMatchObject({ tallies: { 0: 1, 5: 3 } });
  });

  it("no nominations means no vote today", () => {
    const s = until(setup(roles), "night");
    expect(s.log).toContainEqual({ kind: "no_nominees", day: 1 });
    expect(dead(s)).toEqual([]);
  });
});

// ───────────────────────────── special deaths ─────────────────────────────

describe("special deaths and death effects", () => {
  it("Black Widow's poison kills at the end of the next day unless cured", () => {
    const roles: RoleId[] = ["mafia", "black_widow", "priest", "citizen", "citizen", "citizen", "citizen", "citizen", "citizen"];
    let s = night(setup(roles, { rules: { firstNight: "full" } }), [[1, "poison", [3]]]);
    expect(s.players[3]!.alive).toBe(true);
    s = until(s, "night");
    expect(dead(s)).toEqual([3]);
    expect(s.history.deaths[0]!.cause).toBe("poison");
    // The Priest's blessing the same night shields from the poison.
    s = night(setup(roles, { rules: { firstNight: "full" } }), [[1, "poison", [4]], [2, "bless", [4]]]);
    s = until(s, "night");
    expect(s.players[4]!.alive).toBe(true);
    expect(s.players[4]!.poison).toBeFalsy();
  });

  it("Nuclear Man executed takes his neighbours with him", () => {
    const s = dayVote(setup(["mafia", "mafia", "citizen", "nuclear_man", "citizen", "citizen", "citizen", "citizen", "citizen"]), 3, { 0: 3, 1: 3, 4: 3, 5: 3 });
    expect(dead(s).sort()).toEqual([2, 3, 4]);
    expect(s.log).toContainEqual(expect.objectContaining({ kind: "nuclear", seat: 3, victims: [4, 2] }));
  });

  it("the Politician survives the first execution", () => {
    const s = dayVote(setup(["mafia", "politician", "citizen", "citizen", "citizen", "citizen", "citizen"]), 1, { 0: 1, 2: 1, 3: 1 });
    expect(dead(s)).toEqual([]);
    expect(buildView(s, 4).players[1]!.role).toBe("politician");
  });

  it("the Suicide wins when executed; the game goes on by default", () => {
    const s = dayVote(setup(["mafia", "suicide", "citizen", "citizen", "citizen", "citizen", "citizen"]), 1, { 0: 1, 2: 1, 3: 1 });
    expect(s.players[1]!.jesterWon).toBe(true);
    expect(s.phase).not.toBe("over");
    const ends = dayVote(setup(["mafia", "suicide", "citizen", "citizen", "citizen", "citizen", "citizen"], { roleOptions: { suicide: { endsGame: true } } }), 1, { 0: 1, 2: 1, 3: 1 });
    expect(ends.phase).toBe("over");
    expect(ends.result).toMatchObject({ sides: ["suicide"], winners: [1] });
  });

  it("the Avenger takes revenge after death", () => {
    let s = night(setup(["mafia", "avenger", "citizen", "citizen", "citizen", "citizen", "citizen"], { rules: { firstNight: "full" } }), [[0, "kill", [1]]]);
    s = finishPhase(s);
    expect(s.phase).toBe("revenge");
    s = act(s, 1, { type: "ability", ability: "revenge", targets: [0] });
    expect(s.players[0]!.alive).toBe(false);
    expect(s.players[1]!.revengeHit).toBe(true);
    expect(s.phase).toBe("over");
    expect(s.result!.winners).toContain(1);
  });

  it("the Ghost haunts from the grave", () => {
    let s = night(setup(["mafia", "ghost", "citizen", "citizen", "citizen", "citizen", "citizen"], { rules: { firstNight: "full" } }), [[0, "kill", [1]]]);
    s = until(s, "night");
    expect(actorsOf(s)).toContain(1);
    s = night(s, [[1, "haunt", [3]]]);
    expect(s.players[3]!.voteBanned).toBe(true);
    expect(buildView(s, 3).you!.canVote).toBe(false);
  });

  it("the Henchman joins the kill when the Mafia are gone", () => {
    let s = setup(["mafia", "henchman", "sheriff", "citizen", "citizen", "citizen", "citizen", "citizen", "citizen"], { rules: { firstNight: "full" } });
    expect(buildView(s, 1).players[0]!.role).toBe("mafia");
    expect(buildView(s, 0).players[1]!.role).toBeNull();
    s = dayVote(night(s, []), 0, { 2: 0, 3: 0, 4: 0, 5: 0 });
    expect(s.players[1]!.promoted).toBe(true);
    s = until(s, "night");
    expect(nightAbilities(s, 1).map((a) => a.effect)).toEqual(["team_kill"]);
  });
});

// ───────────────────────────── victory ─────────────────────────────

describe("victory conditions", () => {
  it("the Mafia win at parity", () => {
    let s = setup(["mafia", "mafia", "citizen", "citizen", "citizen"], { rules: { firstNight: "full" } });
    s = night(s, [[0, "kill", [2]], [1, "kill", [2]]]);
    expect(s.phase).toBe("over");
    expect(s.result).toMatchObject({ sides: ["mafia"], winners: [0, 1], draw: false });
    expect(mafiaEngine.outcome(s).placements).toEqual([1, 1, 2, 2, 2]);
  });

  it("the town wins when the criminals are gone, but must also stop a Maniac by default", () => {
    let s = dayVote(setup(["mafia", "maniac", "citizen", "citizen", "citizen", "citizen", "citizen"]), 0, { 2: 0, 3: 0, 4: 0 });
    expect(s.phase).not.toBe("over");
    s = dayVote(setup(["mafia", "maniac", "citizen", "citizen", "citizen", "citizen", "citizen"], { rules: { townMustKillNeutrals: false } }), 0, { 2: 0, 3: 0, 4: 0 });
    expect(s.result!.sides).toEqual(["town"]);
  });

  it("the Maniac wins as the last killer standing", () => {
    const s = setup(["maniac", "citizen", "citizen"].concat(["mafia"]) as RoleId[]);
    s.players[3]!.alive = false;
    s.players[2]!.alive = false;
    expect(checkVictory(s)).toMatchObject({ sides: ["maniac"], winners: [0] });
  });

  it("two hostile killers facing each other is a draw; so is the stalemate rule", () => {
    const s = setup(["mafia", "maniac", "citizen", "citizen", "citizen", "citizen", "citizen"]);
    for (const seat of [2, 3, 4, 5, 6]) s.players[seat]!.alive = false;
    expect(checkVictory(s)).toMatchObject({ draw: true, reason: "standoff" });
    let quiet = setup(["mafia", "citizen", "citizen", "citizen", "citizen", "citizen", "citizen"], { rules: { stalemateRounds: 2 } });
    for (let i = 0; i < 60 && quiet.phase !== "over"; i++) quiet = finishPhase(quiet);
    expect(quiet.phase).toBe("over");
    expect(quiet.result).toMatchObject({ draw: true, reason: "stalemate" });
  });

  it("Patient Zero wins when everyone else is infected; the Triad win at parity with no Mafia left", () => {
    const pz = setup(["patient_zero", "mafia", "citizen", "citizen", "citizen", "citizen"]);
    for (const p of pz.players) if (p.seat !== 0) p.infected = true;
    expect(checkVictory(pz)).toMatchObject({ sides: ["patient_zero"], winners: [0] });
    const triad = setup(["triad_boss", "triad_member", "mafia", "citizen", "citizen", "citizen", "citizen"]);
    for (const seat of [2, 3, 4]) triad.players[seat]!.alive = false;
    expect(checkVictory(triad)).toMatchObject({ sides: ["triad"], winners: [0, 1] });
  });

  it("survivor roles win with whoever wins", () => {
    const s = setup(["mafia", "hypnotist", "citizen", "citizen", "citizen", "citizen"]);
    s.players[0]!.alive = false;
    expect(checkVictory(s)).toMatchObject({ sides: ["town", "hypnotist"], winners: [1, 2, 3, 4, 5] });
  });
});

// ───────────────────────────── host controls and timing ─────────────────────────────

describe("host controls", () => {
  it("pause stops the clock and the table; resume gives the time back", () => {
    const s = setup(["mafia", "sheriff", "citizen", "citizen", "citizen"]);
    clock = NOW + 5_000;
    const paused = mafiaEngine.hostCommand!(s, "pause", ctx());
    if (!paused.ok) throw new Error(paused.error);
    expect(mafiaEngine.phaseDeadline!(paused.state)).toBeNull();
    expect(mafiaEngine.actors(paused.state)).toEqual([]);
    expect(mafiaEngine.apply(paused.state, 1, { type: "ready", phase: paused.state.phaseId }, ctx()).ok).toBe(false);
    clock = NOW + 60_000;
    const resumed = mafiaEngine.hostCommand!(paused.state, "resume", ctx());
    if (!resumed.ok) throw new Error(resumed.error);
    expect(resumed.state.endsAt).toBe(NOW + 60_000 + (s.endsAt! - (NOW + 5_000)));
  });

  it("skip ends the phase; restart deals again and old actions no longer apply", () => {
    const s = setup(["mafia", "sheriff", "citizen", "citizen", "citizen"]);
    const skipped = mafiaEngine.hostCommand!(s, "skip", ctx());
    if (!skipped.ok) throw new Error(skipped.error);
    expect(skipped.state.phase).toBe("morning");
    const restarted = mafiaEngine.hostCommand!(skipped.state, "restart", ctx(9));
    if (!restarted.ok) throw new Error(restarted.error);
    expect(restarted.state.phase).toBe("intro");
    expect(restarted.state.phaseId).toBeGreaterThan(skipped.state.phaseId);
    expect(mafiaEngine.apply(restarted.state, 0, { type: "ready", phase: skipped.state.phaseId }, ctx()).ok).toBe(false);
  });

  it("forcePhase plays the timer's default for everyone left", () => {
    const s = setup(["mafia", "sheriff", "citizen", "citizen", "citizen"]);
    forcePhase(s, ctx());
    expect(s.phase).toBe("morning");
  });
});

describe("phase-timed contract", () => {
  it("stale phase ids are refused; the deadline is the phase timer", () => {
    const s = setup(["mafia", "sheriff", "citizen", "citizen", "citizen"]);
    expect(mafiaEngine.phaseDeadline!(s)).toBe(NOW + 25_000);
    expect(mafiaEngine.apply(s, 0, { type: "ready", phase: s.phaseId - 1 }, ctx())).toEqual({ ok: false, error: "stale_phase" });
  });

  it("a disconnected player handled by the timer never stalls the table", () => {
    let s = setup(["mafia", "sheriff", "citizen", "citizen", "citizen", "citizen", "citizen"]);
    for (let i = 0; i < 40 && s.phase !== "over"; i++) {
      // Seat 6 never acts: the room plays its timeout when the phase timer ends.
      for (const seat of actorsOf(s)) if (seat !== 6) s = act(s, seat, mafiaEngine.legalActions(s, seat).find((a) => a.type === "ready") ?? mafiaEngine.legalActions(s, seat)[0]!);
      if (actorsOf(s).includes(6)) s = act(s, 6, mafiaEngine.timeoutAction(s, 6, ctx()));
    }
    expect(s.phase === "over" || s.day > 1).toBe(true);
  });
});

// ───────────────────────────── whole matches ─────────────────────────────

describe("whole matches with bots", { timeout: 60_000 }, () => {
  it("Classic and Extended play to the end at every table size", () => {
    for (const preset of ["classic", "extended"] as const) {
      for (let n = 4; n <= 16; n++) {
        for (const seed of [1, 2]) {
          clock = NOW;
          const s = playOut(newGame(parseConfig({ preset }), n, testCtx(seed)), seed);
          checkFinished(s);
          const roles = new Set(s.players.map((p) => p.role));
          expect([...roles].every((r) => (resolveRoles(parseConfig({ preset }), n)[r] ?? 0) > 0)).toBe(true);
        }
      }
    }
  });

  it("City and Full presets play to the end under different rules", () => {
    const variants = [
      {},
      { rules: { discussion: "turns", tie: "all", voting: "secret", reveal: "role" } },
      { rules: { firstNight: "full", mafiaKill: "unanimous", defense: false, allowVoteChange: true, majority: "majority" } },
      { rules: { deadSeeRoles: true, deadChat: false, healStopsAll: false, tie: "random" } },
    ];
    for (const preset of ["city", "full"] as const) {
      for (const n of [6, 9, 12, 16]) {
        variants.forEach((v, i) => {
          clock = NOW;
          checkFinished(playOut(newGame(parseConfig({ preset, ...v }), n, testCtx(n + i)), n * 7 + i));
        });
      }
    }
  });

  it("adding any one optional role to Classic keeps the match working", () => {
    for (const id of ROLE_IDS) {
      if (id === "citizen") continue;
      const counts: Record<string, number> = { ...presetRoles("classic", 10) };
      counts["citizen"]! -= 1;
      counts[id] = (counts[id] ?? 0) + 1;
      if (counts[id]! > ROLES[id]!.maxCopies) continue;
      if (id === "triad_member") {
        counts["citizen"]! -= 1;
        counts["triad_boss"] = 1;
      }
      if (id === "sergeant" || id === "henchman") expect(counts["sheriff"]! + counts["mafia"]!).toBeGreaterThan(0);
      const config = parseConfig({ preset: "custom", roles: counts, rules: { firstNight: "full" } });
      expect(setupIssue(config, 10), id).toBeNull();
      for (const seed of [3, 4]) {
        clock = NOW;
        checkFinished(playOut(newGame(config, 10, testCtx(seed)), seed));
      }
    }
  });

  it("random custom role combinations always finish cleanly", () => {
    const rng = seededRng(77);
    let played = 0;
    for (let attempt = 0; attempt < 400 && played < 40; attempt++) {
      const n = 5 + rng.int(12);
      const counts: Record<string, number> = { mafia: 1 };
      let left = n - 1;
      while (left > 0) {
        const id = ROLE_IDS[rng.int(ROLE_IDS.length)]!;
        if ((counts[id] ?? 0) >= ROLES[id]!.maxCopies) continue;
        counts[id] = (counts[id] ?? 0) + 1;
        left--;
      }
      const config = parseConfig({ preset: "custom", roles: counts, rules: { firstNight: rng.int(2) ? "full" : "introduction" } });
      if (setupIssue(config, n)) continue;
      clock = NOW;
      checkFinished(playOut(newGame(config, n, testCtx(attempt)), attempt));
      played++;
    }
    expect(played).toBeGreaterThanOrEqual(20);
  });

  it("the final view reveals every role and the whole history", () => {
    clock = NOW;
    const s = playOut(newGame(parseConfig({ preset: "extended" }), 10, testCtx(5)), 5);
    const v = buildView(s, null);
    expect(v.summary!.roles).toEqual(s.players.map((p) => p.role));
    expect(v.players.every((p) => p.role !== null)).toBe(true);
    expect(v.summary!.history.deaths.length).toBe(dead(s).length);
  });
});

// ───────────────────────────── full timers, expiry, spectators ─────────────────────────────

describe("full timers and phase expiry", () => {
  const roles: RoleId[] = ["mafia", "doctor", "sheriff", "citizen", "citizen"];

  it("without the rule a phase ends as soon as everyone is done", () => {
    let s = setup(roles);
    s = finishPhase(s); // intro
    expect(s.phase).toBe("morning");
  });

  it("with the rule the night waits for its timer even when everyone is done", () => {
    let s = setup(roles, { rules: { fullTimers: true } });
    const intro = s.phaseId;
    s = finishPhase(s);
    expect(s.phase).toBe("intro");
    expect(s.phaseId).toBe(intro);
    expect(actorsOf(s)).toEqual([]);
    // Expiry before the deadline is refused; at the deadline the phase ends.
    expect(mafiaEngine.expire!(s, { rng: seededRng(1), now: s.endsAt! - 1 }).ok).toBe(false);
    const res = mafiaEngine.expire!(s, { rng: seededRng(1), now: s.endsAt! });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.state.phase).toBe("morning");
  });

  it("expiry plays the timeout for whoever is still awaited", () => {
    let s = setup(roles);
    s = until(s, "discussion");
    expect(actorsOf(s).length).toBeGreaterThan(0);
    const res = mafiaEngine.expire!(s, { rng: seededRng(1), now: s.endsAt! + 5 });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.state.phase).not.toBe("discussion");
  });

  it("expiry is refused while paused or after the match", () => {
    let s = setup(roles);
    const paused = mafiaEngine.hostCommand!(s, "pause", ctx());
    expect(paused.ok).toBe(true);
    if (paused.ok) expect(mafiaEngine.expire!(paused.state, { rng: seededRng(1), now: NOW + 10_000_000 }).ok).toBe(false);
    s = { ...s, phase: "over" };
    expect(mafiaEngine.expire!(s, { rng: seededRng(1), now: NOW + 10_000_000 }).ok).toBe(false);
  });

  it("the default timers are night 60 s, discussion 180 s, voting 45 s, defence 30 s", () => {
    const t = parseConfig({}).timers;
    expect([t.night, t.discussion, t.voting, t.defense]).toEqual([60, 180, 45, 30]);
  });
});

describe("spectator channel", () => {
  it("spectators talk only among themselves during the match, day and night", () => {
    let s = setup(["mafia", "doctor", "sheriff", "citizen", "citizen"]);
    expect(chatPolicy(s, null)).toEqual({ send: "spectators", read: ["spectators"] });
    s = until(s, "discussion");
    expect(chatPolicy(s, null)).toEqual({ send: "spectators", read: ["spectators"] });
    // No living player reads the spectators.
    for (const p of s.players) expect(chatPolicy(s, p.seat).read).not.toContain("spectators");
  });
});
