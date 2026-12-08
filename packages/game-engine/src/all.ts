/** Eager registry for the server (Worker / Durable Objects). */
import type { GameType } from "@corpo/shared";
import { erasedEngine, type GameEngine } from "./core/engine";
import { backgammonEngine } from "./games/backgammon";
import { bura3Engine } from "./games/bura3";
import { bura5Engine } from "./games/bura5";
import { dominoesEngine } from "./games/dominoes";
import { durakEngine } from "./games/durak";
import { unoEngine } from "./games/uno";
import { mafiaEngine } from "./games/mafia";
import { japaneseJokerEngine } from "./games/japanese_joker";
import { jokerEngine } from "./games/joker";
import { phurtiEngine } from "./games/phurti";
import { holdemEngine, omahaEngine } from "./games/poker";

export const allEngines: Record<GameType, GameEngine> = {
  joker: erasedEngine(jokerEngine),
  japanese_joker: erasedEngine(japaneseJokerEngine),
  bura3: erasedEngine(bura3Engine),
  bura5: erasedEngine(bura5Engine),
  holdem: erasedEngine(holdemEngine),
  omaha: erasedEngine(omahaEngine),
  dominoes: erasedEngine(dominoesEngine),
  backgammon: erasedEngine(backgammonEngine),
  phurti: erasedEngine(phurtiEngine),
  durak: erasedEngine(durakEngine),
  uno: erasedEngine(unoEngine),
  mafia: erasedEngine(mafiaEngine),
};
