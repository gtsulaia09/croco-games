/**
 * Mafia board. Everything shown comes from this seat's own view (the server never sends other
 * players' secrets).
 *
 * Layout: a phase header (phase, day / night, timer, host menu); the table, with the players
 * around an oval of felt and the phase's stage in its middle; under it the action card, the one
 * place to act in every phase (night targets, nominations, the vote, the end of a speech); beside
 * it (under it on phones) one tabbed panel for your role, your notes, the roles in play and the
 * table log. Seats on the table are the same targets as the chips in the action card, so a player
 * can tap either.
 *
 * Day and night are two lights on one room: the night darkens the room and turns the felt cold.
 * Phase changes pass with a short curtain and the table's events arrive as quiet notices on the
 * felt; with reduced motion both appear without movement.
 *
 * Controls are plain buttons with names (no drag, no canvas), so the board stays light on old
 * phones and works with a keyboard and a screen reader.
 */
import "./mafia/text";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Crown,
  EyeOff,
  Eye,
  Gavel,
  Landmark,
  MessageSquare,
  MicOff,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  Skull,
  SkipForward,
  Sparkles,
  Sun,
  TimerReset,
  Users,
  Vote,
  X,
} from "lucide-react";
import type { AbilityView, LogEntry, MafiaView, PlayerView } from "@corpo/game-engine/games/mafia";
import { FACTIONS, ROLES, type Faction, type RoleId } from "@corpo/game-engine/games/mafia";
import type { SeatInfo } from "@corpo/shared/client";
import { useT, type TFunction } from "../i18n";
import { ConfirmDialog, useCountdown } from "../components/ui";
import { useSeatName, type BoardProps } from "./common";
import { useGameChatLauncher } from "./ui/gameChat";
import { FactionBar, factionOf, knowledgeText, knowledgeTone, logText, Portal, RoleIcon, RoleSeal } from "./mafia/common";
import { MafiaTable } from "./mafia/MafiaTable";
import { Seat, type SeatData } from "./mafia/Seat";
import { MafiaSummary } from "./mafia/MafiaSummary";
import { SocialBar, useSeatSocial } from "./mafia/social";
import "./mafia.css";

const NIGHT = new Set(["intro", "night"]);

type Send = (action: Record<string, unknown>) => void;
type Name = (seat: number) => string;

export default function MafiaBoard({ view, deadline, mySeat, seats, onAction, host, hostId }: BoardProps<MafiaView>) {
  const t = useT();
  const name = useSeatName(seats);
  const send: Send = (action) => onAction({ ...action, phase: view.phaseId });
  const night = NIGHT.has(view.phase);
  const choice = useChoice(view, send);
  const events = useTableEvents(view, name, t);
  const [revealOpen, setRevealOpen] = useRevealOnDeal(view);
  const seatSocial = useSeatSocial();

  if (view.phase === "over") {
    return (
      <div className="mf-root mf-board" data-phase="over">
        <MafiaSummary view={view} seats={seats} mySeat={mySeat} />
      </div>
    );
  }

  const you = view.you;
  const ballots = view.vote?.ballots ?? null;
  const teamMarks = new Map<number, number>();
  for (const target of Object.values(you?.teamChoices ?? {})) if (target !== null && target !== undefined) teamMarks.set(target, (teamMarks.get(target) ?? 0) + 1);

  const seatData = (p: PlayerView): SeatData => {
    const info = seats[p.seat];
    const faction = p.role ? factionOf(p.role) : p.faction;
    const ballot = ballots && p.seat in ballots ? ballots[p.seat] : undefined;
    const social = info?.occupant === "human" ? seatSocial(info.user?.id, name(p.seat)) : null;
    return {
      media: social?.media,
      live: social?.live,
      micOff: social?.micOff,
      hand: social?.hand,
      reaction: social?.reaction,
      says: social?.says,
      seat: p.seat,
      name: name(p.seat),
      avatar: info?.user?.avatar,
      bot: info?.occupant === "bot",
      you: you?.seat === p.seat,
      host: Boolean(hostId && info?.user?.id === hostId),
      alive: p.alive,
      offline: info?.occupant === "human" && !info.connected,
      ready: p.done === true,
      speaking: view.speaker === p.seat,
      nominated: p.nominated,
      selected: choice.selected.includes(p.seat),
      selectable: choice.selectable.includes(p.seat),
      teamMarks: teamMarks.get(p.seat) ?? 0,
      votes: view.vote?.tallies?.[p.seat] ?? null,
      role: p.role,
      faction,
      sub: p.nominated && p.alive ? t("mafia.ui.nominated") : !p.alive ? t("mafia.board.dead") : p.faction && !p.role ? t(`mafia.faction.${p.faction}`) : ballot !== undefined ? `→ ${ballot === null ? t("mafia.board.abstain") : `#${ballot + 1}`}` : null,
      flags:
        p.mayor || p.silenced || p.voteBanned ? (
          <>
            {p.mayor && <Crown size={12} className="text-gold" aria-label={t("mafia.role.mayor.name")} />}
            {p.silenced && <MicOff size={12} aria-label={t("mafia.know.silenced")} />}
            {p.voteBanned && <EyeOff size={12} aria-label={t("mafia.know.vote_banned")} />}
          </>
        ) : null,
    };
  };

  const seatLabel = (d: SeatData) =>
    [
      `${t("mafia.ui.seat", { n: d.seat + 1 })}: ${d.name}`,
      d.you ? t("mafia.board.you") : null,
      d.alive === false ? t("mafia.board.dead") : null,
      d.role ? t(`mafia.role.${d.role}.name`) : null,
      d.speaking ? t("mafia.ui.speakingNow") : null,
      d.nominated ? t("mafia.ui.nominated") : null,
      d.offline ? t("room.disconnected") : null,
      d.selected ? t("mafia.ui.yourPick") : null,
      ...(d.says ?? []),
    ]
      .filter(Boolean)
      .join(", ");

  return (
    <div className="mf-root mf-board" data-phase={view.phase} data-night={night ? "true" : undefined}>
      <PhaseHeader view={view} deadline={deadline} host={host ?? null} notice={<HeaderNotice events={events} />} />
      <div className="mf-body">
        <div className="mf-main">
          <MafiaTable
            count={view.players.length}
            anchor={you?.seat ?? null}
            night={night}
            label={t("room.seats")}
            renderSeat={(seat, place) => {
              const p = view.players[seat]!;
              const d = seatData(p);
              return (
                <Seat
                  d={d}
                  size={place.size}
                  top={place.top}
                  label={seatLabel(d)}
                  roleName={p.role ? t(`mafia.role.${p.role}.name`) : null}
                  onClick={d.selectable ? () => choice.onSeat(seat) : undefined}
                />
              );
            }}
            overlay={<Curtain events={events} />}
          >
            <Stage view={view} seats={seats} name={name} />
          </MafiaTable>
          <SocialBar playing />
        </div>
        <div className="mf-side">
          <ActionCard view={view} send={send} name={name} choice={choice} />
          <SideRail view={view} name={name} onShowCard={() => setRevealOpen(true)} />
        </div>
      </div>
      {revealOpen && you && (
        <Portal>
          <RoleReveal view={view} name={name} onClose={() => setRevealOpen(false)} />
        </Portal>
      )}
    </div>
  );
}

