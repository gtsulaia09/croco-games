/**
 * Erti bots. They see only their own view (never whether a Wild Draw Four was legal) and pick
 * from the engine's legal actions:
 *  - always announce their last card (easy bots forget it now and then) and catch missed calls;
 *  - match colour or number first, keep wild cards for when nothing else fits;
 *  - hit the next player with Skip / Draw Two / Reverse when they are close to going out;
 *  - name the colour they hold most; challenge a Wild Draw Four when the odds favour it.
 */
import type { BotInput } from "../../core/engine";
import { cardPoints, colorOf, COLORS, isWild, valueOf, type Color } from "./cards";
import { nextActive } from "./rules";
import type { UnoAction, UnoView } from "./types";

type Play = Extract<UnoAction, { type: "play" }>;

/** The colour the bot holds most of (ties: highest points), excluding `without`. */
export function bestColor(hand: readonly string[], without?: string, pickAny = 0): Color {
  const score = new Map<Color, number>(COLORS.map((c) => [c, 0]));
  for (const c of hand) {
    if (c === without) continue;
    const col = colorOf(c);
    if (col) score.set(col, score.get(col)! + 10 + cardPoints(c) / 10);
  }
  const best = [...score.entries()].sort((a, b) => b[1] - a[1]);
  if (best[0]![1] === 0) return COLORS[pickAny % 4]!;
  return best[0]![0];
}

const sameSide = (view: UnoView, a: number, b: number) => view.teams !== null && view.teams[a] === view.teams[b];

function scorePlay(view: UnoView, seat: number, a: Play, hard: boolean): number {
  const hand = view.you!.hand;
  const v = valueOf(a.card);
  const nextSeat = nextActive(view.eliminated, seat, view.direction);
  const nextCount = view.handCounts[nextSeat] ?? 7;
  const friendNext = sameSide(view, seat, nextSeat);
  let s = cardPoints(a.card) / 5;
  if (!isWild(a.card)) {
    s += 30;
    // Stay in a colour the bot holds plenty of.
    const col = colorOf(a.card)!;
    s += hand.filter((c) => colorOf(c) === col).length * 2;
  }
  const attack = v === "S" || v === "D" || v === "W4" || (v === "R" && view.players - view.eliminated.filter(Boolean).length === 2) || (v === "WC" && view.customWild !== "none");
  if (attack) s += friendNext ? -25 : nextCount <= 2 ? 40 : nextCount <= 4 ? 10 : 0;
  if (v === "W4") {
    // Bluffing is risky: only with a colour match in hand when the next player is nearly out.
    const holdsColor = hand.some((c) => c !== a.card && colorOf(c) === view.color);
    if (holdsColor) s -= hard && nextCount <= 1 ? 0 : 60;
  }
  if (v === "WS" && a.target !== undefined) {
    // Swapping is worth it when the other hand is smaller (and belongs to an opponent).
    const gain = hand.length - 1 - (view.handCounts[a.target] ?? 99);
    s += sameSide(view, seat, a.target) ? -50 : gain * 8;
  }
  if (v === "WH") s += hand.length > 4 ? 15 : -20;
  // The chosen colour should be the bot's best.
  if (a.color) s += a.color === bestColor(hand, a.card) ? 5 : -5;
  return s;
}

function challengeDecision(view: UnoView, difficulty: BotInput<UnoView, UnoAction>["difficulty"], rng: BotInput<UnoView, UnoAction>["rng"]): boolean {
  const p = view.pending;
  if (!p || difficulty === "easy") return false;
  // The more cards the player still holds, the likelier one matched the old colour.
  const left = view.handCounts[p.by] ?? 0;
  if (difficulty === "hard") return left >= 4 || (left >= 3 && rng.int(2) === 0);
  return left >= 5 && rng.int(2) === 0;
}

export function unoBot({ view, legal, seat, difficulty, rng }: BotInput<UnoView, UnoAction>): UnoAction {
  const by = (type: UnoAction["type"]) => legal.find((a) => a.type === type);
  const uno = by("uno");
  if (uno) return uno;
  const caught = by("catch");
  if (caught && (difficulty !== "easy" || rng.int(2) === 0)) return caught;
  if (view.turn !== seat || !view.you) return legal[0]!;
  const hand = view.you.hand;

  if (view.phase === "respond") return challengeDecision(view, difficulty, rng) ? { type: "challenge" } : { type: "accept" };

  if (view.phase === "color") {
    const color = bestColor(hand, undefined, rng.int(4));
    const options = legal.filter((a): a is Extract<UnoAction, { type: "color" }> => a.type === "color" && a.color === color);
    if (!view.openingSwap) return options[0] ?? legal[0]!;
    const target = [...options].sort((a, b) => (view.handCounts[a.target!] ?? 99) - (view.handCounts[b.target!] ?? 99))[0];
    return target ?? legal[0]!;
  }

  const plays = legal.filter((a): a is Play => a.type === "play");
  const fallback: UnoAction = view.phase === "drawn" ? { type: "keep" } : { type: "draw" };
  if (plays.length === 0) return by(fallback.type) ?? legal[0]!;

  let choice: Play;
  if (difficulty === "easy" && rng.int(10) < 6) choice = plays[rng.int(plays.length)]!;
  else {
    const hard = difficulty === "hard";
    choice = plays.reduce((best, a) => (scorePlay(view, seat, a, hard) > scorePlay(view, seat, best, hard) ? a : best));
  }
  // Easy bots sometimes forget to announce their last card.
  if (choice.uno && difficulty === "easy" && rng.int(5) === 0) {
    const { uno: _forgot, ...rest } = choice;
    return rest;
  }
  return choice;
}
