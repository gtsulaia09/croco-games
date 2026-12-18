/**
 * What changed between two poker views, for labels and motion only (pure, unit tested).
 * Nothing here decides a rule or a number: every amount is read from the engine's views, and the
 * table always shows the newest view as it is. Motion only replays how it got there.
 */
import type { HandSummary, PokerView } from "@corpo/game-engine/games/poker";

export type ActionKind = "fold" | "check" | "call" | "bet" | "raise" | "allin";

export interface SeenAction {
  seat: number;
  kind: ActionKind;
  /** Chips put in by this action (call, bet, raise, all-in); 0 for fold and check. */
  added: number;
  /** The seat's total bet on the street after the action (bet / raise / all-in "to"). */
  to: number;
}

/**
 * The action the seat to act in `prev` took to reach `next`, read from that seat's chips.
 * Null when it cannot be told apart from something else: a new hand (the last action of a hand
 * and the deal of the next one arrive together, and the hand's totals are reset by then), or
 * no seat was to act.
 */
export function inferAction(prev: PokerView, next: PokerView): SeenAction | null {
  if (prev.handNumber !== next.handNumber) return null;
  const seat = prev.toAct;
  if (seat === null) return null;
  const before = prev.players[seat];
  const after = next.players[seat];
  if (!before || !after) return null;
  if (after.folded && !before.folded) return { seat, kind: "fold", added: 0, to: before.street };
  const added = after.total - before.total;
  if (added < 0) return null;
  const to = before.street + added;
  if (added === 0) return { seat, kind: "check", added: 0, to };
  const toCall = Math.max(0, prev.currentBet - before.street);
  if (after.allIn && !before.allIn) return { seat, kind: "allin", added, to };
  if (added <= toCall) return { seat, kind: "call", added, to };
  return { seat, kind: prev.currentBet === 0 ? "bet" : "raise", added, to };
}

/** A street ended (same hand, the phase moved on): the bets go to the middle. */
export function streetClosed(prev: PokerView, next: PokerView): boolean {
  return prev.handNumber === next.handNumber && prev.phase !== next.phase;
}

/** The hand that just finished, when `next` is the first view after it. */
export function finishedHand(prev: PokerView, next: PokerView): HandSummary | null {
  const last = next.lastHand;
  if (!last) return null;
  if (prev.lastHand && prev.lastHand.handNumber === last.handNumber) return null;
  return last;
}

/** Seats whose chips were in front of them in `prev` and are swept to the pot in `next`. */
export function sweptBets(prev: PokerView, next: PokerView): Array<{ seat: number; amount: number }> {
  if (!streetClosed(prev, next) && !finishedHand(prev, next)) return [];
  const out = prev.players.filter((p) => p.street > 0).map((p) => ({ seat: p.seat, amount: p.street }));
  // The action that closed the street is not in `prev`: add what the last actor put in.
  const act = streetClosed(prev, next) ? inferAction(prev, next) : null;
  if (act && act.added > 0) {
    const mine = out.find((b) => b.seat === act.seat);
    if (mine) mine.amount = act.to;
    else out.push({ seat: act.seat, amount: act.added });
  }
  return out;
}

/** Cards that appeared on the board in `next` (new cards only, in order). */
export function newBoardCards(prev: PokerView, next: PokerView): string[] {
  if (prev.handNumber !== next.handNumber) return [...next.board];
  return next.board.filter((c) => !prev.board.includes(c));
}
