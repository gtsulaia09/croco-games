/**
 * Erti (ერთი, "one") — a shedding card game for 2–10 players on the classic 108-card deck:
 *  - four colours (red, yellow, green, blue), each with one 0, two of 1–9 and two each of Skip,
 *    Reverse and Draw Two; four Wild and four Wild Draw Four cards; seven cards each;
 *  - play one card per turn matching the colour, number or symbol of the top card (wilds always);
 *    otherwise draw one — a playable drawn card may be played at once, nothing else; no stacking;
 *  - Skip, Reverse (with two players: a Skip), Draw Two (draw 2, lose the turn), Wild (name a
 *    colour), Wild Draw Four (only without a card of the active colour; the victim may challenge:
 *    caught bluffing → the player draws 4 and the challenger plays; fair play → the challenger draws 6);
 *  - the opening card acts at once (a Wild Draw Four is shuffled back);
 *  - announce "Erti!" on going down to one card; a player caught before the next turn draws 2;
 *  - the empty draw pile is rebuilt from the discards (the top card stays);
 *  - the round winner scores the cards left in the other hands; first to the target wins.
 *    Teams: two partnerships of two, partners opposite. Elimination: everyone scores their own
 *    hand; reaching the target knocks a player out; the last player left wins.
 *  - optional newer wilds (Swap Hands or Shuffle Hands, plus customizable cards) are off by
 *    default and never part of the classic deck.
 * Full rules as implemented: docs/games/rules/uno.md.
 */
import type { z } from "zod";
import { fail, oppositeTeams, type ApplyResult, type GameEngine, type PublicEvent } from "../../core/engine";
import { unoBot, bestColor } from "./bot";
import { canPlayOn } from "./cards";
import { announce, catchMissedCall, chooseOpeningColor, draw, keepDrawn, playCard, respond, startRound } from "./game";
import { actionError, actorsOf, legalFor, tableOf } from "./rules";
import { unoActionSchema, unoConfigSchema, MAX_PLAYERS, MIN_PLAYERS, type UnoAction, type UnoConfig, type UnoState, type UnoView } from "./types";
import { buildView, unoPlacements } from "./view";

export * from "./types";
export * from "./cards";
export { actionError, activeSeats, actorsOf, canPlayCard, legalFor, nextActive, swapTargets, tableFromView, tableOf, type UnoTable } from "./rules";
export { dealRound, deckFor, startRound } from "./game";
export { bestColor } from "./bot";
export { unoPlacements } from "./view";

function seatLimits(config: UnoConfig) {
  return config.mode === "teams" ? { min: 4, max: 4 } : { min: MIN_PLAYERS, max: MAX_PLAYERS };
}

export const unoEngine: GameEngine<UnoState, UnoAction, UnoConfig, UnoView> = {
  type: "uno",
  configSchema: unoConfigSchema as unknown as z.ZodType<UnoConfig>,
  actionSchema: unoActionSchema,
  seatLimits,

  create(config, players, ctx) {
    const limits = seatLimits(config);
    if (!Number.isInteger(players) || players < limits.min || players > limits.max) {
      throw new Error(`Erti (${config.mode}) is played by ${limits.min}–${limits.max} players`);
    }
    const state: UnoState = {
      config,
      players,
      teams: config.mode === "teams" ? oppositeTeams(players) : null,
      round: 1,
      dealer: ctx.rng.int(players),
      direction: 1,
      deck: [],
      discard: [],
      hands: Array.from({ length: players }, () => []),
      color: null,
      turn: 0,
      phase: "play",
      drawn: null,
      pending: null,
      openingSwap: false,
      unoCalled: Array.from({ length: players }, () => false),
      exposed: null,
      totals: Array.from({ length: players }, () => 0),
      eliminated: Array.from({ length: players }, () => false),
      eliminatedIn: Array.from({ length: players }, () => null),
      seq: 0,
      history: [],
      challenge: null,
      lastRound: null,
      over: false,
      winner: null,
      startedAt: ctx.now,
      finishedAt: null,
    };
    startRound(state, ctx, []);
    return state;
  },

  actors: actorsOf,
  legalActions: (state, seat) => legalFor(tableOf(state, seat), seat),

  apply(state, seat, action, ctx): ApplyResult<UnoState> {
    if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail("not_your_turn");
    const err = actionError(tableOf(state, seat), seat, action);
    if (err) return fail(err);
    const next = structuredClone(state);
    const events: PublicEvent[] = [];
    if (action.type === "uno") announce(next, seat, events);
    else if (action.type === "catch") catchMissedCall(next, seat, ctx, events);
    else {
      // Any move of the player whose turn it is closes the window for catching a missed call.
      next.exposed = null;
      switch (action.type) {
        case "play":
          playCard(next, seat, action.card, action, ctx, events);
          break;
        case "draw":
          draw(next, seat, action.keep === true, ctx, events, (card) => canPlayOn(card, next.discard[next.discard.length - 1]!, next.color));
          break;
        case "keep":
          keepDrawn(next, seat, events);
          break;
        case "color":
          chooseOpeningColor(next, seat, action.color, action.target, events);
          break;
        case "challenge":
          respond(next, seat, true, ctx, events);
          break;
        case "accept":
          respond(next, seat, false, ctx, events);
          break;
      }
    }
    return { ok: true, state: next, events };
  },

  view: buildView,
  botView: buildView,
  isOver: (state) => state.over,
  outcome: (state) => ({ placements: unoPlacements(state), scores: [...state.totals] }),

  /** Draw and pass; keep a drawn card; accept a Wild Draw Four; name the colour held most. */
  timeoutAction(state, seat, ctx) {
    switch (state.phase) {
      case "color": {
        const color = bestColor(state.hands[seat] ?? [], undefined, ctx.rng.int(4));
        if (!state.openingSwap) return { type: "color", color };
        const target = legalFor(tableOf(state, seat), seat).find((a) => a.type === "color" && a.color === color);
        return target ?? { type: "color", color };
      }
      case "respond":
        return { type: "accept" };
      case "drawn":
        return { type: "keep" };
      default:
        return { type: "draw", keep: true };
    }
  },

  bot: unoBot,

  stage(state) {
    if (state.over) return "finished";
    return `round ${state.round} · deck ${state.deck.length}`;
  },

  teams: (config, players) => (config.mode === "teams" && players === 4 ? oppositeTeams(4) : null),
};
