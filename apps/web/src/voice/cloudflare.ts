/**
 * Voice session on Cloudflare Realtime (SFU). Loaded lazily (only when a player joins voice).
 *
 * One RTCPeerConnection per session. The microphone is a sendonly transceiver published to the SFU
 * the first time the player switches it on; every other participant's microphone is a recvonly
 * transceiver pulled through the room server, which owns all SFU credentials and session ids.
 * Every SDP exchange runs through one queue: the SFU needs each negotiation to finish first.
 */
import { VOICE, type VoiceIceServer, type VoiceParticipantDto } from "@croco/shared/client";
import type { VoiceConnection, VoiceQuality, VoiceServerMessage, VoiceSession, VoiceSessionFactory, VoiceSessionOptions } from "./types";

const REQUEST_TIMEOUT_MS = 15_000;
const LEVEL_EVERY_MS = 100;
const STATS_EVERY_MS = 3_000;
const DISCONNECT_GRACE_MS = 8_000;

class RequestError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

interface Remote {
  userId: string;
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
  private deafened = false;
  private remotes = new Map<string, Remote>(); // by mid
  private midOwner = new Map<string, string>(); // mid → userId (set before the SFU offer is applied)
  private pulledUsers = new Set<string>();
  private master: GainNode | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private timers: Array<ReturnType<typeof setInterval>> = [];
  private disconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private volumes: Record<string, number>;
  private localMuted: Set<string>;
  private inputDeviceId: string | null;

  constructor(private readonly opts: VoiceSessionOptions) {
    this.volumes = { ...opts.volumes };
    this.localMuted = new Set(opts.localMuted);
    this.inputDeviceId = opts.inputDeviceId;
  }

  get micOn(): boolean {
    return this._micOn;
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
      void ctx.resume?.().catch(() => undefined);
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
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    if (this.disconnectTimer) clearTimeout(this.disconnectTimer);
    for (const r of this.remotes.values()) this.dropRemote(r);
    this.remotes.clear();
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
    const track = await this.openMic();
    if (!track || this.closed) return;
    this._micOn = true;
    if (this.published && this.sender) {
      await this.sender.replaceTrack(track);
      this.reportMic(true);
      return;
    }
    try {
      await this.serial(() => this.publish(track));
    } catch (e) {
      this._micOn = false;
      this.stopMic();
      throw e;
    }
  }

  private async publish(track: MediaStreamTrack): Promise<void> {
    const pc = this.pc!;
    if (this.publishTransceiver) {
      // An earlier publication was closed by the server (moderator mute): start a fresh one.
      try {
        this.publishTransceiver.stop();
      } catch {
        /* already stopped */
      }
    }
    const transceiver = pc.addTransceiver(track, { direction: "sendonly", streams: [] });
    this.publishTransceiver = transceiver;
    this.sender = transceiver.sender;
    const offer = await pc.createOffer();
    await pc.setLocalDescription({ type: "offer", sdp: withOpusDtx(offer.sdp ?? "") });
    const mid = transceiver.mid;
    if (!mid) throw new RequestError("no_mid");
    const res = await this.request({ type: "voice.publish", sdp: pc.localDescription!.sdp, mid }, "voice.sdp");
    await pc.setRemoteDescription({ type: "answer", sdp: res.sdp });
    this.published = true;
    try {
      const params = this.sender.getParameters();
      params.encodings = params.encodings?.length ? params.encodings : [{}];
      params.encodings[0]!.maxBitrate = VOICE.targetBitrate;
      await this.sender.setParameters(params);
    } catch {
      /* best effort: Opus voice stays near the target anyway */
    }
  }

  private micReportTimer: ReturnType<typeof setTimeout> | null = null;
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
    if (!mid || e.track.kind !== "audio") return;
    const userId = this.midOwner.get(mid);
    if (!userId) return;
    const old = this.remotes.get(mid);
    if (old) this.dropRemote(old);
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
    const r: Remote = { userId, mid, stream, gain: null, analyser: null, source: null, element };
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

  private dropRemote(r: Remote): void {
    r.source?.disconnect();
    r.gain?.disconnect();
    if (r.element) {
      r.element.pause?.();
      r.element.srcObject = null;
    }
    r.stream.getTracks().forEach((t) => t.stop());
  }

  sync(participants: VoiceParticipantDto[], myUserId: string): void {
    if (this.closed || !this.pc) return;
    const me = participants.find((p) => p.userId === myUserId);
    // The server closed our microphone (moderator mute): the next "mic on" publishes afresh.
    if (this.published && me && !me.publishing) {
      this.published = false;
      this._micOn = false;
      void this.sender?.replaceTrack(null).catch(() => undefined);
      this.stopMic();
    }
    const publishing = new Set(participants.filter((p) => p.publishing && p.userId !== myUserId).map((p) => p.userId));
    const gone = [...this.pulledUsers].filter((u) => !publishing.has(u));
    const wanted = [...publishing].filter((u) => !this.pulledUsers.has(u));
    if (gone.length) void this.serial(() => this.closeRemote(gone)).catch(() => undefined);
    for (let i = 0; i < wanted.length; i += VOICE.maxPullPerRequest) {
      const batch = wanted.slice(i, i + VOICE.maxPullPerRequest);
      batch.forEach((u) => this.pulledUsers.add(u));
      void this.serial(() => this.pull(batch)).catch(() => batch.forEach((u) => this.pulledUsers.delete(u)));
    }
  }

  private async pull(userIds: string[]): Promise<void> {
    const pc = this.pc!;
    let res;
    try {
      res = await this.request({ type: "voice.pull", userIds }, "voice.sdp");
    } catch (e) {
      if (e instanceof RequestError && e.code === "voice_no_tracks") return;
      throw e;
    }
    for (const t of res.tracks ?? []) this.midOwner.set(t.mid, t.userId);
    await pc.setRemoteDescription({ type: "offer", sdp: res.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.request({ type: "voice.answer", sdp: pc.localDescription!.sdp }, "ack");
  }

  private async closeRemote(userIds: string[]): Promise<void> {
    const pc = this.pc!;
    const mids: string[] = [];
    for (const r of [...this.remotes.values()]) {
      if (!userIds.includes(r.userId)) continue;
      this.dropRemote(r);
      this.remotes.delete(r.mid);
      mids.push(r.mid);
    }
    for (const [mid, owner] of this.midOwner) if (userIds.includes(owner) && !mids.includes(mid)) mids.push(mid);
    userIds.forEach((u) => this.pulledUsers.delete(u));
    mids.forEach((m) => this.midOwner.delete(m));
    const transceivers = pc.getTransceivers().filter((t) => t.mid !== null && mids.includes(t.mid));
    if (transceivers.length === 0) return;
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
