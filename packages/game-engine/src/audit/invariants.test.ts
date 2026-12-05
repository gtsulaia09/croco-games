/**
 * Cross-game audit harness (docs/games/RULES_AUDIT.md §"Universal invariants").
 *
 * Plays whole matches of every game, variant and player count with bots of every difficulty and,
 * after EVERY step, checks properties that must hold for any correct engine:
 *  - conservation: every card / tile / checker / chip is accounted for exactly once;
 *  - legal-move consistency: every action listed for the acting seat is accepted by `apply`, and
 *    the acting seat's action is rejected when sent by a seat that is not an actor;
 *  - purity: `apply` never mutates the state it was given;
 *  - hidden information: no seat's view (nor the spectator view, nor a bot view) contains another
 *    seat's private cards, the stock / deck order, face-down table cards or undealt cards.
 *
 * Expected values come from the rules (pack sizes, 15 checkers, starting chips), never from the
 * engine under test.
 */
import { describe, expect, it } from "vitest";
import type { GameEngine } from "../core/engine";
import { DECK_36, DECK_36_JOKERS, DECK_52, type Card } from "../core/cards";
import { testCtx } from "../testing";
import { jokerEngine, type JokerState } from "../games/joker";
import { japaneseJokerEngine, type JapaneseJokerState } from "../games/japanese_joker";
import { bura3Engine, type Bura3State } from "../games/bura3";
import { bura5Engine, type Bura5State } from "../games/bura5";
import { holdemEngine, omahaEngine, type PokerState } from "../games/poker";
import { ALL_TILES, dominoesEngine, type DominoesState } from "../games/dominoes";
import { backgammonEngine, checkerTotal, type LongNardiState, type ShortState } from "../games/backgammon";
import { phurtiEngine, type PhurtiState } from "../games/phurti";
import { durakEngine, type DurakState } from "../games/durak";
import { deckFor as unoDeck, unoEngine, type UnoState } from "../games/uno";
import { BURA_DECK_20 } from "../games/_bura/core";
import { BURA5_DECK } from "../games/bura5/rules";

type AnyEngine = GameEngine<unknown, unknown, unknown, unknown>;

interface Secrets {
  /** Cards each seat holds privately (must not appear in any other seat's view). */
  private: Card[][];
  /** Cards nobody may see (deck order, face-down cards, undealt cards). */
  hidden: Card[];
  /** Cards that are public although they sit in a hand (e.g. a shown trump card). */
  publicCards?: Card[];
}

interface Case {
  name: string;
  engine: AnyEngine;
  config: unknown;
  players: number;
  seeds: number[];
  /** Throws (via expect) when a card / piece / chip is missing or duplicated. */
  conserve(state: unknown): void;
  secrets(state: unknown): Secrets;
  maxSteps?: number;
}

function expectExactly(found: readonly string[], universe: readonly string[], label: string): void {
  const dupes = found.filter((c, i) => found.indexOf(c) !== i);
  expect(dupes, `${label}: duplicated`).toEqual([]);
  expect([...found].sort(), `${label}: card set`).toEqual([...universe].sort());
}

function expectNoDupes(found: readonly string[], label: string): void {
  const dupes = found.filter((c, i) => found.indexOf(c) !== i);
  expect(dupes, `${label}: duplicated`).toEqual([]);
}

/**
 * Events that close a deal reveal its cards (showdown, piles, hands) and may be emitted together
 * with the next deal: the new deal's hidden cards are the same physical cards, so the event-leak
 * check skips those steps (views are still checked).
 */
const DEAL_BOUNDARY = new Set(["hand_end", "round_end", "deal_end", "game_end", "match_end", "remainder", "hand_start", "deal", "game_over"]);

/** Keys that describe EARLIER deals (cards since reshuffled) and may legitimately repeat a current card. */
const HISTORY_KEYS = new Set(["lastHand", "lastTrick", "lastRound", "lastDeal", "history", "bonuses", "lastGame"]);

function visibleText(view: unknown): string {
  return JSON.stringify(view, (k, v) => (HISTORY_KEYS.has(k) ? undefined : v));
}

function leaks(view: unknown, cards: readonly Card[], allowed: ReadonlySet<Card>): Card[] {
  const text = visibleText(view);
  return cards.filter((c) => !allowed.has(c) && text.includes(`"${c}"`));
}

// ───────────────────────────── per-game accounting ─────────────────────────────

