import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Bot, Clock, Shield, X } from "lucide-react";
import type { PublicUser } from "@croco/shared/client";
import { ApiError } from "../lib/api";
import { useT } from "../i18n";

const AVATAR_PALETTES = [
  { bg: "#221d14", fg: "#dfb86b", accent: "#f5f2eb", shape: "crown" },
  { bg: "#17212b", fg: "#8fb8de", accent: "#e8eef5", shape: "spade" },
  { bg: "#2a171c", fg: "#dc5353", accent: "#f3dfb8", shape: "heart" },
  { bg: "#262015", fg: "#e6c680", accent: "#faf6ed", shape: "diamond" },
  { bg: "#15241e", fg: "#52b788", accent: "#e3f2ea", shape: "club" },
  { bg: "#211b2b", fg: "#b49ce0", accent: "#dfb86b", shape: "star" },
  { bg: "#192229", fg: "#9bc2d9", accent: "#dfb86b", shape: "shield" },
  { bg: "#291d15", fg: "#d9915b", accent: "#f5ebd6", shape: "bolt" },
  { bg: "#16241f", fg: "#68c298", accent: "#f5f2eb", shape: "hex" },
  { bg: "#261826", fg: "#cfa0cf", accent: "#f3dfb8", shape: "gem" },
  { bg: "#19202c", fg: "#8caad9", accent: "#dfb86b", shape: "dice" },
  { bg: "#252012", fg: "#e0be72", accent: "#faf6ed", shape: "chip" },
  { bg: "#17261d", fg: "#6bc496", accent: "#e4f2ea", shape: "spade" },
  { bg: "#2b171a", fg: "#e06c75", accent: "#f7e6e6", shape: "crown" },
  { bg: "#172229", fg: "#7ec2cf", accent: "#e2f1f4", shape: "star" },
  { bg: "#211b29", fg: "#baa3e0", accent: "#efeaf7", shape: "diamond" },
  { bg: "#261e13", fg: "#dea854", accent: "#f7eedb", shape: "shield" },
  { bg: "#14241e", fg: "#58b88a", accent: "#dfb86b", shape: "chip" },
  { bg: "#1b212c", fg: "#9db6de", accent: "#e6ecf7", shape: "bolt" },
  { bg: "#291820", fg: "#d9829f", accent: "#f7e8ee", shape: "heart" },
  { bg: "#162320", fg: "#73c2b4", accent: "#dfb86b", shape: "hex" },
  { bg: "#261b14", fg: "#dba070", accent: "#f7ebe1", shape: "dice" },
  { bg: "#1a1e2b", fg: "#969ee0", accent: "#e8eaf7", shape: "gem" },
  { bg: "#16241a", fg: "#7ac792", accent: "#dfb86b", shape: "club" },
] as const;

function AvatarGlyph({ shape, fg, accent }: { shape: (typeof AVATAR_PALETTES)[number]["shape"]; fg: string; accent: string }) {
  switch (shape) {
    case "crown":
      return (
        <>
          <path d="M12 5L15 11L20 8L18 17H6L4 8L9 11L12 5Z" fill={fg} />
          <rect x="6" y="18" width="12" height="2" rx="1" fill={accent} />
        </>
      );
    case "spade":
      return (
        <>
          <path d="M12 4C12 4 6 9.8 6 13.5C6 15.6 7.7 17 9.6 17C10.6 17 11.4 16.5 12 15.8C12.6 16.5 13.4 17 14.4 17C16.3 17 18 15.6 18 13.5C18 9.8 12 4 12 4Z" fill={fg} />
          <path d="M10 19.5H14L12.8 16.5H11.2L10 19.5Z" fill={accent} />
        </>
      );
    case "heart":
      return <path d="M12 19.5C12 19.5 5 14.8 5 9.8C5 7.4 6.9 5.5 9.2 5.5C10.6 5.5 11.5 6.3 12 7.3C12.5 6.3 13.4 5.5 14.8 5.5C17.1 5.5 19 7.4 19 9.8C19 14.8 12 19.5 12 19.5Z" fill={fg} />;
    case "diamond":
      return (
        <>
          <path d="M12 4L18.5 12L12 20L5.5 12L12 4Z" fill={fg} />
          <path d="M12 8L15 12L12 16L9 12L12 8Z" fill={accent} opacity="0.6" />
        </>
      );
    case "club":
      return (
        <>
          <circle cx="12" cy="8.5" r="3" fill={fg} />
          <circle cx="8.5" cy="13" r="3" fill={fg} />
          <circle cx="15.5" cy="13" r="3" fill={fg} />
          <path d="M10 19.5H14L12.8 15H11.2L10 19.5Z" fill={accent} />
        </>
      );
    case "star":
      return <path d="M12 4.5L14.3 9.2L19.5 9.9L15.7 13.5L16.6 18.7L12 16.2L7.4 18.7L8.3 13.5L4.5 9.9L9.7 9.2L12 4.5Z" fill={fg} />;
    case "shield":
      return (
        <>
          <path d="M12 4L18.5 6.8V12.2C18.5 16.2 15.6 18.9 12 20C8.4 18.9 5.5 16.2 5.5 12.2V6.8L12 4Z" fill={fg} />
          <path d="M12 7.2L15.5 8.8V12C15.5 14.3 13.9 16 12 16.8V7.2Z" fill={accent} opacity="0.45" />
        </>
      );
    case "bolt":
      return <path d="M13.5 4L6.5 13H11.5L10.5 20L17.5 11H12.5L13.5 4Z" fill={fg} />;
    case "hex":
      return (
        <>
          <polygon points="12,4 19,8 19,16 12,20 5,16 5,8" fill={fg} opacity="0.9" />
          <polygon points="12,7.5 15.8,9.8 15.8,14.2 12,16.5 8.2,14.2 8.2,9.8" fill={accent} opacity="0.35" />
        </>
      );
    case "gem":
      return (
        <>
          <polygon points="7,6 17,6 20,10.5 12,19.5 4,10.5" fill={fg} />
          <polygon points="12,6 15.5,10.5 12,18 8.5,10.5" fill={accent} opacity="0.4" />
        </>
      );
    case "dice":
      return (
        <>
          <rect x="5.5" y="5.5" width="13" height="13" rx="3" fill={fg} />
          <circle cx="9.2" cy="9.2" r="1.4" fill="#080c14" />
          <circle cx="12" cy="12" r="1.4" fill="#080c14" />
          <circle cx="14.8" cy="14.8" r="1.4" fill="#080c14" />
        </>
      );
    case "chip":
      return (
        <>
          <circle cx="12" cy="12" r="7.5" fill={fg} stroke={accent} strokeWidth="2" strokeDasharray="3 2.5" />
          <circle cx="12" cy="12" r="3.5" fill="#080c14" />
        </>
      );
  }
}

