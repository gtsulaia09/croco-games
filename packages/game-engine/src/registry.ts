import type { GameType } from "@corpo/shared";
import { erasedEngine, type GameEngine } from "./core/engine";

/**
 * Lazy engine loaders. The web app imports only the engine of the selected game (code
 * splitting); the Worker imports `allEngines` eagerly.
 */
export const engineLoaders: Record<GameType, () => Promise<GameEngine>> = {
  joker: () => import("./games/joker").then((m) => erasedEngine(m.jokerEngine)),
  japanese_joker: () => import("./games/japanese_joker").then((m) => erasedEngine(m.japaneseJokerEngine)),
  bura3: () => import("./games/bura3").then((m) => erasedEngine(m.bura3Engine)),
  bura5: () => import("./games/bura5").then((m) => erasedEngine(m.bura5Engine)),
  holdem: () => import("./games/poker").then((m) => erasedEngine(m.holdemEngine)),
  omaha: () => import("./games/poker").then((m) => erasedEngine(m.omahaEngine)),
  dominoes: () => import("./games/dominoes").then((m) => erasedEngine(m.dominoesEngine)),
  backgammon: () => import("./games/backgammon").then((m) => erasedEngine(m.backgammonEngine)),
  phurti: () => import("./games/phurti").then((m) => erasedEngine(m.phurtiEngine)),
  durak: () => import("./games/durak").then((m) => erasedEngine(m.durakEngine)),
  uno: () => import("./games/uno").then((m) => erasedEngine(m.unoEngine)),
  mafia: () => import("./games/mafia").then((m) => erasedEngine(m.mafiaEngine)),
};

export function loadEngine(type: GameType): Promise<GameEngine> {
  return engineLoaders[type]();
}