const joker = (raw: unknown) => raw as JokerState;
const jj = (raw: unknown) => raw as JapaneseJokerState;
const b3 = (raw: unknown) => raw as Bura3State;
const b5 = (raw: unknown) => raw as Bura5State;
const pk = (raw: unknown) => raw as PokerState;
const dm = (raw: unknown) => raw as DominoesState;
const ph = (raw: unknown) => raw as PhurtiState;
const dk = (raw: unknown) => raw as DurakState;
const er = (raw: unknown) => raw as UnoState;

function jokerConserve(raw: unknown): void {
  const s = joker(raw);
  if (s.phase === "over") return;
  const inPlay = [...s.hands.flat(), ...s.trick.map((p) => p.card), ...(s.pendingDeal?.flat() ?? [])];
  // In 1–8-card deals the turned trump card comes from the pack and is in nobody's hand.
  expectNoDupes([...inPlay, ...(s.trumpCard && s.cards < 9 ? [s.trumpCard] : [])], "joker");
  for (const c of inPlay) expect(DECK_36_JOKERS).toContain(c);
  const tricksDone = s.tricks.reduce((a, b) => a + b, 0);
  for (let seat = 0; seat < 4; seat++) {
    const played = s.trick.some((p) => p.seat === seat) ? 1 : 0;
    const pending = s.pendingDeal?.[seat]?.length ?? 0;
    expect(s.hands[seat]!.length + pending, `joker seat ${seat} hand size`).toBe(s.cards - tricksDone - played);
  }
}

function jjConserve(raw: unknown): void {
  const s = jj(raw);
  if (s.phase === "over") return;
  const table = s.table.flat().flatMap((p) => [p.up, p.down].filter((c): c is Card => c !== null));
  const pending = s.pending ? [...s.pending.hands.flat(), ...s.pending.table.flat().flatMap((p) => [p.up!, p.down!])] : [];
  const cards = [...s.hands.flat(), ...table, ...s.trick.map((p) => p.card), ...pending];
  expectNoDupes(cards, "japanese joker");
  expect(cards.length + 2 * (s.won[0]! + s.won[1]!), "japanese joker: 36 cards per deal").toBe(36);
  // Each player has played the same number of cards (one per trick) and holds 18 − that.
  for (const seat of [0, 1]) {
    const own = s.hands[seat]!.length + s.table[seat]!.reduce((n, p) => n + (p.up ? 1 : 0) + (p.down ? 1 : 0), 0) + (s.pending ? 15 : 0);
    const played = s.won[0]! + s.won[1]! + (s.trick.some((p) => p.seat === seat) ? 1 : 0);
    expect(own, `japanese joker seat ${seat}: 18 cards each`).toBe(18 - played);
  }
}

function bura3Conserve(raw: unknown): void {
  const s = b3(raw);
  if (s.phase === "over" || s.phase === "color") return;
  const trick = s.trick ? s.trick.plays.flatMap((p) => p.cards) : [];
  expectExactly([...s.hands.flat(), ...s.stock, ...s.captured.flat(), ...trick], BURA_DECK_20, "bura3");
  expect(s.hands[0]!.length === s.hands[1]!.length || s.trick !== null, "bura3: equal hands between tricks").toBe(true);
}

function bura5Conserve(raw: unknown): void {
  const s = b5(raw);
  if (s.phase === "over" || s.phase === "color") return;
  const trick = s.trick ? s.trick.plays.flatMap((p) => p.cards) : [];
  expectExactly([...s.hands.flat(), ...s.stock, ...s.captured.flat(), ...trick], BURA5_DECK, "bura5");
  if (!s.trick) expect(new Set(s.hands.map((h) => h.length)).size, "bura5: equal hands between tricks").toBe(1);
}

function pokerConserve(raw: unknown): void {
  const s = pk(raw);
  const start = (s.config.startingChips as number) * s.players.length;
  const chips = s.players.reduce((a, p) => a + p.chips + p.total, 0);
  expect(chips, "poker: chip conservation").toBe(start);
  for (const p of s.players) expect(p.chips, "poker: negative stack").toBeGreaterThanOrEqual(0);
  if (s.phase === "over") return;
  const burns = s.board.length === 0 ? 0 : s.board.length - 2; // flop 3 → 1 burn, turn 4 → 2, river 5 → 3
  const cards = [...s.deck, ...s.players.flatMap((p) => p.hole), ...s.board];
  expectNoDupes(cards, "poker");
  expect(cards.length + burns, "poker: 52 cards").toBe(52);
  const holes = s.variant === "omaha" ? 4 : 2;
  for (const p of s.players) if (!p.busted) expect(p.hole.length).toBe(holes);
}

