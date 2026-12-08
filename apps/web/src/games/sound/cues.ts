import type { JokerView } from "@croco/game-engine/games/joker";
import type { JapaneseJokerView } from "@croco/game-engine/games/japanese_joker";
import type { Bura3View } from "@croco/game-engine/games/bura3";
import type { Bura5View } from "@croco/game-engine/games/bura5";
import type { DurakView } from "@croco/game-engine/games/durak";
import type { PhurtiView } from "@croco/game-engine/games/phurti";
import type { PokerView } from "@croco/game-engine/games/poker";
import type { UnoView } from "@croco/game-engine/games/uno";
import type { DominoesView } from "@croco/game-engine/games/dominoes";
import type { LongNardiView, ShortView } from "@croco/game-engine/games/backgammon";
import { TRICK_HOLD_MS } from "../ui/useTrickStage";
import type { SoundName } from "./recipes";

/**
 * Which sounds a change of the game view calls for (presentation only). Each game compares the
 * view before and after an update; nothing here decides rules. Pure functions, so they are unit
 * tested without audio.
 */
export interface Cue {
  sound: SoundName;
  /** Play later (ms), e.g. the trick sweep after the finished trick was shown. */
  delay?: number;
}

export type CueFn<V> = (prev: V, next: V, me: number | null) => Cue[];

/** The "your turn" chime waits a moment, so it does not land on top of the opponent's card. */
export const TURN_DELAY_MS = 250;

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const sig = (x: unknown) => (x == null ? "" : JSON.stringify(x));

/** Seat the table waits for, whatever the game calls it (toAct, Uno's turn, Durak's primary). */
export function turnSeat(view: unknown): number | null {
  if (!view || typeof view !== "object") return null;
  const v = view as { toAct?: unknown; turn?: unknown; primary?: unknown };
  for (const seat of [v.toAct, v.turn, v.primary]) if (typeof seat === "number") return seat;
  return null;
}

/** Game cues plus the shared "your turn" chime when the turn passes to this player. */
export function cuesFor<V>(fn: CueFn<V>, prev: V, next: V, me: number | null): Cue[] {
  const out = fn(prev, next, me);
  if (me !== null && turnSeat(next) === me && turnSeat(prev) !== me) out.push({ sound: "turn", delay: TURN_DELAY_MS });
  return out;
}

// ───────────────────────────── trick-taking card games ─────────────────────────────

interface TrickSnap {
  /** Cards on the felt in the live trick. */
  live: number;
  /** Signature of the last finished trick ("" when none). */
  last: string;
  winner: number | null;
  /** Cards in all hands (a jump up is a new deal). */
  held: number;
}

function trickCues(p: TrickSnap, n: TrickSnap, me: number | null, sameSide: (a: number, b: number) => boolean): Cue[] {
  const out: Cue[] = [];
  const finished = n.last !== "" && n.last !== p.last;
  if (n.live > p.live || finished) out.push({ sound: "card" });
  if (finished && n.winner !== null) {
    const mine = me !== null && sameSide(n.winner, me);
    // The finished trick stays on the felt for TRICK_HOLD_MS, then is swept to the winner.
    out.push({ sound: mine ? "trickMine" : "trick", delay: TRICK_HOLD_MS });
  }
  if (n.held > p.held + 1) out.push({ sound: "deal" });
  return out;
}

const sameSeat = (a: number, b: number) => a === b;

const jokerSnap = (v: JokerView): TrickSnap => ({ live: v.trick.length, last: sig(v.lastTrick), winner: v.lastTrick?.winner ?? null, held: sum(v.handCounts) });

export const jokerCues: CueFn<JokerView> = (p, n, me) => trickCues(jokerSnap(p), jokerSnap(n), me, (a, b) => (n.teams ? n.teams[a] === n.teams[b] : a === b));

const japaneseSnap = (v: JapaneseJokerView): TrickSnap => ({ live: v.trick.length, last: sig(v.lastTrick), winner: v.lastTrick?.winner ?? null, held: sum(v.handCounts) });

export const japaneseJokerCues: CueFn<JapaneseJokerView> = (p, n, me) => trickCues(japaneseSnap(p), japaneseSnap(n), me, sameSeat);

const bura3Snap = (v: Bura3View): TrickSnap => ({
  live: v.trick?.plays.length ?? 0,
  last: sig(v.lastTrick),
  winner: v.lastTrick?.winner ?? null,
  held: sum(v.players.map((x) => x.handCount)),
});

export const bura3Cues: CueFn<Bura3View> = (p, n, me) => trickCues(bura3Snap(p), bura3Snap(n), me, sameSeat);

const bura5Snap = (v: Bura5View): TrickSnap => ({
  live: v.trick?.plays.length ?? 0,
  last: sig(v.lastTrick),
  winner: v.lastTrick?.winner ?? null,
  held: sum(v.seats.map((x) => x.handCount)),
});

