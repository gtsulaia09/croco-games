import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The page's one bar above a game (back, game name, sound, new game). A board's own status (whose
 * turn, the timer and the game facts) is drawn inside that bar, so a game has a single header.
 * Without a bar (tests, embeds) the status stays where the board renders it.
 */
export const GameBarSlot = createContext<HTMLElement | null>(null);

export function InGameBar({ children }: { children: ReactNode }) {
  const slot = useContext(GameBarSlot);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
