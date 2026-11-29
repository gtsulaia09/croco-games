import type { BackgammonView, LongNardiView, ShortView } from "@croco/game-engine/games/backgammon";
import type { BoardProps } from "./common";
import LongNardiBoard from "./backgammonLong";
import ShortBackgammonBoard from "./backgammonShort";

/**
 * Game id "backgammon": International Backgammon and Georgian Nardi share the short board with
 * hitting, the bar and the doubling cube; Long Nardi keeps its own board. Views saved before the
 * variant existed carry no `variant` and are Long Nardi.
 */
export default function BackgammonBoard(props: BoardProps<BackgammonView>) {
  const variant = (props.view as { variant?: string }).variant ?? "long";
  if (variant === "long") return <LongNardiBoard {...(props as BoardProps<LongNardiView>)} />;
  return <ShortBackgammonBoard {...(props as BoardProps<ShortView>)} />;
}
