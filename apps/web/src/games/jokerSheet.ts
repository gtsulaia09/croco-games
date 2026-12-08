import type { JokerView } from "@corpo/game-engine/games/joker";

/**
 * The Joker score sheet (ოქმი) built from the public game view — presentation only. Scores,
 * premia and erasures are taken from the engine as they are; nothing is recalculated except the
 * per-set subtotals, which are plain sums of the engine's own numbers.
 */

export type SheetView = Pick<JokerView, "ruleset" | "handNumber" | "phase" | "bids" | "tricks" | "history" | "bonuses" | "totals"> & {
  /** Team per seat in a pairs game (missing or null when everyone plays alone). */
  teams?: number[] | null;
};

/** Pairs game: the two teams' seats, totals and per-set subtotals (sums of the partners). */
export interface SheetTeams {
  /** Seats of each team, e.g. [[0, 2], [1, 3]]. */
  members: number[][];
  totals: number[];
  /** Per set, the team subtotals. */
  subtotals: number[][];
  /** Leading team, or null on a tie / before the first finished deal. */
  leader: number | null;
}

export interface SheetCell {
  bid: number | null;
  tricks: number | null;
  /** null while the hand is not finished. */
  points: number | null;
  /** Declaration met exactly (null while the hand is not finished). */
  made: boolean | null;
  /** The deal was erased because another player took the premia. */
  erased: boolean;
  /** The deal the player's premia repeated. */
  premia: boolean;
}

export interface SheetRow {
  hand: number;
  cards: number;
  status: "done" | "current" | "upcoming";
  cells: SheetCell[];
}

export interface SheetSet {
  /** 0-based, as in the engine's history records. */
  index: number;
  cards: number[];
  rows: SheetRow[];
  /** Premia added per seat (0 when none). */
  premia: number[];
  /** Points erased per seat, as a positive number (0 when none). */
  erased: number[];
  /** Sum of finished hands plus premia minus erased deals, per seat. */
  subtotal: number[];
  complete: boolean;
  active: boolean;
}

const PLAYERS = 4;

/** Deals per set: standard 1→8, 4×9, 8→1, 4×9; "nines" four sets of four nine-card deals. */
export function jokerSchedule(ruleset: JokerView["ruleset"]): number[][] {
  if (ruleset === "nines") return [[9, 9, 9, 9], [9, 9, 9, 9], [9, 9, 9, 9], [9, 9, 9, 9]];
  return [[1, 2, 3, 4, 5, 6, 7, 8], [9, 9, 9, 9], [8, 7, 6, 5, 4, 3, 2, 1], [9, 9, 9, 9]];
}

/** Older matches stored adjustments without a kind: a positive amount was a premia. */
const kindOf = (b: JokerView["bonuses"][number]) => b.kind ?? (b.amount >= 0 ? "premia" : "erase");

export function buildSheet(view: SheetView): { sets: SheetSet[]; totals: number[]; leaders: number[]; teams: SheetTeams | null } {
  const schedule = jokerSchedule(view.ruleset);
  const byHand = new Map(view.history.map((h) => [h.hand, h]));
  const marked = (kind: "premia" | "erase", hand: number, seat: number) =>
    view.bonuses.some((b) => b.hand === hand && b.seat === seat && kindOf(b) === kind);
  let hand = 0;
  const sets = schedule.map((cardsInSet, index): SheetSet => {
    const rows = cardsInSet.map((cards): SheetRow => {
      hand += 1;
      const rec = byHand.get(hand);
      if (rec) {
        return {
          hand,
          cards: rec.cards,
          status: "done",
          cells: Array.from({ length: PLAYERS }, (_, s) => ({
            bid: rec.bids[s] ?? 0,
            tricks: rec.tricks[s] ?? 0,
            points: rec.scores[s] ?? 0,
            made: rec.bids[s] === rec.tricks[s],
            erased: marked("erase", rec.hand, s),
            premia: marked("premia", rec.hand, s),
          })),
        };
      }
      const current = view.phase !== "over" && hand === view.handNumber;
      return {
        hand,
        cards,
        status: current ? "current" : "upcoming",
        cells: Array.from({ length: PLAYERS }, (_, s) => ({
          bid: current ? (view.bids[s] ?? null) : null,
          tricks: current && view.phase === "play" ? (view.tricks[s] ?? 0) : null,
          points: null,
          made: null,
          erased: false,
          premia: false,
        })),
      };
    });
    const sumOf = (kind: "premia" | "erase", s: number) =>
      view.bonuses.filter((b) => b.set === index && b.seat === s && kindOf(b) === kind).reduce((sum, b) => sum + Math.abs(b.amount), 0);
    const premia = Array.from({ length: PLAYERS }, (_, s) => sumOf("premia", s));
    const erased = Array.from({ length: PLAYERS }, (_, s) => sumOf("erase", s));
    const subtotal = Array.from({ length: PLAYERS }, (_, s) => rows.reduce((sum, r) => sum + (r.cells[s]!.points ?? 0), 0) + premia[s]! - erased[s]!);
    return {
      index,
      cards: cardsInSet,
      rows,
      premia,
      erased,
      subtotal,
      complete: rows.every((r) => r.status === "done"),
      active: rows.some((r) => r.status === "current"),
    };
  });
  const teams = view.teams ? teamSheet(view.teams, view.totals, sets) : null;
  if (teams) {
    // Pairs: the partners of the leading team(s) lead together.
    const best = Math.max(...teams.totals);
    const leading = teams.totals.flatMap((v, i) => (v === best ? [i] : []));
    const leaders = view.history.length ? view.teams!.flatMap((team, s) => (leading.includes(team) ? [s] : [])) : [];
    return { sets, totals: [...view.totals], leaders, teams: { ...teams, leader: view.history.length && leading.length === 1 ? leading[0]! : null } };
  }
  const max = Math.max(...view.totals);
  const leaders = view.history.length ? view.totals.flatMap((v, s) => (v === max ? [s] : [])) : [];
  return { sets, totals: [...view.totals], leaders, teams: null };
}

function teamSheet(teams: number[], totals: number[], sets: SheetSet[]): SheetTeams {
  const count = Math.max(...teams) + 1;
  const members = Array.from({ length: count }, (_, i) => teams.flatMap((team, s) => (team === i ? [s] : [])));
  const sum = (values: number[], i: number) => members[i]!.reduce((acc, s) => acc + (values[s] ?? 0), 0);
  return {
    members,
    totals: members.map((_, i) => sum(totals, i)),
    subtotals: sets.map((set) => members.map((_, i) => sum(set.subtotal, i))),
    leader: null,
  };
}