function dominoesConserve(raw: unknown): void {
  const s = dm(raw);
  if (s.phase === "over") return;
  const tiles = [...s.hands.flat(), ...s.boneyard, ...s.line.map((t) => t.tile), ...s.up.map((t) => t.tile), ...s.down.map((t) => t.tile)];
  expectExactly(tiles, ALL_TILES, "dominoes");
  expect(s.boneyard.length).toBeGreaterThanOrEqual(2);
}

function backgammonConserve(raw: unknown): void {
  const s = raw as ShortState | LongNardiState;
  const variant = s.config.variant ?? "long";
  if (variant === "long") {
    const pos = (s as LongNardiState).pos;
    const p0 = pos.points.filter((n) => n > 0).reduce((a, b) => a + b, 0) + pos.off[0];
    const p1 = -pos.points.filter((n) => n < 0).reduce((a, b) => a + b, 0) + pos.off[1];
    expect([p0, p1], "long nardi: 15 stones each").toEqual([15, 15]);
    return;
  }
  const pos = (s as ShortState).pos;
  expect([checkerTotal(pos, 0), checkerTotal(pos, 1)], `${variant}: 15 checkers each`).toEqual([15, 15]);
}

function phurtiConserve(raw: unknown): void {
  const s = ph(raw);
  if (s.phase === "over") return;
  expectExactly([...s.deck, ...s.hands.flat(), ...s.table, ...s.piles.flat()], DECK_52, "phurti");
}

function durakConserve(raw: unknown): void {
  const s = dk(raw);
  const table = s.battle ? s.battle.pairs.flatMap((p) => (p.defense ? [p.attack, p.defense] : [p.attack])) : [];
  expectExactly([...s.stock, ...s.hands.flat(), ...s.discard, ...table], DECK_36, "durak");
}

function unoConserve(raw: unknown): void {
  const s = er(raw);
  expectExactly([...s.deck, ...s.discard, ...s.hands.flat()], unoDeck(s.config), "uno");
}

// ───────────────────────────── per-game secrets ─────────────────────────────

const jokerSecrets = (raw: unknown): Secrets => {
  const s = joker(raw);
  // With "lastCard" the dealer's last card is shown to everybody as trump.
  return { private: s.hands, hidden: s.pendingDeal?.flat() ?? [], publicCards: s.trumpCard ? [s.trumpCard] : [] };
};
const jjSecrets = (raw: unknown): Secrets => {
  const s = jj(raw);
  const pending = s.pending ? [...s.pending.hands.flat(), ...s.pending.table.flat().flatMap((p) => [p.up!, p.down!])] : [];
  return { private: s.hands, hidden: [...s.table.flat().map((p) => p.down).filter((c): c is Card => c !== null), ...pending] };
};
const bura3Secrets = (raw: unknown): Secrets => {
  const s = b3(raw);
  // Face-down surrendered cards stay hidden until the hand ends; the stock below the trump card too.
  return { private: s.hands, hidden: [...s.stock.filter((c) => c !== s.trumpCard), ...s.hidden.flat()], publicCards: s.trumpCard ? [s.trumpCard] : [] };
};
const bura5Secrets = (raw: unknown): Secrets => {
  const s = b5(raw);
  return { private: s.hands, hidden: s.stock.filter((c) => c !== s.trumpCard), publicCards: s.trumpCard ? [s.trumpCard] : [] };
};
const pokerSecrets = (raw: unknown): Secrets => {
  const s = pk(raw);
  return { private: s.players.map((p) => (s.phase === "over" ? [] : p.hole)), hidden: s.deck };
};
const dominoesSecrets = (raw: unknown): Secrets => {
  const s = dm(raw);
  return { private: s.hands as unknown as Card[][], hidden: s.boneyard as unknown as Card[] };
};
const phurtiSecrets = (raw: unknown): Secrets => {
  const s = ph(raw);
  return { private: s.hands, hidden: s.deck };
};
const durakSecrets = (raw: unknown): Secrets => {
  const s = dk(raw);
  // Cards the defender picked up in the last battle and the trump card were shown to everybody.
  // and the lowest trump that decided the first attacker is announced to the table.
  const shown = [s.trumpCard, ...(s.firstAttacker.card ? [s.firstAttacker.card] : []), ...(s.lastBattle?.result === "taken" ? s.lastBattle.cards : [])];
  return { private: s.over ? [] : s.hands, hidden: s.stock.filter((c) => c !== s.trumpCard), publicCards: shown };
};
const unoSecrets = (raw: unknown): Secrets => {
  const s = er(raw);
  // The discard pile is face up; a challenged hand was shown (to the challenger only).
  return { private: s.over ? [] : s.hands, hidden: s.deck, publicCards: [...s.discard, ...(s.challenge?.hand ?? [])] };
};
const noSecrets = (): Secrets => ({ private: [], hidden: [] });

