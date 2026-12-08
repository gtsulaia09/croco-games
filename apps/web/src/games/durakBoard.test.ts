import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { durakConfigSchema, durakEngine, type DurakState } from "@corpo/game-engine/games/durak";
import { simulate, testCtx } from "@corpo/game-engine/testing";
import type { SeatInfo } from "@corpo/shared/client";
import DurakBoard from "./DurakBoard";

const seats = (n: number) => Array.from({ length: n }, (_, seat) => ({ seat, occupant: "bot", botName: `B${seat}`, connected: true }) as unknown as SeatInfo);

function render(state: DurakState, seat: number | null) {
  return renderToString(createElement(DurakBoard, { gameType: "durak", view: durakEngine.view(state, seat), deadline: null, mySeat: seat, seats: seats(state.players), onAction: () => {} }));
}

describe("Duraka board", () => {
  it.each([2, 3, 4, 5, 6])("renders a %i-player table for a player and a spectator", (players) => {
    const state = durakEngine.create(durakConfigSchema.parse({}), players, testCtx(players));
    for (const seat of [state.attacker, null]) {
      const html = render(state, seat);
      expect(html).toContain('data-game="durak"');
      if (seat !== null) for (const c of state.hands[seat]!) expect(html).toContain(`data-card="${c}"`);
      // Never another player's card (the trump card is public).
      for (let s = 0; s < players; s++) if (s !== seat) for (const c of state.hands[s]!) if (c !== state.trumpCard) expect(html).not.toContain(`data-card="${c}"`);
    }
    // The attacker sees the attack hint; the battlefield is a drop target.
    expect(render(state, state.attacker)).toContain('data-drop="field"');
  });

  it("shows the battle pairs, the defender's Take button and the end summary", () => {
    let s = durakEngine.create(durakConfigSchema.parse({ variant: "combined" }), 3, testCtx(4));
    const a = durakEngine.timeoutAction(s, s.attacker, testCtx(1));
    const r = durakEngine.apply(s, s.attacker, a, testCtx(1));
    if (!r.ok) throw new Error(r.error);
    s = r.state;
    const def = s.battle!.defender;
    const html = render(s, def);
    expect(html).toContain('data-drop="attack"');
    expect(html).toContain("აღება"); // Take (the default locale is Georgian)
    const end = simulate(durakEngine, durakConfigSchema.parse({}), 3, 5).state;
    const over = render(end, 0);
    expect(over).toContain("dk-over");
  });
});
