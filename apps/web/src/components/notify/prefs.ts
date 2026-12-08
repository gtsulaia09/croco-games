import { create } from "zustand";

/**
 * Per-device notification preferences (sound, desktop alerts), kept in localStorage. Storage can be
 * blocked (private mode): the defaults then apply for this visit.
 */
const SOUND_KEY = "corpo.notify.sound";
const DESKTOP_KEY = "corpo.notify.desktop";

function read(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
}

function write(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // Not persisted; the choice still applies until the page is closed.
  }
}

export type DesktopSupport = "unsupported" | "denied" | "default" | "granted";

export function desktopSupport(): DesktopSupport {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

interface NotifyPrefs {
  sound: boolean;
  /** The user opted in from the button; the browser permission must also be "granted". */
  desktop: boolean;
  setSound(on: boolean): void;
  setDesktop(on: boolean): void;
}

export const useNotifyPrefs = create<NotifyPrefs>((set) => ({
  sound: read(SOUND_KEY, true),
  desktop: read(DESKTOP_KEY, false),
  setSound(on) {
    write(SOUND_KEY, on);
    set({ sound: on });
  },
  setDesktop(on) {
    write(DESKTOP_KEY, on);
    set({ desktop: on });
  },
}));

/** Asks the browser for permission — only ever called from a click on the opt-in button. */
export async function enableDesktopAlerts(): Promise<DesktopSupport> {
  if (desktopSupport() === "unsupported") return "unsupported";
  const result = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  useNotifyPrefs.getState().setDesktop(result === "granted");
  return result;
}
