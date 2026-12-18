import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { holdemEngine, omahaEngine, pokerConfigSchema, type PokerState } from "@corpo/game-engine/games/poker";
import { testCtx } from "@corpo/game-engine/testing";
import type { SeatInfo } from "@corpo/shared/client";
import PokerBoard from "./PokerBoard";
import { fmt } from "./Seat";

type Engine = typeof holdemEngine;
const seats = (n: number) => Array.from({ length: n }, (_, seat) => ({ seat, occupant: "bot", botName: `B${seat}`, connected: true }) as unknown as SeatInfo);
const table = (engine: Engine, n: number) => engine.create(pokerConfigSchema.parse({ startingChips: 1000, smallBlind: 5, bigBlind: 10 }), n, testCtx(n + 3));

function render(engine: Engine, state: PokerState, seat: number | null) {
  const view = engine.view(state, seat);
  const gameType = engine === omahaEngine ? "omaha" : "holdem";
  return renderToString(createElement(PokerBoard, { gameType, view, deadline: null, mySeat: seat, seats: seats(state.players.length), onAction: () => {} } as never));
}

const button = (html: string, kind: string) => html.match(new RegExp(`data-kind="${kind}"[^>]*>(.*?)</button>`))?.[1]?.replace(/<[^>]+>/g, " ") ?? null;

describe("poker table", () => {
  for (const [name, engine, holes] of [["Hold'em", holdemEngine, 2], ["Omaha", omahaEngine, 4]] as const) {
    it.each([2, 6, 10])(`${name}: a %i-player table shows the hero's cards and never anyone else's`, (n) => {
      const state = table(engine, n);
      const actor = state.toAct!;
      for (const seat of [actor, null]) {
        const html = render(engine, state, seat);
        expect(html).toContain(`data-variant="${engine === omahaEngine ? "omaha" : "holdem"}"`);
        if (seat !== null) {
          expect(state.players[seat]!.hole).toHaveLength(holes);
          for (const c of state.players[seat]!.hole) expect(html).toContain(`data-card="${c}"`);
        }
        for (let s = 0; s < n; s++) if (s !== seat) for (const c of state.players[s]!.hole) expect(html).not.toContain(`data-card="${c}"`);
      }
    });
  }

  it("offers only the legal actions, each with its amount", () => {
    const state = table(holdemEngine, 6);
    const seat = state.toAct!;
    const view = holdemEngine.view(state, seat);
    const html = render(holdemEngine, state, seat);
    // Preflop, first to act faces the big blind: fold, call 10, raise. No check.
    expect(view.you!.toCall).toBe(10);
    expect(button(html, "fold")).not.toBeNull();
    expect(button(html, "check")).toBeNull();
    expect(button(html, "call")).toContain(fmt(10));
    expect(button(html, "raise")).toContain(fmt(view.you!.raise!.min));
    // Sizing presets: min, fractions of the pot, pot and all-in (duplicates of the same amount merged).
    expect((html.match(/class="pk-preset"/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(html).toContain('type="range"');
  });

  it("shows the pot-limit maximum in Omaha and no Hi-Lo controls", () => {
    const state = table(omahaEngine, 4);
    const seat = state.toAct!;
    const view = omahaEngine.view(state, seat);
    expect(view.structure).toBe("pot_limit");
    const html = render(omahaEngine, state, seat);
    expect(html).toContain(fmt(view.you!.raise!.max));
    expect(html).toMatch(/class="pk-pill"/);
    expect(html.toLowerCase()).not.toContain("hi-lo");
  });

  it("gives a waiting player pre-actions instead of action buttons", () => {
    const state = table(holdemEngine, 6);
    const waiting = (state.toAct! + 1) % 6;
    const html = render(holdemEngine, state, waiting);
    expect(button(html, "fold")).toBeNull();
    expect(html).toMatch(/aria-pressed="false"/);
  });

  it("hides the betting panel from a player who is out of chips", () => {
    const state = structuredClone(table(holdemEngine, 3));
    const out = (state.toAct! + 1) % 3;
    Object.assign(state.players[out]!, { chips: 0, busted: true });
    expect(render(holdemEngine, state, out)).not.toContain('class="pk-panel"');
  });

  it("mirrors seats on the right half so their avatars face outwards", () => {
    const state = table(holdemEngine, 6);
    const html = render(holdemEngine, state, 0);
    expect((html.match(/data-edge="right"/g) ?? []).length).toBe(2);
    expect(html).not.toMatch(/data-bottom="true"[^>]*data-edge/);
  });

  it("draws a spectator's table without a betting panel", () => {
    const state = table(holdemEngine, 3);
    expect(render(holdemEngine, state, null)).not.toContain('class="pk-panel"');
  });
});
