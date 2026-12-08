/**
 * MafiaGameEngine state machine: role distribution, then
 *
 *   intro (first night: the Mafia meet) → morning → discussion → [nomination] → [defence] → voting
 *     → (revote) → last words → [revenge] → dusk (poison) → night → morning → …  → over
 *
 * Every phase has a timer (`endsAt`) and a set of participants. A phase ends when every
 * participant is done (ready, voted, ended the speech) or when the timer runs out (the room then
 * plays `ready` for whoever is left). Victory is checked after every elimination batch.
 */
import { deepClone, fail, type ApplyResult, type EngineContext, type PublicEvent } from "../../core/engine";
import { shuffle } from "../../core/rng";
import type { GameHostCommand } from "@corpo/shared";
import { MAX_PLAYERS, MIN_PLAYERS, optionsOf, resolveRoles, setupIssue, type MafiaConfig } from "./config";
import { allowedTonight, nightAbilities, resolveNight, targetOptions } from "./night";
import { abilitiesOf, canVoteToday, eliminate, isAlive, neighbours, teamOf, usesLeft } from "./players";
import { hasPassive, role, type RoleId } from "./roles";
import type { MafiaAction, MafiaState, Phase, PlayerState } from "./types";
import { castVote, eligibleVoters, nominate, nominationOptions, nominationsLeft, tally } from "./voting";
import { checkVictory } from "./victory";

/** Hard limit on the length of a match (a draw), far beyond any real game. */
export const MAX_DAYS = 60;
const EXTEND_MS = 30_000;

export const DAY_PHASES: ReadonlySet<Phase> = new Set(["morning", "discussion", "nomination", "defense", "voting"]);

export function newPlayer(seat: number, id: RoleId, config: MafiaConfig): PlayerState {
  const o = optionsOf(config, id);
  return {
    seat,
    role: id,
    alive: true,
    lives: hasPassive(id, "lucky") ? Number(o["lives"] ?? 1) : 0,
    immunity: hasPassive(id, "immunity") ? Number(o["immunity"] ?? 1) : 0,
    used: {},
    lastHeal: null,
    selfHeals: 0,
    poison: null,
    infected: false,
    hypnotizedBy: null,
    silenced: false,
    voteBanned: false,
    revealed: false,
    inherited: false,
    promoted: false,
    killedBy: null,
    death: null,
    jesterWon: false,
    revengeHit: false,
  };
}

/** RoleAssignmentService: deals exactly the configured roles, shuffled with the CSPRNG, one per seat. */
export function dealRoles(config: MafiaConfig, players: number, ctx: EngineContext): RoleId[] {
  const counts = resolveRoles(config, players);
  const deck: RoleId[] = [];
  for (const [id, n] of Object.entries(counts)) for (let i = 0; i < n; i++) deck.push(id);
  if (deck.length !== players) throw new Error("mafia_role_count");
  return shuffle(deck, ctx.rng);
}

export function newGame(config: MafiaConfig, players: number, ctx: EngineContext): MafiaState {
  if (!Number.isInteger(players) || players < MIN_PLAYERS || players > MAX_PLAYERS) throw new Error(`Mafia is played by ${MIN_PLAYERS}–${MAX_PLAYERS} players`);
  const issue = setupIssue(config, players);
  if (issue) throw new Error(issue);
  const roles = dealRoles(config, players, ctx);
  const state: MafiaState = {
    config,
    players: roles.map((id, seat) => newPlayer(seat, id, config)),
    dealt: resolveRoles(config, players),
    phase: "intro",
    phaseId: 1,
    day: 0,
    night: 0,
    endsAt: ctx.now + config.timers.intro * 1000,
    paused: null,
    done: roles.map(() => false),
    choices: {},
    nominations: [],
    nominees: [],
    queue: [],
    turn: 0,
    vote: null,
    executed: [],
    revenge: [],
    afterRevenge: "discussion",
    knowledge: roles.map(() => []),
    log: [{ kind: "night_falls", night: 0 }],
    history: { nights: [], votes: [], deaths: [] },
    quietRounds: 0,
    eliminatedThisRound: false,
    result: null,
    startedAt: ctx.now,
    finishedAt: null,
  };
  return state;
}

// ───────────────────────────── participants ─────────────────────────────

