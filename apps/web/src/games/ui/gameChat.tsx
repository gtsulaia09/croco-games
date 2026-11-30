import { createContext, useContext, useEffect, type ReactNode } from "react";
import { MessageSquare, X } from "lucide-react";
import { useT } from "../../i18n";

/**
 * The in-game chat launcher. The page around a board (a room or practice) provides it; the
 * floating chat button (`GameChatDock`) at the bottom-right corner opens the chat window.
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
 * A chat button for a top bar (kept for pages that want one; rooms and practice use the floating
 * `GameChatDock` instead). The label hides on narrow bars; the unread count stays as a badge.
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
 * The floating chat button, fixed at the bottom-right corner of a table page (above the
 * safe-area inset), with the unread count and room for other quick controls (voice). It never
 * covers the board: `GameStage` keeps a free band under the board on screens where the button
 * would sit over the hand (see `--fab-reserve` in styles.css), and while the chat window is open
 * the dock moves above the window and the button closes it. Icon-only on narrow screens.
 */
export function GameChatDock({ children, overWindow = true }: { children?: ReactNode; /** false: "open" is not the floating window (waiting room column). */ overWindow?: boolean }) {
  const t = useT();
  const chat = useGameChatLauncher();
  if (!chat) return null;
  const label = chat.open ? t("chat.close") : chat.unread > 0 ? `${t("chat.open")} (${chat.unread})` : t("chat.open");
  return (
    <div className="gchat-dock" data-open={chat.open && overWindow ? "true" : "false"}>
      {children}
      <button
        type="button"
        className="gchat-fab"
        data-unread={chat.unread > 0 && !chat.open ? "true" : "false"}
        data-open={chat.open ? "true" : "false"}
        onClick={chat.toggle}
        aria-expanded={chat.open}
        aria-label={label}
        title={label}
      >
        {chat.open ? <X size={20} aria-hidden="true" /> : <MessageSquare size={20} aria-hidden="true" />}
        <span className="gchat-fab-label">{chat.open ? t("chat.close") : t("chat.title")}</span>
        {!chat.open && <UnreadBadge n={chat.unread} />}
      </button>
    </div>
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
