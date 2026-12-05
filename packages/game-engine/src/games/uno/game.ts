/**
 * Erti — state changes. Every function here works on a private copy of the state (the engine
 * clones it before calling) and appends public events and table-log lines.
 */
import type { EngineContext, PublicEvent } from "../../core/engine";
import { shuffle } from "../../core/rng";
import { CLASSIC_DECK, colorOf, CUSTOM_CARDS, handPoints, isWild, SHUFFLE_CARD, SWAP_CARD, valueOf, type Color } from "./cards";
import { activeSeats, nextActive } from "./rules";
import { HAND_SIZE, LOG_SIZE, type UnoConfig, type UnoLogEntry, type UnoPenaltyReason, type UnoState } from "./types";

/** The deck for these rules: the classic 108 cards, plus the optional newer wilds when chosen. */
export function deckFor(config: UnoConfig): string[] {
  const out = [...CLASSIC_DECK];
  if (config.specialWild === "swap") out.push(SWAP_CARD);
  if (config.specialWild === "shuffle") out.push(SHUFFLE_CARD);
  if (config.customWild !== "none") out.push(...CUSTOM_CARDS.slice(0, config.customCount));
  return out;
}

export function log(state: UnoState, entry: Omit<UnoLogEntry, "seq">): void {
  state.seq += 1;
  state.history.push({ seq: state.seq, ...entry });
  if (state.history.length > LOG_SIZE) state.history.splice(0, state.history.length - LOG_SIZE);
}

const next = (state: UnoState, seat: number) => nextActive(state.eliminated, seat, state.direction);
const activeCount = (state: UnoState) => state.eliminated.filter((e) => !e).length;

/** Keeps the last-card flags true only for one-card hands. */
function syncUno(state: UnoState, seat: number): void {
  if (state.hands[seat]!.length !== 1) state.unoCalled[seat] = false;
  if (state.exposed === seat && state.hands[seat]!.length !== 1) state.exposed = null;
}

/** Empty draw pile: every discard except the top card is shuffled into a new draw pile. */
function refill(state: UnoState, ctx: EngineContext, events: PublicEvent[]): boolean {
  if (state.discard.length <= 1) return false;
  const top = state.discard.pop()!;
  state.deck = shuffle(state.discard, ctx.rng);
  state.discard = [top];
  log(state, { kind: "reshuffle", seat: state.turn, n: state.deck.length });
  events.push({ type: "reshuffle", count: state.deck.length });
  return true;
}

/** Draws up to `n` cards into a hand (fewer only when every other card is in somebody's hand). */
export function drawCards(state: UnoState, seat: number, n: number, ctx: EngineContext, events: PublicEvent[]): string[] {
  const got: string[] = [];
  for (let i = 0; i < n; i++) {
    if (state.deck.length === 0 && !refill(state, ctx, events)) break;
    const card = state.deck.pop()!;
    state.hands[seat]!.push(card);
    got.push(card);
  }
  syncUno(state, seat);
  return got;
}

function penalty(state: UnoState, seat: number, n: number, reason: UnoPenaltyReason, ctx: EngineContext, events: PublicEvent[]): void {
  const got = drawCards(state, seat, n, ctx, events);
  log(state, { kind: "penalty", seat, n: got.length, reason });
  events.push({ type: "penalty", seat, count: got.length, reason });
}

/** Deals a new round: seven cards each from the dealer's left, then the opening card and its effect. */
export function startRound(state: UnoState, ctx: EngineContext, events: PublicEvent[]): void {
  dealRound(state, shuffle(deckFor(state.config), ctx.rng), ctx, events);
}

