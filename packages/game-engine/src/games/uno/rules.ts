/**
 * Erti — who may act and which actions are legal. Every check runs on an `UnoTable`: what one
 * seat can see. The engine builds it from the state, the board from that seat's view, so the
 * server and the UI share one rulebook and the board never offers a move the server refuses.
 */
import { canPlayOn, COLORS, isWild, valueOf, type Color } from "./cards";
import type { UnoAction, UnoPhase, UnoState, UnoView } from "./types";

/** What one seat knows about the table, enough to judge its own actions. */
export interface UnoTable {
  players: number;
  phase: UnoPhase;
  turn: number | null;
  actors: number[];
  top: string;
  color: Color | null;
  /** The judging seat's own hand. */
  hand: readonly string[];
  drawn: string | null;
  exposed: number | null;
  eliminated: readonly boolean[];
  openingSwap: boolean;
}

/** Next seat still in the game, `dir` steps around the table (1 = clockwise). */
export function nextActive(eliminated: readonly boolean[], seat: number, dir: 1 | -1): number {
  const n = eliminated.length;
  for (let k = 1; k <= n; k++) {
    const s = (((seat + dir * k) % n) + n) % n;
    if (!eliminated[s]) return s;
  }
  return seat;
}

export const activeSeats = (eliminated: readonly boolean[]) => eliminated.flatMap((e, s) => (e ? [] : [s]));

/** The player to move first, then everybody who may announce or catch a missed last-card call. */
export function actorsOf(state: Pick<UnoState, "over" | "turn" | "exposed" | "eliminated" | "players">): number[] {
  if (state.over) return [];
  const out = [state.turn];
  if (state.exposed !== null) {
    for (let k = 1; k < state.players; k++) {
      const s = (state.turn + k) % state.players;
      if (!state.eliminated[s]) out.push(s);
    }
  }
  return out;
}

export function tableOf(state: UnoState, seat: number): UnoTable {
  return {
    players: state.players,
    phase: state.phase,
    turn: state.over ? null : state.turn,
    actors: actorsOf(state),
    top: state.discard[state.discard.length - 1]!,
    color: state.color,
    hand: state.hands[seat] ?? [],
    drawn: state.turn === seat && state.phase === "drawn" ? state.drawn : null,
    exposed: state.exposed,
    eliminated: state.eliminated,
    openingSwap: state.openingSwap,
  };
}

/** The table as the viewing seat sees it; null for spectators. */
export function tableFromView(view: UnoView): UnoTable | null {
  if (!view.you) return null;
  return {
    players: view.players,
    phase: view.phase,
    turn: view.turn,
    actors: view.actors,
    top: view.top,
    color: view.color,
    hand: view.you.hand,
    drawn: view.you.drawn,
    exposed: view.exposed,
    eliminated: view.eliminated,
    openingSwap: view.openingSwap,
  };
}

/** Players a Swap Hands card may name. */
export const swapTargets = (t: Pick<UnoTable, "eliminated">, seat: number) => activeSeats(t.eliminated).filter((s) => s !== seat);

/** Whether the seat may play this card now (ignoring colour / target choices). */
export function canPlayCard(t: UnoTable, seat: number, card: string): boolean {
  if (t.turn !== seat || !t.hand.includes(card)) return false;
  if (t.phase === "drawn") return card === t.drawn;
  return t.phase === "play" && canPlayOn(card, t.top, t.color);
}

/** Why an action is refused, or null when it is legal. */
export function actionError(t: UnoTable, seat: number, action: UnoAction): string | null {
  if (t.phase === "over") return "game_over";
  if (!t.actors.includes(seat)) return "not_your_turn";
  switch (action.type) {
    case "uno":
      return t.exposed === seat ? null : "nothing_to_announce";
    case "catch":
      if (t.exposed === null || action.seat !== t.exposed) return "nothing_to_catch";
      return action.seat === seat ? "cannot_catch_yourself" : null;
    default:
      break;
  }
  if (t.turn !== seat) return "not_your_turn";
  switch (action.type) {
    case "color": {
      if (t.phase !== "color") return "wrong_phase";
      if (t.openingSwap) return action.target !== undefined && swapTargets(t, seat).includes(action.target) ? null : "invalid_target";
      return action.target === undefined ? null : "invalid_target";
    }
    case "challenge":
    case "accept":
      return t.phase === "respond" ? null : "wrong_phase";
    case "draw":
      return t.phase === "play" ? null : "wrong_phase";
    case "keep":
      return t.phase === "drawn" ? null : "wrong_phase";
    case "play": {
      if (t.phase !== "play" && t.phase !== "drawn") return "wrong_phase";
      if (!t.hand.includes(action.card)) return "card_not_in_hand";
      if (t.phase === "drawn" && action.card !== t.drawn) return "must_play_drawn_card";
      if (!canPlayOn(action.card, t.top, t.color)) return "card_does_not_match";
      if (isWild(action.card)) {
        if (!action.color) return "color_required";
      } else if (action.color) return "invalid_action";
      if (valueOf(action.card) === "WS" && t.hand.length > 1) {
        // Swap Hands as the last card is a plain wild: nobody is named.
        return action.target !== undefined && swapTargets(t, seat).includes(action.target) ? null : "invalid_target";
      }
      if (action.target !== undefined && valueOf(action.card) !== "WS") return "invalid_target";
      return null;
    }
  }
  return "invalid_action";
}

/** Every legal action of a seat (wild cards once per colour; Swap Hands once per player). */
export function legalFor(t: UnoTable, seat: number): UnoAction[] {
  if (t.phase === "over" || !t.actors.includes(seat)) return [];
  const out: UnoAction[] = [];
  if (t.exposed !== null) out.push(t.exposed === seat ? { type: "uno" } : { type: "catch", seat: t.exposed });
  if (t.turn !== seat) return out;
  const targets = swapTargets(t, seat);
  const plays = (card: string) => {
    const uno = t.hand.length === 2 ? { uno: true } : {};
    if (!isWild(card)) return void out.push({ type: "play", card, ...uno });
    const swap = valueOf(card) === "WS" && t.hand.length > 1;
    for (const color of COLORS) {
      if (swap) for (const target of targets) out.push({ type: "play", card, color, target, ...uno });
      else out.push({ type: "play", card, color, ...uno });
    }
  };
  switch (t.phase) {
    case "color":
      for (const color of COLORS) {
        if (t.openingSwap) for (const target of targets) out.push({ type: "color", color, target });
        else out.push({ type: "color", color });
      }
      break;
    case "respond":
      out.push({ type: "challenge" }, { type: "accept" });
      break;
    case "drawn":
      if (t.drawn) plays(t.drawn);
      out.push({ type: "keep" });
      break;
    case "play":
      for (const card of t.hand) if (canPlayOn(card, t.top, t.color)) plays(card);
      out.push({ type: "draw" });
      break;
  }
  return out;
}