const livingSeats = (s: MafiaState) => s.players.filter((p) => p.alive).map((p) => p.seat);

/** Seats that take part in the current phase (done or not). */
export function participants(s: MafiaState): number[] {
  switch (s.phase) {
    case "over":
      return [];
    case "intro":
    case "night":
      return s.players.filter((p) => p.alive || nightAbilities(s, p.seat).length > 0).map((p) => p.seat);
    case "morning":
      return livingSeats(s);
    case "discussion":
      return s.config.rules.discussion === "turns" ? speaker(s) : livingSeats(s);
    case "nomination":
      return livingSeats(s).filter((seat) => canVoteToday(s, seat));
    case "defense":
      return speaker(s);
    case "voting":
      return eligibleVoters(s);
    case "last_words":
      return [...s.executed];
    case "revenge":
      return [...s.revenge];
  }
}

function speaker(s: MafiaState): number[] {
  const seat = s.queue[s.turn];
  return seat !== undefined && isAlive(s, seat) ? [seat] : [];
}

/** Seats the phase still waits for. Empty while paused or over. */
export function actorsOf(s: MafiaState): number[] {
  if (s.phase === "over" || s.paused) return [];
  const list = participants(s);
  if (s.phase === "voting") return list.filter((seat) => !(seat in (s.vote?.ballots ?? {})) && !s.done[seat]);
  if (s.phase === "revenge") return list;
  return list.filter((seat) => !s.done[seat]);
}

// ───────────────────────────── transitions ─────────────────────────────

function setPhase(s: MafiaState, phase: Phase, seconds: number, ctx: EngineContext): void {
  s.phase = phase;
  s.phaseId += 1;
  s.done = s.players.map(() => false);
  s.endsAt = ctx.now + seconds * 1000;
}

/** Ends the match if a side has won (or it is a draw). */
function finishIfWon(s: MafiaState, ctx: EngineContext, forced?: string): boolean {
  const r = forced ? { sides: [], winners: [], draw: true, reason: forced } : checkVictory(s);
  if (!r) return false;
  s.result = r;
  s.phase = "over";
  s.phaseId += 1;
  s.endsAt = null;
  s.paused = null;
  s.done = s.players.map(() => true);
  s.finishedAt = ctx.now;
  if (forced) s.log.push({ kind: "stalemate" });
  return true;
}

/**
 * With the "full timers" rule the night and the open discussion last until their timer runs out,
 * even when everyone is done: the phase is held and only `expirePhase` (the timer) ends it.
 */
export function heldByTimer(s: MafiaState, now: number): boolean {
  if (!s.config.rules.fullTimers || s.endsAt === null || now >= s.endsAt) return false;
  return s.phase === "night" || s.phase === "intro" || (s.phase === "discussion" && s.config.rules.discussion === "open");
}

/** Moves on while the current phase has nobody to wait for. */
function settle(s: MafiaState, ctx: EngineContext): void {
  for (let guard = 0; guard < 64 && s.phase !== "over" && !s.paused && actorsOf(s).length === 0 && !heldByTimer(s, ctx.now); guard++) advance(s, ctx);
}

function startNight(s: MafiaState, ctx: EngineContext): void {
  s.night = s.day;
  for (const p of s.players) {
    p.silenced = false;
    p.voteBanned = false;
    p.hypnotizedBy = null;
  }
  s.choices = {};
  s.nominations = [];
  s.nominees = [];
  s.vote = null;
  s.executed = [];
  s.queue = [];
  s.turn = 0;
  s.log.push({ kind: "night_falls", night: s.night });
  setPhase(s, "night", s.config.timers.night, ctx);
}

function endNight(s: MafiaState, ctx: EngineContext): void {
  const before = s.history.deaths.length;
  s.day += 1;
  s.log.push({ kind: "morning", day: s.day });
  resolveNight(s, ctx.rng);
  s.choices = {};
  if (s.history.deaths.length === before) s.log.push({ kind: "quiet_night", day: s.day });
  for (const p of s.players) {
    if (!p.alive) continue;
    if (p.silenced) s.log.push({ kind: "silenced", day: s.day, seat: p.seat, how: "silenced" });
    else if (p.voteBanned) s.log.push({ kind: "silenced", day: s.day, seat: p.seat, how: "vote_banned" });
  }
  if (finishIfWon(s, ctx)) return;
  setPhase(s, "morning", s.config.timers.morning, ctx);
}

