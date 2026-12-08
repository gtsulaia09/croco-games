/**
 * Voice session on Cloudflare Realtime (SFU). Loaded lazily (only when a player joins voice).
 *
 * One RTCPeerConnection per session. The microphone (and the camera) are sendonly transceivers
 * published to the SFU the first time the player switches them on; every other participant's
 * microphone and camera are recvonly transceivers pulled through the room server, which owns all SFU
 * credentials and session ids and only lets this member receive whom it may hear right now (the
 * communication zones: at night a citizen receives nobody). When nobody may hear this member
 * (`setTransmit(false)`), the microphone and camera are released and nothing is sent.
 * Every SDP exchange runs through one queue: the SFU needs each negotiation to finish first.
 *
 * Self-healing (so nobody silently stops hearing / being heard):
 *  - a pull that fails before any SDP was applied is retried with backoff;
 *  - a negotiation that fails half-way (the connection may be left mid-offer) restarts the whole
 *    session — the store rejoins at once and restores the microphone;
 *  - listeners re-pull whenever a publisher's track version changes (rejoin, moderator unmute);
 *  - a suspended audio output is resumed on the next user gesture and reported to the UI.
 */
import { VOICE, type VoiceIceServer, type VoiceParticipantDto } from "@corpo/shared/client";
import type { VoiceConnection, VoiceQuality, VoiceServerMessage, VoiceSession, VoiceSessionFactory, VoiceSessionOptions } from "./types";

const REQUEST_TIMEOUT_MS = 15_000;
const LEVEL_EVERY_MS = 100;
const STATS_EVERY_MS = 3_000;
const DISCONNECT_GRACE_MS = 8_000;
/** Pull retries before the session starts over with a fresh connection. */
const MAX_RESYNC_ATTEMPTS = 6;
const RESYNC_MAX_DELAY_MS = 8_000;

class RequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** A negotiation failed after SDP was applied: the connection may be half-negotiated. */
class BrokenNegotiation extends Error {
  constructor(override readonly cause: unknown) {
    super("broken_negotiation");
  }
}

type Kind = "audio" | "video";

interface Remote {
  userId: string;
  kind: Kind;
  mid: string;
  stream: MediaStream;
  gain: GainNode | null;
  analyser: AnalyserNode | null;
  source: MediaStreamAudioSourceNode | null;
  element: HTMLAudioElement | null;
}

