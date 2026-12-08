import { BellRing, DoorOpen, Gamepad2, LogIn, Megaphone, Play, Trophy, UserCheck, UserPlus, Wifi, type LucideIcon } from "lucide-react";
import type { NotificationDto } from "@corpo/shared/client";
import type { TFunction } from "../../i18n";

export type NotifyTone = "invite" | "friend" | "success" | "info" | "match" | "announce" | "quiet";

export interface KindMeta {
  icon: LucideIcon;
  tone: NotifyTone;
  /** How long the toast stays (ms); paused while hovered, focused or while the tab is hidden. */
  durationMs: number;
}

const META: Record<NotificationDto["kind"], KindMeta> = {
  // Invitations wait for an answer: the most prominent and the longest-lived toast.
  game_invitation: { icon: Gamepad2, tone: "invite", durationMs: 15_000 },
  friend_request: { icon: UserPlus, tone: "friend", durationMs: 10_000 },
  friend_accepted: { icon: UserCheck, tone: "success", durationMs: 8_000 },
  friend_online: { icon: Wifi, tone: "quiet", durationMs: 4_000 },
  invitation_accepted: { icon: DoorOpen, tone: "success", durationMs: 8_000 },
  room_joined: { icon: LogIn, tone: "info", durationMs: 6_000 },
  match_started: { icon: Play, tone: "match", durationMs: 6_000 },
  match_completed: { icon: Trophy, tone: "match", durationMs: 8_000 },
  announcement: { icon: Megaphone, tone: "announce", durationMs: 12_000 },
};

export function kindMeta(kind: NotificationDto["kind"]): KindMeta {
  return META[kind] ?? { icon: BellRing, tone: "info", durationMs: 8_000 };
}

/** Kinds the server stores in D1 (count towards unread and can be marked as read). */
export const PERSISTED_KINDS = new Set<NotificationDto["kind"]>(["friend_request", "friend_accepted", "game_invitation", "invitation_accepted", "match_completed", "announcement"]);

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Where a click on the notification goes (null = stay). */
export function notificationTarget(n: NotificationDto): string | null {
  const roomId = str(n.data["roomId"]);
  switch (n.kind) {
    case "game_invitation":
    case "announcement":
      return "/notifications";
    case "friend_request":
    case "friend_accepted":
    case "friend_online":
      return "/friends";
    case "invitation_accepted":
    case "room_joined":
    case "match_started":
    case "match_completed":
      return /^r_[A-Za-z0-9]{16,32}$/.test(roomId) ? `/room/${roomId}` : null;
    default:
      return null;
  }
}

/** One-line headline and body for toasts, OS notifications and the notification list. */
export function notificationText(n: NotificationDto, t: TFunction): { title: string; body: string } {
  if (n.kind === "announcement") return { title: str(n.data["title"]) || t("notify.kinds.announcement"), body: str(n.data["text"]) };
  return {
    title: t(`notify.kinds.${n.kind}`),
    body: t(`notifications.kinds.${n.kind}`, { name: n.actor?.username ?? "", room: str(n.data["roomName"]), placement: str(n.data["placement"]), title: str(n.data["title"]) }),
  };
}