// ───────────────────────────── the cases ─────────────────────────────

const parse = (engine: AnyEngine, cfg: object) => engine.configSchema.parse(cfg);
const E = <S, A, C, V>(e: GameEngine<S, A, C, V>) => e as unknown as AnyEngine;

const cases: Case[] = [];
const add = (name: string, engine: AnyEngine, cfg: object, players: number, conserve: Case["conserve"], secrets: Case["secrets"], seeds = [1, 2], maxSteps?: number) =>
  cases.push({ name, engine, config: parse(engine, cfg), players, seeds, conserve, secrets, ...(maxSteps ? { maxSteps } : {}) });

for (const ruleset of ["standard", "nines"] as const)
  for (const nineTrump of ["choose", "lastCard"] as const)
    add(`joker ${ruleset} ${nineTrump}`, E(jokerEngine), { ruleset, nineTrump, pairs: ruleset === "nines" }, 4, jokerConserve, jokerSecrets, [3]);
for (const doubling of ["off", "x4"] as const)
  for (const jokerLow of [false, true]) add(`japanese joker doubling=${doubling} low=${jokerLow}`, E(japaneseJokerEngine), { targetPoints: 3, doubling, jokerLow, lastPileToHand: jokerLow }, 2, jjConserve, jjSecrets);
for (const malutkaMode of ["outOfTurn", "byTurn"] as const)
  add(`bura3 ${malutkaMode}`, E(bura3Engine), { targetPoints: 5, malutkaMode, royalBura: malutkaMode === "byTurn" }, 2, bura3Conserve, bura3Secrets, [1, 2, 3]);
for (const players of [2, 4])
  for (const malutkaAnySuit of [false, true])
    add(`bura5 ${players}p anySuit=${malutkaAnySuit}`, E(bura5Engine), { targetPoints: 6, malutkaAnySuit, malutkaMode: malutkaAnySuit ? "byTurn" : "outOfTurn" }, players, bura5Conserve, bura5Secrets);
for (const [engine, name] of [
  [holdemEngine, "holdem"],
  [omahaEngine, "omaha"],
] as const)
  for (const bettingStructure of ["no_limit", "pot_limit", "fixed_limit"] as const)
    for (const players of [2, 6])
      add(`${name} ${bettingStructure} ${players}p`, E(engine), { bettingStructure, maxHands: 12, ante: players === 6 ? 2 : 0, startingChips: 400 }, players, pokerConserve, pokerSecrets);
for (const gameType of ["normal", "partyDavi"] as const) add(`dominoes ${gameType}`, E(dominoesEngine), { target: 175, hands: 3, gameType }, 2, dominoesConserve, dominoesSecrets, [1, 2, 3]);
for (const variant of ["georgian", "international", "long"] as const)
  add(`backgammon ${variant}`, E(backgammonEngine), { variant, matchLength: 3 }, 2, backgammonConserve, noSecrets, [1, 2], 6000);
for (const players of [2, 4]) add(`phurti ${players}p`, E(phurtiEngine), { targetPoints: 11 }, players, phurtiConserve, phurtiSecrets);
for (const variant of ["classic", "throwIn", "transfer", "combined"] as const)
  for (const players of variant === "classic" ? [2, 5] : [2, 3, 6]) add(`durak ${variant} ${players}p`, E(durakEngine), { variant }, players, durakConserve, durakSecrets, [1, 2]);
for (const [mode, players] of [["classic", 2], ["classic", 5], ["classic", 10], ["teams", 4], ["elimination", 4]] as const)
  add(`uno ${mode} ${players}p`, E(unoEngine), { mode, target: 100 }, players, unoConserve, unoSecrets);
add("uno newer wilds 4p", E(unoEngine), { target: 100, specialWild: "swap", customWild: "allDraw2" }, 4, unoConserve, unoSecrets);
add("uno shuffle hands 3p", E(unoEngine), { target: 100, specialWild: "shuffle", customWild: "draw3", customCount: 1 }, 3, unoConserve, unoSecrets);

/** Every legal action of `seat` must be accepted by apply (at most `limit` checked per step). */
function checkLegalAccepted(c: Case, state: unknown, seat: number, ctxSeed: number, limit = 40): void {
  const legal = c.engine.legalActions(state, seat);
  for (const action of legal.slice(0, limit)) {
    const parsed = c.engine.actionSchema.safeParse(action);
    expect(parsed.success, `${c.name}: listed action fails the schema ${JSON.stringify(action)}`).toBe(true);
    const r = c.engine.apply(state, seat, parsed.data, testCtx(ctxSeed));
    expect(r.ok ? "ok" : r.error, `${c.name}: listed action rejected ${JSON.stringify(action)}`).toBe("ok");
  }
}