/** Deals from an already ordered deck (top card = last) — `startRound` without the shuffle. */
export function dealRound(state: UnoState, deck: readonly string[], ctx: EngineContext, events: PublicEvent[]): void {
  const seats = activeSeats(state.eliminated);
  state.deck = [...deck];
  state.hands = state.hands.map(() => []);
  for (let r = 0; r < HAND_SIZE; r++) {
    let s = state.dealer;
    for (let i = 0; i < seats.length; i++) {
      s = nextActive(state.eliminated, s, 1);
      state.hands[s]!.push(state.deck.pop()!);
    }
  }
  // A Wild Draw Four never opens a round: it goes back into the deck, which is shuffled again.
  let opening = state.deck.pop()!;
  while (valueOf(opening) === "W4") {
    state.deck.push(opening);
    state.deck = shuffle(state.deck, ctx.rng);
    opening = state.deck.pop()!;
  }
  state.discard = [opening];
  state.direction = 1;
  state.color = colorOf(opening);
  state.drawn = null;
  state.pending = null;
  state.openingSwap = false;
  state.exposed = null;
  state.unoCalled = state.hands.map(() => false);
  state.challenge = null;
  state.phase = "play";
  events.push({ type: "deal", round: state.round, dealer: state.dealer, opening });

  const first = nextActive(state.eliminated, state.dealer, 1);
  state.turn = first;
  switch (valueOf(opening)) {
    case "S":
      log(state, { kind: "skip", seat: first, card: opening });
      state.turn = next(state, first);
      break;
    case "R":
      // The dealer plays first and play runs the other way (with two players Reverse is a Skip,
      // which also hands the first turn to the dealer).
      if (activeCount(state) > 2) state.direction = -1;
      log(state, { kind: "reverse", seat: state.dealer, card: opening });
      state.turn = state.dealer;
      break;
    case "D":
      penalty(state, first, 2, "opening", ctx, events);
      state.turn = next(state, first);
      break;
    case "W":
    case "WH":
    case "WC":
      state.phase = "color";
      break;
    case "WS":
      state.phase = "color";
      state.openingSwap = true;
      break;
    default:
      break;
  }
}

/** Both hands change places. */
function swapHands(state: UnoState, a: number, b: number, events: PublicEvent[]): void {
  const h = state.hands[a]!;
  state.hands[a] = state.hands[b]!;
  state.hands[b] = h;
  log(state, { kind: "swap", seat: a, target: b });
  events.push({ type: "swap", seat: a, target: b });
}

/** Every hand is collected, shuffled and dealt one by one from the left of the player. */
function shuffleHands(state: UnoState, seat: number, ctx: EngineContext, events: PublicEvent[]): void {
  const pool = shuffle(state.hands.flat(), ctx.rng);
  state.hands = state.hands.map(() => []);
  let s = seat;
  for (const card of pool) {
    s = nextActive(state.eliminated, s, 1);
    state.hands[s]!.push(card);
  }
  log(state, { kind: "shuffle", seat });
  events.push({ type: "shuffle_hands", seat, counts: state.hands.map((h) => h.length) });
}

/** After hands change owners nobody is "caught": every one-card hand counts as announced. */
function resetUnoAfterExchange(state: UnoState): void {
  state.exposed = null;
  state.unoCalled = state.hands.map((h) => h.length === 1);
}

