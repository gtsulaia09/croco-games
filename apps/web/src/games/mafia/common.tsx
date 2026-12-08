/**
 * Mafia UI helpers shared by the room setup, the board and the summary: role icons, faction inks
 * and the text of knowledge and log entries. Everything shown comes from the seat's own view;
 * nothing here decides legality.
 */
import "./text";
import {
  BadgeCheck,
  Bike,
  Biohazard,
  Bomb,
  Brain,
  Briefcase,
  Bug,
  Castle,
  Church,
  Clover,
  Crown,
  Drama,
  Ear,
  Eye,
  Flag,
  Flame,
  Gavel,
  Ghost,
  Heart,
  Landmark,
  Mic,
  MicOff,
  Moon,
  Newspaper,
  Orbit,
  Radiation,
  Scale,
  Search,
  ShieldHalf,
  ShieldPlus,
  Siren,
  Skull,
  Sparkles,
  Stethoscope,
  Swords,
  Target,
  Tent,
  User,
  VenetianMask,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Faction, Knowledge, LogEntry, RoleId } from "@corpo/game-engine/games/mafia";
import { FACTIONS, ROLES } from "@corpo/game-engine/games/mafia";
import { useT, type TFunction } from "../../i18n";

const ICONS: Record<string, LucideIcon> = {
  citizen: User,
  sheriff: BadgeCheck,
  commissioner: Siren,
  sergeant: ShieldHalf,
  doctor: Stethoscope,
  bodyguard: ShieldPlus,
  escort: Heart,
  beauty: Sparkles,
  journalist: Newspaper,
  detective: Search,
  prosecutor: Scale,
  judge: Gavel,
  priest: Church,
  psychoanalyst: Brain,
  spy: Eye,
  politician: Mic,
  mayor: Landmark,
  leader: Flag,
  kamikaze: Bomb,
  lucky: Clover,
  biker: Bike,
  sleepwalker: Moon,
  homeless: Tent,
  chess_player: Castle,
  mafia: VenetianMask,
  don: Crown,
  lawyer: Briefcase,
  informer: Ear,
  blackmailer: MicOff,
  henchman: Wrench,
  triad_boss: Flame,
  triad_member: Swords,
  maniac: Skull,
  suicide: Drama,
  black_widow: Bug,
  hypnotist: Orbit,
  patient_zero: Biohazard,
  ghost: Ghost,
  nuclear_man: Radiation,
  avenger: Target,
};

export function RoleIcon({ role, size = 16, className = "" }: { role: RoleId; size?: number; className?: string }) {
  const Icon = ICONS[ROLES[role]?.icon ?? role] ?? User;
  return <Icon size={size} className={className} aria-hidden="true" />;
}

const FACTION_ICONS: Record<Faction, LucideIcon> = { town: Landmark, mafia: VenetianMask, triad: Flame, neutral: Drama };

export function FactionIcon({ faction, size = 16 }: { faction: Faction; size?: number }) {
  const Icon = FACTION_ICONS[faction] ?? User;
  return <Icon size={size} aria-hidden="true" />;
}

/** The milled edge of a seal: 36 short ticks between two rings (built once). */
const SEAL_TICKS = Array.from({ length: 36 }, (_, i) => {
  const a = (i / 36) * Math.PI * 2;
  const r1 = 27.2;
  const r2 = 29.4;
  return `M${(32 + r1 * Math.cos(a)).toFixed(2)} ${(32 + r1 * Math.sin(a)).toFixed(2)}L${(32 + r2 * Math.cos(a)).toFixed(2)} ${(32 + r2 * Math.sin(a)).toFixed(2)}`;
}).join("");

/**
 * A role's artwork: the role icon struck on a seal in its faction's ink, with a milled brass edge.
 * Every role uses the same frame, so the set reads as one family. With no role it shows the
 * faction's emblem, or a blank seal (unknown).
 */
