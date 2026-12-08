/**
 * GameEngine contract (Liskov): every registered engine honours the lifecycle the room relies on,
 * so `RoomDO` and Practice never need per-game special cases. Plays whole matches with bots at
 * every allowed seat count and checks, at every step, what `core/engine.ts` promises:
 *  - registration: the engine under a game type reports that type, eagerly and lazily;
 *  - configuration: `{}` parses to a default config whose seat limits fit the catalog;
 *  - turns: a running match always awaits someone; a finished one awaits nobody;
 *  - timeouts: `timeoutAction` is accepted for the timed seat, `actors()[0]` (a timer never stalls a table);
 *  - forfeits: when present, `forfeit` of the timed seat is accepted and changes the state (never a no-op);
 *  - views: every seat's view and the spectator view survive the JSON round trip to clients;
 *  - outcome: one placement and one finite score per seat, placements ranked 1..n with ties shared.
 * Rules, hidden information, conservation and purity: `audit/invariants.test.ts`, `core/security.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { allowedSeatCounts, GAME_CATALOG, GAME_TYPES, type GameType } from "@corpo/shared";
import { allEngines } from "../all";
import { engineLoaders } from "../registry";
import { testCtx } from "../testing";
import type { GameEngine, MatchOutcome } from "./engine";

const MAX_STEPS = 40_000;

function expectWireSafe(value: unknown, label: string): void {
  expect(JSON.parse(JSON.stringify(value)), label).toEqual(value);
}

/**
 * Placements rank the seats from 1: the best seats have placement 1, and a seat's placement is
 * at least 1 + the number of distinct better placements (dense, team games) and at most 1 + the
 * number of seats placed better (competition ranking, ties skip places).
 */
function expectValidOutcome(outcome: MatchOutcome, players: number, label: string): void {
  const { placements, scores } = outcome;
  expect(placements, `${label}: placements`).toHaveLength(players);
  expect(scores, `${label}: scores`).toHaveLength(players);
  for (const s of scores) expect(Number.isFinite(s), `${label}: finite score`).toBe(true);
  expect(Math.min(...placements), `${label}: someone places first in ${placements}`).toBe(1);
  placements.forEach((p, seat) => {
    expect(Number.isInteger(p), `${label}: seat ${seat} placement ${p}`).toBe(true);
    const better = placements.filter((o) => o < p);
    expect(p, `${label}: seat ${seat} in ${placements}`).toBeGreaterThanOrEqual(1 + new Set(better).size);
    expect(p, `${label}: seat ${seat} in ${placements}`).toBeLessThanOrEqual(1 + better.length);
  });
}

function playMatch(type: GameType, engine: GameEngine, players: number, seed: number): void {
  const label = `${type} ×${players} seed ${seed}`;
  const ctx = testCtx(seed);
  const config = engine.configSchema.parse({});
  let state = engine.create(config, players, ctx);

  const teams = engine.teams?.(config, players) ?? null;
  if (teams) expect(teams, `${label}: teams`).toHaveLength(players);

  let steps = 0;
  while (!engine.isOver(state)) {
    expect(++steps, `${label}: match ends`).toBeLessThan(MAX_STEPS);
    const actors = engine.actors(state);
    expect(actors.length, `${label}: step ${steps} awaits a seat`).toBeGreaterThan(0);
    expect(typeof engine.stage(state), `${label}: stage`).toBe("string");

    if (steps % 7 === 1) {
      for (let seat = 0; seat < players; seat++) expectWireSafe(engine.view(state, seat), `${label}: view ${seat}`);
      expectWireSafe(engine.view(state, null), `${label}: spectator view`);
    }

    {
      const seat = actors[0]!;
      const timeout = engine.timeoutAction(state, seat, ctx);
      expect(engine.actionSchema.safeParse(timeout).success, `${label}: step ${steps} timeout action of seat ${seat} fits the schema`).toBe(true);
      const res = engine.apply(state, seat, timeout, ctx);
      expect(res.ok ? "ok" : res.error, `${label}: step ${steps} timeout action of seat ${seat}`).toBe("ok");
      if (engine.forfeit) {
        const lost = engine.forfeit(state, seat, ctx);
        expect(lost.ok ? "ok" : lost.error, `${label}: step ${steps} forfeit of seat ${seat}`).toBe("ok");
        if (lost.ok) expect(JSON.stringify(lost.state) !== JSON.stringify(state), `${label}: forfeit changes the state`).toBe(true);
      }
    }

    const seat = actors[0]!;
    const legal = engine.legalActions(state, seat);
    const view = engine.botView ? engine.botView(state, seat) : engine.view(state, seat);
    const action = engine.bot({ view, legal, seat, difficulty: "easy", rng: ctx.rng });
    const res = engine.apply(state, seat, action, ctx);
    if (!res.ok) throw new Error(`${label}: step ${steps} bot action refused: ${res.error}`);
    state = res.state;
  }

  expect(engine.actors(state), `${label}: nobody awaited after the end`).toEqual([]);
  expectWireSafe(engine.view(state, null), `${label}: final spectator view`);
  expectValidOutcome(engine.outcome(state), players, label);
}

describe("GameEngine contract", () => {
  it.each(GAME_TYPES)("%s is registered under its own type, eagerly and lazily", async (type) => {
    expect(allEngines[type].type).toBe(type);
    expect((await engineLoaders[type]()).type).toBe(type);
  });

  it.each(GAME_TYPES)("%s: the default config fits the catalog's seat counts", (type) => {
    const engine = allEngines[type];
    const limits = engine.seatLimits(engine.configSchema.parse({}));
    const info = GAME_CATALOG[type];
    expect(limits.min).toBeGreaterThanOrEqual(info.minPlayers);
    expect(limits.max).toBeLessThanOrEqual(info.maxPlayers);
  });

  for (const type of GAME_TYPES) {
    for (const players of allowedSeatCounts(type)) {
      it(`${type} with ${players} seats honours the lifecycle from deal to outcome`, { timeout: 120_000 }, () => {
        for (const seed of [3, 11]) playMatch(type, allEngines[type], players, seed);
      });
    }
  }
});
