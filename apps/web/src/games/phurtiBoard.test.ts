import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { phurtiConfigSchema, phurtiEngine } from "@corpo/game-engine/games/phurti";
import { testCtx } from "@corpo/game-engine/testing";
import type { SeatInfo } from "@corpo/shared/client";
import PhurtiBoard from "./PhurtiBoard";

const seats = (n: number) => Array.from({ length: n }, (_, seat) => ({ seat, occupant: "bot", botName: `B${seat}`, connected: true }) as unknown as SeatInfo);

describe("Phurti board", () => {
  it.each([2, 4])("renders a %i-player table for a player and a spectator", (players) => {
    const state = phurtiEngine.create(phurtiConfigSchema.parse({}), players, testCtx(3));
    for (const seat of [state.toAct, null]) {
      const html = renderToString(
        createElement(PhurtiBoard, { gameType: "phurti", view: phurtiEngine.view(state, seat), deadline: null, mySeat: seat, seats: seats(players), onAction: () => {} }),
      );
      expect(html).toContain('data-game="phurti"');
      for (const c of state.table) expect(html).toContain(`data-card="${c}"`);
    }
  });
});