function startDiscussion(s: MafiaState, ctx: EngineContext): void {
  s.nominations = [];
  s.nominees = [];
  s.vote = null;
  if (s.config.rules.discussion === "turns") {
    const alive = livingSeats(s);
    const start = (s.day - 1) % Math.max(1, alive.length);
    s.queue = [...alive.slice(start), ...alive.slice(0, start)];
    s.turn = 0;
    setPhase(s, "discussion", s.config.timers.speech, ctx);
  } else {
    s.queue = [];
    s.turn = 0;
    setPhase(s, "discussion", s.config.timers.discussion, ctx);
  }
}

function nextSpeaker(s: MafiaState, ctx: EngineContext): void {
  s.turn += 1;
  while (s.turn < s.queue.length && !isAlive(s, s.queue[s.turn]!)) s.turn += 1;
  if (s.turn < s.queue.length) {
    setPhase(s, s.phase, s.phase === "defense" ? s.config.timers.defense : s.config.timers.speech, ctx);
    return;
  }
  if (s.phase === "discussion") afterNominations(s, ctx);
  else startVoting(s, ctx);
}

function afterNominations(s: MafiaState, ctx: EngineContext): void {
  if (!s.nominees.length) {
    s.log.push({ kind: "no_nominees", day: s.day });
    dusk(s, ctx);
    return;
  }
  s.vote = { round: 1, candidates: [...s.nominees], ballots: {}, pardon: null };
  if (s.config.rules.defense) startDefense(s, ctx, s.nominees);
  else startVoting(s, ctx);
}

function startDefense(s: MafiaState, ctx: EngineContext, who: number[]): void {
  s.queue = who.filter((seat) => isAlive(s, seat));
  s.turn = 0;
  setPhase(s, "defense", s.config.timers.defense, ctx);
}

function startVoting(s: MafiaState, ctx: EngineContext): void {
  s.queue = [];
  s.turn = 0;
  s.vote!.ballots = {};
  setPhase(s, "voting", s.config.timers.voting, ctx);
}

/** Executes the condemned: Politician's immunity, Suicide's win, Nuclear Man's blast. Returns who died. */
function execute(s: MafiaState, seats: number[]): number[] {
  const died: number[] = [];
  for (const seat of seats) {
    const p = s.players[seat]!;
    if (!p.alive) continue;
    if (p.immunity > 0) {
      p.immunity -= 1;
      s.log.push({ kind: "immunity", day: s.day, seat });
      continue;
    }
    if (!eliminate(s, seat, "vote", null)) continue;
    died.push(seat);
    if (hasPassive(p.role, "jester")) {
      p.jesterWon = true;
      s.log.push({ kind: "jester", day: s.day, seat });
    }
    if (hasPassive(p.role, "nuclear")) {
      const victims = neighbours(s, seat, Number(optionsOf(s.config, p.role)["radius"] ?? 1));
      for (const v of victims) eliminate(s, v, "nuclear", seat);
      s.log.push({ kind: "nuclear", day: s.day, seat, victims });
    }
  }
  return died;
}

function finishVote(s: MafiaState, ctx: EngineContext): void {
  const vote = s.vote!;
  const r = tally(s, ctx.rng);
  s.log.push({
    kind: "vote",
    day: s.day,
    round: vote.round,
    tallies: r.tallies,
    executed: r.executed,
    tie: r.tie,
    ballots: s.config.rules.voting === "open" ? r.counted : null,
  });
  s.history.votes.push({ day: s.day, round: vote.round, ballots: { ...vote.ballots }, tallies: r.tallies, executed: r.executed });
  if (r.revote) {
    const tied = vote.candidates.filter((c) => r.tallies[c] === Math.max(...Object.values(r.tallies)));
    s.vote = { round: 2, candidates: tied, ballots: {}, pardon: vote.pardon };
    if (s.config.rules.defense) startDefense(s, ctx, tied);
    else startVoting(s, ctx);
    return;
  }
  let condemned = r.executed;
  if (condemned.length && vote.pardon !== null) {
    const judge = s.players[vote.pardon]!;
    if (judge.alive) {
      judge.used["pardon"] = (judge.used["pardon"] ?? 0) + 1;
      s.log.push({ kind: "pardon", day: s.day, seat: condemned[0]! });
      condemned = [];
    }
  }
  const died = execute(s, condemned);
  if (finishIfWon(s, ctx)) return;
  if (died.length) {
    s.executed = died;
    setPhase(s, "last_words", s.config.timers.lastWords, ctx);
  } else afterLastWords(s, ctx);
}

