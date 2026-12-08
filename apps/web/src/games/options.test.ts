import { describe, expect, it } from "vitest";
import { allEngines } from "@corpo/game-engine";
import { DEFAULT_STRUCTURE } from "@corpo/game-engine/games/poker";
import { GAME_OPTIONS, defaultOptions } from "./options";

/**
 * Rules audit (docs/games/RULES_AUDIT.md): every option the room form offers must be a value the
 * server's engine accepts, and the form's defaults must be the engine's own defaults — otherwise
 * the lobby would show a rule the server does not play.
 */
describe("room options match the engine configuration", () => {
  for (const [game, specs] of Object.entries(GAME_OPTIONS)) {
    const engine = allEngines[game as keyof typeof allEngines]!;
    const baseline = defaultOptions(game as keyof typeof GAME_OPTIONS);

    it(`${game}: every offered value is accepted by the server`, () => {
      for (const spec of specs) {
        const values = spec.kind === "select" ? spec.options : spec.kind === "boolean" ? [true, false] : [spec.min, spec.max, spec.default];
        for (const value of values) {
          const config = { ...baseline, [spec.key]: value };
          // Poker: a big blind at the top of its range needs a matching buy-in (checked by the form).
          if (game === "holdem" || game === "omaha") Object.assign(config, { startingChips: 100_000, smallBlind: Math.min(Number(config["smallBlind"]), Number(config["bigBlind"])) });
          const parsed = engine.configSchema.safeParse(config);
          expect(parsed.success, `${game}.${spec.key} = ${String(value)}: ${parsed.success ? "" : parsed.error.message}`).toBe(true);
        }
      }
    });

    it(`${game}: the form's defaults are the engine's defaults`, () => {
      const engineDefaults = engine.configSchema.parse({}) as Record<string, unknown>;
      // Poker leaves `bettingStructure` unset in the schema; the engine then plays its per-variant default.
      if (game === "holdem" || game === "omaha") engineDefaults["bettingStructure"] ??= DEFAULT_STRUCTURE[game];
      for (const spec of specs) expect(baseline[spec.key], `${game}.${spec.key}`).toEqual(engineDefaults[spec.key]);
    });
  }
});
