/**
 * The table's social layer around the Mafia game: live cameras and voice activity at the seats,
 * the control bar (voice, microphone, camera, devices, raised hand, reactions), where your voice
 * goes right now (the table, the Mafia's room at night, the Ghost Lounge, a breakout room — or
 * nowhere: the night pauses a citizen's microphone and camera), breakout rooms (host panel and the
 * players' banner) and the device check before joining.
 *
 * Nothing here decides who hears whom: the server's communication zones do (it refuses and closes
 * media and chat outside them). The UI only shows what the server sent: a camera that is not
 * delivered is simply not there, and a paused microphone is paused by the session itself.
 */
import "./text";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Camera,
  CameraOff,
  DoorOpen,
  Ghost,
  Hand,
  HeadphoneOff,
  Headphones,
  Lock,
  Mic,
  MicOff,
  Moon,
  PhoneOff,
  Settings2,
  Smile,
  Split,
  Unlock,
  Users,
  Video,
  X,
} from "lucide-react";
import { BREAKOUT, REACTIONS, type BreakoutDto, type Reaction, type RoomSnapshot } from "@corpo/shared/client";
import { useT } from "../../i18n";
import { useCountdown } from "../../components/ui";
import { VoiceSettings } from "../../components/VoicePanel";
import { useVoice } from "../../voice/store";
import type { ReactionEvent } from "../../hooks/useRoom";
import { Portal } from "./common";

/** Level above which a microphone counts as carrying speech (same as the voice panel). */
const SPEAKING = 0.08;

export const REACTION_GLYPH: Record<Reaction, string> = {
  clap: "👏",
  laugh: "😂",
  wow: "😮",
  think: "🤔",
  angry: "😠",
  up: "👍",
  down: "👎",
  heart: "❤️",
};

export interface TableSocial {
  room: RoomSnapshot;
  myUserId: string;
  canManage: boolean;
  spectator: boolean;
  /** Voice chat exists on this server. */
  voice: boolean;
  reactions: ReactionEvent[];
  send(msg: Record<string, unknown>): void;
}

/** Provided by the room page; null in practice games (no room, no voice). */
export const TableSocialContext = createContext<TableSocial | null>(null);

export function useTableSocial(): TableSocial | null {
  return useContext(TableSocialContext);
}

// ───────────────────────────── at the seats ─────────────────────────────

function VideoTile({ stream, mirrored, label }: { stream: MediaStream; mirrored?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    void el.play?.().catch(() => undefined);
    return () => {
      if (el.srcObject === stream) el.srcObject = null;
    };
  }, [stream]);
  // Audio plays through the voice session (per-player volume); the tile itself is always muted.
  return <video ref={ref} className="mf-video" data-mirrored={mirrored ? "true" : undefined} autoPlay playsInline muted aria-label={label} />;
}

/** A ring that lights while this player's microphone carries speech (subscribes to its own level only). */
function TalkRing({ userId, me }: { userId: string; me: boolean }) {
  const talking = useVoice((s) => {
    const p = s.room?.participants.find((x) => x.userId === userId);
    if (!p?.micOn || (me && !s.transmitting)) return false;
    const level = me ? s.localLevel : (s.levels[userId] ?? 0);
    return level > SPEAKING && !s.prefs.localMuted.includes(userId);
  });
  return talking ? <span className="mf-talk" aria-hidden="true" /> : null;
}

export interface SeatSocial {
  media?: ReactNode;
  live?: ReactNode;
  micOff?: boolean;
  hand?: boolean;
  reaction?: ReactNode;
  /** Extra words for the seat's accessible name. */
  says: string[];
}