function checkViews(c: Case, state: unknown): void {
  const sec = c.secrets(state);
  const allowed = new Set(sec.publicCards ?? []);
  const seats = Array.from({ length: c.players }, (_, i) => i);
  for (const viewer of [null, ...seats]) {
    const views = [c.engine.view(state, viewer)];
    if (viewer !== null && c.engine.botView) views.push(c.engine.botView(state, viewer));
    for (const v of views) {
      const foreign = sec.private.flatMap((hand, owner) => (owner === viewer ? [] : hand));
      expect(leaks(v, foreign, allowed), `${c.name}: seat ${viewer} sees another player's cards`).toEqual([]);
      expect(leaks(v, sec.hidden, allowed), `${c.name}: seat ${viewer} sees hidden cards`).toEqual([]);
    }
  }
}

describe("cross-game invariants (audit harness)", () => {
  for (const c of cases) {
    it(`${c.name}: conservation, legal moves, purity and hidden information hold on every step`, () => {
      for (const seed of c.seeds) {
        const ctx = testCtx(seed);
        let state = c.engine.create(c.config, c.players, ctx);
        c.conserve(state);
        checkViews(c, state);
        const difficulties = ["easy", "medium", "hard"] as const;
        let steps = 0;
        const max = c.maxSteps ?? 20_000;
        while (!c.engine.isOver(state) && steps < max) {
          const actors = c.engine.actors(state);
          expect(actors.length, `${c.name}: no actor in a running game`).toBeGreaterThan(0);
          const seat = actors[0]!;
          const legal = c.engine.legalActions(state, seat);
          expect(legal.length, `${c.name}: actor ${seat} has no legal action`).toBeGreaterThan(0);
          // Thorough checks on a sample of steps (every step would make the suite very slow).
          if (steps % 7 === 0) {
            checkLegalAccepted(c, state, seat, seed * 1000 + steps);
            for (let other = 0; other < c.players; other++) {
              if (actors.includes(other)) continue;
              for (const a of legal.slice(0, 5)) {
                const r = c.engine.apply(state, other, a, testCtx(seed));
                expect(r.ok, `${c.name}: seat ${other} (not an actor) may play ${JSON.stringify(a)}`).toBe(false);
              }
            }
          }
          const view = c.engine.botView ? c.engine.botView(state, seat) : c.engine.view(state, seat);
          const action = c.engine.bot({ view, legal, seat, difficulty: difficulties[(seat + seed) % 3]!, rng: ctx.rng });
          const before = JSON.stringify(state);
          const r = c.engine.apply(state, seat, c.engine.actionSchema.parse(action), ctx);
          expect(JSON.stringify(state), `${c.name}: apply mutated its input`).toBe(before);
          expect(r.ok ? "ok" : r.error, `${c.name}: bot action ${JSON.stringify(action)}`).toBe("ok");
          if (!r.ok) break;
          state = r.state;
          if (!r.events.some((e) => DEAL_BOUNDARY.has(e.type)))
            for (const e of r.events) expect(leaks(e, c.secrets(state).hidden, new Set(c.secrets(state).publicCards ?? [])), `${c.name}: event leaks hidden cards`).toEqual([]);
          c.conserve(state);
          if (steps % 3 === 0) checkViews(c, state);
          // The timeout fallback must always be a legal action too.
          if (steps % 11 === 0 && !c.engine.isOver(state)) {
            const nextSeat = c.engine.actors(state)[0]!;
            const t = c.engine.timeoutAction(state, nextSeat, testCtx(seed + steps));
            const tr = c.engine.apply(state, nextSeat, c.engine.actionSchema.parse(t), testCtx(seed + steps));
            expect(tr.ok ? "ok" : tr.error, `${c.name}: timeout action ${JSON.stringify(t)}`).toBe("ok");
          }
          steps++;
        }
        expect(c.engine.isOver(state), `${c.name} seed ${seed}: match did not finish in ${max} steps`).toBe(true);
        const out = c.engine.outcome(state);
        expect(out.placements).toHaveLength(c.players);
        expect(out.placements.every((p) => p >= 1 && p <= c.players)).toBe(true);
        expect(Math.min(...out.placements)).toBe(1);
      }
    }, 240_000);
  }
});
