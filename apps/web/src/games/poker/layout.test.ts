import { describe, expect, it } from "vitest";
import { allBoxes, overlap, tableLayout, type Shape } from "./layout";

const shapes: Shape[] = ["wide", "tall"];

describe("poker table layout", () => {
  for (const shape of shapes) {
    for (const holeCards of [2, 4]) {
      it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])(`${shape} table, ${holeCards} hole cards, %i players: nothing overlaps and everything stays on the felt`, (n) => {
        const l = tableLayout(n, shape, holeCards);
        const boxes = allBoxes(l);
        const clashes: string[] = [];
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i]!.box;
          if (b.x - b.w / 2 < 0 || b.x + b.w / 2 > 100 || b.y - b.h / 2 < 0 || b.y + b.h / 2 > 100) clashes.push(`${boxes[i]!.name} off the felt`);
          for (let j = i + 1; j < boxes.length; j++) if (overlap(b, boxes[j]!.box, l.aspect, 0) > 0) clashes.push(`${boxes[i]!.name} × ${boxes[j]!.name}`);
        }
        expect(clashes).toEqual([]);
      });
    }
  }

  it("keeps every bet and dealer button nearest its own seat", () => {
    for (const shape of shapes)
      for (let n = 2; n <= 10; n++)
        for (const holeCards of [2, 4]) {
          const l = tableLayout(n, shape, holeCards);
          const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, (a.y - b.y) / l.aspect);
          l.seats.forEach((s, k) => {
            for (const what of [s.bet, s.dealer]) {
              const own = d(what, s.seat);
              const nearest = Math.min(...l.seats.map((o) => d(what, o.seat)));
              expect(own, `${shape} n=${n} seat ${k}`).toBe(nearest);
            }
          });
        }
  });

  it("puts the viewer at the bottom centre and the others clockwise from their left", () => {
    const l = tableLayout(6, "wide");
    expect(l.seats[0]!.seat.x).toBe(50);
    expect(l.seats[0]!.seat.y).toBeGreaterThan(75);
    // Seat 1 is on the left (lower half), seat 3 at the top, seat 5 on the right.
    expect(l.seats[1]!.seat.x).toBeLessThan(30);
    expect(l.seats[3]!.seat.y).toBeLessThan(25);
    expect(l.seats[5]!.seat.x).toBeGreaterThan(70);
  });

  it("heads-up puts the opponent straight across", () => {
    const l = tableLayout(2, "tall");
    expect(Math.round(l.seats[1]!.seat.x)).toBe(50);
    expect(l.seats[1]!.seat.y).toBeLessThan(15);
  });
});
