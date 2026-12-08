/**
 * Room voice chat state for the UI. Lives outside React so voice levels (10×/s) re-render only the
 * voice controls, never the game board, and so the session survives the chat window closing.
 *
 * Rules: joining is listen-only; the microphone is switched on only by the player (never
 * automatically, also not after an automatic reconnect); leaving the room page, signing out or the
 * server ending the session stops every track.
 */
import { create } from "zustand";
import type { VoiceRights, VoiceRoomState } from "@corpo/shared/client";
import { useSession } from "../store/session";
import type { VoiceConnection, VoiceQuality, VoiceSession, VoiceSignaling } from "./types";

export type VoiceMode = "open" | "ptt";

export interface VoicePrefs {
  inputId: string | null;
  outputId: string | null;
  cameraId: string | null;
  mode: VoiceMode;
  /** KeyboardEvent.code held for push-to-talk. */
  pttKey: string;
  noiseSuppression: boolean;
  /** Per-participant playback volume (0..2), by user id. */
  volumes: Record<string, number>;
  /** Participants muted for me only. */
  localMuted: string[];
}

const PREFS_KEY = "corpo.voice.prefs";
const DEFAULT_PREFS: VoicePrefs = { inputId: null, outputId: null, cameraId: null, mode: "open", pttKey: "KeyV", noiseSuppression: true, volumes: {}, localMuted: [] };

export function loadPrefs(): VoicePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<VoicePrefs> | null;
    if (!raw || typeof raw !== "object") return { ...DEFAULT_PREFS };
    return {
      inputId: typeof raw.inputId === "string" ? raw.inputId : null,
      outputId: typeof raw.outputId === "string" ? raw.outputId : null,
      cameraId: typeof raw.cameraId === "string" ? raw.cameraId : null,
      mode: raw.mode === "ptt" ? "ptt" : "open",
      pttKey: typeof raw.pttKey === "string" && /^[A-Za-z0-9]{2,20}$/.test(raw.pttKey) ? raw.pttKey : DEFAULT_PREFS.pttKey,
      noiseSuppression: raw.noiseSuppression !== false,
      volumes: raw.volumes && typeof raw.volumes === "object" ? Object.fromEntries(Object.entries(raw.volumes).filter(([, v]) => typeof v === "number").slice(0, 200)) : {},
      localMuted: Array.isArray(raw.localMuted) ? raw.localMuted.filter((x): x is string => typeof x === "string").slice(0, 200) : [],
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(p: VoicePrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: settings last for this page only */
  }
}

export type VoiceStatus = "idle" | "joining" | VoiceConnection;

interface VoiceState {
  roomId: string | null;
  myUserId: string | null;
  room: VoiceRoomState | null;
  rights: VoiceRights | null;
  status: VoiceStatus;
  /** Last error / end reason to show (an i18n key under voice.errors). */
  error: string | null;
  /** Reconnected automatically: the microphone was left off. */
  rejoined: boolean;
  /** The audio output is suspended by the browser: nothing is heard until the player taps / clicks. */
  audioBlocked: boolean;
  micOn: boolean;
  /** The player's camera switch (the camera only runs while someone can see them). */
  camOn: boolean;
  /** Received cameras, by user id. */
  videos: Record<string, MediaStream>;
  /** Own camera preview. */
  localVideo: MediaStream | null;
  /**
   * Whether anyone can hear me right now (the server's zones). False e.g. for a citizen at night:
   * microphone and camera are paused, and resume by themselves when the day comes.
   */
  transmitting: boolean;
  /** Where my voice goes right now ("public", "mafia", "dead", "breakout:…"), or null. */
  zone: string | null;
  deafened: boolean;
  pttHeld: boolean;
  quality: VoiceQuality;
  localLevel: number;
  levels: Record<string, number>;
  prefs: VoicePrefs;
  bind(roomId: string, myUserId: string, signaling: VoiceSignaling): void;
  unbind(): void;
  setRoom(room: VoiceRoomState | null, rights: VoiceRights | null): void;
  join(): Promise<void>;
  leave(): void;
  toggleMic(): Promise<void>;
  toggleCam(): Promise<void>;
  setPtt(held: boolean): Promise<void>;
  setDeafened(deafened: boolean): void;
  setPrefs(patch: Partial<VoicePrefs>): void;
  setVolume(userId: string, volume: number): void;
  toggleLocalMute(userId: string): void;
  moderate(userId: string, action: "mute" | "unmute" | "remove"): void;
  roomSwitch(patch: { enabled?: boolean; spectators?: boolean; video?: boolean }): void;
  clearError(): void;
  /** Resume a blocked audio output (from a click). */
  resumeAudio(): void;
}