function afterLastWords(s: MafiaState, ctx: EngineContext): void {
  if (s.revenge.length) startRevenge(s, ctx, "dusk");
  else dusk(s, ctx);
}

function startRevenge(s: MafiaState, ctx: EngineContext, next: MafiaState["afterRevenge"]): void {
  s.afterRevenge = next;
  setPhase(s, "revenge", s.config.timers.revenge, ctx);
}

function endRevenge(s: MafiaState, ctx: EngineContext): void {
  if (finishIfWon(s, ctx)) return;
  if (s.afterRevenge === "discussion") startDiscussion(s, ctx);
  else if (s.afterRevenge === "dusk") dusk(s, ctx);
  else startNight(s, ctx);
}

/** End of the day: poison works, the round is counted (stalemate rule), night falls. */
function dusk(s: MafiaState, ctx: EngineContext): void {
  for (const p of s.players) {
    if (p.alive && p.poison?.at === "day" && p.poison.due <= s.day) eliminate(s, p.seat, "poison", p.poison.by);
  }
  s.quietRounds = s.eliminatedThisRound ? 0 : s.quietRounds + 1;
  s.eliminatedThisRound = false;
  if (finishIfWon(s, ctx)) return;
  if (s.day >= MAX_DAYS) {
    finishIfWon(s, ctx, "day_limit");
    return;
  }
  if (s.revenge.length) {
    // An Avenger poisoned to death takes revenge before night falls.
    startRevenge(s, ctx, "night");
    return;
  }
  startNight(s, ctx);
}

/** The current phase is complete: go to the next one. */
export function advance(s: MafiaState, ctx: EngineContext): void {
  switch (s.phase) {
    case "intro":
    case "night":
      endNight(s, ctx);
      return;
    case "morning":
      if (s.revenge.length) startRevenge(s, ctx, "discussion");
      else startDiscussion(s, ctx);
      return;
    case "discussion":
      if (s.config.rules.discussion === "turns") nextSpeaker(s, ctx);
      else setPhase(s, "nomination", s.config.timers.nomination, ctx);
      return;
    case "nomination":
      afterNominations(s, ctx);
      return;
    case "defense":
      nextSpeaker(s, ctx);
      return;
    case "voting":
      finishVote(s, ctx);
      return;
    case "last_words":
      afterLastWords(s, ctx);
      return;
    case "revenge":
      if (s.revenge.length) return;
      endRevenge(s, ctx);
      return;
    case "over":
      return;
  }
}

// ───────────────────────────── actions ─────────────────────────────

function dayAbility(s: MafiaState, seat: number, key: string, targets: number[]): string | null {
  const p = s.players[seat]!;
  const ability = abilitiesOf(s, seat).find((a) => a.key === key && a.when !== "night");
  if (!ability) return "no_ability";
  if (usesLeft(p, ability) === 0) return "no_uses";
  switch (ability.effect) {
    case "reveal":
      if (!p.alive) return "dead";
      if (!DAY_PHASES.has(s.phase)) return "invalid_phase";
      if (p.revealed) return "already_done";
      p.revealed = true;
      p.used[key] = (p.used[key] ?? 0) + 1;
      s.log.push({ kind: "mayor", day: s.day, seat });
      return null;
    case "pardon":
      if (!p.alive) return "dead";
      if (s.phase !== "voting" || !s.vote) return "invalid_phase";
      if (s.vote.pardon !== null) return "already_done";
      s.vote.pardon = seat;
      return null;
    case "revenge": {
      if (s.phase !== "revenge" || !s.revenge.includes(seat)) return "invalid_phase";
      const target = targets[0];
      if (target === undefined || target === seat || !isAlive(s, target)) return "invalid_target";
      p.used[key] = 1;
      p.revengeHit = p.killedBy !== null && (teamOf(s, target) ?? "neutral") === p.killedBy;
      s.revenge = s.revenge.filter((x) => x !== seat);
      eliminate(s, target, "revenge", seat);
      s.log.push({ kind: "revenge", day: s.day, seat, target });
      return null;
    }
    default:
      return "no_ability";
  }
}

