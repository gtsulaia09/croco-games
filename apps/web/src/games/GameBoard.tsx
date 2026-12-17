import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from "react";
import type { GameType } from "@corpo/shared/client";
import { Spinner } from "../components/ui";
import type { BoardProps } from "./common";
import "./table.css";
import "./premium.css";
import "./bura.css";

/**
 * The server (or the local practice engine) is the source of truth for the view shape of each
 * game type; boards trust that contract and never use the view to decide legality.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBoard = BoardProps<any>;

// Each game's UI is a separate lazy chunk: only the selected game is downloaded.
const JokerBoard = lazy(() => import("./JokerBoard"));
const PokerBoard = lazy(() => import("./poker/PokerBoard"));

/** The board of every game type. A new game type does not compile until it has a board here. */
const BOARDS: Record<GameType, LazyExoticComponent<ComponentType<AnyBoard>>> = {
  joker: JokerBoard,
  japanese_joker: lazy(() => import("./JapaneseJokerBoard")),
  bura3: lazy(() => import("./Bura3Board")),
  bura5: lazy(() => import("./Bura5Board")),
  holdem: PokerBoard,
  omaha: PokerBoard,
  dominoes: lazy(() => import("./DominoesBoard")),
  backgammon: lazy(() => import("./BackgammonBoard")),
  phurti: lazy(() => import("./PhurtiBoard")),
  durak: lazy(() => import("./DurakBoard")),
  uno: lazy(() => import("./UnoBoard")),
  mafia: lazy(() => import("./MafiaBoard")),
};

export function GameBoard(input: BoardProps) {
  const props = input as AnyBoard;
  const Board = BOARDS[props.gameType];
  return (
    <Suspense fallback={<Spinner />}>
      <Board {...props} />
    </Suspense>
  );
}
