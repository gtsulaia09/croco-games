import { describe, expect, it } from "vitest";
import { beats, BURA_DECK_20, BURA_DECK_32, BURA_DECK_36, canBeatSet, sumPoints } from "../_bura/core";

// Shared Bura trick mechanics (_bura/core). Three-card rules: bura3.test.ts; five-card rules: ../bura5/bura5.test.ts.

describe("Bura card mechanics", () => {
  it("has 120 card points in every pack, including the 20-card one", () => {
    expect(BURA_DECK_20).toHaveLength(20);
    expect(sumPoints(BURA_DECK_20)).toBe(120);
    expect(sumPoints(BURA_DECK_32)).toBe(120);
    expect(sumPoints(BURA_DECK_36)).toBe(120);
  });

  it("ranks ten above king and lets any trump beat a non-trump", () => {
    expect(beats("TH", "KH", "S")).toBe(true);
    expect(beats("KH", "TH", "S")).toBe(false);
    expect(beats("6S", "AH", "S")).toBe(true);
    expect(beats("AH", "6S", "S")).toBe(false);
    expect(beats("7S", "6S", "S")).toBe(true);
    expect(beats("AD", "6H", "S")).toBe(false); // a different non-trump suit never beats
  });

  it("requires every led card to be beaten by a distinct card", () => {
    expect(canBeatSet(["AH", "TH"], ["KH", "QH"], "S")).toBe(true);
    expect(canBeatSet(["AH", "7D"], ["KH", "QH"], "S")).toBe(false);
    expect(canBeatSet(["6S", "AH"], ["KH", "QH"], "S")).toBe(true); // trump + ace
    expect(canBeatSet(["AH"], ["KH", "QH"], "S")).toBe(false); // wrong count
  });
});