export function Avatar({ id, size = 36, title, ring }: { id: string | undefined; size?: number; title?: string; ring?: "primary" | "gold" | "none" }) {
  const n = Math.max(0, Math.min(AVATAR_PALETTES.length - 1, Number.parseInt((id ?? "a01").slice(1), 10) - 1 || 0));
  const p = AVATAR_PALETTES[n]!;
  const ringCls = ring === "primary" ? "ring-2 ring-primary" : ring === "gold" ? "ring-2 ring-gold" : "";
  // Decorative next to a name (the usual case); announced only when it stands for something.
  const a11y = title ? { role: "img", "aria-label": title } : { "aria-hidden": true as const };
  return (
    <span
      {...a11y}
      className={`inline-flex items-center justify-center rounded-full shrink-0 border border-white/18 overflow-hidden ${ringCls}`}
      style={{ width: size, height: size, background: p.bg }}
    >
      <svg width={size * 0.78} height={size * 0.78} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <AvatarGlyph shape={p.shape} fg={p.fg} accent={p.accent} />
      </svg>
    </span>
  );
}

export function StatusDot({ status }: { status: "online" | "in_game" | "away" | "offline" | string }) {
  const cls =
    status === "online"
      ? "bg-lime"
      : status === "in_game"
        ? "bg-gold"
        : status === "away"
          ? "bg-warning"
          : "bg-muted/40";
  return <span className={`inline-block size-2 rounded-full shrink-0 ${cls}`} aria-hidden="true" />;
}

export function AdminBadge() {
  return (
    <span className="chip bg-gold/16 text-gold border border-gold/40 h-5 px-1.5 text-xs gap-1 shrink-0">
      <Shield size={11} aria-hidden="true" /> Admin
    </span>
  );
}

