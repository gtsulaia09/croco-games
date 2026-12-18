import type { PokerView } from "@corpo/game-engine/games/poker";

/*
 * The viewer's chance to win the pot with their cards against the players still in the hand.
 * It is an estimate for the screen only: it uses nothing the viewer cannot see (their own cards
 * and the board), deals the unknown cards at random many times and counts how often they win.
 * Ties count as a share. The seed comes from the cards, so the same spot always shows the same
 * number. Nothing here affects the game.
 */

const RANKS = "23456789TJQKA";
const SUITS = "SHDC";
const DECK: readonly number[] = Array.from({ length: 52 }, (_, i) => i);

/** Card string ("AS", "TD") to 0..51: rank index * 4 + suit index. -1 when unknown. */
function code(card: string): number {
  const r = RANKS.indexOf(card[0] ?? "");
  const s = SUITS.indexOf((card[1] ?? "").toUpperCase());
  return r < 0 || s < 0 ? -1 : r * 4 + s;
}

/** Same comparison order as the engine: category first, then the ranks that break ties. */
export function eval5(a: number, b: number, c: number, d: number, e: number): number {
  const r = [a >> 2, b >> 2, c >> 2, d >> 2, e >> 2].sort((x, y) => y - x);
  const flush = (a & 3) === (b & 3) && (a & 3) === (c & 3) && (a & 3) === (d & 3) && (a & 3) === (e & 3);
  const distinct = r[0] !== r[1] && r[1] !== r[2] && r[2] !== r[3] && r[3] !== r[4];
  let high = -1;
  if (distinct) {
    if (r[0]! - r[4]! === 4) high = r[0]!;
    else if (r[0] === 12 && r[1] === 3 && r[4] === 0) high = 3; // A-2-3-4-5
  }
  // Groups by (count, rank), largest first. The ranks are sorted, so equal ranks sit together.
  const gc: number[] = [];
  const gr: number[] = [];
  for (let i = 0; i < 5; i++) {
    if (i > 0 && r[i] === r[i - 1]) gc[gc.length - 1]!++;
    else {
      gc.push(1);
      gr.push(r[i]!);
    }
  }
  for (let i = 1; i < gc.length; i++) {
    for (let j = i; j > 0 && gc[j]! > gc[j - 1]!; j--) {
      [gc[j], gc[j - 1]] = [gc[j - 1]!, gc[j]!];
      [gr[j], gr[j - 1]] = [gr[j - 1]!, gr[j]!];
    }
  }
  const shape = gc.join("");
  const byGroups = gr;
  let cat: number;
  let kick: number[];
  if (high >= 0 && flush) {
    cat = 8;
    kick = [high];
  } else if (shape === "41") {
    cat = 7;
    kick = byGroups;
  } else if (shape === "32") {
    cat = 6;
    kick = byGroups;
  } else if (flush) {
    cat = 5;
    kick = r;
  } else if (high >= 0) {
    cat = 4;
    kick = [high];
  } else if (shape === "311") {
    cat = 3;
    kick = byGroups;
  } else if (shape === "221") {
    cat = 2;
    kick = byGroups;
  } else if (shape === "2111") {
    cat = 1;
    kick = byGroups;
  } else {
    cat = 0;
    kick = r;
  }
  let v = cat;
  for (let i = 0; i < 5; i++) v = v * 16 + (kick[i] ?? 0);
  return v;
}

const PICK5_OF_7 = combos(7, 5);
const PICK2_OF_4 = combos(4, 2);
const PICK3_OF_5 = combos(5, 3);

function combos(n: number, k: number): number[][] {
  const out: number[][] = [];
  const go = (start: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc);
    for (let i = start; i < n; i++) go(i + 1, [...acc, i]);
  };
  go(0, []);
  return out;
}

/** Best hand from hole cards and a full five-card board, by each game's own rule. */
function best(omaha: boolean, hole: readonly number[], board: readonly number[]): number {
  let top = -1;
  if (omaha) {
    for (const [i, j] of PICK2_OF_4) {
      for (const [x, y, z] of PICK3_OF_5) {
        const v = eval5(hole[i!]!, hole[j!]!, board[x!]!, board[y!]!, board[z!]!);
        if (v > top) top = v;
      }
    }
    return top;
  }
  const seven = [...hole, ...board];
  for (const [p, q, r, s, t] of PICK5_OF_7) {
    const v = eval5(seven[p!]!, seven[q!]!, seven[r!]!, seven[s!]!, seven[t!]!);
    if (v > top) top = v;
  }
  return top;
}

/** Small seeded generator (mulberry32): the same spot gives the same estimate every time. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface EquityInput {
  variant: "holdem" | "omaha";
  hole: readonly string[];
  board: readonly string[];
  /** Players still in the hand besides the viewer. */
  opponents: number;
}

/**
 * Share of the pot the viewer's hand wins on average, 0..1. Null when it cannot be worked out
 * (no cards, nobody left to beat, or cards it does not recognise).
 */
export function winChance(input: EquityInput, iterations?: number): number | null {
  const omaha = input.variant === "omaha";
  const holeN = omaha ? 4 : 2;
  const hole = input.hole.map(code);
  const board = input.board.map(code);
  if (hole.length !== holeN || board.length > 5 || input.opponents < 1) return null;
  if ([...hole, ...board].some((c) => c < 0)) return null;
  const known = new Set([...hole, ...board]);
  if (known.size !== hole.length + board.length) return null;
  const rest = DECK.filter((c) => !known.has(c));
  const need = 5 - board.length + input.opponents * holeN;
  if (need > rest.length) return null;

  const players = input.opponents + 1;
  const runs = iterations ?? Math.max(250, Math.min(2000, Math.round(60000 / (players * (omaha ? 60 : 21)))));
  const next = rng(seedOf(`${input.variant}|${input.hole.join("")}|${input.board.join("")}|${input.opponents}`));
  const deck = rest.slice();
  let won = 0;
  for (let n = 0; n < runs; n++) {
    // Partial Fisher-Yates: only the cards this run needs.
    for (let i = 0; i < need; i++) {
      const j = i + Math.floor(next() * (deck.length - i));
      const tmp = deck[i]!;
      deck[i] = deck[j]!;
      deck[j] = tmp;
    }
    let at = 0;
    const full = board.slice();
    while (full.length < 5) full.push(deck[at++]!);
    const mine = best(omaha, hole, full);
    let ties = 1;
    let beaten = false;
    for (let o = 0; o < input.opponents && !beaten; o++) {
      const theirs = best(omaha, deck.slice(at, at + holeN), full);
      at += holeN;
      if (theirs > mine) beaten = true;
      else if (theirs === mine) ties++;
    }
    if (!beaten) won += 1 / ties;
  }
  return won / runs;
}

/** The inputs for the viewer's estimate, or null when there is nothing to estimate. */
export function equityInput(view: PokerView, mySeat: number | null): EquityInput | null {
  if (mySeat === null) return null;
  const me = view.players[mySeat];
  const hole = view.you?.hole ?? [];
  if (!me || me.folded || me.busted || hole.length === 0 || view.phase === "over") return null;
  const opponents = view.players.filter((p) => p.seat !== mySeat && !p.folded && !p.busted && p.holeCount > 0).length;
  if (opponents < 1) return null;
  return { variant: view.variant, hole, board: view.board, opponents };
}
