import { createContext, useContext, useEffect, type ReactNode } from "react";
import { MessageSquare } from "lucide-react";
import { useT } from "../../i18n";

/**
 * The in-game chat launcher. The page around a board (a room or practice) provides it and shows
 * a "ჩატი" button with the unread count in its own top bar, which opens the chat window.
 */
export interface GameChatLauncher {
  open: boolean;
  unread: number;
  toggle(): void;
}

export const GameChatContext = createContext<GameChatLauncher | null>(null);

export function useGameChatLauncher(): GameChatLauncher | null {
  return useContext(GameChatContext);
}

export function UnreadBadge({ n }: { n: number }) {
  if (n <= 0) return null;
  return <span className="pchat-badge">{n > 99 ? "99+" : n}</span>;
}

/**
 * The chat button of a game's top bar (practice bar / room header). It lives in the bar — never
 * floating over the table — so it can not cover cards or controls at any screen size. The label
 * hides on narrow bars; the unread count stays as a badge on the icon.
 */
export function GameChatButton({ className = "" }: { className?: string }) {
  const t = useT();
  const chat = useGameChatLauncher();
  if (!chat) return null;
  const label = chat.unread > 0 ? `${t("chat.open")} (${chat.unread})` : t("chat.open");
  return (
    <button
      type="button"
      className={`gchat-btn ${className}`}
      data-unread={chat.unread > 0 ? "true" : "false"}
      data-open={chat.open ? "true" : "false"}
      onClick={chat.toggle}
      aria-expanded={chat.open}
      aria-label={label}
      title={t("chat.title")}
    >
      <MessageSquare size={16} aria-hidden="true" />
      <span className="gchat-btn-label">{t("chat.title")}</span>
      <UnreadBadge n={chat.unread} />
    </button>
  );
}

/**
 * The chat window over the table: a floating panel on wide screens, a bottom sheet on phones. It
 * does not block the game — players keep playing while it is open. Escape closes it.
 */
export function ChatWindow({ open, onClose, children }: { open: boolean; onClose(): void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="pchat-window" role="complementary">
      {children}
    </div>
  );
}
