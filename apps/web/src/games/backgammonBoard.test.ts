import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { backgammonConfigSchema, backgammonEngine, type ShortState } from "@corpo/game-engine/games/backgammon";
import { testCtx } from "@corpo/game-engine/testing";
import type { SeatInfo } from "@corpo/shared/client";
import BackgammonBoard from "./BackgammonBoard";

const seats = Array.from({ length: 2 }, (_, seat) => ({ seat, occupant: "bot", botName: `B${seat}`, connected: true }) as unknown as SeatInfo);
const render = (state: unknown, seat: number | null) =>
  renderToString(
    createElement(BackgammonBoard, { gameType: "backgammon", view: backgammonEngine.view(state as never, seat), deadline: null, mySeat: seat, seats, onAction: () => {} }),
  );

describe("Backgammon board", () => {
  it.each(["international", "georgian", "long"] as const)("renders %s for the mover, the opponent and a spectator", (variant) => {
    const state = backgammonEngine.create(backgammonConfigSchema.parse({ variant, matchLength: 5 }), 2, testCtx(3));
    const mover = backgammonEngine.actors(state)[0]!;
    const html = render(state, mover);
    // Short variants open with the opening dice already to play; Long Nardi opens with a roll.
    if (variant !== "long") expect(html).toContain("data-source");
    render(state, 1 - mover);
    render(state, null);
  });

  it("shows the cube offer, the bar and the Crawford badge", () => {
    const state = backgammonEngine.create(backgammonConfigSchema.parse({ variant: "international", matchLength: 5 }), 2, testCtx(3)) as ShortState;
    state.phase = "preroll";
    state.dice = [];
    state.roll = [];
    state.pos.bar = [1, 0];
    state.pos.points[5] = 4; // keep 15: one of the six-point checkers went to the bar
    state.cube = { value: 1, owner: null, offer: { from: state.toAct, value: 2 } };
    state.phase = "cube";
    const html = render(state, 1 - state.toAct);
    expect(html).toMatch(/Take|მიღება/);
    state.phase = "preroll";
    state.cube = { value: 1, owner: null, offer: null };
    state.crawford = { game: true, used: true };
    expect(render(state, state.toAct)).toMatch(/Crawford|კროუფორდ/);
  });
});
