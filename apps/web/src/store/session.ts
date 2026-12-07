import { create } from "zustand";
import type { MeResponse, NotificationDto, PresenceStatus, ServerLobbyMessage } from "@croco/shared/client";
import { ApiError, clearStepUp, get } from "../lib/api";
import { backendConfigured } from "../lib/config";
import { onAuthChange, signOutFirebase } from "../lib/firebase";
import { TicketSocket } from "../lib/socket";
import { useLocale } from "../i18n";

export type SessionStatus = "loading" | "unconfigured" | "signedOut" | "needsVerification" | "needsProfile" | "ready" | "suspended" | "error";

interface SessionState {
  status: SessionStatus;
  email: string | null;
  provider: string | null;
  me: MeResponse | null;
  /** Why the account could not be loaded (status "error"), for the message shown instead of the lobby. */
  loadError: unknown;
  unread: number;
  liveNotifications: NotificationDto[];
  presence: Record<string, PresenceStatus>;
  init(): Promise<void>;
  refresh(): Promise<void>;
  signOut(): Promise<void>;
  bumpUnread(delta: number): void;
  dismissLive(id: string): void;
}

let lobby: TicketSocket<ServerLobbyMessage> | null = null;
let started = false;

/** Kinds the server stores (they count as unread; the others are live-only). */
const COUNTED_KINDS = new Set<NotificationDto["kind"]>(["friend_request", "friend_accepted", "game_invitation", "invitation_accepted", "match_completed", "announcement"]);

type NotificationListener = (n: NotificationDto) => void;
const listeners = new Set<NotificationListener>();
/** Called once for every notification that arrives live (sound, desktop alerts). Returns an unsubscribe. */
export function onLiveNotification(fn: NotificationListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function startLobby(set: (p: Partial<SessionState>) => void, getState: () => SessionState): void {
  if (lobby) return;
  lobby = new TicketSocket<ServerLobbyMessage>(
    "/api/lobby/ticket",
    "/api/lobby/ws",
    (msg) => {
      if (msg.type === "hello") set({ unread: msg.unread });
      if (msg.type === "notification") {
        const st = getState();
        const n = msg.notification;
        if (st.liveNotifications.some((x) => x.id === n.id)) return;
        set({ liveNotifications: [n, ...st.liveNotifications].slice(0, 6), unread: st.unread + (COUNTED_KINDS.has(n.kind) ? 1 : 0) });
        for (const fn of listeners) {
          try {
            fn(n);
          } catch {
            // A failing listener (sound, desktop alert) must not break the lobby socket.
          }
        }
      }
      if (msg.type === "presence") set({ presence: { ...getState().presence, [msg.userId]: msg.status } });
    },
    () => undefined,
  );
  void lobby.connect();
  // Report "away" when the tab is hidden for a while (presence status).
  document.addEventListener("visibilitychange", () => {
    lobby?.send({ type: "presence.set", status: document.hidden ? "away" : "online" });
  });
}

function stopLobby(): void {
  lobby?.close();
  lobby = null;
}

export const useSession = create<SessionState>((set, getState) => ({
  status: backendConfigured ? "loading" : "unconfigured",
  email: null,
  provider: null,
  me: null,
  loadError: null,
  unread: 0,
  liveNotifications: [],
  presence: {},

  async init() {
    if (!backendConfigured || started) return;
    started = true;
    await onAuthChange(async (user) => {
      if (!user) {
        stopLobby();
        clearStepUp();
        set({ status: "signedOut", me: null, email: null, provider: null });
        return;
      }
      const provider = user.isAnonymous ? "anonymous" : (user.providerData[0]?.providerId ?? "password");
      set({ email: user.email, provider });
      if (provider === "password" && !user.emailVerified) {
        set({ status: "needsVerification" });
        return;
      }
      await getState().refresh();
    });
  },

  async refresh() {
    try {
      const me = await get<MeResponse>("/api/me");
      set({ me, loadError: null, status: me.profile ? "ready" : "needsProfile" });
      if (me.profile) {
        if (me.profile.locale !== useLocale.getState().locale) useLocale.getState().setLocale(me.profile.locale);
        startLobby(set, getState);
      }
    } catch (e) {
      if (e instanceof ApiError && e.code === "account_suspended") set({ status: "suspended" });
      else if (e instanceof ApiError && (e.code === "session_revoked" || e.code === "unauthenticated")) {
        // A sign-in the server no longer accepts: back to the login screen.
        await getState().signOut();
      } else set({ status: "error", loadError: e });
    }
  },

  async signOut() {
    stopLobby();
    clearStepUp();
    try {
      await signOutFirebase();
    } catch {
      // Firebase could not be reached: this tab still shows the login screen rather than a dead end.
    }
    set({ status: "signedOut", me: null, email: null, provider: null, loadError: null });
  },

  bumpUnread(delta) {
    set({ unread: Math.max(0, getState().unread + delta) });
  },

  dismissLive(id) {
    set({ liveNotifications: getState().liveNotifications.filter((n) => n.id !== id) });
  },
}));