/** What the social layer adds to each seat, by user id (bots and empty seats get nothing). */
export function useSeatSocial(): (userId: string | null | undefined, name: string) => SeatSocial {
  const t = useT();
  const social = useTableSocial();
  const videos = useVoice((s) => s.videos);
  const localVideo = useVoice((s) => s.localVideo);
  const participants = useVoice((s) => s.room?.participants);
  const inVoice = useVoice((s) => s.status !== "idle" && s.status !== "joining");
  const hands = social?.room.hands;
  const reactions = social?.reactions;
  return useMemo(() => {
    const latest = new Map<string, Reaction>();
    for (const r of reactions ?? []) latest.set(r.userId, r.reaction);
    return (userId, name) => {
      if (!userId || !social) return { says: [] };
      const me = userId === social.myUserId;
      const stream = me ? localVideo : (videos[userId] ?? null);
      const p = participants?.find((x) => x.userId === userId);
      const hand = Boolean(hands?.includes(userId));
      const reaction = latest.get(userId);
      const says: string[] = [];
      if (p) says.push(p.micOn ? t("voice.micOn") : t("voice.micOff"));
      if (stream) says.push(t("mafia.social.cameraOn"));
      if (hand) says.push(t("mafia.social.handRaised"));
      return {
        media: stream ? <VideoTile stream={stream} mirrored={me} label={t("mafia.social.cameraOf", { name })} /> : undefined,
        live: p && (inVoice || me) ? <TalkRing userId={userId} me={me} /> : undefined,
        // Withheld participants (out of earshot) are not marked: at night everyone looks the same.
        micOff: Boolean(inVoice && p && !p.micOn && p.audible !== false),
        hand,
        reaction: reaction ? <span key={`${userId}-${reaction}`}>{REACTION_GLYPH[reaction]}</span> : undefined,
        says,
      };
    };
  }, [social, videos, localVideo, participants, hands, reactions, inVoice, t]);
}

// ───────────────────────────── where my voice goes ─────────────────────────────

type ZoneKind = "table" | "mafia" | "triad" | "dead" | "spectators" | "breakout" | "paused" | "other";

function zoneKind(zone: string | null): ZoneKind {
  if (zone === null) return "paused";
  if (zone === "public") return "table";
  if (zone === "mafia" || zone === "triad" || zone === "dead" || zone === "spectators") return zone;
  if (zone.startsWith("breakout:")) return "breakout";
  return "other";
}

function ZoneChip({ breakoutIndex }: { breakoutIndex: number | null }) {
  const t = useT();
  const zone = useVoice((s) => s.zone);
  const inVoice = useVoice((s) => s.status !== "idle" && s.status !== "joining");
  const kind = zoneKind(zone);
  const Icon = kind === "paused" ? Moon : kind === "dead" ? Ghost : kind === "breakout" ? DoorOpen : kind === "spectators" ? Users : kind === "table" ? Users : Lock;
  const text =
    kind === "breakout" && breakoutIndex !== null
      ? t("mafia.social.zone.breakout", { n: breakoutIndex + 1 })
      : t(`mafia.social.zone.${kind === "breakout" ? "breakoutAny" : kind}`);
  return (
    <span className="mf-zone" data-zone={kind} role="status" aria-live="polite">
      <Icon size={14} aria-hidden="true" />
      <span className="mf-zone-text">
        <b>{text}</b>
        {inVoice && <small>{t(`mafia.social.zoneHint.${kind === "breakout" ? "breakout" : kind}`)}</small>}
      </span>
    </span>
  );
}

// ───────────────────────────── control bar ─────────────────────────────

function ReactionPicker({ onPick, onClose }: { onPick(r: Reaction): void; onClose(): void }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    ref.current?.querySelector("button")?.focus();
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="mf-react-pick" role="menu" aria-label={t("mafia.social.react")}>
      {REACTIONS.map((r) => (
        <button key={r} type="button" role="menuitem" onClick={() => onPick(r)} aria-label={t(`mafia.social.reaction.${r}`)} title={t(`mafia.social.reaction.${r}`)}>
          {REACTION_GLYPH[r]}
        </button>
      ))}
    </div>
  );
}

/**
 * The bar under the table: voice and camera on the left, hand and reactions in the middle, where
 * your voice goes on the right. Works without voice too (hand, reactions).
 */
