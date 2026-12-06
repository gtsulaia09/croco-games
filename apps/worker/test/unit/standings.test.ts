/** Win / draw / loss per seat (`standings` in src/ratings.ts): what match statistics count and a void takes back. */
import { describe, expect, it } from "vitest";
import { standings } from "../../src/ratings";

const parts = (placements: number[], teams: Array<number | null> = placements.map(() => null)) =>
  placements.map((placement, seat) => ({ seat, placement, team: teams[seat]! }));
const result = (placements: number[], teams?: Array<number | null>) => [...standings(parts(placements, teams)).values()];

describe("match standings", () => {
  it("gives the single best player the win", () => {
    expect(result([2, 1, 3])).toEqual(["loss", "win", "loss"]);
  });

  it("counts players sharing first place in an individual game as a draw", () => {
    expect(result([1, 1, 3])).toEqual(["draw", "draw", "loss"]);
  });

  it("counts a team's shared first place as a win for both partners", () => {
    expect(result([1, 2, 1, 2], [0, 1, 0, 1])).toEqual(["win", "loss", "win", "loss"]);
  });

  it("counts two teams sharing first place as a draw for all four", () => {
    expect(result([1, 1, 1, 1], [0, 1, 0, 1])).toEqual(["draw", "draw", "draw", "draw"]);
  });

  it("gives the remaining partner the win when the other forfeited to last place", () => {
    expect(result([4, 2, 1, 2], [0, 1, 0, 1])).toEqual(["loss", "loss", "win", "loss"]);
  });

  it("keeps matches stored before teams were recorded as they were counted", () => {
    expect(result([1, 2, 1, 2])).toEqual(["draw", "loss", "draw", "loss"]);
  });
});