let signaling: VoiceSignaling | null = null;
let session: VoiceSession | null = null;
let audioCtx: AudioContext | null = null;
let rejoinTimer: ReturnType<typeof setTimeout> | null = null;
let rejoinAttempts = 0;
/** Ends reported by the session itself that need no reaction (we asked for them). */
let expectEnd = false;
/**
 * The microphone was on when the connection dropped: an automatic rejoin switches it back on (the
 * player's own choice in this call; the browser permission was already given). Never for
 * push-to-talk, a first join, or a player muted by the table.
 */
let restoreMic = false;

const NO_REJOIN = new Set(["removed", "quota", "disabled", "room_disabled", "not_allowed", "closed"]);
/** Why the session ended → the message to show (null = none). */
const END_MESSAGE: Record<string, string | null> = {
  left: null,
  closed: null,
  replaced: null,
  removed: "voice_removed",
  quota: "voice_quota",
  disabled: "voice_disabled",
  room_disabled: "voice_room_disabled",
  not_allowed: "voice_not_allowed",
  error: "voice_connection_lost",
};

function newAudioContext(): AudioContext | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctor ? new Ctor({ latencyHint: "interactive" }) : null;
  } catch {
    return null;
  }
}

/**
 * Ends the session. `keepAudio` keeps the AudioContext for an automatic rejoin: a context created
 * outside a click starts suspended (Safari/iOS, often Chrome), so the rejoined call would be silent.
 */
function teardown(keepAudio = false): void {
  if (rejoinTimer) clearTimeout(rejoinTimer);
  rejoinTimer = null;
  const s = session;
  session = null;
  if (s) {
    expectEnd = true;
    s.leave(true);
    expectEnd = false;
  }
  if (!keepAudio) {
    restoreMic = false;
    void audioCtx?.close().catch(() => undefined);
    audioCtx = null;
  }
  removePttKeys();
}

// ── push-to-talk keys (window-level, so they work while the chat window is closed) ──
let pttKeysOn = false;
function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable));
}
function onKeyDown(e: KeyboardEvent): void {
  const st = useVoice.getState();
  if (e.code !== st.prefs.pttKey || e.repeat || isTyping(e)) return;
  e.preventDefault();
  void st.setPtt(true);
}
function onKeyUp(e: KeyboardEvent): void {
  const st = useVoice.getState();
  if (e.code !== st.prefs.pttKey) return;
  void st.setPtt(false);
}
function onBlur(): void {
  void useVoice.getState().setPtt(false);
}
function addPttKeys(): void {
  if (pttKeysOn) return;
  pttKeysOn = true;
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
}
function removePttKeys(): void {
  if (!pttKeysOn) return;
  pttKeysOn = false;
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("keyup", onKeyUp);
  window.removeEventListener("blur", onBlur);
}

