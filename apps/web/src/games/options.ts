import type { GameType } from "@corpo/shared/client";
import { backgammonOptions } from "./gameOptions/backgammon";
import { bura3Options } from "./gameOptions/bura3";
import { bura5Options } from "./gameOptions/bura5";
import { dominoesOptions } from "./gameOptions/dominoes";
import { japaneseJokerOptions } from "./gameOptions/japanese_joker";
import { jokerOptions } from "./gameOptions/joker";
import { phurtiOptions } from "./gameOptions/phurti";
import { durakOptions } from "./gameOptions/durak";
import { unoOptions } from "./gameOptions/uno";
import { mafiaOptions } from "./gameOptions/mafia";
import { holdemOptions, omahaOptions } from "./gameOptions/poker";
import type { OptionSpec } from "./gameOptions/types";

export type { OptionSpec } from "./gameOptions/types";
export {
  JOKER_KHISHTI,
  JOKER_NINE_TRUMP,
  JOKER_PREMIA,
  type JokerKhishti,
  type JokerNineTrump,
  type JokerPremia,
} from "./gameOptions/joker";

/** Room options per game; each game owns its list in ./gameOptions/<game>.ts. */
export const GAME_OPTIONS: Record<GameType, OptionSpec[]> = {
  joker: jokerOptions,
  japanese_joker: japaneseJokerOptions,
  bura3: bura3Options,
  bura5: bura5Options,
  holdem: holdemOptions,
  omaha: omahaOptions,
  dominoes: dominoesOptions,
  backgammon: backgammonOptions,
  phurti: phurtiOptions,
  durak: durakOptions,
  uno: unoOptions,
  mafia: mafiaOptions,
};

export function defaultOptions(game: GameType): Record<string, unknown> {
  return Object.fromEntries(GAME_OPTIONS[game].map((o) => [o.key, o.default]));
}