export function SocialBar({ playing }: { playing: boolean }) {
  const t = useT();
  const social = useTableSocial();
  const status = useVoice((s) => s.status);
  const room = useVoice((s) => s.room);
  const micOn = useVoice((s) => s.micOn);
  const camOn = useVoice((s) => s.camOn);
  const deafened = useVoice((s) => s.deafened);
  const transmitting = useVoice((s) => s.transmitting);
  const zone = useVoice((s) => s.zone);
  const mode = useVoice((s) => s.prefs.mode);
  const error = useVoice((s) => s.error);
  const audioBlocked = useVoice((s) => s.audioBlocked);
  const myId = useVoice((s) => s.myUserId);
  const { join, leave, toggleMic, toggleCam, setDeafened, setPtt, clearError, resumeAudio } = useVoice.getState();
  const [picker, setPicker] = useState(false);
  const [settings, setSettings] = useState(false);
  const [check, setCheck] = useState(false);
  const [breakoutPanel, setBreakoutPanel] = useState(false);
  const lastReact = useRef(0);
  if (!social) return null;

  const inVoice = status !== "idle" && status !== "joining";
  const me = room?.participants.find((p) => p.userId === myId);
  const hands = social.room.hands ?? [];
  const handUp = hands.includes(social.myUserId);
  const breakouts = social.room.breakouts ?? null;
  const myBreakout = breakouts?.rooms.find((r) => r.members.includes(social.myUserId)) ?? null;
  const canHand = !social.spectator && (zone === "public" || !inVoice) && !myBreakout;
  const videoAllowed = room?.video !== false;
  const breakoutsAllowed = social.room.settings.breakouts !== false;

  const react = (r: Reaction) => {
    // The server allows a few per 10 seconds; the client keeps a small gap so taps never pile up.
    if (Date.now() - lastReact.current < 600) return;
    lastReact.current = Date.now();
    social.send({ type: "room.react", reaction: r });
    setPicker(false);
  };

  return (
    <div className="mf-social" data-paused={inVoice && !transmitting ? "true" : undefined}>
      {breakouts && <BreakoutBanner breakouts={breakouts} mine={myBreakout ? breakouts.rooms.indexOf(myBreakout) : null} canManage={social.canManage} onManage={() => setBreakoutPanel(true)} />}
      <div className="mf-social-bar" role="toolbar" aria-label={t("mafia.social.controls")}>
        <div className="mf-social-group">
          {social.voice && room && !inVoice && (
            <>
              <button type="button" className="mf-btn-primary mf-social-join" disabled={status === "joining" || Boolean(room.blocked)} onClick={() => void join()}>
                <Headphones size={16} aria-hidden="true" /> {status === "joining" ? t("voice.joining") : t("mafia.social.joinVoice")}
              </button>
              <button type="button" className="mf-icon-btn" onClick={() => setCheck(true)} aria-label={t("mafia.social.deviceCheck")} title={t("mafia.social.deviceCheck")}>
                <Settings2 size={16} />
              </button>
            </>
          )}
          {social.voice && inVoice && (
            <>
              {mode === "ptt" ? (
                <button
                  type="button"
                  className="mf-ctl select-none touch-none"
                  data-on={micOn ? "true" : undefined}
                  disabled={!transmitting || me?.serverMuted}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    void setPtt(true);
                  }}
                  onPointerUp={() => void setPtt(false)}
                  onPointerCancel={() => void setPtt(false)}
                  onContextMenu={(e) => e.preventDefault()}
                  aria-pressed={micOn}
                >
                  <Mic size={17} aria-hidden="true" />
                  <span>{t("voice.holdToTalk")}</span>
                </button>
              ) : (
                <button type="button" className="mf-ctl" data-on={micOn ? "true" : undefined} data-paused={!transmitting ? "true" : undefined} disabled={me?.serverMuted} onClick={() => void toggleMic()} aria-pressed={micOn}>
                  {micOn ? <Mic size={17} aria-hidden="true" /> : <MicOff size={17} aria-hidden="true" />}
                  <span>{!transmitting && micOn ? t("mafia.social.micPaused") : micOn ? t("voice.micOn") : t("voice.micOff")}</span>
                </button>
              )}
              {videoAllowed && (
                <button type="button" className="mf-ctl" data-on={camOn ? "true" : undefined} data-paused={!transmitting ? "true" : undefined} onClick={() => void toggleCam()} aria-pressed={camOn}>
                  {camOn ? <Camera size={17} aria-hidden="true" /> : <CameraOff size={17} aria-hidden="true" />}
                  <span>{!transmitting && camOn ? t("mafia.social.camPaused") : camOn ? t("mafia.social.camOn") : t("mafia.social.camOff")}</span>
                </button>
              )}
              <button type="button" className="mf-icon-btn" data-on={deafened ? "danger" : undefined} onClick={() => setDeafened(!deafened)} aria-pressed={deafened} aria-label={deafened ? t("voice.undeafen") : t("voice.deafen")} title={deafened ? t("voice.undeafen") : t("voice.deafen")}>
                {deafened ? <HeadphoneOff size={16} /> : <Headphones size={16} />}
              </button>
              <button type="button" className="mf-icon-btn" onClick={() => setSettings((v) => !v)} aria-expanded={settings} aria-label={t("voice.settings")} title={t("voice.settings")}>
                <Settings2 size={16} />
              </button>
              <button type="button" className="mf-icon-btn" data-on="danger" onClick={leave} aria-label={t("mafia.social.leaveVoice")} title={t("mafia.social.leaveVoice")}>
                <PhoneOff size={16} />
              </button>
            </>
          )}
        </div>

        <div className="mf-social-group">
          {!social.spectator && (
            <button
              type="button"
              className="mf-ctl"
              data-on={handUp ? "true" : undefined}
              disabled={!canHand && !handUp}
              onClick={() => social.send({ type: "room.hand", raised: !handUp })}
              aria-pressed={handUp}
              title={!canHand && !handUp ? t("mafia.social.handClosed") : undefined}
            >
              <Hand size={17} aria-hidden="true" />
              <span>{handUp ? t("mafia.social.lowerHand") : t("mafia.social.raiseHand")}</span>
            </button>
          )}
          <span className="mf-react-wrap">
            <button type="button" className="mf-icon-btn" onClick={() => setPicker((v) => !v)} aria-expanded={picker} aria-haspopup="menu" aria-label={t("mafia.social.react")} title={t("mafia.social.react")}>
              <Smile size={16} />
            </button>
            {picker && <ReactionPicker onPick={react} onClose={() => setPicker(false)} />}
          </span>
          {social.canManage && breakoutsAllowed && (
            <button type="button" className="mf-icon-btn" onClick={() => setBreakoutPanel(true)} aria-label={t("mafia.breakout.title")} title={t("mafia.breakout.title")}>
              <Split size={16} />
            </button>
          )}
        </div>

        {social.voice && (playing || inVoice) && <ZoneChip breakoutIndex={myBreakout && breakouts ? breakouts.rooms.indexOf(myBreakout) : null} />}
      </div>

      {social.canManage && hands.length > 0 && <HandQueue hands={hands} />}

      {inVoice && audioBlocked && (
        <p role="alert" className="mf-social-note" data-tone="warn">
          <span>{t("voice.audioBlocked")}</span>
          <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={resumeAudio}>
            {t("voice.enableSound")}
          </button>
        </p>
      )}
      {error && (
        <p className="mf-social-note" data-tone="warn">
          <span>{t(voiceErrorKey(error))}</span>
          <button type="button" className="mf-icon-btn" onClick={clearError} aria-label={t("common.close")}>
            <X size={14} />
          </button>
        </p>
      )}
      {settings && inVoice && (
        <div className="mf-social-settings">
          <VoiceSettings onClose={() => setSettings(false)} />
        </div>
      )}
      {check && (
        <Portal>
          <DeviceCheck onClose={() => setCheck(false)} onJoin={() => void join()} canJoin={Boolean(social.voice && room && !inVoice && !room.blocked)} />
        </Portal>
      )}
      {breakoutPanel && social.canManage && (
        <Portal>
          <BreakoutPanel social={social} onClose={() => setBreakoutPanel(false)} />
        </Portal>
      )}
    </div>
  );
}

