import { useEffect, useRef } from "react";
import { cuesFor, type CueFn } from "./cues";
import { bindSoundUnlock, playSound } from "./player";

/**
 * Plays a board's sounds from its view updates: each new view is compared with the previous one
 * (never on the first render, so opening or reconnecting to a table is silent). Boards pass a
 * module-level cue function, so the comparison runs only when the view changes.
 */
export function useGameSounds<V>(view: V, mySeat: number | null, cues: CueFn<V>): void {
  const prev = useRef<V | null>(null);

  useEffect(() => bindSoundUnlock(), []);

  useEffect(() => {
    const before = prev.current;
    prev.current = view;
    if (before === null || before === view) return;
    for (const cue of cuesFor(cues, before, view, mySeat)) playSound(cue.sound, cue.delay ? { delay: cue.delay } : undefined);
  }, [view, mySeat, cues]);
}