function handle(s: MafiaState, seat: number, action: MafiaAction, ctx: EngineContext): string | null {
  const rules = s.config.rules;
  const part = participants(s).includes(seat);
  switch (action.type) {
    case "ready": {
      if (!part) return "not_your_turn";
      if (s.phase === "voting") {
        if (seat in s.vote!.ballots || s.done[seat]) return "already_done";
        // Not voting is a choice only when abstaining is allowed; otherwise it is what the timer does.
        if (!rules.allowAbstain && (s.endsAt === null || ctx.now < s.endsAt)) return "abstain_not_allowed";
        s.done[seat] = true;
      } else if (s.phase === "revenge") {
        s.revenge = s.revenge.filter((x) => x !== seat);
      } else {
        if (s.done[seat]) return "already_done";
        s.done[seat] = true;
      }
      return null;
    }
    case "target": {
      if (s.phase !== "night" && s.phase !== "intro") return "invalid_phase";
      const ability = nightAbilities(s, seat).find((a) => a.key === action.ability);
      if (!ability) return "no_ability";
      const mine = { ...(s.choices[seat] ?? {}) };
      if (action.targets.length === 0) delete mine[ability.key];
      else {
        if (action.targets.length !== ability.targets) return "invalid_target";
        if (ability.targets === 2 && action.targets[0] === action.targets[1]) return "invalid_target";
        const options = targetOptions(s, seat, ability);
        if (!action.targets.every((t) => options.includes(t))) return "invalid_target";
        if (ability.group) for (const other of nightAbilities(s, seat)) if (other.group === ability.group) delete mine[other.key];
        mine[ability.key] = [...action.targets];
      }
      s.choices[seat] = mine;
      return null;
    }
    case "nominate": {
      if (s.phase === "nomination") {
        if (!part) return "not_your_turn";
        if (s.done[seat]) return "already_done";
      } else if (s.phase === "discussion" && rules.discussion === "turns") {
        if (s.queue[s.turn] !== seat) return "not_your_turn";
      } else return "invalid_phase";
      const err = nominate(s, seat, action.target);
      if (err) return err;
      if (s.phase === "nomination" && nominationsLeft(s, seat) === 0) s.done[seat] = true;
      return null;
    }
    case "vote":
      if (s.phase !== "voting") return "invalid_phase";
      return castVote(s, seat, action.target);
    case "ability":
      return dayAbility(s, seat, action.ability, action.targets);
  }
}

function phaseEvents(before: MafiaState, after: MafiaState): PublicEvent[] {
  if (after.phaseId === before.phaseId) return [];
  const events: PublicEvent[] = [{ type: "phase", phase: after.phase, day: after.day, night: after.night }];
  if (after.phase === "over" && after.result) {
    // The match record (stored with the result): every role, night action, vote and death.
    events.push({
      type: "summary",
      roles: after.players.map((p) => p.role),
      result: after.result,
      history: after.history,
      durationMs: (after.finishedAt ?? 0) - after.startedAt,
    });
  }
  return events;
}

export function applyAction(state: MafiaState, seat: number, action: MafiaAction, ctx: EngineContext): ApplyResult<MafiaState> {
  if (state.phase === "over") return fail("game_over");
  if (state.paused) return fail("paused");
  if (!state.players[seat]) return fail("invalid_seat");
  if (action.phase !== state.phaseId) return fail("stale_phase");
  const s = deepClone(state);
  const err = handle(s, seat, action, ctx);
  if (err) return fail(err);
  settle(s, ctx);
  return { ok: true, state: s, events: phaseEvents(state, s) };
}

/** Ends the current phase now as if its timer had run out (host "skip"). */
export function forcePhase(s: MafiaState, ctx: EngineContext): void {
  const id = s.phaseId;
  for (let guard = 0; guard < 64 && s.phaseId === id && s.phase !== "over"; guard++) {
    const seat = actorsOf(s)[0];
    if (seat === undefined) {
      advance(s, ctx);
      break;
    }
    if (s.phase === "revenge") s.revenge = s.revenge.filter((x) => x !== seat);
    else s.done[seat] = true;
    if (actorsOf(s).length === 0) advance(s, ctx);
  }
  settle(s, ctx);
}