function voiceErrorKey(code: string): string {
  if (code.startsWith("mic_")) return `voice.errors.${code}`;
  if (code.startsWith("cam_")) return `voice.errors.${code === "cam_denied" || code === "cam_no_device" ? code : "cam_failed"}`;
  return `voice.errors.${code.startsWith("voice_") ? code : "voice_failed"}`;
}

/** The host sees the raised hands in order and can lower one. */
function HandQueue({ hands }: { hands: string[] }) {
  const t = useT();
  const social = useTableSocial()!;
  const nameOf = (id: string) => social.room.seats.find((s) => s.user?.id === id)?.user?.username ?? t("mafia.social.someone");
  return (
    <ol className="mf-hands" aria-label={t("mafia.social.handQueue")}>
      {hands.map((id, i) => (
        <li key={id}>
          <span className="mf-hands-n">{i + 1}</span>
          <Hand size={13} aria-hidden="true" />
          <span className="truncate">{nameOf(id)}</span>
          <button type="button" className="mf-hands-x" onClick={() => social.send({ type: "room.hand", raised: false, userId: id })} aria-label={t("mafia.social.lowerHandOf", { name: nameOf(id) })}>
            <X size={12} />
          </button>
        </li>
      ))}
    </ol>
  );
}

// ───────────────────────────── breakout rooms ─────────────────────────────