/** Plays a card from `seat`'s hand (already validated) and applies its effect. */
export function playCard(state: UnoState, seat: number, card: string, opts: { color?: Color; target?: number; uno?: boolean }, ctx: EngineContext, events: PublicEvent[]): void {
  const hand = state.hands[seat]!;
  const prevColor = state.color!;
  hand.splice(hand.indexOf(card), 1);
  state.discard.push(card);
  state.drawn = null;
  const wild = isWild(card);
  const color: Color = wild ? opts.color! : colorOf(card)!;
  state.color = color;
  log(state, { kind: "play", seat, card, ...(wild ? { color } : {}) });
  events.push({ type: "play", seat, card, color: state.color });

  const last = hand.length === 0;
  if (hand.length === 1) {
    if (opts.uno) {
      state.unoCalled[seat] = true;
      log(state, { kind: "uno", seat });
      events.push({ type: "uno", seat });
    } else state.exposed = seat;
  }

  const two = activeCount(state) === 2;
  state.phase = "play";
  switch (valueOf(card)) {
    case "S":
    case "R": {
      if (valueOf(card) === "R" && !two) {
        state.direction = state.direction === 1 ? -1 : 1;
        log(state, { kind: "reverse", seat, card });
        state.turn = next(state, seat);
        break;
      }
      // Skip (and Reverse with two players): the next player loses the turn.
      const skipped = next(state, seat);
      log(state, { kind: "skip", seat: skipped, card });
      state.turn = next(state, skipped);
      break;
    }
    case "D": {
      const victim = next(state, seat);
      penalty(state, victim, 2, "draw2", ctx, events);
      state.turn = next(state, victim);
      break;
    }
    case "W4": {
      const victim = next(state, seat);
      // Legal only without a card of the colour that was active (number / symbol matches do not count).
      const illegal = hand.some((c) => colorOf(c) === prevColor);
      state.pending = { by: seat, victim, prevColor, illegal };
      state.phase = "respond";
      state.turn = victim;
      // A final Wild Draw Four ends the round only after the challenge (or acceptance).
      return;
    }
    case "WS":
      if (!last && opts.target !== undefined) {
        swapHands(state, seat, opts.target, events);
        resetUnoAfterExchange(state);
      }
      state.turn = next(state, seat);
      break;
    case "WH":
      if (!last) {
        shuffleHands(state, seat, ctx, events);
        resetUnoAfterExchange(state);
      }
      state.turn = next(state, seat);
      break;
    case "WC":
      customEffect(state, seat, ctx, events);
      break;
    default:
      state.turn = next(state, seat);
      break;
  }
  if (last) endRound(state, seat, ctx, events);
}

/** The house rule agreed for the customizable wild cards. */
function customEffect(state: UnoState, seat: number, ctx: EngineContext, events: PublicEvent[]): void {
  const victim = next(state, seat);
  switch (state.config.customWild) {
    case "draw3":
      penalty(state, victim, 3, "custom", ctx, events);
      state.turn = next(state, victim);
      break;
    case "allDraw2":
      for (const s of activeSeats(state.eliminated)) if (s !== seat) penalty(state, s, 2, "custom", ctx, events);
      state.turn = victim;
      break;
    case "skip":
      log(state, { kind: "skip", seat: victim });
      state.turn = next(state, victim);
      break;
    default:
      state.turn = victim;
      break;
  }
}

/** The victim of a Wild Draw Four answers: challenge or accept. */
export function respond(state: UnoState, seat: number, challenge: boolean, ctx: EngineContext, events: PublicEvent[]): void {
  const p = state.pending!;
  state.pending = null;
  state.phase = "play";
  if (!challenge) {
    log(state, { kind: "accept", seat });
    penalty(state, seat, 4, "draw4", ctx, events);
    state.turn = next(state, seat);
  } else {
    // The challenged player shows their hand to the challenger.
    const hand = [...state.hands[p.by]!];
    log(state, { kind: "challenge", seat, target: p.by, success: p.illegal });
    events.push({ type: "challenge", seat, target: p.by, success: p.illegal });
    if (p.illegal) {
      penalty(state, p.by, 4, "challenge", ctx, events);
      state.turn = seat;
    } else {
      penalty(state, seat, 6, "challenge", ctx, events);
      state.turn = next(state, seat);
    }
    state.challenge = { seq: state.seq, challenger: seat, challenged: p.by, success: p.illegal, drew: p.illegal ? 4 : 6, prevColor: p.prevColor, hand };
  }
  if (state.hands[p.by]!.length === 0) endRound(state, p.by, ctx, events);
}