/**
 * The phase timer ran out (see `GameEngine.expire`): whoever is still awaited counts as done (no
 * night action, no vote, speech over) and the match moves on. Refused while paused or early.
 */
export function expirePhase(state: MafiaState, ctx: EngineContext): ApplyResult<MafiaState> {
  if (state.phase === "over") return fail("game_over");
  if (state.paused) return fail("paused");
  if (state.endsAt === null || ctx.now < state.endsAt) return fail("too_early");
  const s = deepClone(state);
  forcePhase(s, ctx);
  return { ok: true, state: s, events: phaseEvents(state, s) };
}

export function hostCommand(state: MafiaState, command: GameHostCommand, ctx: EngineContext): ApplyResult<MafiaState> {
  if (state.phase === "over") return fail("game_over");
  let s = deepClone(state);
  switch (command) {
    case "pause":
      if (s.paused) return fail("already_paused");
      s.paused = { remaining: Math.max(5_000, (s.endsAt ?? ctx.now) - ctx.now) };
      s.endsAt = null;
      break;
    case "resume":
      if (!s.paused) return fail("not_paused");
      s.endsAt = ctx.now + s.paused.remaining;
      s.paused = null;
      break;
    case "skip":
      if (s.paused) return fail("paused");
      forcePhase(s, ctx);
      break;
    case "extend":
      if (s.paused || s.endsAt === null) return fail("paused");
      s.endsAt = Math.min(s.endsAt + EXTEND_MS, ctx.now + 10 * 60_000);
      break;
    case "restart": {
      // Same setup, new deal. Phase ids keep growing so no action from the old deal applies.
      const fresh = newGame(s.config, s.players.length, ctx);
      fresh.phaseId = s.phaseId + 1;
      s = fresh;
      break;
    }
  }
  s.log.push({ kind: "host", command });
  return { ok: true, state: s, events: phaseEvents(state, s) };
}

// ───────────────────────────── legal actions ─────────────────────────────

export function legalActions(s: MafiaState, seat: number): MafiaAction[] {
  if (s.phase === "over" || s.paused || !s.players[seat]) return [];
  const phase = s.phaseId;
  const out: MafiaAction[] = [];
  const part = participants(s).includes(seat);
  const actor = actorsOf(s).includes(seat);
  if (s.phase === "night" || s.phase === "intro") {
    for (const a of nightAbilities(s, seat)) {
      const options = targetOptions(s, seat, a);
      if (a.targets === 2) {
        for (let i = 0; i < options.length && out.length < 40; i++) for (let j = i + 1; j < options.length && out.length < 40; j++) out.push({ type: "target", phase, ability: a.key, targets: [options[i]!, options[j]!] });
      } else for (const t of options) out.push({ type: "target", phase, ability: a.key, targets: [t] });
    }
  }
  if ((s.phase === "nomination" && actor) || (s.phase === "discussion" && s.config.rules.discussion === "turns" && actor)) {
    for (const t of nominationOptions(s, seat)) out.push({ type: "nominate", phase, target: t });
  }
  if (s.phase === "voting" && s.vote && canVoteToday(s, seat) && (!(seat in s.vote.ballots) || s.config.rules.allowVoteChange)) {
    for (const c of s.vote.candidates) out.push({ type: "vote", phase, target: c });
    if (s.config.rules.allowAbstain) out.push({ type: "vote", phase, target: null });
  }
  for (const a of abilitiesOf(s, seat)) {
    if (a.when === "night" || usesLeft(s.players[seat]!, a) === 0) continue;
    const p = s.players[seat]!;
    if (a.effect === "reveal" && p.alive && !p.revealed && DAY_PHASES.has(s.phase)) out.push({ type: "ability", phase, ability: a.key, targets: [] });
    if (a.effect === "pardon" && p.alive && s.phase === "voting" && s.vote?.pardon === null) out.push({ type: "ability", phase, ability: a.key, targets: [] });
    if (a.effect === "revenge" && s.phase === "revenge" && s.revenge.includes(seat)) {
      for (const t of livingSeats(s)) if (t !== seat) out.push({ type: "ability", phase, ability: a.key, targets: [t] });
    }
  }
  if (part && actor && (s.phase !== "voting" || s.config.rules.allowAbstain)) out.push({ type: "ready", phase });
  return out;
}

export { allowedTonight, role };