export function UserName({ user, you, className = "" }: { user: PublicUser | undefined; you?: boolean; className?: string }) {
  const t = useT();
  if (!user) return <span className="text-muted">—</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`}>
      <span className="truncate">{user.username}</span>
      {user.badges.admin && <AdminBadge />}
      {!user.badges.admin && user.badges.moderator && <span className="chip bg-accent/14 text-accent border border-accent/35 h-5 px-1.5 text-xs shrink-0">{t("common.moderator")}</span>}
      {you && <span className="text-muted text-xs font-normal shrink-0">({t("common.you")})</span>}
    </span>
  );
}

export function BotBadge({ difficulty }: { difficulty?: string }) {
  const t = useT();
  return (
    <span className="chip bg-surface-3 text-text-2 border border-line-strong h-5 px-2 text-xs max-w-full">
      <Bot size={12} className="text-accent" aria-hidden="true" />
      {t("common.bot")}
      {difficulty ? ` · ${t(`difficulty.${difficulty}`)}` : ""}
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  const t = useT();
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-muted text-sm" role="status">
      <span className="size-5 rounded-full border-2 border-line-strong border-t-primary animate-spin" aria-hidden="true" />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  const t = useT();
  if (!error) return null;
  let key = "errors.generic";
  if (error instanceof ApiError) key = error.code === "network" ? "errors.network" : `errors.${error.code}`;
  else if (typeof error === "string") key = error.startsWith("errors.") ? error : `errors.${error}`;
  else if (typeof error === "object" && "key" in error && typeof (error as { key: unknown }).key === "string") {
    const e = error as { key: string; params?: Record<string, string | number> };
    return <p role="alert" className="form-alert">{t(e.key, e.params)}</p>;
  }
  const text = t(key);
  return (
    <p role="alert" className="form-alert">
      {text.startsWith("errors.") ? t("errors.generic") : text}
    </p>
  );
}

/**
 * Dialog: a bottom sheet on phones, centred on larger screens. It never grows past the viewport:
 * the title bar and the optional `footer` (primary actions) stay put and only the body scrolls.
 */
export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose(): void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter((el) => !el.hasAttribute("disabled") && el.offsetParent !== null);
    // Start on the dialog's own content; the close button is the fallback.
    const first = focusables().find((el) => !el.classList.contains("modal-close")) ?? focusables()[0];
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      // Keep keyboard focus inside the dialog while it is open.
      const list = focusables();
      if (!list.length) return;
      const head = list[0]!;
      const tail = list[list.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && (active === head || !ref.current?.contains(active))) {
        e.preventDefault();
        tail.focus();
      } else if (!e.shiftKey && (active === tail || !ref.current?.contains(active))) {
        e.preventDefault();
        head.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`modal-sheet ${wide ? "sm:max-w-2xl" : "sm:max-w-md"} modal-in`}>
        <div className="modal-head">
          <h2 id={titleId} className="modal-title">
            {title}
          </h2>
          <button type="button" className="modal-close btn-ghost btn-sm size-10 px-0 shrink-0" onClick={onClose} aria-label={t("common.close")}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className={`min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 ${footer ? "" : "pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5"}`}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * In-app confirmation (replaces the browser's confirm()): the site's own modal on every screen,
 * a short message and two clear buttons. `danger` styles the confirm button for losing actions.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm(): void;
  onCancel(): void;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <div className="confirm-actions">
          <button type="button" className="btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={danger ? "btn-danger" : "btn-primary"} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      }
    >
      <p className="confirm-message">{message}</p>
    </Modal>
  );
}

export function EmptyState({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon && (
        <div className="empty-state-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <p className="max-w-sm leading-relaxed">{children}</p>
    </div>
  );
}

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<string, string> = { T: "10", J: "J", Q: "Q", K: "K", A: "A" };

export function suitSymbol(s: string): string {
  return SUIT_SYMBOL[s] ?? s;
}

export function cardLabel(card: string): string {
  if (card === "X1" || card === "X2") return "Joker";
  return `${RANK_LABEL[card[0]!] ?? card[0]}${SUIT_SYMBOL[card[1]!] ?? ""}`;
}

export function SuitIcon({ suit, size = 16, className = "" }: { suit: string; size?: number; className?: string }) {
  switch (suit) {
    case "S":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 2C12 2 3.8 10 3.8 14.4C3.8 17.1 5.9 19 8.5 19C10 19 11.1 18.3 11.9 17.2C11.7 18.8 10.9 20.3 9.4 21.6H14.6C13.1 20.3 12.3 18.8 12.1 17.2C12.9 18.3 14 19 15.5 19C18.1 19 20.2 17.1 20.2 14.4C20.2 10 12 2 12 2Z" />
        </svg>
      );
    case "H":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 21.5C12 21.5 3.2 15.3 3.2 9.1C3.2 5.9 5.7 3.5 8.7 3.5C10.5 3.5 11.4 4.5 12 5.7C12.6 4.5 13.5 3.5 15.3 3.5C18.3 3.5 20.8 5.9 20.8 9.1C20.8 15.3 12 21.5 12 21.5Z" />
        </svg>
      );
    case "D":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 2L20.5 12L12 22L3.5 12L12 2Z" />
        </svg>
      );
    case "C":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="7.4" r="4.3" />
          <circle cx="7.3" cy="13.3" r="4.3" />
          <circle cx="16.7" cy="13.3" r="4.3" />
          <path d="M9.4 21.6H14.6L13.1 16H10.9L9.4 21.6Z" />
        </svg>
      );
    default:
      return null;
  }
}

/** Seconds remaining until a server deadline. Ticks only while the tab is visible. */
export function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!deadline) return;
    const id = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, [deadline]);
  if (!deadline) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function Countdown({ deadline }: { deadline: number | null }) {
  const s = useCountdown(deadline);
  const t = useT();
  if (s === null) return null;
  return (
    <span className="hud-chip tabular-nums" data-tone={s <= 5 ? "danger" : undefined}>
      <Clock size={12} aria-hidden="true" /> {t("game.seconds", { s })}
    </span>
  );
}

export function Section({ title, subtitle, action, icon, children }: { title: string; subtitle?: string; action?: ReactNode; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="card section-card">
      <div className="section-card-head">
        <div className="flex items-center gap-2.5 min-w-0">
          {icon && (
            <span className="text-primary flex items-center justify-center shrink-0" aria-hidden="true">
              {icon}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="section-card-title">{title}</h2>
            {subtitle && <p className="text-[13px] text-text-2 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}
