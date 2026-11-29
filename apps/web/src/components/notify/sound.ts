import type { NotificationDto } from "@croco/shared/client";

/**
 * Short notification chimes synthesised with Web Audio (no audio files). One shared AudioContext,
 * created lazily; browsers keep it suspended until the first user gesture, so we resume it on the
 * first pointer/key press. Each chime is a few oscillator notes of ~0.2 s — negligible CPU.
 */
type Ctor = typeof AudioContext;
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext) as Ctor | undefined;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  return ctx;
}

let unlockBound = false;
/** Lets the audio context start on the first user gesture (autoplay policy). */
export function bindAudioUnlock(): void {
  if (unlockBound || typeof window === "undefined") return;
  unlockBound = true;
  const unlock = () => {
    const c = context();
    if (c && c.state === "suspended") void c.resume().catch(() => undefined);
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

/** [frequency Hz, start offset s] per note. */
const CHIMES: Partial<Record<NotificationDto["kind"], Array<[number, number]>>> = {
  // Invitations: the brightest, a rising triad played twice.
  game_invitation: [
    [659.25, 0],
    [783.99, 0.1],
    [1046.5, 0.2],
    [783.99, 0.42],
    [1046.5, 0.52],
  ],
  friend_request: [
    [587.33, 0],
    [880, 0.12],
  ],
  announcement: [
    [523.25, 0],
    [659.25, 0.14],
    [783.99, 0.28],
  ],
  invitation_accepted: [
    [698.46, 0],
    [932.33, 0.1],
  ],
  friend_accepted: [
    [698.46, 0],
    [932.33, 0.1],
  ],
  match_started: [[880, 0]],
  match_completed: [
    [783.99, 0],
    [659.25, 0.12],
  ],
  room_joined: [[740, 0]],
};

export function hasChime(kind: NotificationDto["kind"]): boolean {
  return kind in CHIMES;
}

export function playChime(kind: NotificationDto["kind"]): void {
  const notes = CHIMES[kind];
  const c = notes && context();
  if (!notes || !c || c.state !== "running") return;
  const now = c.currentTime + 0.01;
  const master = c.createGain();
  master.gain.value = kind === "game_invitation" ? 0.11 : 0.075;
  master.connect(c.destination);
  for (const [freq, at] of notes) {
    const osc = c.createOscillator();
    const env = c.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0.0001, now + at);
    env.gain.exponentialRampToValueAtTime(1, now + at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.22);
    osc.connect(env).connect(master);
    osc.start(now + at);
    osc.stop(now + at + 0.25);
  }
  const end = Math.max(...notes.map(([, at]) => at)) + 0.3;
  setTimeout(() => master.disconnect(), end * 1000);
}