// ───────────────────────────── phase header, timer, host menu ─────────────────────────────

const TIMER_OF: Record<string, keyof MafiaView["config"]["timers"]> = {
  intro: "intro",
  morning: "morning",
  discussion: "discussion",
  nomination: "nomination",
  defense: "defense",
  voting: "voting",
  last_words: "lastWords",
  night: "night",
  revenge: "revenge",
};

function phaseSeconds(view: MafiaView): number {
  if (view.phase === "discussion" && view.config.rules.discussion === "turns") return view.config.timers.speech;
  const key = TIMER_OF[view.phase];
  return key ? view.config.timers[key] : 60;
}

function TimerRing({ view, deadline }: { view: MafiaView; deadline: number | null }) {
  const t = useT();
  const s = useCountdown(view.paused ? null : deadline);
  if (view.paused) {
    return (
      <span className="mf-timer" data-state="paused" role="timer" aria-label={t("mafia.board.paused")}>
        <Pause size={16} aria-hidden="true" />
      </span>
    );
  }
  if (s === null) return null;
  const total = Math.max(1, phaseSeconds(view));
  const frac = Math.min(1, s / total);
  const c = 2 * Math.PI * 19;
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, "0");
  return (
    <span className="mf-timer" data-state={s <= 10 ? "low" : undefined} role="timer" aria-label={t("game.seconds", { s })}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="19" className="mf-timer-track" />
        <circle cx="22" cy="22" r="19" className="mf-timer-arc" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span className="mf-timer-text" aria-hidden="true">
        {mm > 0 ? `${mm}:${ss}` : s}
      </span>
    </span>
  );
}

function PhaseHeader({ view, deadline, host, notice }: { view: MafiaView; deadline: number | null; host: NonNullable<BoardProps["host"]> | null; notice: ReactNode }) {
  const t = useT();
  const night = NIGHT.has(view.phase);
  const rules = view.config.rules;
  const hint =
    view.phase === "intro" && rules.firstNight !== "introduction"
      ? t("mafia.phaseHint.introActs")
      : view.phase === "discussion" && rules.discussion === "turns"
        ? t("mafia.phaseHint.discussionTurns")
        : t(`mafia.phaseHint.${view.phase}`);
  const alive = view.players.filter((p) => p.alive).length;
  return (
    <header className="mf-head">
      <span className="mf-head-icon" aria-hidden="true">
        {night ? <Moon size={20} /> : <Sun size={20} />}
      </span>
      <div className="mf-head-text">
        <p className="mf-kicker">{night ? t("mafia.board.night", { n: view.night + 1 }) : t("mafia.board.day", { n: view.day })}</p>
        <h2 aria-live="polite">{t(`mafia.phase.${view.phase}`)}</h2>
        <p className="mf-head-hint">{hint}</p>
      </div>
      {notice}
      <div className="mf-head-facts">
        <span className="mf-fact" title={t("mafia.board.alive", { n: alive })}>
          <Users size={14} aria-hidden="true" />
          <b>{alive}</b>
          <span className="mf-fact-of">/ {view.players.length}</span>
          <span className="sr-only">{t("mafia.board.alive", { n: alive })}</span>
        </span>
        <TimerRing view={view} deadline={deadline} />
        {host && <HostMenu view={view} host={host} />}
      </div>
    </header>
  );
}

function HostMenu({ view, host }: { view: MafiaView; host: NonNullable<BoardProps["host"]> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [restartAsk, setRestartAsk] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const run = (cmd: Parameters<typeof host.command>[0]) => {
    setOpen(false);
    host.command(cmd);
  };
  return (
    <div className="mf-host" ref={ref}>
      <button type="button" className="mf-host-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={16} aria-hidden="true" />
        <span className="mf-host-label">{t("mafia.host.title")}</span>
      </button>
      {open && (
        <div className="mf-menu" role="menu" aria-label={t("mafia.ui.hostControls")}>
          {view.paused ? (
            <button type="button" role="menuitem" onClick={() => run("resume")}>
              <Play size={14} aria-hidden="true" /> {t("mafia.host.resume")}
            </button>
          ) : (
            <button type="button" role="menuitem" onClick={() => run("pause")}>
              <Pause size={14} aria-hidden="true" /> {t("mafia.host.pause")}
            </button>
          )}
          <button type="button" role="menuitem" disabled={view.paused} onClick={() => run("extend")}>
            <TimerReset size={14} aria-hidden="true" /> {t("mafia.host.extend")}
          </button>
          <button type="button" role="menuitem" disabled={view.paused} onClick={() => run("skip")}>
            <SkipForward size={14} aria-hidden="true" /> {t("mafia.host.skip")}
          </button>
          <button
            type="button"
            role="menuitem"
            data-tone="danger"
            onClick={() => {
              setOpen(false);
              setRestartAsk(true);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" /> {t("mafia.host.restart")}
          </button>
        </div>
      )}
      <Portal>
      <ConfirmDialog
        open={restartAsk}
        title={t("mafia.host.restartTitle")}
        message={t("mafia.host.restartBody")}
        confirmLabel={t("mafia.host.restart")}
        cancelLabel={t("mafia.board.cancel")}
        danger
        onConfirm={() => {
          setRestartAsk(false);
          host.command("restart");
        }}
        onCancel={() => setRestartAsk(false)}
      />
      </Portal>
    </div>
  );
}


// ───────────────────────────── the stage in the middle of the felt ─────────────────────────────

/** Deaths and quiet nights announced since night last fell. */
function lastNightNews(log: LogEntry[]): LogEntry[] {
  let from = -1;
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i]!.kind === "night_falls") {
      from = i;
      break;
    }
  }
  return log.slice(from + 1).filter((e) => (e.kind === "death" && e.when === "night") || e.kind === "quiet_night" || e.kind === "nuclear");
}

