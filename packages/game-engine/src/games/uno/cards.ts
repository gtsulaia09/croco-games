/**
 * Erti cards. Every physical card has its own id, `<kind>-<copy>`, so duplicates stay distinct:
 *  - coloured cards: colour letter (R red, Y yellow, G green, B blue) + value:
 *    0–9, S (Skip), R (Reverse), D (Draw Two) — e.g. "R7-2", "GS-1", "BR-2", "YD-1";
 *  - wild cards: "W-n" (Wild), "W4-n" (Wild Draw Four);
 *  - optional newer wilds (never in the classic deck): "WS-1" (Swap Hands), "WH-1" (Shuffle Hands),
 *    "WC-1".."WC-3" (Customizable).
 */

export const COLORS = ["R", "Y", "G", "B"] as const;
export type Color = (typeof COLORS)[number];

export const SWAP_CARD = "WS-1";
export const SHUFFLE_CARD = "WH-1";
export const CUSTOM_CARDS = ["WC-1", "WC-2", "WC-3"] as const;

function buildClassic(): string[] {
  const out: string[] = [];
  for (const c of COLORS) {
    out.push(`${c}0-1`);
    for (let n = 1; n <= 9; n++) out.push(`${c}${n}-1`, `${c}${n}-2`);
    for (const a of ["S", "R", "D"]) out.push(`${c}${a}-1`, `${c}${a}-2`);
  }
  for (let i = 1; i <= 4; i++) out.push(`W-${i}`);
  for (let i = 1; i <= 4; i++) out.push(`W4-${i}`);
  return out;
}

/** The classic 108-card deck. */
export const CLASSIC_DECK: readonly string[] = Object.freeze(buildClassic());
/** Every card id that can exist (classic + optional newer wilds). */
export const ALL_CARDS: readonly string[] = Object.freeze([...CLASSIC_DECK, SWAP_CARD, SHUFFLE_CARD, ...CUSTOM_CARDS]);

export const isColor = (c: unknown): c is Color => typeof c === "string" && (COLORS as readonly string[]).includes(c);

/** Colour of a coloured card, or null for every wild card. */
export function colorOf(card: string): Color | null {
  const k = card[0]!;
  return k === "W" ? null : (k as Color);
}

/** "0".."9", "S", "R", "D" for coloured cards; "W", "W4", "WS", "WH", "WC" for wild cards. */
export function valueOf(card: string): string {
  const kind = card.slice(0, card.indexOf("-"));
  return colorOf(card) ? kind.slice(1) : kind;
}

export const isWild = (card: string) => colorOf(card) === null;
export const isNumber = (card: string) => /^[0-9]$/.test(valueOf(card));

/** Score of a card left in a hand at the end of a round. */
export function cardPoints(card: string): number {
  const v = valueOf(card);
  if (/^[0-9]$/.test(v)) return Number(v);
  if (v === "S" || v === "R" || v === "D") return 20;
  if (v === "W" || v === "W4") return 50;
  // Swap Hands and Customizable are 40. The rules give no value for Shuffle Hands: 40 like the other newer wilds.
  return 40;
}

export const handPoints = (hand: readonly string[]) => hand.reduce((a, c) => a + cardPoints(c), 0);

/**
 * Whether `card` may be played on `top` while `color` is active: same colour, same number or
 * symbol (only when the top card is coloured), or any wild card.
 */
export function canPlayOn(card: string, top: string, color: Color | null): boolean {
  if (isWild(card)) return true;
  if (color !== null && colorOf(card) === color) return true;
  return colorOf(top) !== null && valueOf(card) === valueOf(top);
}
