/**
 * Hard bot: exact search of a two-player endgame. Once the stock is empty and only two players
 * still hold cards, every unseen card is in the opponent's hand, so the position is open and a
 * small win / draw / loss search (with a node budget) finds the best move. Only public
 * information and the bot's own hand are used.
 *
 * Model (equivalent for the result): only the primary actor moves; the defender covers the first
 * uncovered card first (covers are independent); throw-ins go one card at a time.
 */
import { rankOf, type Card, type Suit } from "../../core/cards";
import { beats } from "./rules";
import { MAX_ATTACK, throwInEnabled, transferEnabled, type DurakAction, type DurakVariant, type DurakView } from "./types";

interface Pos {
  /** hands[0] = the bot, hands[1] = the opponent. */
  hands: [Card[], Card[]];
  /** Attack phase: who attacks; in a battle: the non-defender. */
  attacker: 0 | 1;
  battle: { pairs: Array<{ a: Card; d: Card | null }>; limit: number; taking: boolean } | null;
}

interface Ctx {
  trump: Suit;
  throwIn: boolean;
  transfer: boolean;
  budget: number;
  memo: Map<string, number>;
  /** Positions on the current search path: a repetition counts as a draw. */
  path: Set<string>;
}

type Move = { kind: "attack" | "throw" | "transfer"; cards: Card[] } | { kind: "cover"; attack: Card; card: Card } | { kind: "take" } | { kind: "pass" };

const other = (p: 0 | 1): 0 | 1 => (p === 0 ? 1 : 0);
const without = (hand: readonly Card[], cards: readonly Card[]) => hand.filter((c) => !cards.includes(c));

function subsetsOfRank(hand: readonly Card[], max: number): Card[][] {
  const byRank = new Map<string, Card[]>();
  for (const c of hand) byRank.set(rankOf(c), [...(byRank.get(rankOf(c)) ?? []), c]);
  const out: Card[][] = [];
  for (const g of byRank.values()) {
    for (let mask = 1; mask < 1 << g.length; mask++) {
      const pick = g.filter((_, i) => mask & (1 << i));
      if (pick.length <= max) out.push(pick);
    }
  }
  return out;
}

/** Whose move it is: the attacker (attack phase / throw-ins) or the defender. */
function mover(p: Pos): 0 | 1 {
  const b = p.battle;
  if (!b) return p.attacker;
  if (!b.taking && b.pairs.some((x) => !x.d)) return other(p.attacker);
  return p.attacker;
}

function moves(p: Pos, c: Ctx): Move[] {
  const b = p.battle;
  const me = mover(p);
  const hand = p.hands[me];
  if (!b) return subsetsOfRank(hand, Math.min(MAX_ATTACK, p.hands[other(me)].length)).map((cards) => ({ kind: "attack", cards }));
  const out: Move[] = [];
  if (me !== p.attacker) {
    const first = b.pairs.find((x) => !x.d)!;
    for (const card of hand) if (beats(first.a, card, c.trump)) out.push({ kind: "cover", attack: first.a, card });
    if (c.transfer && !b.pairs.some((x) => x.d)) {
      const rank = rankOf(b.pairs[0]!.a);
      const same = hand.filter((x) => rankOf(x) === rank);
      for (const cards of subsetsOfRank(same, 4)) {
        const total = b.pairs.length + cards.length;
        if (total <= MAX_ATTACK && p.hands[p.attacker].length >= total) out.push({ kind: "transfer", cards });
      }
    }
    out.push({ kind: "take" });
    return out;
  }
  if (c.throwIn && b.pairs.length < b.limit) {
    const ranks = new Set(b.pairs.flatMap((x) => (x.d ? [rankOf(x.a), rankOf(x.d)] : [rankOf(x.a)])));
    for (const card of hand) if (ranks.has(rankOf(card))) out.push({ kind: "throw", cards: [card] });
  }
  out.push({ kind: "pass" });
  return out;
}

/** Applies a move; resolves the battle when nothing more can happen. Returns the new position. */
function play(p: Pos, m: Move, c: Ctx): Pos {
  const me = mover(p);
  const hands: [Card[], Card[]] = [p.hands[0].slice(), p.hands[1].slice()];
  let attacker = p.attacker;
  let battle = p.battle ? { pairs: p.battle.pairs.map((x) => ({ ...x })), limit: p.battle.limit, taking: p.battle.taking } : null;
  switch (m.kind) {
    case "attack":
      hands[me] = without(hands[me], m.cards);
      battle = { pairs: m.cards.map((a) => ({ a, d: null })), limit: Math.min(MAX_ATTACK, hands[other(me)].length), taking: false };
      break;
    case "throw":
      hands[me] = without(hands[me], m.cards);
      for (const a of m.cards) battle!.pairs.push({ a, d: null });
      break;
    case "cover":
      hands[me] = without(hands[me], [m.card]);
      battle!.pairs.find((x) => x.a === m.attack)!.d = m.card;
      break;
    case "transfer":
      hands[me] = without(hands[me], m.cards);
      for (const a of m.cards) battle!.pairs.push({ a, d: null });
      attacker = me;
      battle!.limit = Math.min(MAX_ATTACK, hands[other(me)].length);
      break;
    case "take":
      battle!.taking = true;
      break;
    case "pass":
      break;
  }
  const next: Pos = { hands, attacker, battle };
  const b = next.battle;
  if (!b) return next;
  const defending = !b.taking && b.pairs.some((x) => !x.d);
  if (defending) return next;
  const canThrow = c.throwIn && b.pairs.length < b.limit && hands[attacker].length > 0;
  if (canThrow && m.kind !== "pass") return next;
  // Resolve the battle.
  const defender = other(attacker);
  if (b.taking) {
    hands[defender] = [...hands[defender], ...b.pairs.flatMap((x) => (x.d ? [x.a, x.d] : [x.a]))];
    return { hands, attacker, battle: null };
  }
  return { hands, attacker: hands[defender].length > 0 ? defender : attacker, battle: null };
}