function Stage({ view, seats, name }: { view: MafiaView; seats: SeatInfo[]; name: Name }) {
  const t = useT();
  const phase = view.phase;
  if (view.paused) {
    return (
      <div className="mf-stage-block" data-kind="paused">
        <Pause size={26} aria-hidden="true" className="mf-stage-icon" />
        <p className="mf-stage-title">{t("mafia.board.paused")}</p>
      </div>
    );
  }
  if (phase === "intro" || phase === "night") {
    return (
      <div className="mf-stage-block" data-kind="night">
        <Moon size={30} aria-hidden="true" className="mf-stage-icon" />
        <p className="mf-stage-title">{phase === "intro" ? t("mafia.ui.stageIntro") : t("mafia.ui.stageSleep")}</p>
        <p className="mf-stage-sub">{phase === "intro" ? t("mafia.ui.stageIntroSub") : t("mafia.ui.stageSleepSub")}</p>
      </div>
    );
  }
  if (phase === "morning") {
    const news = lastNightNews(view.log);
    const deaths = news.filter((e): e is Extract<LogEntry, { kind: "death" }> => e.kind === "death");
    return (
      <div className="mf-stage-block" data-kind="morning">
        <Sun size={26} aria-hidden="true" className="mf-stage-icon" />
        <p className="mf-stage-title">{t("mafia.board.day", { n: view.day })}</p>
        {deaths.length === 0 ? (
          <p className="mf-stage-news" data-tone="good">
            <ShieldCheck size={15} aria-hidden="true" /> {t("mafia.ui.noDeaths")}
          </p>
        ) : (
          <ul className="mf-stage-deaths">
            {deaths.map((d) => (
              <li key={d.seat}>
                <Skull size={14} aria-hidden="true" />
                <span>
                  <b>{name(d.seat)}</b> {t("mafia.ui.foundDead")}
                  {d.reveal && <em> · {ROLES[d.reveal] ? t(`mafia.role.${d.reveal}.name`) : t(`mafia.faction.${d.reveal}`)}</em>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  if ((phase === "discussion" || phase === "defense") && view.speaker !== null) {
    const sp = view.speaker;
    const mine = view.you?.seat === sp;
    const pos = view.queue.indexOf(sp);
    return (
      <div className="mf-stage-block" data-kind="speech">
        <p className="mf-stage-kicker">{mine ? t("mafia.board.yourSpeech") : t("mafia.ui.speakingNow")}</p>
        <p className="mf-stage-title mf-stage-name">
          <span className="mf-stage-seatno">{String(sp + 1).padStart(2, "0")}</span> {name(sp)}
        </p>
        {view.queue.length > 1 && (
          <ol className="mf-queue" aria-label={t("mafia.ui.queue")}>
            {view.queue.map((s, i) => (
              <li key={`${s}-${i}`} data-state={i < pos ? "done" : i === pos ? "now" : undefined} title={name(s)}>
                {s + 1}
              </li>
            ))}
          </ol>
        )}
        {phase === "defense" && <p className="mf-stage-sub">{t("mafia.phaseHint.defense")}</p>}
        <Nominees view={view} name={name} />
      </div>
    );
  }
  if (phase === "voting" && view.vote) {
    return <VoteStage view={view} name={name} />;
  }
  if (phase === "last_words") {
    return (
      <div className="mf-stage-block" data-kind="last">
        <Gavel size={26} aria-hidden="true" className="mf-stage-icon" />
        <p className="mf-stage-title">{t("mafia.phase.last_words")}</p>
        <p className="mf-stage-sub">{view.executed.map(name).join(", ")}</p>
      </div>
    );
  }
  if (phase === "revenge") {
    return (
      <div className="mf-stage-block" data-kind="revenge">
        <Sparkles size={26} aria-hidden="true" className="mf-stage-icon" />
        <p className="mf-stage-title">{t("mafia.phase.revenge")}</p>
        <p className="mf-stage-sub">{t("mafia.phaseHint.revenge")}</p>
      </div>
    );
  }
  // Open discussion and nominations.
  void seats;
  return (
    <div className="mf-stage-block" data-kind="day">
      <MessageSquare size={24} aria-hidden="true" className="mf-stage-icon" />
      <p className="mf-stage-title">{t(`mafia.phase.${phase}`)}</p>
      <Nominees view={view} name={name} always />
    </div>
  );
}

function Nominees({ view, name, always }: { view: MafiaView; name: Name; always?: boolean }) {
  const t = useT();
  if (!view.nominees.length && !always) return null;
  return (
    <div className="mf-nominees">
      <span className="mf-nominees-label">{t("mafia.board.nominees")}</span>
      {view.nominees.length ? (
        <ul>
          {view.nominees.map((s) => (
            <li key={s}>
              <Gavel size={11} aria-hidden="true" /> {name(s)}
            </li>
          ))}
        </ul>
      ) : (
        <span className="mf-nominees-none">{t("mafia.board.noNominees")}</span>
      )}
    </div>
  );
}

function VoteStage({ view, name }: { view: MafiaView; name: Name }) {
  const t = useT();
  const vote = view.vote!;
  const tallies = vote.tallies;
  const top = tallies ? Math.max(0, ...vote.candidates.map((c) => tallies[c] ?? 0)) : 0;
  const tied = tallies ? top > 0 && vote.candidates.filter((c) => (tallies[c] ?? 0) === top).length > 1 : false;
  return (
    <div className="mf-stage-block" data-kind="vote">
      <p className="mf-stage-kicker">
        {vote.round > 1 ? t("mafia.ui.revote", { n: vote.round }) : t("mafia.board.vote")}
        {view.config.rules.voting === "secret" && <> · {t("mafia.board.secretVote")}</>}
      </p>
      {tallies ? (
        <ul className="mf-tally">
          {vote.candidates.map((c) => {
            const n = tallies[c] ?? 0;
            return (
              <li key={c} data-lead={n > 0 && n === top ? "true" : undefined}>
                <span className="mf-tally-name">
                  <span className="mf-tally-no">{c + 1}</span> {name(c)}
                </span>
                <span className="mf-tally-bar" aria-hidden="true">
                  <span style={{ width: `${vote.eligible ? (n / vote.eligible) * 100 : 0}%` }} />
                </span>
                <b className="mf-tally-n">{n}</b>
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="mf-stage-candidates">
          {vote.candidates.map((c) => (
            <li key={c}>
              <Gavel size={12} aria-hidden="true" /> {name(c)}
            </li>
          ))}
        </ul>
      )}
      <div className="mf-progress" aria-label={t("mafia.board.votesCast", { cast: vote.cast, eligible: vote.eligible })}>
        <span className="mf-progress-bar" aria-hidden="true">
          <span style={{ width: `${vote.eligible ? (vote.cast / vote.eligible) * 100 : 0}%` }} />
        </span>
        <span className="mf-progress-text">{t("mafia.board.votesCast", { cast: vote.cast, eligible: vote.eligible })}</span>
        {tied && <span className="mf-tie">{t("mafia.ui.tie")}</span>}
      </div>
    </div>
  );
}

// ───────────────────────────── choosing (shared by the table and the action card) ─────────────────────────────

interface Choice {
  selectable: number[];
  selected: number[];
  onSeat(seat: number): void;
  /** Day choices wait for a confirm: the seat picked so far (null = abstain), or undefined. */
  pending: number | null | undefined;
  setPending(v: number | null | undefined): void;
  /** Night: the ability being aimed (several abilities, e.g. check or shoot). */
  ability: AbilityView | null;
  abilities: AbilityView[];
  setAbility(key: string): void;
  first: number | null;
}

/** Players this seat may nominate (the server checks again). */
function nominationOptions(view: MafiaView): number[] {
  const you = view.you!;
  return view.players.filter((p) => p.alive && !p.nominated && (p.seat !== you.seat || view.config.rules.selfNomination)).map((p) => p.seat);
}

function useChoice(view: MafiaView, send: Send): Choice {
  const [state, setState] = useState<{ phase: number; pending: number | null | undefined; key: string | null; first: number | null }>({ phase: view.phaseId, pending: undefined, key: null, first: null });
  // Every phase starts with a clean hand.
  const s = state.phase === view.phaseId ? state : { phase: view.phaseId, pending: undefined, key: null, first: null };
  const patch = (p: Partial<typeof s>) => setState({ ...s, ...p, phase: view.phaseId });
  const you = view.you;
  const none: Choice = { selectable: [], selected: [], onSeat: () => undefined, pending: undefined, setPending: () => undefined, ability: null, abilities: [], setAbility: () => undefined, first: null };
  if (!you) return none;
  const phase = view.phase;

  if (NIGHT.has(phase)) {
    const abilities = you.abilities.filter((a) => a.when === "night" && a.usable);
    const ability = abilities.find((a) => a.key === s.key) ?? abilities[0] ?? null;
    if (!ability) return none;
    const chosen = Object.values(you.choices).flat();
    const shown = s.first !== null ? [s.first] : chosen;
    return {
      ...none,
      abilities,
      ability,
      first: s.first,
      setAbility: (key) => patch({ key, first: null }),
      selectable: you.done ? [] : ability.options,
      selected: shown,
      onSeat: (seat) => {
        if (you.done || !ability.options.includes(seat)) return;
        const mine = you.choices[ability.key] ?? [];
        if (ability.targets === 2) {
          if (s.first === null || s.first === seat) return patch({ first: s.first === seat ? null : seat });
          send({ type: "target", ability: ability.key, targets: [s.first, seat] });
          return patch({ first: null });
        }
        send({ type: "target", ability: ability.key, targets: mine[0] === seat ? [] : [seat] });
      },
    };
  }

  const pendingChoice = (options: number[], current: number[]): Choice => ({
    ...none,
    pending: s.pending,
    setPending: (v) => patch({ pending: v }),
    selectable: options,
    selected: s.pending !== undefined && s.pending !== null ? [s.pending] : current,
    onSeat: (seat) => {
      if (options.includes(seat)) patch({ pending: s.pending === seat ? undefined : seat });
    },
  });

  if (phase === "voting" && view.vote) {
    const mine = you.myVote !== undefined && you.myVote !== null ? [you.myVote] : [];
    return pendingChoice(you.canVote ? view.vote.candidates : [], mine);
  }
  if (phase === "revenge") {
    const revenge = you.abilities.find((a) => a.effect === "revenge" && a.usable);
    return revenge ? pendingChoice(revenge.options, []) : none;
  }
  if (you.canNominate) return pendingChoice(nominationOptions(view), []);
  return none;
}

// ───────────────────────────── the action card ─────────────────────────────

function ActionCard({ view, send, name, choice }: { view: MafiaView; send: Send; name: Name; choice: Choice }) {
  const t = useT();
  const you = view.you;
  const chat = useGameChatLauncher();
  if (!you) {
    return (
      <section className="mf-action" data-kind="watch">
        <p className="mf-action-note">
          <Eye size={15} aria-hidden="true" /> {t("mafia.board.spectator")}
        </p>
      </section>
    );
  }
  const phase = view.phase;
  const night = NIGHT.has(phase);
  const rules = view.config.rules;
  const mySpeech = view.speaker === you.seat;
  const team = you.chat.send && you.chat.send !== "public" ? you.chat.send : null;
  const reveal = you.abilities.find((a) => a.effect === "reveal" && a.usable);

  let kind: string;
  let icon: ReactNode;
  let title = "";
  let hint: string | null;
  let body: ReactNode = null;
  let primary: { label: string; onClick(): void; disabled?: boolean; tone?: "danger" } | null = null;
  let secondary: ReactNode = null;

  const chips = (options: number[], extra?: ReactNode) => (
    <div className="mf-targets" role="group" aria-label={title}>
      {options.map((seat) => (
        <button key={seat} type="button" className="mf-target" aria-pressed={choice.selected.includes(seat)} disabled={!choice.selectable.includes(seat)} onClick={() => choice.onSeat(seat)}>
          <span className="mf-target-no">{seat + 1}</span>
          <span className="mf-target-name">{name(seat)}</span>
        </button>
      ))}
      {extra}
    </div>
  );

  if (!you.alive && !you.abilities.some((a) => a.usable)) {
    kind = "dead";
    icon = <Skull size={16} aria-hidden="true" />;
    title = t("mafia.board.dead");
    hint = t("mafia.board.deadNote");
  } else if (night) {
    kind = "night";
    const ability = choice.ability;
    if (!ability) {
      icon = <Moon size={16} aria-hidden="true" />;
      title = t("mafia.ui.noActionNight");
      hint = phase === "intro" ? t("mafia.ui.stageIntroSub") : null;
      primary = you.done ? null : { label: t("mafia.board.sleep"), onClick: () => send({ type: "ready" }) };
    } else {
      icon = <RoleIcon role={you.role} size={16} />;
      title = `${t(`mafia.role.${you.role}.name`)}: ${t(`mafia.ability.${ability.key}`)}`;
      hint =
        ability.targets === 2
          ? choice.first === null
            ? t("mafia.ui.pickFirst")
            : t("mafia.ui.pickSecond", { name: name(choice.first) })
          : t("mafia.ui.pickTarget");
      const chosen = you.choices[ability.key] ?? [];
      body = (
        <>
          {choice.abilities.length > 1 && (
            <div className="mf-seg" role="tablist" aria-label={t("mafia.ui.chooseAbility")}>
              {choice.abilities.map((a) => (
                <button key={a.key} type="button" role="tab" aria-selected={a.key === ability.key} onClick={() => choice.setAbility(a.key)}>
                  {t(`mafia.ability.${a.key}`)}
                  {a.usesLeft !== null && <span className="mf-seg-n">{a.usesLeft}</span>}
                </button>
              ))}
            </div>
          )}
          {chips(ability.options)}
          <TeamChoices view={view} name={name} />
          <p className="mf-action-foot-note">
            {t("mafia.board.nightTip")}
            {ability.usesLeft !== null && <> · {t("mafia.board.usesLeft", { n: ability.usesLeft })}</>}
          </p>
        </>
      );
      if (!you.done) {
        secondary =
          chosen.length > 0 || choice.first !== null ? (
            <button type="button" className="mf-btn-quiet" onClick={() => (choice.first !== null ? choice.onSeat(choice.first) : send({ type: "target", ability: ability.key, targets: [] }))}>
              <X size={14} aria-hidden="true" /> {t("mafia.board.clear")}
            </button>
          ) : null;
        const any = Object.values(you.choices).some((c) => c.length > 0);
        primary = { label: any ? t("mafia.ui.confirmNight") : t("mafia.ui.sleepNoAction"), onClick: () => send({ type: "ready" }) };
      }
    }
  } else if (phase === "voting" && view.vote) {
    kind = "vote";
    icon = <Vote size={16} aria-hidden="true" />;
    title = view.vote.round > 1 ? t("mafia.ui.revote", { n: view.vote.round }) : t("mafia.ui.voteTitle");
    const pending = choice.pending;
    const voted = you.myVote;
    hint = you.canVote ? t("mafia.ui.voteHint") : voted !== undefined ? (voted === null ? t("mafia.board.abstained") : t("mafia.board.voted", { name: name(voted) })) : t("mafia.ui.cannotVote");
    body = you.canVote
      ? chips(
          view.vote.candidates,
          rules.allowAbstain ? (
            <button type="button" className="mf-target" data-kind="abstain" aria-pressed={pending === null} onClick={() => choice.setPending(pending === null ? undefined : null)}>
              <span className="mf-target-name">{t("mafia.board.abstain")}</span>
            </button>
          ) : null,
        )
      : null;
    if (you.canVote && pending !== undefined) {
      primary = { label: pending === null ? t("mafia.ui.confirmAbstain") : t("mafia.ui.voteFor", { name: name(pending) }), onClick: () => send({ type: "vote", target: pending }) };
      secondary = (
        <button type="button" className="mf-btn-quiet" onClick={() => choice.setPending(undefined)}>
          <X size={14} aria-hidden="true" /> {t("mafia.board.cancel")}
        </button>
      );
    }
    const pardon = you.abilities.find((a) => a.effect === "pardon" && a.usable);
    if (pardon) {
      secondary = (
        <>
          {secondary}
          <PardonButton phaseId={view.phaseId} onPardon={() => send({ type: "ability", ability: pardon.key, targets: [] })} />
        </>
      );
    }
  } else if (phase === "revenge") {
    const revenge = you.abilities.find((a) => a.effect === "revenge" && a.usable);
    kind = "revenge";
    icon = <Sparkles size={16} aria-hidden="true" />;
    title = revenge ? t("mafia.board.revengeYou") : t("mafia.phase.revenge");
    hint = revenge ? null : t("mafia.phaseHint.revenge");
    if (revenge) {
      body = chips(revenge.options);
      if (choice.pending !== undefined && choice.pending !== null) {
        const target = choice.pending;
        primary = { label: t("mafia.ui.revengeOn", { name: name(target) }), onClick: () => send({ type: "ability", ability: revenge.key, targets: [target] }), tone: "danger" };
      }
    }
  } else {
    // Day: speeches, nominations, the Mayor's reveal.
    const canNominate = you.canNominate && choice.selectable.length > 0;
    kind = mySpeech ? "speech" : canNominate ? "nominate" : "day";
    icon = mySpeech ? <MessageSquare size={16} aria-hidden="true" /> : canNominate ? <Gavel size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />;
    title = mySpeech
      ? t("mafia.board.yourSpeech")
      : phase === "last_words" && view.executed.includes(you.seat)
        ? t("mafia.board.lastWordsYou")
        : canNominate
          ? t("mafia.board.nominate")
          : view.speaker !== null
            ? t("mafia.board.speaking", { name: name(view.speaker) })
            : t(`mafia.phase.${phase}`);
    hint = canNominate ? `${t("mafia.ui.nominateHint")} · ${t("mafia.board.nominationsLeft", { n: you.nominationsLeft })}` : mySpeech ? t("mafia.ui.speechHint") : t(`mafia.phaseHint.${phase === "discussion" && rules.discussion === "turns" ? "discussionTurns" : phase}`);
    if (canNominate) {
      body = chips(choice.selectable);
      if (choice.pending !== undefined && choice.pending !== null) {
        const target = choice.pending;
        primary = { label: t("mafia.ui.nominateWho", { name: name(target) }), onClick: () => send({ type: "nominate", target }) };
        secondary = (
          <button type="button" className="mf-btn-quiet" onClick={() => choice.setPending(undefined)}>
            <X size={14} aria-hidden="true" /> {t("mafia.board.cancel")}
          </button>
        );
      }
    }
    if (!primary) {
      let ready: string | null = null;
      if (phase === "morning" || (phase === "discussion" && rules.discussion === "open")) ready = t("mafia.board.ready");
      else if ((phase === "discussion" || phase === "defense") && mySpeech) ready = t("mafia.board.endSpeech");
      else if (phase === "nomination") ready = t("mafia.board.skipNominate");
      else if (phase === "last_words" && view.executed.includes(you.seat)) ready = t("mafia.board.endSpeech");
      if (ready && !you.done && you.alive) primary = { label: ready, onClick: () => send({ type: "ready" }) };
    }
  }

  return (
    <section className="mf-action" data-kind={kind} aria-label={title || t(`mafia.phase.${phase}`)}>
      <header className="mf-action-head">
        <span className="mf-action-icon">{icon}</span>
        <div className="min-w-0">
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
      </header>
      {body}
      <div className="mf-action-foot">
        {team && chat && (
          <button type="button" className="mf-btn-quiet" onClick={chat.toggle}>
            <MessageSquare size={14} aria-hidden="true" /> {team === "dead" ? t("mafia.board.deadChat") : t(`chat.channel.${team}`)}
          </button>
        )}
        {reveal && (
          <button type="button" className="mf-btn-quiet" onClick={() => send({ type: "ability", ability: reveal.key, targets: [] })}>
            <Landmark size={14} aria-hidden="true" /> {t("mafia.ability.reveal")}
          </button>
        )}
        {secondary}
        {view.paused ? (
          <span className="mf-waiting">
            <Pause size={14} aria-hidden="true" /> {t("mafia.board.paused")}
          </span>
        ) : you.done && you.alive ? (
          <span className="mf-waiting">
            <Check size={14} aria-hidden="true" /> {t("mafia.board.readyDone")}
          </span>
        ) : (
          primary && (
            <button type="button" className="mf-btn-primary" data-tone={primary.tone} disabled={primary.disabled} onClick={primary.onClick}>
              {primary.label}
            </button>
          )
        )}
      </div>
    </section>
  );
}

function PardonButton({ phaseId, onPardon }: { phaseId: number; onPardon(): void }) {
  const t = useT();
  const [done, setDone] = useState<number | null>(null);
  if (done === phaseId) return <span className="mf-waiting">{t("mafia.board.pardonDone")}</span>;
  return (
    <button
      type="button"
      className="mf-btn-quiet"
      onClick={() => {
        setDone(phaseId);
        onPardon();
      }}
    >
      <Gavel size={14} aria-hidden="true" /> {t("mafia.ability.pardon")}
    </button>
  );
}

/** Mafia / Triad members see what their teammates chose for the shared kill. */
function TeamChoices({ view, name }: { view: MafiaView; name: Name }) {
  const t = useT();
  const entries = Object.entries(view.you!.teamChoices);
  if (!entries.length) return null;
  return (
    <ul className="mf-team" aria-label={t("mafia.board.team")}>
      {entries.map(([seat, target]) => (
        <li key={seat}>{target !== null && target !== undefined ? t("mafia.board.teamChoice", { name: name(Number(seat)), target: name(target) }) : t("mafia.board.teamNoChoice", { name: name(Number(seat)) })}</li>
      ))}
    </ul>
  );
}

// ───────────────────────────── side panel: role, notes, roles in play, log ─────────────────────────────

type Tab = "role" | "notes" | "setup" | "log";

function SideRail({ view, name, onShowCard }: { view: MafiaView; name: Name; onShowCard(): void }) {
  const t = useT();
  const you = view.you;
  const tabs: Tab[] = you ? ["role", "notes", "setup", "log"] : ["setup", "log"];
  const [tab, setTab] = useState<Tab>(tabs[0]!);
  const known = you?.knowledge.length ?? 0;
  const [seenNotes, setSeenNotes] = useState(known);
  const unread = tab === "notes" ? 0 : Math.max(0, known - seenNotes);
  useEffect(() => {
    if (tab === "notes") setSeenNotes(known);
  }, [tab, known]);
  const current = tabs.includes(tab) ? tab : tabs[0]!;
  return (
    <aside className="mf-rail-panel">
      <div className="mf-tabs" role="tablist" aria-label={t("mafia.ui.panel")}>
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" id={`mf-tab-${k}`} aria-controls={`mf-pane-${k}`} aria-selected={current === k} onClick={() => setTab(k)}>
            {t(`mafia.ui.tab.${k}`)}
            {k === "notes" && unread > 0 && <span className="mf-tab-dot">{unread}</span>}
          </button>
        ))}
      </div>
      <div className="mf-pane" role="tabpanel" id={`mf-pane-${current}`} aria-labelledby={`mf-tab-${current}`}>
        {current === "role" && you && <RolePane view={view} name={name} onShowCard={onShowCard} />}
        {current === "notes" && you && <NotesPane view={view} name={name} />}
        {current === "setup" && <SetupPane view={view} />}
        {current === "log" && <LogPane view={view} name={name} />}
      </div>
    </aside>
  );
}

function RolePane({ view, name, onShowCard }: { view: MafiaView; name: Name; onShowCard(): void }) {
  const t = useT();
  const you = view.you!;
  const [hidden, setHidden] = useState(false);
  const [more, setMore] = useState(false);
  const mates = view.players.filter((p) => p.seat !== you.seat && p.role && ROLES[p.role]?.team === you.team && you.team !== "town" && you.team !== null);
  return (
    <div className="mf-role-pane" data-faction={you.faction}>
      <div className="mf-role-top">
        {hidden ? <RoleSeal size={64} /> : <RoleSeal role={you.role} size={64} />}
        <div className="min-w-0 flex-1">
          <p className="mf-kicker">{t("mafia.board.yourRole")}</p>
          <h3 className="mf-role-title">{hidden ? "•••" : t(`mafia.role.${you.role}.name`)}</h3>
          {!hidden && <p className="mf-role-faction">{t(`mafia.faction.${you.faction}`)}</p>}
        </div>
        <button type="button" className="mf-icon-btn" onClick={() => setHidden((h) => !h)} aria-label={hidden ? t("mafia.board.showRole") : t("mafia.board.hideRole")} title={hidden ? t("mafia.board.showRole") : t("mafia.board.hideRole")}>
          {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
        </button>
      </div>
      {!hidden && (
        <>
          <p className="mf-role-text">{more ? t(`mafia.role.${you.role}.long`) : t(`mafia.role.${you.role}.short`)}</p>
          <Abilities abilities={you.abilities} />
          {(you.lives > 0 || you.immunity > 0) && (
            <p className="mf-role-meta">
              {you.lives > 0 && t("mafia.board.lives", { n: you.lives })} {you.immunity > 0 && t("mafia.board.immunity", { n: you.immunity })}
            </p>
          )}
          {mates.length > 0 && (
            <div className="mf-mates">
              <p className="mf-kicker">{t("mafia.ui.teammates")}</p>
              <ul>
                {mates.map((m) => (
                  <li key={m.seat} data-faction={m.role ? factionOf(m.role) : undefined}>
                    <RoleIcon role={m.role!} size={13} />
                    <span>
                      <b>{name(m.seat)}</b> · {t(`mafia.role.${m.role}.name`)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mf-role-actions">
            <button type="button" className="mf-btn-quiet" aria-expanded={more} onClick={() => setMore((m) => !m)}>
              <ChevronDown size={14} aria-hidden="true" className={more ? "rotate-180" : ""} /> {more ? t("mafia.ui.less") : t("mafia.ui.more")}
            </button>
            <button type="button" className="mf-btn-quiet" onClick={onShowCard}>
              <ScrollText size={14} aria-hidden="true" /> {t("mafia.ui.revealAgain")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Abilities({ abilities }: { abilities: AbilityView[] }) {
  const t = useT();
  if (!abilities.length) return null;
  return (
    <ul className="mf-abilities">
      {abilities.map((a) => (
        <li key={a.key} data-usable={a.usable ? "true" : undefined}>
          <span className="mf-ability-when">{t(`mafia.ui.when.${a.when}`)}</span>
          <b>{t(`mafia.ability.${a.key}`)}</b>
          <span className="mf-ability-uses">{a.usesLeft === null ? t("mafia.ui.unlimited") : a.usesLeft === 0 ? t("mafia.board.usedUp") : t("mafia.board.usesLeft", { n: a.usesLeft })}</span>
        </li>
      ))}
    </ul>
  );
}

function NotesPane({ view, name }: { view: MafiaView; name: Name }) {
  const t = useT();
  const items = [...view.you!.knowledge].reverse();
  if (!items.length) return <p className="mf-empty">{t("mafia.ui.notesEmpty")}</p>;
  return (
    <ul className="mf-notes">
      {items.map((k, i) => {
        const tone = knowledgeTone(k);
        return (
          <li key={i} data-tone={tone}>
            <span className="mf-note-when">{t("mafia.board.night", { n: k.night + 1 })}</span>
            <span className="mf-note-text">
              {tone === "bad" ? <Skull size={13} aria-hidden="true" /> : tone === "good" ? <ShieldCheck size={13} aria-hidden="true" /> : <Search size={13} aria-hidden="true" />}
              {knowledgeText(k, t, name)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function SetupPane({ view }: { view: MafiaView }) {
  const t = useT();
  const dealt = Object.entries(view.dealt).filter(([, n]) => n > 0) as Array<[RoleId, number]>;
  const counts = { town: 0, mafia: 0, triad: 0, neutral: 0 } as Record<Faction, number>;
  for (const [r, n] of dealt) counts[factionOf(r)] += n;
  return (
    <div className="mf-setup-pane">
      <FactionBar counts={counts} total={view.players.length} />
      {FACTIONS.filter((f) => counts[f] > 0).map((f) => (
        <div key={f} className="mf-dealt-group" data-faction={f}>
          <p className="mf-dealt-head">
            {t(`mafia.faction.${f}`)} <b>{counts[f]}</b>
          </p>
          <ul className="mf-dealt">
            {dealt
              .filter(([r]) => factionOf(r) === f)
              .map(([r, n]) => (
                <li key={r} title={t(`mafia.role.${r}.short`)}>
                  <RoleIcon role={r} size={14} />
                  <span>{t(`mafia.role.${r}.name`)}</span>
                  {n > 1 && <b>×{n}</b>}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function LogPane({ view, name }: { view: MafiaView; name: Name }) {
  const t = useT();
  const items = view.log.map((e, i) => ({ e, i })).reverse();
  return (
    <ol className="mf-log">
      {items.map(({ e, i }) => (
        <li key={i} data-kind={e.kind}>
          <LogIcon e={e} />
          <span>{logText(e, t, name)}</span>
        </li>
      ))}
    </ol>
  );
}

function LogIcon({ e }: { e: LogEntry }) {
  const size = 13;
  switch (e.kind) {
    case "night_falls":
      return <Moon size={size} aria-hidden="true" />;
    case "morning":
      return <Sun size={size} aria-hidden="true" />;
    case "death":
      return <Skull size={size} aria-hidden="true" />;
    case "quiet_night":
      return <ShieldCheck size={size} aria-hidden="true" />;
    case "nominated":
    case "pardon":
      return <Gavel size={size} aria-hidden="true" />;
    case "vote":
      return <Vote size={size} aria-hidden="true" />;
    default:
      return <Sparkles size={size} aria-hidden="true" />;
  }
}

// ───────────────────────────── events: curtain and notices ─────────────────────────────

interface TableEvent {
  id: number;
  tone: "night" | "day" | "bad" | "good" | "info" | "private";
  icon: ReactNode;
  title: string;
  body?: string;
}

interface Events {
  items: TableEvent[];
  curtain: { id: number; night: boolean; title: string; sub: string } | null;
  dismiss(id: number): void;
}

/** Log entries added since `prev` (the log is append-only and capped, a restart starts it over). */
function newEntries(prev: LogEntry[], next: LogEntry[]): LogEntry[] {
  if (!prev.length) return next;
  const last = JSON.stringify(prev[prev.length - 1]);
  for (let i = next.length - 1; i >= 0; i--) if (JSON.stringify(next[i]) === last) return next.slice(i + 1);
  return next.length < prev.length ? [] : next.slice(prev.length);
}

let eventSeq = 0;

function useTableEvents(view: MafiaView, name: Name, t: TFunction): Events {
  const [items, setItems] = useState<TableEvent[]>([]);
  const [curtain, setCurtain] = useState<Events["curtain"]>(null);
  const prev = useRef<{ log: LogEntry[]; know: number; phase: string; phaseId: number } | null>(null);
  const knowledge = view.you?.knowledge;

  useEffect(() => {
    const before = prev.current;
    prev.current = { log: view.log, know: knowledge?.length ?? 0, phase: view.phase, phaseId: view.phaseId };
    if (!before || view.phase === "over") return;
    const fresh: TableEvent[] = [];
    const ev = (e: Omit<TableEvent, "id">) => fresh.push({ ...e, id: ++eventSeq });
    for (const e of newEntries(before.log, view.log)) {
      switch (e.kind) {
        case "death":
          ev({ tone: "bad", icon: <Skull size={16} />, title: e.when === "night" ? t("mafia.ui.ev.killed", { name: name(e.seat) }) : t("mafia.ui.ev.eliminated", { name: name(e.seat) }), body: e.reveal ? (ROLES[e.reveal] ? t(`mafia.role.${e.reveal}.name`) : t(`mafia.faction.${e.reveal}`)) : undefined });
          break;
        case "quiet_night":
          ev({ tone: "good", icon: <ShieldCheck size={16} />, title: t("mafia.ui.noDeaths") });
          break;
        case "nominated":
          ev({ tone: "info", icon: <Gavel size={16} />, title: t("mafia.ui.ev.nominated", { target: name(e.target) }), body: t("mafia.ui.ev.by", { name: name(e.by) }) });
          break;
        case "vote":
          if (!e.executed.length) ev({ tone: "info", icon: <Vote size={16} />, title: e.tie ? t("mafia.log.vote_tie") : t("mafia.log.vote_none") });
          break;
        case "pardon":
        case "immunity":
        case "nuclear":
        case "revenge":
        case "mayor":
        case "jester":
        case "silenced":
          ev({ tone: "info", icon: <Sparkles size={16} />, title: t("mafia.ui.ev.special"), body: logText(e, t, name) });
          break;
        default:
          break;
      }
    }
    const know = knowledge?.length ?? 0;
    if (knowledge && know > before.know) {
      for (const k of knowledge.slice(before.know)) ev({ tone: "private", icon: <Search size={16} />, title: t("mafia.ui.ev.private"), body: knowledgeText(k, t, name) });
    }
    if (view.phaseId !== before.phaseId) {
      const wasNight = NIGHT.has(before.phase);
      const isNight = NIGHT.has(view.phase);
      if (isNight !== wasNight || (view.phase === "night" && before.phase !== "night")) {
        setCurtain({
          id: ++eventSeq,
          night: isNight,
          title: isNight ? t("mafia.board.night", { n: view.night + 1 }) : t("mafia.board.day", { n: view.day }),
          sub: isNight ? t("mafia.ui.stageSleep") : t("mafia.ui.townWakes"),
        });
      } else if (view.phase === "voting") {
        ev({ tone: "day", icon: <Vote size={16} />, title: t("mafia.ui.ev.voting") });
      }
    }
    if (fresh.length) setItems((cur) => [...cur, ...fresh].slice(-4));
    // Only new log lines, knowledge or a new phase produce events.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.log, view.phaseId, knowledge?.length]);

  useEffect(() => {
    if (!curtain) return;
    const id = setTimeout(() => setCurtain(null), 1900);
    return () => clearTimeout(id);
  }, [curtain]);

  return { items, curtain, dismiss: (id) => setItems((cur) => cur.filter((e) => e.id !== id)) };
}

function Curtain({ events }: { events: Events }) {
  if (!events.curtain) return null;
  return (
    <div key={events.curtain.id} className="mf-curtain" data-night={events.curtain.night ? "true" : undefined} aria-hidden="true">
      <span className="mf-curtain-icon">{events.curtain.night ? <Moon size={34} /> : <Sun size={34} />}</span>
      <span className="mf-curtain-title">{events.curtain.title}</span>
      <span className="mf-curtain-sub">{events.curtain.sub}</span>
    </div>
  );
}

/** One notice at a time in the header's free middle; the next waits its turn. */
function HeaderNotice({ events }: { events: Events }) {
  const e = events.items[0];
  return (
    <div className="mf-notices" aria-live="polite">
      {e && <Notice key={e.id} e={e} onDone={() => events.dismiss(e.id)} />}
    </div>
  );
}

function Notice({ e, onDone }: { e: TableEvent; onDone(): void }) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const id = setTimeout(() => done.current(), e.tone === "private" ? 6000 : 3600);
    return () => clearTimeout(id);
  }, [e.tone]);
  return (
    <div className="mf-notice" data-tone={e.tone}>
      <span className="mf-notice-icon" aria-hidden="true">
        {e.icon}
      </span>
      <span className="min-w-0">
        <b>{e.title}</b>
        {e.body && <span>{e.body}</span>}
      </span>
    </div>
  );
}

// ───────────────────────────── the role card dealt at the start ─────────────────────────────

/** Opens the role card once when the roles are dealt (the night of introductions). */
function useRevealOnDeal(view: MafiaView): [boolean, (open: boolean) => void] {
  const you = view.you;
  const key = you && view.phase === "intro" ? `mf-dealt:${view.phaseId}:${you.seat}:${you.role}` : null;
  const [open, setOpen] = useState(false);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!key || shown.current === key) return;
    shown.current = key;
    let seen = false;
    try {
      seen = sessionStorage.getItem(key) === "1";
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage may be unavailable (private mode); the card then shows once per page load.
    }
    if (!seen) setOpen(true);
  }, [key]);
  return [open, setOpen];
}

function RoleReveal({ view, name, onClose }: { view: MafiaView; name: Name; onClose(): void }) {
  const t = useT();
  const you = view.you!;
  const [flipped, setFlipped] = useState(false);
  const close = useRef<HTMLButtonElement>(null);
  const flip = useRef<HTMLButtonElement>(null);
  const mates = useMemo(
    () => view.players.filter((p) => p.seat !== you.seat && p.role && ROLES[p.role]?.team === you.team && you.team !== "town" && you.team !== null),
    [view.players, you.seat, you.team],
  );
  useEffect(() => {
    (flipped ? close : flip).current?.focus();
  }, [flipped]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  const nightAbilities = you.abilities.filter((a) => a.when === "night");
  return (
    <div className="mf-reveal" role="dialog" aria-modal="true" aria-label={t("mafia.ui.revealKicker")}>
      <div className="mf-reveal-card" data-flipped={flipped ? "true" : undefined} data-faction={you.faction}>
        <div className="mf-reveal-face mf-reveal-back">
          <span className="mf-reveal-emblem" aria-hidden="true">
            <RoleSeal size={96} />
          </span>
          <p className="mf-kicker">{t("mafia.ui.revealKicker")}</p>
          <p className="mf-reveal-hint">{t("mafia.ui.revealPrivate")}</p>
          <button ref={flip} type="button" className="mf-btn-primary" onClick={() => setFlipped(true)}>
            {t("mafia.ui.revealTap")}
          </button>
        </div>
        <div className="mf-reveal-face mf-reveal-front" aria-hidden={!flipped}>
          <RoleSeal role={you.role} size={104} />
          <p className="mf-kicker">{t(`mafia.faction.${you.faction}`)}</p>
          <h2 className="mf-reveal-name">{t(`mafia.role.${you.role}.name`)}</h2>
          <p className="mf-reveal-text">{t(`mafia.role.${you.role}.long`)}</p>
          {nightAbilities.length > 0 ? (
            <p className="mf-reveal-how">
              <Moon size={14} aria-hidden="true" /> {t("mafia.ui.revealNight", { actions: nightAbilities.map((a) => t(`mafia.ability.${a.key}`)).join(" / ") })}
            </p>
          ) : (
            <p className="mf-reveal-how">
              <Sun size={14} aria-hidden="true" /> {t("mafia.ui.revealDay")}
            </p>
          )}
          <Abilities abilities={you.abilities} />
          {mates.length > 0 && (
            <p className="mf-reveal-mates">
              <b>{t("mafia.ui.teammates")}:</b> {mates.map((m) => `${name(m.seat)} (${t(`mafia.role.${m.role}.name`)})`).join(", ")}
            </p>
          )}
          <button ref={close} type="button" className="mf-btn-primary" tabIndex={flipped ? 0 : -1} onClick={onClose}>
            {t("mafia.ui.revealGot")}
          </button>
        </div>
      </div>
    </div>
  );
}
