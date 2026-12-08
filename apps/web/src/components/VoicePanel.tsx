import { useEffect, useState } from "react";
import { Ban, Camera, CameraOff, HeadphoneOff, Headphones, Mic, MicOff, PhoneOff, Settings2, ShieldAlert, Signal, SignalLow, SignalMedium, Volume2, VolumeX, X } from "lucide-react";
import type { VoiceParticipantDto } from "@corpo/shared/client";
import { useT, useLocale } from "../i18n";
import { useVoice } from "../voice/store";
import { Avatar, UserName } from "./ui";

const SPEAKING = 0.08;

/** Readable label for a KeyboardEvent.code ("KeyV" → "V", "Space" → "Space"). */
function keyLabel(code: string): string {
  return code.replace(/^Key/, "").replace(/^Digit/, "");
}

function QualityIcon({ q }: { q: string }) {
  const t = useT();
  const label = t(`voice.quality.${q === "good" || q === "fair" || q === "poor" ? q : "unknown"}`);
  const cls = q === "good" ? "text-primary" : q === "fair" ? "text-warning" : q === "poor" ? "text-danger" : "text-muted";
  const Icon = q === "good" ? Signal : q === "fair" ? SignalMedium : SignalLow;
  return (
    <span className={`inline-flex items-center ${cls}`} title={label} aria-label={label}>
      <Icon size={13} />
    </span>
  );
}

/** Mic input meter (only while the microphone is on). */
function LevelBar({ level }: { level: number }) {
  return (
    <span className="h-1.5 w-16 rounded-full bg-surface-3 overflow-hidden" aria-hidden="true">
      <span className="block h-full bg-primary transition-[width] duration-100" style={{ width: `${Math.round(Math.min(1, level) * 100)}%` }} />
    </span>
  );
}