export function RoleSeal({ role, faction, size = 56, className = "" }: { role?: RoleId | null; faction?: Faction | null; size?: number; className?: string }) {
  const f = faction ?? (role ? factionOf(role) : null);
  const icon = Math.round(size * 0.42);
  return (
    <span className={`mf-seal ${className}`} data-faction={f ?? undefined} data-unknown={!role && !f ? "true" : undefined} style={{ width: size, height: size } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="mf-seal-edge">
        <circle cx="32" cy="32" r="30.6" className="mf-seal-rim" />
        <path d={SEAL_TICKS} className="mf-seal-ticks" />
        <circle cx="32" cy="32" r="25.6" className="mf-seal-face" />
      </svg>
      <span className="mf-seal-icon">{role ? <RoleIcon role={role} size={icon} /> : f ? <FactionIcon faction={f} size={icon} /> : <span className="mf-seal-q">?</span>}</span>
    </span>
  );
}

export function factionOf(role: RoleId): Faction {
  return ROLES[role]?.faction ?? "town";
}

/** A role's name, or a faction's when only that is known. */
export function useRoleText(t: TFunction) {
  return {
    name: (role: RoleId) => t(`mafia.role.${role}.name`),
    short: (role: RoleId) => t(`mafia.role.${role}.short`),
    long: (role: RoleId) => t(`mafia.role.${role}.long`),
    faction: (f: Faction) => t(`mafia.faction.${f}`),
  };
}

type Name = (seat: number) => string;

const list = (seats: number[] | undefined, name: Name) => (seats ?? []).map(name).join(", ");

/** One line of private knowledge, in the viewer's words. */
export function knowledgeText(k: Knowledge, t: TFunction, name: Name): string {
  const target = k.targets?.[0] !== undefined ? name(k.targets[0]) : "";
  const colour = (r: unknown) => (r === "black" ? t("mafia.know.black") : t("mafia.know.red"));
  switch (k.kind) {
    case "faction":
      return t(k.result === "black" ? "mafia.know.faction_black" : "mafia.know.faction_red", { target });
    case "role": {
      const r = String(k.result ?? "");
      const text = ROLES[r] ? t(`mafia.role.${r}.name`) : t(`mafia.faction.${r}`);
      return t("mafia.know.role", { target, result: text });
    }
    case "sheriff":
      return t(k.result ? "mafia.know.sheriff_yes" : "mafia.know.sheriff_no", { target });
    case "killer":
      return t(k.result ? "mafia.know.killer_yes" : "mafia.know.killer_no", { target });
    case "compare":
      return t(k.result ? "mafia.know.compare_same" : "mafia.know.compare_diff", { a: name(k.targets?.[0] ?? 0), b: name(k.targets?.[1] ?? 0) });
    case "track":
      return Array.isArray(k.result) && k.result.length ? t("mafia.know.track", { target, result: list(k.result, name) }) : t("mafia.know.track_none", { target });
    case "watch":
      return Array.isArray(k.result) && k.result.length ? t("mafia.know.watch", { target, result: list(k.result, name) }) : t("mafia.know.watch_none", { target });
    case "witness":
      return Array.isArray(k.result) && k.result.length ? t("mafia.know.witness", { target, result: list(k.result, name) }) : t("mafia.know.witness_none", { target });
    case "predict":
      return Array.isArray(k.result) && k.result.length ? t("mafia.know.predict_hit", { target, result: list(k.result, name) }) : t("mafia.know.predict_miss", { target });
    case "sleepwalk":
      return t("mafia.know.sleepwalk", { target, result: colour(k.result) });
    case "shared":
      return t("mafia.know.shared", { from: name(k.from ?? 0), target, result: colour(k.result) });
    case "blocked":
    case "inherit":
    case "promoted":
    case "silenced":
    case "vote_banned":
    case "lucky":
      return t(`mafia.know.${k.kind}`);
    default:
      return "";
  }
}

/** Whether a knowledge line is good or bad news for the viewer (colours the line). */
export function knowledgeTone(k: Knowledge): "bad" | "good" | undefined {
  if (k.kind === "faction" || k.kind === "shared" || k.kind === "sleepwalk") return k.result === "black" ? "bad" : "good";
  if (k.kind === "killer" || k.kind === "sheriff") return k.result ? "bad" : "good";
  if (k.kind === "role") return ROLES[String(k.result)]?.faction === "town" || k.result === "town" ? "good" : "bad";
  if (k.kind === "blocked" || k.kind === "silenced" || k.kind === "vote_banned") return "bad";
  return undefined;
}

/** One line of the public table log. */
export function logText(e: LogEntry, t: TFunction, name: Name): string {
  switch (e.kind) {
    case "night_falls":
      return t("mafia.log.night_falls", { night: e.night + 1 });
    case "morning":
      return t("mafia.log.morning", { day: e.day });
    case "death": {
      const base = t(e.when === "night" ? "mafia.log.death_night" : "mafia.log.death_day", { name: name(e.seat) });
      if (!e.reveal) return base;
      const what = ROLES[e.reveal] ? t(`mafia.role.${e.reveal}.name`) : t(`mafia.faction.${e.reveal}`);
      return `${base} ${t("mafia.log.death_reveal", { name: name(e.seat), role: what })}`;
    }
    case "quiet_night":
      return t("mafia.log.quiet_night");
    case "nominated":
      return t("mafia.log.nominated", { by: name(e.by), target: name(e.target) });
    case "no_nominees":
      return t("mafia.log.no_nominees");
    case "vote": {
      const tallies = Object.entries(e.tallies)
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([seat, n]) => `${name(Number(seat))} ${n}`)
        .join(", ");
      const parts = [t("mafia.log.vote", { tallies: tallies || "0" })];
      if (e.tie) parts.push(t("mafia.log.vote_tie"));
      parts.push(e.executed.length ? t("mafia.log.vote_executed", { names: list(e.executed, name) }) : t("mafia.log.vote_none"));
      return parts.join(" ");
    }
    case "pardon":
      return t("mafia.log.pardon");
    case "immunity":
      return t("mafia.log.immunity", { name: name(e.seat) });
    case "nuclear":
      return t("mafia.log.nuclear", { name: name(e.seat), victims: list(e.victims, name) || "—" });
    case "revenge":
      return t("mafia.log.revenge", { name: name(e.seat), target: name(e.target) });
    case "mayor":
      return t("mafia.log.mayor", { name: name(e.seat) });
    case "jester":
      return t("mafia.log.jester", { name: name(e.seat) });
    case "silenced":
      return t(e.how === "silenced" ? "mafia.log.silenced" : "mafia.log.vote_banned", { name: name(e.seat) });
    case "host":
      return t("mafia.log.host", { command: t(`mafia.host.${e.command}`) });
    case "stalemate":
      return t("mafia.log.stalemate");
    default:
      return "";
  }
}

/** The name of a winning side: a team or a neutral role. */
export function sideText(side: string, t: TFunction): string {
  if (side === "town" || side === "mafia" || side === "triad") return t(`mafia.side.${side}`);
  return ROLES[side] ? t(`mafia.role.${side}.name`) : side;
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Dialogs leave the board (a size container would trap fixed positioning) but keep its look. */
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(<div className="mf-root mf-portal">{children}</div>, document.body);
}

export function FactionBar({ counts, total }: { counts: Record<Faction, number>; total: number }) {
  const t = useT();
  return (
    <div className="mf-fbar" role="img" aria-label={FACTIONS.filter((f) => counts[f] > 0).map((f) => `${t(`mafia.factionShort.${f}`)} ${counts[f]}`).join(", ")}>
      {FACTIONS.filter((f) => counts[f] > 0).map((f) => (
        <span key={f} data-faction={f} style={{ flexGrow: counts[f] }} title={`${t(`mafia.factionShort.${f}`)}: ${counts[f]}`}>
          {counts[f]}
        </span>
      ))}
      {total === 0 && <span />}
    </div>
  );
}