/** +1: the bot wins (the opponent is the durak), 0: draw, −1: the bot is the durak. */
function terminal(p: Pos): number | null {
  if (p.battle) return null;
  const a = p.hands[0].length;
  const b = p.hands[1].length;
  if (a === 0 && b === 0) return 0;
  if (a === 0) return 1;
  if (b === 0) return -1;
  return null;
}

const key = (p: Pos) =>
  `${p.hands[0].slice().sort().join("")}|${p.hands[1].slice().sort().join("")}|${p.attacker}|${
    p.battle ? `${p.battle.limit}${p.battle.taking ? "t" : ""}:${p.battle.pairs.map((x) => x.a + (x.d ?? "--")).join("")}` : ""
  }`;

class OutOfBudget extends Error {}

function search(p: Pos, c: Ctx, alpha: number, beta: number): number {
  const t = terminal(p);
  if (t !== null) return t;
  const k = key(p);
  const hit = c.memo.get(k);
  if (hit !== undefined) return hit;
  if (c.path.has(k)) return 0;
  if (c.budget-- <= 0) throw new OutOfBudget();
  c.path.add(k);
  const maximize = mover(p) === 0;
  let best = maximize ? -2 : 2;
  const a0 = alpha;
  const b0 = beta;
  for (const m of moves(p, c)) {
    const v = search(play(p, m, c), c, alpha, beta);
    if (maximize ? v > best : v < best) best = v;
    if (maximize) alpha = Math.max(alpha, best);
    else beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  c.path.delete(k);
  // Store only exact values (no cut-off inside the original window).
  if (best > a0 && best < b0) c.memo.set(k, best);
  else if ((maximize && best === 1) || (!maximize && best === -1)) c.memo.set(k, best);
  return best;
}

function toAction(m: Move): DurakAction {
  switch (m.kind) {
    case "attack":
      return { type: "attack", cards: m.cards };
    case "throw":
      return { type: "throwIn", cards: m.cards };
    case "transfer":
      return { type: "transfer", cards: m.cards };
    case "cover":
      return { type: "cover", covers: [{ attack: m.attack, card: m.card }] };
    case "take":
      return { type: "take" };
    case "pass":
      return { type: "pass" };
  }
}

/**
 * Best move in an open two-player endgame, or null when the position is not one (or too big to
 * solve within the budget). `preferred` wins ties.
 */
export function solveEndgame(v: DurakView, unseen: readonly Card[], preferred: DurakAction | null, budget = 12_000): DurakAction | null {
  if (!v.you || v.stockCount > 0 || v.phase === "over") return null;
  const seat = v.you.seat;
  const active = v.handCounts.map((n, s) => (n > 0 || s === seat ? s : -1)).filter((s) => s >= 0);
  if (active.length !== 2) return null;
  const opp = active.find((s) => s !== seat)!;
  if (unseen.length !== v.handCounts[opp]) return null;
  if (v.primary !== seat) return null;
  const variant: DurakVariant = v.variant;
  const b = v.battle;
  // In a battle the attacker side is the non-defender; with two players that is simply "not the defender".
  const attacker: 0 | 1 = b ? (b.defender === seat ? 1 : 0) : v.attacker === seat ? 0 : 1;
  const pos: Pos = {
    hands: [v.you.hand.slice(), unseen.slice()],
    attacker,
    battle: b ? { pairs: b.pairs.map((x) => ({ a: x.attack, d: x.defense })), limit: b.limit, taking: b.taking } : null,
  };
  const c: Ctx = { trump: v.trump, throwIn: throwInEnabled(variant), transfer: transferEnabled(variant), budget, memo: new Map(), path: new Set() };
  if (mover(pos) !== 0) return null;
  try {
    let best: { m: Move; v: number } | null = null;
    const list = moves(pos, c);
    const pref = preferred ? JSON.stringify(preferred) : "";
    // Try the heuristic's move first so it wins ties.
    list.sort((x, y) => Number(JSON.stringify(toAction(y)) === pref) - Number(JSON.stringify(toAction(x)) === pref));
    for (const m of list) {
      const val = search(play(pos, m, c), c, -2, 2);
      if (!best || val > best.v) best = { m, v: val };
      if (val === 1) break;
    }
    return best ? toAction(best.m) : null;
  } catch (e) {
    if (e instanceof OutOfBudget) return null;
    throw e;
  }
}