/** Draw instead of playing; a playable drawn card may still be played this turn. */
export function draw(state: UnoState, seat: number, keep: boolean, ctx: EngineContext, events: PublicEvent[], canPlay: (card: string) => boolean): void {
  const got = drawCards(state, seat, 1, ctx, events);
  log(state, { kind: "draw", seat, n: got.length });
  events.push({ type: "draw", seat, count: got.length });
  const card = got[0];
  if (card !== undefined && !keep && canPlay(card)) {
    state.phase = "drawn";
    state.drawn = card;
    return;
  }
  state.turn = next(state, seat);
}

export function keepDrawn(state: UnoState, seat: number, events: PublicEvent[]): void {
  state.drawn = null;
  state.phase = "play";
  log(state, { kind: "keep", seat });
  events.push({ type: "keep", seat });
  state.turn = next(state, seat);
}

/** The opening wild: the first player names the colour (Swap Hands: and swaps), then plays. */
export function chooseOpeningColor(state: UnoState, seat: number, color: Color, target: number | undefined, events: PublicEvent[]): void {
  state.color = color;
  log(state, { kind: "color", seat, color });
  events.push({ type: "color", seat, color });
  if (state.openingSwap && target !== undefined) {
    swapHands(state, seat, target, events);
    resetUnoAfterExchange(state);
  }
  state.openingSwap = false;
  state.phase = "play";
}

export function catchMissedCall(state: UnoState, seat: number, ctx: EngineContext, events: PublicEvent[]): void {
  const target = state.exposed!;
  state.exposed = null;
  log(state, { kind: "catch", seat, target });
  events.push({ type: "catch", seat, target });
  penalty(state, target, 2, "uno", ctx, events);
}

export function announce(state: UnoState, seat: number, events: PublicEvent[]): void {
  state.exposed = null;
  state.unoCalled[seat] = true;
  log(state, { kind: "uno", seat });
  events.push({ type: "uno", seat });
}

/** Round over: score it, then either finish the game or deal the next round. */
export function endRound(state: UnoState, winner: number, ctx: EngineContext, events: PublicEvent[]): void {
  const hands = state.hands.map((h) => [...h]);
  const points = hands.map(handPoints);
  const gained = hands.map(() => 0);
  const knocked: number[] = [];
  const mode = state.config.mode;
  if (mode === "elimination") {
    for (const s of activeSeats(state.eliminated)) gained[s] = points[s]!;
  } else if (state.teams) {
    const side = state.teams[winner]!;
    const won = points.reduce((a, p, s) => (state.teams![s] !== side ? a + p : a), 0);
    for (let s = 0; s < state.players; s++) if (state.teams[s] === side) gained[s] = won;
  } else {
    gained[winner] = points.reduce((a, p, s) => (s !== winner ? a + p : a), 0);
  }
  state.totals = state.totals.map((t, s) => t + gained[s]!);
  if (mode === "elimination") {
    for (const s of activeSeats(state.eliminated)) {
      if (state.totals[s]! >= state.config.target) {
        state.eliminated[s] = true;
        state.eliminatedIn[s] = state.round;
        knocked.push(s);
      }
    }
  }
  state.lastRound = { round: state.round, winner, hands, handPoints: points, gained, totals: [...state.totals], eliminated: knocked };
  log(state, { kind: "round", seat: winner, n: gained.reduce((a, b) => a + b, 0) });
  events.push({ type: "round_end", round: state.round, winner, hands, handPoints: points, gained, totals: [...state.totals], eliminated: knocked });

  const over = mode === "elimination" ? activeCount(state) <= 1 : state.totals.some((t) => t >= state.config.target);
  if (over) {
    state.over = true;
    state.phase = "over";
    state.exposed = null;
    state.pending = null;
    state.drawn = null;
    state.winner = mode === "elimination" ? (activeSeats(state.eliminated)[0] ?? winner) : winner;
    state.finishedAt = ctx.now;
    events.push({ type: "game_over", winner: state.winner, totals: [...state.totals] });
    return;
  }
  state.round += 1;
  state.dealer = nextActive(state.eliminated, state.dealer, 1);
  startRound(state, ctx, events);
}