/** Ask Opus for discontinuous transmission (near-zero bitrate while silent). */
export function withOpusDtx(sdp: string): string {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!pt) return sdp;
  return sdp.replace(new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`), (line, params: string) => (/usedtx=/.test(params) ? line : `a=fmtp:${pt} ${params};usedtx=1`));
}

/** Version of a participant's published track ("1" for servers that do not send one yet). */
const trackVersion = (p: VoiceParticipantDto): string => p.track ?? "1";

export class CloudflareVoiceSession implements VoiceSession {
  private pc: RTCPeerConnection | null = null;
  private unsubscribe: (() => void) | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;
  private micStream: MediaStream | null = null;
  private sender: RTCRtpSender | null = null;
  private publishTransceiver: RTCRtpTransceiver | null = null;
  private published = false;
  private _micOn = false;
  private camStream: MediaStream | null = null;
  private camSender: RTCRtpSender | null = null;
  private camTransceiver: RTCRtpTransceiver | null = null;
  private camPublished = false;
  private _camOn = false;
  /** Whether anyone may hear this member right now (see `setTransmit`). */
  private transmit = true;
  private cameraDeviceId: string | null;
  private camReportTimer: ReturnType<typeof setTimeout> | null = null;
  private deafened = false;
  private remotes = new Map<string, Remote>(); // by mid
  private midOwner = new Map<string, { userId: string; kind: Kind }>(); // set before the SFU offer is applied
  /** userId → track version requested (set when the pull is queued, so rapid syncs do not repeat it). */
  private pulled = new Map<string, string>();
  /** The same for cameras. */
  private pulledVideo = new Map<string, string>();
  private lastParticipants: VoiceParticipantDto[] = [];
  private myUserId = "";
  private resyncTimer: ReturnType<typeof setTimeout> | null = null;
  private resyncAttempts = 0;
  private master: GainNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private timers: Array<ReturnType<typeof setInterval>> = [];
  private disconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private micReportTimer: ReturnType<typeof setTimeout> | null = null;
  private audioWatchOff: (() => void) | null = null;
  private volumes: Record<string, number>;
  private localMuted: Set<string>;
  private inputDeviceId: string | null;

  constructor(private readonly opts: VoiceSessionOptions) {
    this.volumes = { ...opts.volumes };
    this.localMuted = new Set(opts.localMuted);
    this.inputDeviceId = opts.inputDeviceId;
    this.cameraDeviceId = opts.cameraDeviceId ?? null;
  }

  get micOn(): boolean {
    return this._micOn;
  }

  get camOn(): boolean {
    return this._camOn;
  }

  // ───────────────────────────── signaling ─────────────────────────────

  private request<T extends VoiceServerMessage["type"]>(msg: Record<string, unknown>, expect: T): Promise<Extract<VoiceServerMessage, { type: T }>> {
    return new Promise((resolve, reject) => {
      let id = "";
      const timer = setTimeout(() => {
        off();
        reject(new RequestError("timeout"));
      }, REQUEST_TIMEOUT_MS);
      const off = this.opts.signaling.subscribe((m) => {
        if (!("id" in m) || m.id !== id) return;
        if (m.type === "error") {
          clearTimeout(timer);
          off();
          reject(new RequestError(m.code));
        } else if (m.type === expect) {
          clearTimeout(timer);
          off();
          resolve(m as Extract<VoiceServerMessage, { type: T }>);
        }
      });
      id = this.opts.signaling.send(msg);
    });
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.catch(() => undefined).then(() => {
      if (this.closed) throw new RequestError("closed");
      return task();
    });
    this.queue = next;
    return next;
  }

  /**
   * The connection can no longer be trusted (a negotiation broke half-way): end this session so the
   * store rejoins with a fresh one at once (the microphone is restored there).
   */
  private restart(): void {
    if (!this.closed) this.end("error", true);
  }

  // ───────────────────────────── lifecycle ─────────────────────────────

  async join(): Promise<void> {
    this.unsubscribe = this.opts.signaling.subscribe((m) => {
      if (m.type === "voice.ended") this.end(m.reason, false);
    });
    this.emitConnection("connecting");
    const joined = await this.request({ type: "voice.join" }, "voice.joined");
    if (this.closed) return;
    const pc = this.opts.deps.createPeerConnection({ iceServers: joined.iceServers.map((s: VoiceIceServer) => ({ ...s })), bundlePolicy: "max-bundle" });
    this.pc = pc;
    const ctx = this.opts.deps.audioContext;
    if (ctx) {
      this.master = ctx.createGain();
      this.master.connect(ctx.destination);
      this.watchAudio(ctx);
      if (this.opts.outputDeviceId) void this.setOutputDevice(this.opts.outputDeviceId);
    }
    pc.addEventListener("track", (e) => this.onTrack(e));
    pc.addEventListener("connectionstatechange", () => this.onConnectionState());
    this.timers.push(setInterval(() => this.emitLevels(), LEVEL_EVERY_MS));
    this.timers.push(setInterval(() => void this.measureQuality(), STATS_EVERY_MS));
    // Alone and listening: nothing to negotiate yet, but the session is live.
    this.emitConnection("connected");
  }

  leave(notifyServer = true): void {
    this.end("left", notifyServer);
  }

  private end(reason: string, notifyServer: boolean): void {
    if (this.closed) return;
    this.closed = true;
    if (notifyServer) {
      try {
        this.opts.signaling.send({ type: "voice.leave" });
      } catch {
        /* socket gone: the server ends the session when the socket closes */
      }
    }
    this.stopMic();
    this.stopCam();
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    if (this.disconnectTimer) clearTimeout(this.disconnectTimer);
    if (this.resyncTimer) clearTimeout(this.resyncTimer);
    if (this.micReportTimer) clearTimeout(this.micReportTimer);
    if (this.camReportTimer) clearTimeout(this.camReportTimer);
    this.audioWatchOff?.();
    this.audioWatchOff = null;
    for (const r of this.remotes.values()) this.dropRemote(r);
    this.remotes.clear();
    this.emitVideos();
    try {
      this.pc?.getTransceivers().forEach((t) => {
        t.sender.track?.stop();
        t.receiver.track?.stop();
      });
    } catch {
      /* already closed */
    }
    this.pc?.close();
    this.pc = null;
    this.master?.disconnect();
    this.master = null;
    this.localAnalyser = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.opts.events.ended(reason);
  }

  // ───────────────────────────── audio output ─────────────────────────────

  /**
   * Browsers suspend an AudioContext that was not started by a user gesture (Safari/iOS always,
   * Chrome after an automatic reconnect) and iOS interrupts it on calls / headset changes. While
   * it is not running every remote voice is silent, so: report it to the UI, and resume it on the
   * next click / key / touch anywhere on the page.
   */
  private watchAudio(ctx: AudioContext): void {
    const report = () => {
      if (this.closed) return;
      const blocked = ctx.state !== "running";
      this.opts.events.audio?.(blocked);
      if (blocked) void ctx.resume?.().catch(() => undefined);
    };
    const unlock = () => void this.resumeAudio();
    ctx.addEventListener?.("statechange", report);
    const target = typeof window !== "undefined" ? window : null;
    for (const type of ["pointerdown", "keydown", "touchend"] as const) target?.addEventListener(type, unlock, { capture: true, passive: true });
    this.audioWatchOff = () => {
      ctx.removeEventListener?.("statechange", report);
      for (const type of ["pointerdown", "keydown", "touchend"] as const) target?.removeEventListener(type, unlock, { capture: true });
    };
    void ctx.resume?.().catch(() => undefined).finally(report);
  }

  /** Resume the audio output (call from a user gesture). */
  async resumeAudio(): Promise<void> {
    if (this.closed) return;
    const ctx = this.opts.deps.audioContext;
    try {
      if (ctx && ctx.state !== "running") await ctx.resume();
    } catch {
      /* still blocked: the UI keeps offering the button */
    }
    for (const r of this.remotes.values()) void r.element?.play?.().catch(() => undefined);
    if (ctx) this.opts.events.audio?.(ctx.state !== "running");
  }

  // ───────────────────────────── microphone ─────────────────────────────

  private stopMic(): void {
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    this.localSource?.disconnect();
    this.localSource = null;
    this.localAnalyser = null;
  }

  private async openMic(): Promise<MediaStreamTrack | null> {
    try {
      const stream = await this.opts.deps.getUserMedia({
        audio: {
          ...(this.inputDeviceId ? { deviceId: { exact: this.inputDeviceId } } : {}),
          echoCancellation: true,
          noiseSuppression: this.opts.noiseSuppression,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (this.closed) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }
      this.stopMic();
      this.micStream = stream;
      const track = stream.getAudioTracks()[0] ?? null;
      const ctx = this.opts.deps.audioContext;
      if (ctx && track) {
        this.localSource = ctx.createMediaStreamSource(stream);
        this.localAnalyser = ctx.createAnalyser();
        this.localAnalyser.fftSize = 512;
        this.localSource.connect(this.localAnalyser);
      }
      return track;
    } catch (e) {
      const name = (e as { name?: string }).name;
      this.opts.events.micError(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "no_device" : "failed");
      return null;
    }
  }

  async setMic(on: boolean): Promise<void> {
    if (this.closed || on === this._micOn) return;
    if (!on) {
      this._micOn = false;
      await this.sender?.replaceTrack(null).catch(() => undefined);
      this.stopMic();
      this.reportMic(false);
      return;
    }
    this._micOn = true;
    // Nobody may hear us right now (night): the choice is kept and the microphone opens later.
    if (!this.transmit) return;
    await this.startMic();
  }

  /** Opens the microphone and sends it (publishing it the first time). */
  private async startMic(): Promise<void> {
    const track = await this.openMic();
    if (!track || this.closed) {
      this._micOn = false;
      return;
    }
    if (this.published && this.sender) {
      await this.sender.replaceTrack(track);
      this.reportMic(true);
      return;
    }
    try {
      await this.serial(() => this.publish(track, "audio"));
    } catch (e) {
      this._micOn = false;
      this.stopMic();
      if (e instanceof BrokenNegotiation) {
        this.restart();
        throw e.cause instanceof RequestError ? e.cause : new RequestError("voice_failed");
      }
      throw e;
    }
  }

  private async publish(track: MediaStreamTrack, kind: Kind): Promise<void> {
    const pc = this.pc!;
    const old = kind === "audio" ? this.publishTransceiver : this.camTransceiver;
    if (old) {
      // An earlier publication was closed by the server (moderator mute, video off): start a fresh one.
      try {
        old.stop();
      } catch {
        /* already stopped */
      }
    }
    const transceiver = pc.addTransceiver(track, { direction: "sendonly", streams: [] });
    if (kind === "audio") {
      this.publishTransceiver = transceiver;
      this.sender = transceiver.sender;
    } else {
      this.camTransceiver = transceiver;
      this.camSender = transceiver.sender;
    }
    const offer = await pc.createOffer();
    await pc.setLocalDescription({ type: "offer", sdp: withOpusDtx(offer.sdp ?? "") });
    const mid = transceiver.mid;
    let res;
    try {
      if (!mid) throw new RequestError("no_mid");
      res = await this.request({ type: "voice.publish", sdp: pc.localDescription!.sdp, mid, ...(kind === "video" ? { kind } : {}) }, "voice.sdp");
    } catch (e) {
      // Our offer is applied but the server refused it: take it back, or every later SFU offer
      // would be rejected (the connection would stay in "have-local-offer").
      try {
        await pc.setLocalDescription({ type: "rollback" });
      } catch {
        throw new BrokenNegotiation(e);
      }
      throw e;
    }
    try {
      await pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
    } catch (e) {
      throw new BrokenNegotiation(e);
    }
    if (kind === "audio") this.published = true;
    else this.camPublished = true;
    try {
      const sender = transceiver.sender;
      const params = sender.getParameters();
      params.encodings = params.encodings?.length ? params.encodings : [{}];
      params.encodings[0]!.maxBitrate = kind === "audio" ? VOICE.targetBitrate : VOICE.videoMaxBitrate;
      if (kind === "video") params.encodings[0]!.maxFramerate = VOICE.video.frameRate;
      await sender.setParameters(params);
    } catch {
      /* best effort: the browser stays near the target anyway */
    }
  }

  // ───────────────────────────── camera ─────────────────────────────

  private stopCam(): void {
    const had = this.camStream !== null;
    this.camStream?.getTracks().forEach((t) => t.stop());
    this.camStream = null;
    if (had) this.opts.events.localVideo?.(null);
  }

  private async openCam(): Promise<MediaStreamTrack | null> {
    try {
      const stream = await this.opts.deps.getUserMedia({
        audio: false,
        video: {
          ...(this.cameraDeviceId ? { deviceId: { exact: this.cameraDeviceId } } : {}),
          width: { ideal: VOICE.video.width },
          height: { ideal: VOICE.video.height },
          frameRate: { ideal: VOICE.video.frameRate, max: VOICE.video.frameRate },
        },
      });
      if (this.closed) {
        stream.getTracks().forEach((t) => t.stop());
        return null;
      }
      this.camStream?.getTracks().forEach((t) => t.stop());
      this.camStream = stream;
      this.opts.events.localVideo?.(stream);
      return stream.getVideoTracks()[0] ?? null;
    } catch (e) {
      const name = (e as { name?: string }).name;
      this.opts.events.camError?.(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "no_device" : "failed");
      return null;
    }
  }

  async setCamera(on: boolean): Promise<void> {
    if (this.closed || on === this._camOn) return;
    if (!on) {
      this._camOn = false;
      await this.camSender?.replaceTrack(null).catch(() => undefined);
      this.stopCam();
      this.reportCam(false);
      return;
    }
    this._camOn = true;
    if (!this.transmit) return;
    await this.startCam();
  }

  private async startCam(): Promise<void> {
    const track = await this.openCam();
    if (!track || this.closed) {
      this._camOn = false;
      return;
    }
    if (this.camPublished && this.camSender) {
      await this.camSender.replaceTrack(track);
      this.reportCam(true);
      return;
    }
    try {
      await this.serial(() => this.publish(track, "video"));
    } catch (e) {
      this._camOn = false;
      this.stopCam();
      if (e instanceof BrokenNegotiation) {
        this.restart();
        throw e.cause instanceof RequestError ? e.cause : new RequestError("voice_failed");
      }
      throw e;
    }
  }

  async setCameraDevice(deviceId: string | null): Promise<void> {
    this.cameraDeviceId = deviceId;
    if (!this._camOn || !this.transmit) return;
    const track = await this.openCam();
    if (track) await this.camSender?.replaceTrack(track);
  }

  private reportCam(on: boolean): void {
    if (this.camReportTimer) clearTimeout(this.camReportTimer);
    this.camReportTimer = setTimeout(() => {
      if (!this.closed && this.camPublished) this.opts.signaling.send({ type: "voice.cam", on });
    }, 250);
  }

  async setTransmit(allowed: boolean): Promise<void> {
    if (this.closed || allowed === this.transmit) return;
    this.transmit = allowed;
    if (!allowed) {
      // Release the devices (the camera light goes off); the player's choice is kept.
      await this.sender?.replaceTrack(null).catch(() => undefined);
      this.stopMic();
      if (this._micOn) this.reportMic(false);
      await this.camSender?.replaceTrack(null).catch(() => undefined);
      this.stopCam();
      if (this._camOn) this.reportCam(false);
      return;
    }
    if (this._micOn) await this.startMic().catch(() => undefined);
    if (this._camOn && !this.closed) await this.startCam().catch(() => undefined);
  }

  /** Push-to-talk flips the mic often: tell the server the settled state only. */
  private reportMic(on: boolean): void {
    if (this.micReportTimer) clearTimeout(this.micReportTimer);
    this.micReportTimer = setTimeout(() => {
      if (!this.closed && this.published) this.opts.signaling.send({ type: "voice.mic", on });
    }, 350);
  }

  async setInputDevice(deviceId: string | null): Promise<void> {
    this.inputDeviceId = deviceId;
    if (!this._micOn) return;
    const track = await this.openMic();
    if (track) await this.sender?.replaceTrack(track);
  }

  async setOutputDevice(deviceId: string | null): Promise<void> {
    const ctx = this.opts.deps.audioContext as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    try {
      if (ctx?.setSinkId) await ctx.setSinkId(deviceId ?? "");
      else for (const r of this.remotes.values()) await (r.element as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null)?.setSinkId?.(deviceId ?? "");
    } catch {
      /* device gone: stays on the current output */
    }
  }

  // ───────────────────────────── listening ─────────────────────────────

  setDeafened(deafened: boolean): void {
    this.deafened = deafened;
    if (this.master) this.master.gain.value = deafened ? 0 : 1;
    for (const r of this.remotes.values()) this.applyVolume(r);
  }

  setParticipantVolume(userId: string, volume: number): void {
    this.volumes[userId] = Math.min(2, Math.max(0, volume));
    for (const r of this.remotes.values()) if (r.userId === userId) this.applyVolume(r);
  }

  setParticipantMuted(userId: string, muted: boolean): void {
    if (muted) this.localMuted.add(userId);
    else this.localMuted.delete(userId);
    for (const r of this.remotes.values()) if (r.userId === userId) this.applyVolume(r);
  }

  private applyVolume(r: Remote): void {
    const v = this.localMuted.has(r.userId) ? 0 : (this.volumes[r.userId] ?? 1);
    if (r.gain) r.gain.gain.value = v;
    else if (r.element) {
      r.element.muted = this.deafened || v === 0;
      r.element.volume = Math.min(1, v);
    }
  }

  private onTrack(e: RTCTrackEvent): void {
    const mid = e.transceiver?.mid;
    if (!mid) return;
    const owner = this.midOwner.get(mid);
    if (!owner || owner.kind !== e.track.kind) return;
    const userId = owner.userId;
    if (owner.kind === "video") {
      const old = this.remotes.get(mid);
      if (old && old.stream.getTracks().includes(e.track)) {
        old.userId = userId;
        return;
      }
      if (old) this.dropRemote(old, false);
      this.remotes.set(mid, { userId, kind: "video", mid, stream: new MediaStream([e.track]), gain: null, analyser: null, source: null, element: null });
      this.emitVideos();
      return;
    }
    const old = this.remotes.get(mid);
    // Renegotiations can announce an existing receiver again: it is the same live track — keep it.
    // (Stopping it here used to silence that person for the rest of the call.)
    if (old && old.stream.getTracks().includes(e.track)) {
      old.userId = userId;
      this.applyVolume(old);
      void old.element?.play?.().catch(() => undefined);
      return;
    }
    if (old) this.dropRemote(old, false);
    const stream = new MediaStream([e.track]);
    const ctx = this.opts.deps.audioContext;
    // Chrome only feeds a remote WebRTC stream into Web Audio while a media element holds it.
    const element = this.opts.deps.createAudioElement();
    if (element) {
      element.autoplay = true;
      element.srcObject = stream;
      element.muted = Boolean(ctx);
      void element.play?.().catch(() => undefined);
    }
    const r: Remote = { userId, kind: "audio", mid, stream, gain: null, analyser: null, source: null, element };
    if (ctx && this.master) {
      r.source = ctx.createMediaStreamSource(stream);
      r.gain = ctx.createGain();
      r.analyser = ctx.createAnalyser();
      r.analyser.fftSize = 512;
      r.source.connect(r.analyser);
      r.source.connect(r.gain);
      r.gain.connect(this.master);
    }
    this.remotes.set(mid, r);
    this.applyVolume(r);
  }

  private emitVideos(): void {
    const out: Record<string, MediaStream> = {};
    for (const r of this.remotes.values()) if (r.kind === "video") out[r.userId] = r.stream;
    this.opts.events.videos?.(out);
  }

  /** Releases a remote; `stopTracks` only when its transceiver goes away (a stopped receiver track never plays again). */
  private dropRemote(r: Remote, stopTracks = true): void {
    r.source?.disconnect();
    r.gain?.disconnect();
    if (r.element) {
      r.element.pause?.();
      r.element.srcObject = null;
    }
    if (stopTracks) r.stream.getTracks().forEach((t) => t.stop());
  }

  sync(participants: VoiceParticipantDto[], myUserId: string): void {
    this.lastParticipants = participants;
    this.myUserId = myUserId;
    if (this.closed || !this.pc) return;
    const me = participants.find((p) => p.userId === myUserId);
    // The server closed our microphone (moderator mute): the next "mic on" publishes afresh.
    if (this.published && me && !me.publishing) {
      this.published = false;
      this._micOn = false;
      void this.sender?.replaceTrack(null).catch(() => undefined);
      this.stopMic();
    }
    // The server closed our camera (video switched off for the table).
    if (this.camPublished && me && !me.camTrack) {
      this.camPublished = false;
      this._camOn = false;
      void this.camSender?.replaceTrack(null).catch(() => undefined);
      this.stopCam();
    }
    // Only whom the server says we can hear right now is listed as publishing (zones).
    const desired = new Map(participants.filter((p) => p.publishing && p.userId !== myUserId).map((p) => [p.userId, trackVersion(p)] as const));
    const desiredVideo = new Map(participants.filter((p) => p.camTrack && p.userId !== myUserId).map((p) => [p.userId, p.camTrack!] as const));
    this.syncKind("audio", desired, this.pulled);
    this.syncKind("video", desiredVideo, this.pulledVideo);
  }

  private syncKind(kind: Kind, desired: Map<string, string>, pulled: Map<string, string>): void {
    // Gone: stopped publishing, left, out of earshot — or re-published (a new track version replaces the old one).
    const gone = [...pulled.keys()].filter((u) => desired.get(u) !== pulled.get(u));
    for (const u of gone) pulled.delete(u);
    if (gone.length) void this.serial(() => this.closeRemote(gone, kind)).catch((e: unknown) => this.onNegotiationError(e, [], pulled));
    const wanted = [...desired.keys()].filter((u) => !pulled.has(u));
    for (let i = 0; i < wanted.length; i += VOICE.maxPullPerRequest) {
      const batch = wanted.slice(i, i + VOICE.maxPullPerRequest).map((u) => [u, desired.get(u)!] as const);
      batch.forEach(([u, v]) => pulled.set(u, v));
      void this.serial(() => this.pull(batch.map(([u]) => u), kind))
        .then(() => {
          this.resyncAttempts = 0;
        })
        .catch((e: unknown) => this.onNegotiationError(e, batch, pulled));
    }
  }

  /**
   * A pull / close did not complete. Before any SDP was applied it is simply retried later (with
   * backoff); a half-finished negotiation restarts the session.
   */
  private onNegotiationError(e: unknown, batch: ReadonlyArray<readonly [string, string]>, pulled: Map<string, string> = this.pulled): void {
    if (this.closed) return;
    // Forget what was not received, so the next sync asks for it again.
    for (const [u, v] of batch) if (pulled.get(u) === v) pulled.delete(u);
    const code = e instanceof RequestError ? e.code : null;
    // The server no longer has our session (its "ended" message was lost): start over now.
    if (e instanceof BrokenNegotiation || code === "voice_not_joined") {
      this.restart();
      return;
    }
    // Nothing to receive right now (the publisher stopped meanwhile): retry quietly, never restart.
    this.scheduleResync(code === "voice_no_tracks");
  }

  private scheduleResync(soft = false): void {
    if (this.closed || this.resyncTimer) return;
    this.resyncAttempts += 1;
    if (this.resyncAttempts > MAX_RESYNC_ATTEMPTS) {
      if (soft) return; // the next participant update tries again
      // Keeps failing: start over with a fresh connection rather than stay silent.
      this.restart();
      return;
    }
    const delay = Math.min(RESYNC_MAX_DELAY_MS, 500 * 2 ** this.resyncAttempts);
    this.resyncTimer = setTimeout(() => {
      this.resyncTimer = null;
      this.sync(this.lastParticipants, this.myUserId);
    }, delay);
  }

  private async pull(userIds: string[], kind: Kind = "audio"): Promise<void> {
    const pc = this.pc!;
    // Nothing is applied yet: a refusal or timeout here is retried by the caller.
    const res = await this.request({ type: "voice.pull", userIds, ...(kind === "video" ? { kind } : {}) }, "voice.sdp");
    try {
      for (const t of res.tracks ?? []) this.midOwner.set(t.mid, { userId: t.userId, kind: t.kind ?? kind });
      await pc.setRemoteDescription({ type: "offer", sdp: res.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this.request({ type: "voice.answer", sdp: pc.localDescription!.sdp }, "ack");
    } catch (e) {
      throw new BrokenNegotiation(e);
    }
  }

  private async closeRemote(userIds: string[], kind: Kind = "audio"): Promise<void> {
    const pc = this.pc!;
    const mids: string[] = [];
    for (const r of [...this.remotes.values()]) {
      if (!userIds.includes(r.userId) || r.kind !== kind) continue;
      this.dropRemote(r);
      this.remotes.delete(r.mid);
      mids.push(r.mid);
    }
    if (kind === "video") this.emitVideos();
    for (const [mid, owner] of this.midOwner) if (userIds.includes(owner.userId) && owner.kind === kind && !mids.includes(mid)) mids.push(mid);
    mids.forEach((m) => this.midOwner.delete(m));
    const transceivers = pc.getTransceivers().filter((t) => t.mid !== null && mids.includes(t.mid));
    if (transceivers.length === 0) return;
    try {
      transceivers.forEach((t) => {
        try {
          t.stop();
        } catch {
          /* already stopped */
        }
      });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const res = await this.request({ type: "voice.close", mids, sdp: pc.localDescription!.sdp }, "voice.sdp");
      if (res.sdp) await pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
      else await pc.setLocalDescription({ type: "rollback" });
    } catch (e) {
      // Left mid-offer, every later SFU offer would be refused: start over.
      throw new BrokenNegotiation(e);
    }
  }

  // ───────────────────────────── monitoring ─────────────────────────────

  private emitConnection(s: VoiceConnection): void {
    this.opts.events.connection(s);
  }

  private onConnectionState(): void {
    const state = this.pc?.connectionState;
    if (state === "connected") {
      if (this.disconnectTimer) clearTimeout(this.disconnectTimer);
      this.disconnectTimer = null;
      this.emitConnection("connected");
    } else if (state === "disconnected") {
      this.emitConnection("reconnecting");
      this.disconnectTimer ??= setTimeout(() => this.end("error", true), DISCONNECT_GRACE_MS);
    } else if (state === "failed") {
      this.emitConnection("failed");
      this.end("error", true);
    }
  }

  private level(a: AnalyserNode | null): number {
    if (!a) return 0;
    const buf = new Uint8Array(a.fftSize);
    a.getByteTimeDomainData(buf);
    let sum = 0;
    for (const b of buf) sum += ((b - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / buf.length) * 4);
  }

  private emitLevels(): void {
    if (this.closed) return;
    const remote: Record<string, number> = {};
    for (const r of this.remotes.values()) remote[r.userId] = Math.max(remote[r.userId] ?? 0, this.level(r.analyser));
    this.opts.events.levels(this._micOn ? this.level(this.localAnalyser) : 0, remote);
  }

  private async measureQuality(): Promise<void> {
    const pc = this.pc;
    if (!pc || this.closed || pc.connectionState !== "connected") return;
    try {
      const stats = await pc.getStats();
      let rtt: number | null = null;
      let lost = 0;
      let received = 0;
      stats.forEach((s: Record<string, unknown>) => {
        if (s["type"] === "candidate-pair" && s["nominated"] && typeof s["currentRoundTripTime"] === "number") rtt = s["currentRoundTripTime"] as number;
        if (s["type"] === "inbound-rtp" && s["kind"] === "audio") {
          lost += Number(s["packetsLost"] ?? 0);
          received += Number(s["packetsReceived"] ?? 0);
        }
      });
      const loss = received + lost > 0 ? lost / (received + lost) : 0;
      const q: VoiceQuality = rtt === null && received === 0 ? "unknown" : (rtt ?? 0) > 0.4 || loss > 0.08 ? "poor" : (rtt ?? 0) > 0.2 || loss > 0.03 ? "fair" : "good";
      this.opts.events.quality(q);
    } catch {
      /* stats unavailable */
    }
  }
}

export const createCloudflareVoiceSession: VoiceSessionFactory = (opts) => new CloudflareVoiceSession(opts);