function ParticipantRow({ p, me }: { p: VoiceParticipantDto; me: boolean }) {
  const t = useT();
  const level = useVoice((s) => (me ? s.localLevel : (s.levels[p.userId] ?? 0)));
  const volume = useVoice((s) => s.prefs.volumes[p.userId] ?? 1);
  const localMuted = useVoice((s) => s.prefs.localMuted.includes(p.userId));
  const rights = useVoice((s) => s.rights);
  const joined = useVoice((s) => s.status !== "idle" && s.status !== "joining");
  const { setVolume, toggleLocalMute, moderate } = useVoice.getState();
  const [open, setOpen] = useState(false);
  const speaking = level > SPEAKING && p.micOn && !localMuted;
  return (
    <li className="rounded-[3px] bg-surface border border-line px-2.5 py-1.5">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`rounded-full ring-2 transition-shadow ${speaking ? "ring-lime" : "ring-transparent"}`} aria-hidden="true">
          <Avatar id={p.user.avatar} size={22} />
        </span>
        <UserName user={p.user} you={me} className="text-xs font-semibold text-text-2 truncate" />
        {speaking && <span className="sr-only">{t("voice.speaking")}</span>}
        <span className="ml-auto flex items-center gap-1 shrink-0">
          {p.serverMuted ? (
            <span className="text-danger" title={t("voice.serverMuted")} aria-label={t("voice.serverMuted")}>
              <ShieldAlert size={13} />
            </span>
          ) : p.micOn ? (
            <Mic size={13} className="text-primary" aria-label={t("voice.micOn")} />
          ) : (
            <MicOff size={13} className="text-muted" aria-label={t("voice.micOff")} />
          )}
          {!me && joined && (
            <button type="button" className="btn-ghost btn-sm size-6.5 px-0" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={t("voice.participantOptions", { name: p.user.username })} title={t("voice.participantOptions", { name: p.user.username })}>
              {localMuted ? <VolumeX size={13} className="text-warning" /> : <Volume2 size={13} />}
            </button>
          )}
        </span>
      </div>
      {open && !me && (
        <div className="mt-1.5 grid gap-1.5">
          <label className="flex items-center gap-2 text-[11px] text-muted">
            <span className="shrink-0">{t("voice.volume")}</span>
            <input type="range" min={0} max={200} step={5} value={Math.round(volume * 100)} onChange={(e) => setVolume(p.userId, Number(e.target.value) / 100)} className="flex-1 accent-[var(--color-primary)]" aria-label={t("voice.volumeOf", { name: p.user.username })} />
            <span className="tabular-nums w-9 text-right">{Math.round(volume * 100)}%</span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="btn-secondary btn-sm" onClick={() => toggleLocalMute(p.userId)}>
              {localMuted ? <Volume2 size={13} /> : <VolumeX size={13} />} {localMuted ? t("voice.unmuteForMe") : t("voice.muteForMe")}
            </button>
            {rights?.mute && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => moderate(p.userId, p.serverMuted ? "unmute" : "mute")}>
                <ShieldAlert size={13} /> {p.serverMuted ? t("voice.modUnmute") : t("voice.modMute")}
              </button>
            )}
            {rights?.remove && (
              <button
                type="button"
                className="btn-secondary btn-sm text-danger"
                onClick={() => {
                  if (window.confirm(t("voice.removeConfirm", { name: p.user.username }))) moderate(p.userId, "remove");
                }}
              >
                <Ban size={13} /> {t("voice.modRemove")}
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function VoiceSettings({ onClose }: { onClose(): void }) {
  const t = useT();
  const prefs = useVoice((s) => s.prefs);
  const setPrefs = useVoice((s) => s.setPrefs);
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const video = useVoice((s) => s.room?.video !== false);
  const [capturing, setCapturing] = useState(false);
  const canPickOutput = typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;
  useEffect(() => {
    let alive = true;
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => {
        if (!alive) return;
        // Labels appear only after the microphone was allowed once; unnamed devices get numbers.
        setInputs(list.filter((d) => d.kind === "audioinput"));
        setOutputs(list.filter((d) => d.kind === "audiooutput"));
        setCameras(list.filter((d) => d.kind === "videoinput"));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!capturing) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.code !== "Escape" && /^[A-Za-z0-9]{2,20}$/.test(e.code)) setPrefs({ pttKey: e.code });
      setCapturing(false);
    };
    window.addEventListener("keydown", onKey, { once: true });
    return () => window.removeEventListener("keydown", onKey);
  }, [capturing, setPrefs]);
  return (
    <div className="rounded-[3px] bg-surface border border-line-strong p-2.5 grid gap-2 text-xs" role="group" aria-label={t("voice.settings")}>
      <div className="flex items-center justify-between">
        <span className="font-bold text-text-2">{t("voice.settings")}</span>
        <button type="button" className="btn-ghost btn-sm size-6.5 px-0" onClick={onClose} aria-label={t("common.close")}>
          <X size={13} />
        </button>
      </div>
      <fieldset className="flex gap-1.5">
        <legend className="sr-only">{t("voice.mode")}</legend>
        {(["open", "ptt"] as const).map((m) => (
          <button key={m} type="button" className={`btn-sm flex-1 ${prefs.mode === m ? "btn-primary" : "btn-secondary"}`} aria-pressed={prefs.mode === m} onClick={() => setPrefs({ mode: m })}>
            {t(m === "open" ? "voice.modeOpen" : "voice.modePtt")}
          </button>
        ))}
      </fieldset>
      {prefs.mode === "ptt" && (
        <div className="flex items-center gap-2">
          <span className="text-muted">{t("voice.pttKey")}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setCapturing(true)}>
            {capturing ? t("voice.pressAKey") : keyLabel(prefs.pttKey)}
          </button>
        </div>
      )}
      <label className="grid gap-1">
        <span className="text-muted">{t("voice.input")}</span>
        <select className="input h-8 text-xs" value={prefs.inputId ?? ""} onChange={(e) => setPrefs({ inputId: e.target.value || null })}>
          <option value="">{t("voice.defaultDevice")}</option>
          {inputs.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `${t("voice.input")} ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      {canPickOutput && outputs.length > 0 && (
        <label className="grid gap-1">
          <span className="text-muted">{t("voice.output")}</span>
          <select className="input h-8 text-xs" value={prefs.outputId ?? ""} onChange={(e) => setPrefs({ outputId: e.target.value || null })}>
            <option value="">{t("voice.defaultDevice")}</option>
            {outputs.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `${t("voice.output")} ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      {video && (
        <label className="grid gap-1">
          <span className="text-muted">{t("voice.camera")}</span>
          <select className="input h-8 text-xs" value={prefs.cameraId ?? ""} onChange={(e) => setPrefs({ cameraId: e.target.value || null })}>
            <option value="">{t("voice.defaultDevice")}</option>
            {cameras.filter((d) => d.deviceId).map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `${t("voice.camera")} ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={prefs.noiseSuppression} onChange={(e) => setPrefs({ noiseSuppression: e.target.checked })} />
        {t("voice.noiseSuppression")}
      </label>
    </div>
  );
}

/** Host / voice moderators: voice on or off for this table, spectators allowed. */
function RoomVoiceSwitches() {
  const t = useT();
  const room = useVoice((s) => s.room);
  const rights = useVoice((s) => s.rights);
  const roomSwitch = useVoice((s) => s.roomSwitch);
  if (!room || !rights?.manageRoom) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={room.roomEnabled} onChange={(e) => roomSwitch({ enabled: e.target.checked })} />
        {t("voice.roomEnabled")}
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={room.spectators} onChange={(e) => roomSwitch({ spectators: e.target.checked })} />
        {t("voice.allowSpectators")}
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" className="accent-[var(--color-primary)]" checked={room.video !== false} onChange={(e) => roomSwitch({ video: e.target.checked })} />
        {t("voice.allowVideo")}
      </label>
    </div>
  );
}

function BlockedNotice({ blocked, resetsAt }: { blocked: string; resetsAt: number | null }) {
  const t = useT();
  const locale = useLocale((s) => s.locale);
  if (blocked === "quota") {
    const date = resetsAt ? new Date(resetsAt).toLocaleDateString(locale === "ka" ? "ka-GE" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
    return <p className="text-[11px] leading-snug text-warning">{t("voice.blocked.quota", { date })}</p>;
  }
  return <p className="text-[11px] leading-snug text-muted">{t(`voice.blocked.${blocked === "disabled" || blocked === "room_disabled" ? blocked : "unavailable"}`)}</p>;
}

/** The voice channel of a table, shown at the top of the table chat. */
export function VoicePanel() {
  const t = useT();
  const room = useVoice((s) => s.room);
  const status = useVoice((s) => s.status);
  const error = useVoice((s) => s.error);
  const rejoined = useVoice((s) => s.rejoined);
  const audioBlocked = useVoice((s) => s.audioBlocked);
  const micOn = useVoice((s) => s.micOn);
  const camOn = useVoice((s) => s.camOn);
  const transmitting = useVoice((s) => s.transmitting);
  const deafened = useVoice((s) => s.deafened);
  const quality = useVoice((s) => s.quality);
  const localLevel = useVoice((s) => s.localLevel);
  const mode = useVoice((s) => s.prefs.mode);
  const pttKey = useVoice((s) => s.prefs.pttKey);
  const myUserId = useVoice((s) => s.myUserId);
  const { join, leave, toggleMic, toggleCam, setDeafened, setPtt, clearError, resumeAudio } = useVoice.getState();
  const [settings, setSettings] = useState(false);
  if (!room) return null;

  const inVoice = status !== "idle" && status !== "joining";
  const me = room.participants.find((p) => p.userId === myUserId);
  const others = room.participants.filter((p) => p.userId !== myUserId);
  const list = me ? [me, ...others] : others;

  return (
    <section className="px-3 py-2 border-b border-line bg-bg-elevated grid gap-2" aria-label={t("voice.title")}>
      <div className="flex items-center gap-2 text-xs">
        <Headphones size={14} className="text-primary shrink-0" />
        <span className="font-bold text-text-2">{t("voice.title")}</span>
        {room.participants.length > 0 && <span className="chip bg-surface-3 border border-line text-muted tabular-nums">{room.participants.length}</span>}
        {inVoice && (
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-muted">
            {status === "reconnecting" ? <span className="text-warning">{t("voice.reconnecting")}</span> : status === "failed" ? <span className="text-danger">{t("voice.failed")}</span> : <QualityIcon q={quality} />}
          </span>
        )}
      </div>

      {room.blocked && !inVoice ? <BlockedNotice blocked={room.blocked} resetsAt={room.resetsAt} /> : null}

      {!inVoice && !room.blocked && (
        <div className="flex items-center gap-2">
          <button type="button" className="btn-primary btn-sm" disabled={status === "joining"} onClick={() => void join()}>
            <Headphones size={14} /> {status === "joining" ? t("voice.joining") : t("voice.join")}
          </button>
          <span className="text-[11px] text-muted leading-snug">{t("voice.joinHint")}</span>
        </div>
      )}

      {inVoice && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {mode === "ptt" ? (
            <button
              type="button"
              className={`btn-sm select-none touch-none ${micOn ? "btn-primary" : "btn-secondary"}`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                void setPtt(true);
              }}
              onPointerUp={() => void setPtt(false)}
              onPointerCancel={() => void setPtt(false)}
              onContextMenu={(e) => e.preventDefault()}
              aria-pressed={micOn}
              title={t("voice.pttHint", { key: keyLabel(pttKey) })}
            >
              <Mic size={14} /> {t("voice.holdToTalk")}
            </button>
          ) : (
            <button type="button" className={`btn-sm ${micOn ? "btn-primary" : "btn-secondary"}`} onClick={() => void toggleMic()} aria-pressed={micOn} disabled={me?.serverMuted}>
              {micOn ? <Mic size={14} /> : <MicOff size={14} />} {micOn ? t("voice.micOn") : t("voice.micOff")}
            </button>
          )}
          {micOn && <LevelBar level={localLevel} />}
          {room.video !== false && (
            <button type="button" className={`btn-sm size-8 px-0 ${camOn ? "btn-primary" : "btn-secondary"}`} onClick={() => void toggleCam()} aria-pressed={camOn} aria-label={camOn ? t("voice.camOn") : t("voice.camOff")} title={camOn ? t("voice.camOn") : t("voice.camOff")}>
              {camOn ? <Camera size={14} /> : <CameraOff size={14} />}
            </button>
          )}
          <button type="button" className={`btn-sm size-8 px-0 ${deafened ? "btn-danger" : "btn-secondary"}`} onClick={() => setDeafened(!deafened)} aria-pressed={deafened} aria-label={deafened ? t("voice.undeafen") : t("voice.deafen")} title={deafened ? t("voice.undeafen") : t("voice.deafen")}>
            {deafened ? <HeadphoneOff size={14} /> : <Headphones size={14} />}
          </button>
          <button type="button" className="btn-secondary btn-sm size-8 px-0" onClick={() => setSettings((v) => !v)} aria-expanded={settings} aria-label={t("voice.settings")} title={t("voice.settings")}>
            <Settings2 size={14} />
          </button>
          <button type="button" className="btn-danger btn-sm ml-auto" onClick={leave}>
            <PhoneOff size={14} /> {t("voice.leave")}
          </button>
        </div>
      )}

      {inVoice && !transmitting && <p className="text-[11px] text-muted">{t("voice.paused")}</p>}
      {inVoice && me?.serverMuted && <p className="text-[11px] text-danger">{t("voice.youAreServerMuted")}</p>}
      {inVoice && audioBlocked && (
        <p role="alert" className="text-[11px] text-warning flex flex-wrap items-center gap-x-2 gap-y-1">
          <VolumeX size={13} className="shrink-0" />
          <span className="flex-1 min-w-40">{t("voice.audioBlocked")}</span>
          <button type="button" className="btn-primary btn-sm" onClick={resumeAudio}>
            <Volume2 size={13} /> {t("voice.enableSound")}
          </button>
        </p>
      )}
      {(error || rejoined) && (
        <p className="text-[11px] text-warning flex items-start gap-1.5">
          <span className="flex-1">{error ? (error.startsWith("mic_") || error.startsWith("cam_") ? t(`voice.errors.${error}`) : t(`voice.errors.${error.startsWith("voice_") ? error : "voice_failed"}`)) : t("voice.rejoinedMicOff")}</span>
          <button type="button" className="shrink-0" onClick={clearError} aria-label={t("common.close")}>
            <X size={12} />
          </button>
        </p>
      )}
      {settings && inVoice && <VoiceSettings onClose={() => setSettings(false)} />}

      {list.length > 0 && (
        <ul className="grid gap-1 max-h-40 overflow-y-auto overscroll-contain" aria-label={t("voice.participants")}>
          {list.map((p) => (
            <ParticipantRow key={p.userId} p={p} me={p.userId === myUserId} />
          ))}
        </ul>
      )}
      <RoomVoiceSwitches />
    </section>
  );
}

/**
 * Round mic switch in the floating chat dock while in voice (the chat window may be closed). It
 * shows the voice status: in voice (headset dot), mic on / off, speaking (green ring), muted by a
 * moderator, reconnecting.
 */
export function VoiceQuickButton() {
  const t = useT();
  const status = useVoice((s) => s.status);
  const micOn = useVoice((s) => s.micOn);
  const speaking = useVoice((s) => s.micOn && s.localLevel > SPEAKING);
  const mode = useVoice((s) => s.prefs.mode);
  const serverMuted = useVoice((s) => Boolean(s.room?.participants.find((p) => p.userId === s.myUserId)?.serverMuted));
  if (status === "idle" || status === "joining") return null;
  const state = serverMuted ? t("voice.serverMuted") : status === "reconnecting" ? t("voice.reconnecting") : mode === "ptt" ? t("voice.holdToTalk") : micOn ? t("voice.micOn") : t("voice.micOff");
  const label = `${t("voice.inVoice")} · ${state}`;
  const { toggleMic, setPtt } = useVoice.getState();
  return (
    <button
      type="button"
      className="voice-fab select-none touch-none"
      data-mic={micOn ? "on" : "off"}
      data-speaking={speaking ? "true" : "false"}
      data-status={serverMuted ? "muted" : status}
      aria-pressed={micOn}
      aria-label={label}
      title={label}
      disabled={serverMuted}
      onClick={mode === "open" ? () => void toggleMic() : undefined}
      onPointerDown={mode === "ptt" ? () => void setPtt(true) : undefined}
      onPointerUp={mode === "ptt" ? () => void setPtt(false) : undefined}
      onPointerCancel={mode === "ptt" ? () => void setPtt(false) : undefined}
    >
      {micOn ? <Mic size={19} aria-hidden="true" /> : <MicOff size={19} aria-hidden="true" />}
      <span className="voice-fab-dot" aria-hidden="true">
        <Headphones size={10} />
      </span>
    </button>
  );
}