function mmss(s: number | null): string {
  if (s === null) return "";
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function BreakoutBanner({ breakouts, mine, canManage, onManage }: { breakouts: BreakoutDto; mine: number | null; canManage: boolean; onManage(): void }) {
  const t = useT();
  const left = useCountdown(breakouts.endsAt);
  return (
    <div className="mf-breakout-banner" role="status">
      <DoorOpen size={16} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <b>{mine !== null ? t("mafia.breakout.youAreIn", { n: mine + 1 }) : t("mafia.breakout.open", { n: breakouts.rooms.length })}</b>
        <small>{mine !== null ? t("mafia.breakout.returnHint") : t("mafia.breakout.mainHint")}</small>
      </span>
      <span className="mf-breakout-time" aria-label={t("mafia.breakout.timeLeft", { time: mmss(left) })}>
        {mmss(left)}
      </span>
      {canManage && (
        <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={onManage}>
          {t("mafia.breakout.manage")}
        </button>
      )}
    </div>
  );
}

/** Players who can be sent to a breakout room: seated people (bots have nothing to say there). */
function eligiblePlayers(room: RoomSnapshot): Array<{ id: string; name: string }> {
  return room.seats.filter((s) => s.occupant === "human" && s.user).map((s) => ({ id: s.user!.id, name: s.user!.username }));
}

function BreakoutPanel({ social, onClose }: { social: TableSocial; onClose(): void }) {
  const t = useT();
  const { room, send } = social;
  const open = room.breakouts ?? null;
  const players = eligiblePlayers(room);
  const [rooms, setRooms] = useState(Math.min(BREAKOUT.maxRooms, Math.max(BREAKOUT.minRooms, Math.floor(players.length / 3) || 1)));
  const [capacity, setCapacity] = useState(Math.min(BREAKOUT.maxCapacity, Math.max(BREAKOUT.minCapacity, 4)));
  const [seconds, setSeconds] = useState(120);
  const [manual, setManual] = useState(false);
  const [assign, setAssign] = useState<Record<string, number | null>>({});
  useSheetKeys(onClose);

  const start = () => {
    const list = Object.entries(assign)
      .filter(([, r]) => r !== null && r !== undefined && r < rooms)
      .map(([userId, r]) => ({ userId, room: r! }));
    send({ type: "breakout.open", rooms, capacity, seconds, assign: manual ? list : "auto" });
    onClose();
  };

  const roomOf = (id: string) => open?.rooms.find((r) => r.members.includes(id))?.index ?? null;

  return (
    <div className="mf-sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mf-sheet mf-sheet-narrow" role="dialog" aria-modal="true" aria-labelledby="mf-bo-title">
        <button type="button" className="mf-icon-btn mf-sheet-close" aria-label={t("common.close")} onClick={onClose}>
          <X size={16} />
        </button>
        <h2 id="mf-bo-title" className="mf-sheet-title">
          <Split size={18} aria-hidden="true" /> {t("mafia.breakout.title")}
        </h2>
        <p className="mf-sheet-sub">{t("mafia.breakout.explain")}</p>

        {open ? (
          <div className="mf-bo-grid">
            {players.map((p) => (
              <label key={p.id} className="mf-bo-row">
                <span className="truncate">{p.name}</span>
                <select
                  className="mf-select"
                  value={roomOf(p.id) ?? ""}
                  onChange={(e) => send({ type: "breakout.move", userId: p.id, room: e.target.value === "" ? null : Number(e.target.value) })}
                  aria-label={t("mafia.breakout.roomOf", { name: p.name })}
                >
                  <option value="">{t("mafia.breakout.mainRoom")}</option>
                  {open.rooms.map((r) => (
                    <option key={r.id} value={r.index}>
                      {t("mafia.breakout.room", { n: r.index + 1 })} ({r.members.length}/{open.capacity})
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className="mf-sheet-foot">
              <button type="button" className="mf-btn-primary" data-tone="danger" onClick={() => send({ type: "breakout.close" })}>
                <DoorOpen size={15} aria-hidden="true" /> {t("mafia.breakout.closeAll")}
              </button>
            </div>
          </div>
        ) : (
          <div className="mf-bo-grid">
            <div className="mf-bo-fields">
              <label>
                <span>{t("mafia.breakout.rooms")}</span>
                <input type="number" className="mf-select" min={BREAKOUT.minRooms} max={BREAKOUT.maxRooms} value={rooms} onChange={(e) => setRooms(clamp(Number(e.target.value), BREAKOUT.minRooms, BREAKOUT.maxRooms))} />
              </label>
              <label>
                <span>{t("mafia.breakout.capacity")}</span>
                <input type="number" className="mf-select" min={BREAKOUT.minCapacity} max={BREAKOUT.maxCapacity} value={capacity} onChange={(e) => setCapacity(clamp(Number(e.target.value), BREAKOUT.minCapacity, BREAKOUT.maxCapacity))} />
              </label>
              <label>
                <span>{t("mafia.breakout.duration")}</span>
                <select className="mf-select" value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
                  {[30, 60, 90, 120, 180, 300, 600, 900].filter((s) => s >= BREAKOUT.minSeconds && s <= BREAKOUT.maxSeconds).map((s) => (
                    <option key={s} value={s}>
                      {mmss(s)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset className="mf-seg">
              <legend className="sr-only">{t("mafia.breakout.assign")}</legend>
              <button type="button" aria-pressed={!manual} onClick={() => setManual(false)}>
                {t("mafia.breakout.auto")}
              </button>
              <button type="button" aria-pressed={manual} onClick={() => setManual(true)}>
                {t("mafia.breakout.manual")}
              </button>
            </fieldset>
            {manual &&
              players.map((p) => (
                <label key={p.id} className="mf-bo-row">
                  <span className="truncate">{p.name}</span>
                  <select className="mf-select" value={assign[p.id] ?? ""} onChange={(e) => setAssign((a) => ({ ...a, [p.id]: e.target.value === "" ? null : Number(e.target.value) }))} aria-label={t("mafia.breakout.roomOf", { name: p.name })}>
                    <option value="">{t("mafia.breakout.mainRoom")}</option>
                    {Array.from({ length: rooms }, (_, i) => (
                      <option key={i} value={i}>
                        {t("mafia.breakout.room", { n: i + 1 })}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            <p className="mf-sheet-sub">{room.phase === "playing" ? t("mafia.breakout.phaseNote") : t("mafia.breakout.lobbyNote")}</p>
            <div className="mf-sheet-foot">
              <button type="button" className="mf-btn-primary" onClick={start} disabled={players.length < 2}>
                <DoorOpen size={15} aria-hidden="true" /> {t("mafia.breakout.start")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function clamp(n: number, lo: number, hi: number): number {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : lo;
}

function useSheetKeys(onClose: () => void): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
}

// ───────────────────────────── device check ─────────────────────────────

/**
 * Microphone meter, camera preview and device choice before joining. Nothing is captured until
 * the player presses "Test"; closing the sheet stops every track.
 */
function DeviceCheck({ onClose, onJoin, canJoin }: { onClose(): void; onJoin(): void; canJoin: boolean }) {
  const t = useT();
  const prefs = useVoice((s) => s.prefs);
  const setPrefs = useVoice((s) => s.setPrefs);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [withCam, setWithCam] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  useSheetKeys(onClose);

  const refresh = () =>
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then(setDevices)
      .catch(() => undefined);
  useEffect(refresh, []);

  const stop = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setStream(null);
    setLevel(0);
  };
  useEffect(() => stop, []);

  const test = async (cam: boolean) => {
    stop();
    setError(null);
    setWithCam(cam);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: prefs.inputId ? { exact: prefs.inputId } : undefined, noiseSuppression: prefs.noiseSuppression, echoCancellation: true },
        video: cam ? { deviceId: prefs.cameraId ? { exact: prefs.cameraId } : undefined, width: 320, height: 240 } : false,
      });
      streamRef.current = s;
      setStream(s);
      refresh(); // labels appear once access was given
    } catch (e) {
      const name = (e as { name?: string }).name;
      setError(name === "NotAllowedError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "no_device" : "failed");
    }
  };

  // Level meter from the test stream.
  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      setLevel(Math.min(1, Math.sqrt(sum / buf.length) * 4));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      src.disconnect();
      void ctx.close().catch(() => undefined);
    };
  }, [stream]);

  const inputs = devices.filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default");
  const cams = devices.filter((d) => d.kind === "videoinput" && d.deviceId);
  const canPickOutput = typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;
  const outputs = devices.filter((d) => d.kind === "audiooutput" && d.deviceId && d.deviceId !== "default");
  const video = stream && stream.getVideoTracks().length > 0 ? stream : null;

  return (
    <div className="mf-sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mf-sheet mf-sheet-narrow" role="dialog" aria-modal="true" aria-labelledby="mf-dc-title">
        <button type="button" className="mf-icon-btn mf-sheet-close" aria-label={t("common.close")} onClick={onClose}>
          <X size={16} />
        </button>
        <h2 id="mf-dc-title" className="mf-sheet-title">
          <Settings2 size={18} aria-hidden="true" /> {t("mafia.social.deviceCheck")}
        </h2>
        <p className="mf-sheet-sub">{t("mafia.social.deviceExplain")}</p>

        <div className="mf-dc">
          <div className="mf-dc-preview" data-empty={video ? undefined : "true"}>
            {video ? <VideoTile stream={video} mirrored label={t("mafia.social.preview")} /> : <Video size={28} aria-hidden="true" />}
          </div>
          <div className="mf-dc-fields">
            <label>
              <span>{t("voice.input")}</span>
              <select className="mf-select" value={prefs.inputId ?? ""} onChange={(e) => setPrefs({ inputId: e.target.value || null })}>
                <option value="">{t("voice.defaultDevice")}</option>
                {inputs.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `${t("voice.input")} ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
            <span className="mf-meter" role="meter" aria-label={t("mafia.social.micLevel")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
              <span style={{ width: `${Math.round(level * 100)}%` }} />
            </span>
            <label>
              <span>{t("mafia.social.camera")}</span>
              <select className="mf-select" value={prefs.cameraId ?? ""} onChange={(e) => setPrefs({ cameraId: e.target.value || null })}>
                <option value="">{t("voice.defaultDevice")}</option>
                {cams.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `${t("mafia.social.camera")} ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
            {canPickOutput && outputs.length > 0 && (
              <label>
                <span>{t("voice.output")}</span>
                <select className="mf-select" value={prefs.outputId ?? ""} onChange={(e) => setPrefs({ outputId: e.target.value || null })}>
                  <option value="">{t("voice.defaultDevice")}</option>
                  {outputs.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `${t("voice.output")} ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={() => void test(false)}>
                <Mic size={15} aria-hidden="true" /> {t("mafia.social.testMic")}
              </button>
              <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={() => void test(true)}>
                <Camera size={15} aria-hidden="true" /> {t("mafia.social.testCam")}
              </button>
              {stream && (
                <button type="button" className="mf-btn-quiet" onClick={stop}>
                  {t("mafia.social.stopTest")}
                </button>
              )}
            </div>
            {stream && <p className="mf-sheet-sub">{withCam ? t("mafia.social.testingCam") : t("mafia.social.testingMic")}</p>}
            {error && (
              <p className="mf-social-note" data-tone="warn">
                {t(`voice.errors.mic_${error}`)}
              </p>
            )}
          </div>
        </div>
        <div className="mf-sheet-foot">
          {canJoin && (
            <button
              type="button"
              className="mf-btn-primary"
              onClick={() => {
                stop();
                onJoin();
                onClose();
              }}
            >
              <Headphones size={15} aria-hidden="true" /> {t("mafia.social.joinVoice")}
            </button>
          )}
          <button type="button" className="mf-btn-quiet" data-variant="outline" onClick={onClose}>
            {t("mafia.lobby.done")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── host table switches (waiting room) ─────────────────────────────

/** Lock, breakout rooms, cameras and what happens to a dropped player: the host's table switches. */
export function TableSwitches() {
  const t = useT();
  const social = useTableSocial();
  const voiceRoom = useVoice((s) => s.room);
  const roomSwitch = useVoice((s) => s.roomSwitch);
  if (!social?.canManage) return null;
  const { room, send } = social;
  const locked = Boolean(room.locked);
  return (
    <section className="mf-lobby-card" aria-labelledby="mf-table-sw">
      <header className="mf-lobby-card-head">
        <Settings2 size={16} aria-hidden="true" />
        <div className="min-w-0">
          <h3 id="mf-table-sw">{t("mafia.social.tableSettings")}</h3>
        </div>
      </header>
      <button type="button" className="mf-switch" aria-pressed={locked} onClick={() => send({ type: "room.lock", locked: !locked })}>
        {locked ? <Lock size={15} aria-hidden="true" /> : <Unlock size={15} aria-hidden="true" />}
        <span>
          <b>{locked ? t("mafia.social.locked") : t("mafia.social.unlocked")}</b>
          <small>{t("mafia.social.lockHint")}</small>
        </span>
      </button>
      {room.phase === "waiting" && (
        <>
          <button type="button" className="mf-switch" aria-pressed={room.settings.breakouts !== false} onClick={() => send({ type: "room.updateSettings", settings: { breakouts: room.settings.breakouts === false } })}>
            <Split size={15} aria-hidden="true" />
            <span>
              <b>{t("mafia.social.breakoutsAllowed")}</b>
              <small>{t("mafia.social.breakoutsHint")}</small>
            </span>
          </button>
          <label className="mf-switch-row">
            <span>
              <b>{t("mafia.social.disconnect")}</b>
              <small>{t(`mafia.social.disconnectHint.${room.settings.disconnectMode ?? "bot"}`)}</small>
            </span>
            <select className="mf-select" value={room.settings.disconnectMode ?? "bot"} onChange={(e) => send({ type: "room.updateSettings", settings: { disconnectMode: e.target.value } })}>
              <option value="bot">{t("mafia.social.disconnectBot")}</option>
              <option value="idle">{t("mafia.social.disconnectIdle")}</option>
            </select>
          </label>
        </>
      )}
      {voiceRoom && (
        <button type="button" className="mf-switch" aria-pressed={voiceRoom.video !== false} onClick={() => roomSwitch({ video: voiceRoom.video === false })}>
          <Video size={15} aria-hidden="true" />
          <span>
            <b>{t("mafia.social.camerasAllowed")}</b>
            <small>{t("mafia.social.camerasHint")}</small>
          </span>
        </button>
      )}
    </section>
  );
}