export const useVoice = create<VoiceState>((set, get) => {
  const idle = {
    status: "idle" as VoiceStatus,
    micOn: false,
    camOn: false,
    videos: {} as Record<string, MediaStream>,
    localVideo: null as MediaStream | null,
    pttHeld: false,
    quality: "unknown" as VoiceQuality,
    localLevel: 0,
    levels: {},
    audioBlocked: false,
  };

  /** Applies the server's zone to the session: nobody may hear me → pause mic and camera. */
  function applyZone(): void {
    const st = get();
    const speak = st.room?.self ? st.room.self.speak : "public";
    const allowed = speak !== null;
    if (st.zone !== speak || st.transmitting !== allowed) set({ zone: speak, transmitting: allowed });
    void session?.setTransmit(allowed);
  }

  /** Remember whether to switch the microphone back on after an automatic rejoin. */
  function rememberMic(): void {
    const st = get();
    const me = st.room?.participants.find((p) => p.userId === st.myUserId);
    restoreMic = st.micOn && st.prefs.mode !== "ptt" && !me?.serverMuted;
  }

  async function start(auto: boolean): Promise<void> {
    const st = get();
    if (!signaling || !st.myUserId || session) return;
    // Created inside the click (iOS/Safari allow audio only from a user gesture).
    audioCtx ??= newAudioContext();
    void audioCtx?.resume().catch(() => undefined);
    set({ status: "joining", error: null, rejoined: auto });
    const { createCloudflareVoiceSession } = await import("./cloudflare");
    if (!signaling || session || get().status !== "joining") return;
    const prefs = get().prefs;
    const s = createCloudflareVoiceSession({
      signaling,
      deps: {
        createPeerConnection: (cfg) => new RTCPeerConnection(cfg),
        getUserMedia: (c) => navigator.mediaDevices.getUserMedia(c),
        audioContext: audioCtx,
        createAudioElement: () => (typeof Audio === "function" ? new Audio() : null),
      },
      events: {
        connection: (c) => {
          if (session === s) set({ status: c });
        },
        quality: (q) => {
          if (session === s) set({ quality: q });
        },
        levels: (local, remote) => {
          if (session === s) set({ localLevel: local, levels: remote });
        },
        micError: (code) => {
          if (session === s) set({ error: `mic_${code}`, micOn: false });
        },
        audio: (blocked) => {
          if (session === s) set({ audioBlocked: blocked });
        },
        videos: (streams) => {
          if (session === s) set({ videos: streams });
        },
        localVideo: (stream) => {
          if (session === s) set({ localVideo: stream });
        },
        camError: (code) => {
          if (session === s) set({ error: `cam_${code}`, camOn: false });
        },
        ended: (reason) => {
          if (session !== s || expectEnd) return;
          if (!NO_REJOIN.has(reason)) rememberMic();
          else restoreMic = false;
          session = null;
          removePttKeys();
          set({ ...idle, error: END_MESSAGE[reason] ?? "voice_connection_lost" });
          if (!NO_REJOIN.has(reason)) scheduleRejoin();
        },
      },
      inputDeviceId: prefs.inputId,
      outputDeviceId: prefs.outputId,
      cameraDeviceId: prefs.cameraId,
      noiseSuppression: prefs.noiseSuppression,
      volumes: prefs.volumes,
      localMuted: prefs.localMuted,
    });
    session = s;
    try {
      await s.join();
      if (session !== s) return;
      rejoinAttempts = 0;
      s.setDeafened(get().deafened);
      if (get().prefs.mode === "ptt") addPttKeys();
      applyZone();
      const room = get().room;
      if (room) s.sync(room.participants, get().myUserId!);
      // An automatic rejoin puts the microphone back the way the player had it.
      const wantMic = auto && restoreMic;
      restoreMic = false;
      if (wantMic) {
        try {
          await s.setMic(true);
        } catch {
          /* stays off; the panel shows the "reconnected, mic off" hint */
        }
        if (session === s) set({ micOn: s.micOn, rejoined: !s.micOn });
      }
    } catch (e) {
      if (session !== s) return;
      session = null;
      expectEnd = true;
      s.leave(false);
      expectEnd = false;
      const code = (e as { code?: string }).code ?? "voice_failed";
      set({ ...idle, error: code });
      if (auto && (code === "timeout" || code === "voice_failed")) scheduleRejoin();
    }
  }

  function scheduleRejoin(): void {
    if (rejoinTimer || rejoinAttempts >= 5 || !signaling) return;
    rejoinAttempts += 1;
    const delay = Math.min(15_000, 1500 * 2 ** (rejoinAttempts - 1));
    set({ status: "reconnecting" });
    rejoinTimer = setTimeout(() => {
      rejoinTimer = null;
      void start(true);
    }, delay);
  }

  return {
    roomId: null,
    myUserId: null,
    room: null,
    rights: null,
    ...idle,
    error: null,
    rejoined: false,
    deafened: false,
    transmitting: true,
    zone: "public",
    prefs: loadPrefs(),

    bind(roomId, myUserId, sig) {
      if (get().roomId !== roomId || get().myUserId !== myUserId) {
        teardown();
        rejoinAttempts = 0;
        set({ ...idle, roomId, myUserId, room: null, rights: null, error: null, rejoined: false });
      }
      signaling = sig;
    },

    unbind() {
      teardown();
      signaling = null;
      set({ ...idle, roomId: null, myUserId: null, room: null, rights: null, error: null, rejoined: false });
    },

    setRoom(room, rights) {
      const prev = get();
      set({ room, rights });
      if (!room) {
        if (session) teardown();
        set({ ...idle });
        return;
      }
      const me = prev.myUserId;
      applyZone();
      if (session && me) {
        session.sync(room.participants, me);
        if (session.micOn !== get().micOn) set({ micOn: session.micOn });
        if (session.camOn !== get().camOn) set({ camOn: session.camOn });
        // The server lost our session (e.g. the room socket reconnected): join again, mic off.
        const listed = room.participants.some((p) => p.userId === me);
        if (!listed && (prev.status === "connected" || prev.status === "reconnecting") && prev.room?.participants.some((p) => p.userId === me)) {
          rememberMic();
          teardown(true);
          set({ ...idle });
          if (!room.blocked) scheduleRejoin();
        }
      }
    },

    join: () => {
      rejoinAttempts = 0;
      return start(false);
    },

    leave() {
      teardown();
      set({ ...idle, error: null, rejoined: false });
    },

    async toggleMic() {
      const s = session;
      if (!s) return;
      const on = !s.micOn;
      set({ error: null, rejoined: false });
      try {
        await s.setMic(on);
      } catch (e) {
        set({ error: (e as { code?: string }).code ?? "voice_failed" });
      }
      set({ micOn: s.micOn });
    },

    async toggleCam() {
      const s = session;
      if (!s) return;
      const on = !s.camOn;
      set({ error: null });
      try {
        await s.setCamera(on);
      } catch (e) {
        set({ error: (e as { code?: string }).code ?? "voice_failed" });
      }
      set({ camOn: s.camOn });
    },

    async setPtt(held) {
      const s = session;
      if (!s || get().prefs.mode !== "ptt" || get().pttHeld === held) return;
      set({ pttHeld: held });
      try {
        await s.setMic(held);
      } catch (e) {
        set({ error: (e as { code?: string }).code ?? "voice_failed" });
      }
      set({ micOn: s.micOn });
    },

    setDeafened(deafened) {
      set({ deafened });
      session?.setDeafened(deafened);
    },

    setPrefs(patch) {
      const prefs = { ...get().prefs, ...patch };
      set({ prefs });
      savePrefs(prefs);
      if (patch.inputId !== undefined) void session?.setInputDevice(patch.inputId);
      if (patch.outputId !== undefined) void session?.setOutputDevice(patch.outputId);
      if (patch.cameraId !== undefined) void session?.setCameraDevice(patch.cameraId);
      if (patch.mode !== undefined && session) {
        if (patch.mode === "ptt") {
          addPttKeys();
          void session.setMic(false).then(() => set({ micOn: false, pttHeld: false }));
        } else removePttKeys();
      }
    },

    setVolume(userId, volume) {
      get().setPrefs({ volumes: { ...get().prefs.volumes, [userId]: volume } });
      session?.setParticipantVolume(userId, volume);
    },

    toggleLocalMute(userId) {
      const muted = get().prefs.localMuted.includes(userId);
      get().setPrefs({ localMuted: muted ? get().prefs.localMuted.filter((u) => u !== userId) : [...get().prefs.localMuted, userId] });
      session?.setParticipantMuted(userId, !muted);
    },

    moderate(userId, action) {
      signaling?.send({ type: "voice.moderate", userId, action });
    },

    roomSwitch(patch: { enabled?: boolean; spectators?: boolean; video?: boolean }) {
      signaling?.send({ type: "voice.room", ...patch });
    },

    clearError() {
      set({ error: null, rejoined: false });
    },

    resumeAudio() {
      void audioCtx?.resume().catch(() => undefined);
      void session?.resumeAudio();
    },
  };
});

// Signing out ends voice (tracks stopped, server told).
useSession.subscribe((s, prev) => {
  if (prev.me && !s.me) useVoice.getState().unbind();
});

