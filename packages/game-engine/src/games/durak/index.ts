/**
 * Duraka (დურაკა) — Russian Durak for 2–6 players (Classic: 2–5) with a 36-card pack.
 *  - variants: classic (6 cards, opening combination only), throwIn (Подкидной), transfer
 *    (Переводной) and combined (throw-in + transfer, the default); 6 cards in every variant;
 *  - deal one card at a time clockwise from the dealer's left; the next card is turned up under
 *    the stock as trump and drawn last (six players: the last dealt card names the trump);
 *  - first attacker: lowest trump (no trump in hand: the dealer's left) — same in Classic;
 *  - a battle opens with one card or several of one rank; the defender covers every card with a
 *    higher card of its suit or a trump (a trump only with a higher trump), transfers it on with a
 *    card of the same rank before covering anything, or takes everything on the table;
 *  - throw-ins: attacker side first; neighbours of the defender may throw in after the lead has
 *    passed (or has no cards). Ranks already on the table, at most 6 attacking cards (5 in the
 *    first battle) and never more than the defender held at the start (or at the transfer);
 *  - refill to the hand size after each battle: the opening attacker first, the defender last;
 *  - with the stock empty a player without cards is out; the last player with cards is the durak
 *    (nobody left with cards: a draw).
 * Full rules as implemented: docs/games/rules/durak.md.
 */
import type { z } from "zod";
import { fail, type ApplyResult, type GameEngine, type PublicEvent } from "../../core/engine";
import { cover, declareTake, openAttack, pass, settle, throwIn, transfer } from "./battle";
import { durakBot } from "./bot";
import { deal, firstAttacker } from "./deck";
import { actionError, actorsOf, legalFromView, sortByStrength, phaseOf } from "./rules";
import { durakActionSchema, durakConfigSchema, HAND_SIZE, SEAT_LIMITS, type DurakAction, type DurakConfig, type DurakState, type DurakView } from "./types";
import { buildView } from "./view";

export * from "./types";
export { attackCap, battleLimit, beats, coverError, defenderNeighbors, legalFromView, actionError, rankIndex, strength, sortByStrength, tableRanks, throwerOrder } from "./rules";
export { dealFrom, firstAttacker } from "./deck";
export { drawOrder } from "./battle";
export { planCover, unseenCards } from "./bot";

function placements(state: DurakState): number[] {
  if (state.draw) return state.hands.map(() => 1);
  const out = state.hands.map(() => state.players);
  let place = 1;
  for (const group of state.finished) {
    for (const s of group) out[s] = place;
    place += group.length;
  }
  if (state.durak !== null) out[state.durak] = place;
  return out;
}

export const durakEngine: GameEngine<DurakState, DurakAction, DurakConfig, DurakView> = {
  type: "durak",
  configSchema: durakConfigSchema as unknown as z.ZodType<DurakConfig>,
  actionSchema: durakActionSchema,
  seatLimits: (config) => ({ ...SEAT_LIMITS[config.variant] }),

  create(config, players, ctx) {
    const limits = SEAT_LIMITS[config.variant];
    if (!Number.isInteger(players) || players < limits.min || players > limits.max) {
      throw new Error(`Duraka (${config.variant}) is played by ${limits.min}–${limits.max} players`);
    }
    const handSize = HAND_SIZE[config.variant];
    const dealer = ctx.rng.int(players);
    const d = deal(players, dealer, handSize, ctx.rng);
    const first = firstAttacker(d.hands, d.trump, dealer);
    return {
      config,
      players,
      handSize,
      dealer,
      trump: d.trump,
      trumpCard: d.trumpCard,
      stock: d.stock,
      hands: d.hands,
      discard: [],
      attacker: first.seat,
      battle: null,
      battles: 0,
      over: false,
      finished: [],
      durak: null,
      draw: false,
      firstAttacker: first,
      lastBattle: null,
      startedAt: ctx.now,
      finishedAt: null,
    };
  },

  actors: actorsOf,
  legalActions: (state, seat) => legalFromView(buildView(state, seat)),

  apply(state, seat, action, ctx): ApplyResult<DurakState> {
    if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail("not_your_turn");
    const err = actionError(buildView(state, seat), action);
    if (err) return fail(err);
    const next = structuredClone(state);
    const events: PublicEvent[] = [];
    switch (action.type) {
      case "attack":
        openAttack(next, seat, action.cards, events);
        break;
      case "cover":
        cover(next, seat, action.covers, events);
        break;
      case "throwIn":
        throwIn(next, seat, action.cards, events);
        break;
      case "transfer":
        transfer(next, seat, action.cards, events);
        break;
      case "take":
        declareTake(next, seat, events);
        break;
      case "pass":
        pass(next, seat, events);
        break;
    }
    settle(next, ctx, events);
    return { ok: true, state: next, events };
  },

  view: buildView,
  botView: buildView,
  isOver: (state) => state.over,
  outcome: (state) => ({ placements: placements(state), scores: state.hands.map((h) => h.length) }),

  /** Defender: take; attacker on an empty table: lowest plain card (else lowest trump); thrower: pass. */
  timeoutAction(state, seat) {
    const phase = phaseOf(state);
    if (phase === "attack") {
      const hand = sortByStrength(state.hands[seat]!, state.trump);
      return { type: "attack", cards: [hand[0]!] };
    }
    if (phase === "defend" && state.battle?.defender === seat) return { type: "take" };
    return { type: "pass" };
  },

  bot: durakBot,

  stage(state) {
    if (state.over) return "finished";
    return `battle ${state.battles + 1} · stock ${state.stock.length}`;
  },
};
