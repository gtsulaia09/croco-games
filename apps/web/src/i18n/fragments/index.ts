import type { FragmentPair } from "../merge";
import { backgammon } from "./backgammon";
import { bura3 } from "./bura3";
import { bura5 } from "./bura5";
import { dominoes } from "./dominoes";
import { durak } from "./durak";
import { uno } from "./uno";
import { mafia } from "./mafia";
import { japanese_joker } from "./japanese_joker";
import { joker } from "./joker";
import { phurti } from "./phurti";
import { platform } from "./platform";
import { poker } from "./poker";
import { room } from "./room";
import { staff } from "./staff";
import { voice } from "./voice";
import { tableSocial } from "./tableSocial";

/**
 * Per-area dictionary fragments, merged in this order over the base dictionaries. Each game owns
 * its file, so games can change their own text independently.
 */
export const FRAGMENTS: readonly FragmentPair[] = [joker, japanese_joker, bura3, bura5, poker, dominoes, backgammon, phurti, durak, uno, mafia, platform, room, staff, voice, tableSocial];