export const bura5Cues: CueFn<Bura5View> = (p, n, me) => trickCues(bura5Snap(p), bura5Snap(n), me, (a, b) => (n.teams ? a % 2 === b % 2 : a === b));

// ───────────────────────────── other card games ─────────────────────────────

const durakOnTable = (v: DurakView) => (v.battle ? v.battle.pairs.length + v.battle.pairs.filter((x) => x.defense).length : 0);

export const durakCues: CueFn<DurakView> = (p, n) => {
  const out: Cue[] = [];
  if (durakOnTable(n) > durakOnTable(p)) out.push({ sound: "card" });
  // A battle ended: the cards are discarded (beaten) or taken.
  if (n.lastBattle && sig(n.lastBattle) !== sig(p.lastBattle)) out.push({ sound: "trick" });
  if (n.stockCount < p.stockCount) out.push({ sound: "deal" });
  return out;
};

export const phurtiCues: CueFn<PhurtiView> = (p, n, me) => {
  const out: Cue[] = [];
  const play = n.lastPlay;
  if (play && sig(play) !== sig(p.lastPlay)) {
    out.push({ sound: "card" });
    if (play.groups.length > 0 || play.kind === "sweep") {
      const mine = me !== null && n.sideOf[play.seat] === n.sideOf[me];
      out.push({ sound: mine ? "trickMine" : "trick", delay: 450 });
    }
  }
  if (sum(n.handCounts) > sum(p.handCounts) + 1) out.push({ sound: "deal" });
  return out;
};

export const pokerCues: CueFn<PokerView> = (p, n) => {
  const out: Cue[] = [];
  if (n.handNumber !== p.handNumber) out.push({ sound: "deal" });
  else if (n.board.length > p.board.length) out.push({ sound: "card" });
  if (n.pot > p.pot) out.push({ sound: "chip" });
  if (n.players.some((x, i) => x.folded && !p.players[i]?.folded)) out.push({ sound: "card" });
  // The pot is pushed to the winner(s).
  if (n.lastHand && sig(n.lastHand) !== sig(p.lastHand)) out.push({ sound: "chip", delay: 350 });
  return out;
};

export const unoCues: CueFn<UnoView> = (p, n) => {
  const out: Cue[] = [];
  if (n.round !== p.round) return [{ sound: "deal" }];
  if (n.discardCount > p.discardCount || (n.top !== p.top && n.discardCount >= p.discardCount)) out.push({ sound: "card" });
  if (sum(n.handCounts) > sum(p.handCounts)) out.push({ sound: "deal" });
  return out;
};

// ───────────────────────────── tiles and boards ─────────────────────────────

const dominoTiles = (v: DominoesView) => v.line.length + v.up.length + v.down.length;

export const dominoesCues: CueFn<DominoesView> = (p, n, me) => {
  const out: Cue[] = [];
  if (n.round !== p.round) return [{ sound: "deal" }];
  if (dominoTiles(n) > dominoTiles(p)) out.push({ sound: "tile" });
  if (n.boneyardCount < p.boneyardCount) out.push({ sound: "deal" });
  if (n.lastScore && sig(n.lastScore) !== sig(p.lastScore)) out.push({ sound: n.lastScore.seat === me ? "trickMine" : "chip", delay: 200 });
  return out;
};

type NardiView = LongNardiView | ShortView;

/** The dice just thrown (Short keeps them in `roll`; `dice` there are the ones still to use). */
const thrown = (v: NardiView) => ("roll" in v ? v.roll : v.dice);

/** Gap between the checker clacks of one Long Nardi turn (the whole turn arrives at once). */
export const CHECKER_STEP_MS = 120;

export const backgammonCues: CueFn<NardiView> = (p, n) => {
  const out: Cue[] = [];
  const roll = thrown(n);
  const rolled = roll.length > 0 && (sig(roll) !== sig(thrown(p)) || n.toAct !== p.toAct);
  if (rolled || (n.openingRoll && sig(n.openingRoll) !== sig(p.openingRoll))) out.push({ sound: "dice" });
  // Short backgammon: a checker sent to the bar.
  const hit = "bar" in n && "bar" in p && sum(n.bar) > sum(p.bar);
  if (sig(n.points) !== sig(p.points) || sig(n.off) !== sig(p.off)) {
    // A submitted turn arrives at once: one clack per move (at most four), the hit last.
    const moves = n.lastMove && sig(n.lastMove) !== sig(p.lastMove) ? Math.min(4, Math.max(1, n.lastMove.moves.length)) : 1;
    for (let i = 0; i < moves; i++) out.push({ sound: hit && i === moves - 1 ? "hit" : "checker", ...(i > 0 ? { delay: i * CHECKER_STEP_MS } : {}) });
  } else if (hit) out.push({ sound: "hit" });
  return out;
};
