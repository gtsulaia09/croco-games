import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoiceParticipantDto } from "@corpo/shared/client";
import { CloudflareVoiceSession, withOpusDtx } from "./cloudflare";
import type { VoiceServerMessage, VoiceSessionEvents, VoiceSignaling } from "./types";

// ── fakes (no browser APIs in the node test environment) ──

class FakeTrack {
  constructor(readonly kind: "audio" | "video" = "audio") {}
  stopped = false;
  enabled = true;
  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  constructor(private readonly tracks: FakeTrack[]) {}
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === "audio");
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === "video");
  }
}

class FakeSender {
  track: FakeTrack | null;
  constructor(track: FakeTrack | null) {
    this.track = track;
  }
  async replaceTrack(t: FakeTrack | null) {
    this.track = t;
  }
  getParameters() {
    return { encodings: [{}] } as unknown as RTCRtpSendParameters;
  }
  async setParameters() {}
}

class FakeTransceiver {
  stopped = false;
  readonly receiver = { track: new FakeTrack() };
  constructor(
    public mid: string,
    public sender: FakeSender,
  ) {}
  stop() {
    this.stopped = true;
  }
}

class FakePc {
  transceivers: FakeTransceiver[] = [];
  closed = false;
  connectionState = "new";
  localDescription: { type: string; sdp: string } | null = null;
  private listeners = new Map<string, Array<(e: unknown) => void>>();
  addEventListener(type: string, fn: (e: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  emit(type: string, e: unknown = {}) {
    for (const fn of this.listeners.get(type) ?? []) fn(e);
  }
  addTransceiver(track: FakeTrack) {
    const t = new FakeTransceiver(String(this.transceivers.length), new FakeSender(track));
    this.transceivers.push(t);
    return t;
  }
  getTransceivers() {
    return this.transceivers;
  }
  async createOffer() {
    return { type: "offer", sdp: "v=0\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10\r\n" };
  }
  async createAnswer() {
    return { type: "answer", sdp: "v=0\r\nanswer\r\n" };
  }
  /** Local description types applied, in order ("rollback" included). */
  log: string[] = [];
  async setLocalDescription(d: { type: string; sdp?: string }) {
    this.log.push(d.type);
    this.localDescription = d.type === "rollback" ? null : (d as { type: string; sdp: string });
  }
  async setRemoteDescription() {}
  async getStats() {
    return new Map();
  }
  close() {
    this.closed = true;
  }
}

/** A fake room socket that answers voice requests like the server does. */
function fakeServer() {
  const listeners = new Set<(m: VoiceServerMessage) => void>();
  const sent: Array<Record<string, unknown>> = [];
  /** Request type → error code to answer with (times: how often; Infinity = always). */
  const refuse = new Map<string, { code: string; times: number }>();
  let n = 0;
  const emit = (m: VoiceServerMessage) => [...listeners].forEach((fn) => fn(m));
  const signaling: VoiceSignaling = {
    send(msg) {
      const id = `req${++n}xxxx`;
      sent.push({ ...msg, id });
      queueMicrotask(() => {
        const r = refuse.get(String(msg["type"]));
        if (r && r.times > 0) {
          r.times -= 1;
          emit({ type: "error", seq: n, id, code: r.code } as VoiceServerMessage);
          return;
        }
        if (msg["type"] === "voice.join") emit({ type: "voice.joined", seq: n, id, iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], expiresAt: Date.now() + 1000 });
        if (msg["type"] === "voice.publish") emit({ type: "voice.sdp", seq: n, id, sdpType: "answer", sdp: "v=0\r\nanswer\r\n" });
        if (msg["type"] === "voice.pull") {
          const video = msg["kind"] === "video";
          emit({ type: "voice.sdp", seq: n, id, sdpType: "offer", sdp: "v=0\r\noffer\r\n", tracks: (msg["userIds"] as string[]).map((u, i) => ({ userId: u, mid: String((video ? 30 : 10) + i), kind: video ? "video" : "audio" })) });
        }
        if (msg["type"] === "voice.answer") emit({ type: "ack", seq: n, id });
        if (msg["type"] === "voice.close") emit({ type: "voice.sdp", seq: n, id, sdpType: "answer", sdp: "v=0\r\nanswer\r\n" });
      });
      return id;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return { signaling, sent, emit, listeners, refuse };
}

function makeSession() {
  const server = fakeServer();
  const pcs: FakePc[] = [];
  const mics: FakeTrack[] = [];
  const cams: FakeTrack[] = [];
  const events: VoiceSessionEvents = { connection: vi.fn(), quality: vi.fn(), levels: vi.fn(), micError: vi.fn(), ended: vi.fn(), videos: vi.fn(), localVideo: vi.fn() };
  const session = new CloudflareVoiceSession({
    signaling: server.signaling,
    deps: {
      createPeerConnection: () => {
        const pc = new FakePc();
        pcs.push(pc);
        return pc as unknown as RTCPeerConnection;
      },
      getUserMedia: async (c) => {
        const video = Boolean(c.video);
        const t = new FakeTrack(video ? "video" : "audio");
        (video ? cams : mics).push(t);
        return new FakeStream([t]) as unknown as MediaStream;
      },
      audioContext: null,
      createAudioElement: () => null,
    },
    events,
    inputDeviceId: null,
    outputDeviceId: null,
    noiseSuppression: true,
    volumes: {},
    localMuted: [],
  });
  return { session, server, pcs, mics, cams, events };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const participant = (userId: string, publishing: boolean, track: string | null = publishing ? "v1" : null): VoiceParticipantDto => ({
  userId,
  user: { id: userId, username: userId, avatar: "a01", badges: { admin: false, moderator: false } },
  publishing,
  track,
  micOn: publishing,
  serverMuted: false,
});
const pulls = (sent: Array<Record<string, unknown>>) => sent.filter((m) => m["type"] === "voice.pull").map((m) => m["userIds"]);

describe("Cloudflare voice session", () => {
  it("joins listen-only: no microphone is opened until the player switches it on", async () => {
    const { session, server, mics } = makeSession();
    await session.join();
    expect(server.sent.map((m) => m["type"])).toEqual(["voice.join"]);
    expect(mics).toHaveLength(0);
    expect(session.micOn).toBe(false);
    session.leave();
  });

  it("publishes the microphone on the first switch-on and asks Opus for DTX", async () => {
    const { session, server, pcs, mics } = makeSession();
    await session.join();
    await session.setMic(true);
    const publish = server.sent.find((m) => m["type"] === "voice.publish")!;
    expect(publish["mid"]).toBe("0");
    expect(String(publish["sdp"])).toContain("usedtx=1");
    expect(mics).toHaveLength(1);
    expect(pcs[0]!.transceivers[0]!.sender.track).toBe(mics[0]);
    session.leave();
  });

  it("switching the mic off stops the microphone track", async () => {
    const { session, mics } = makeSession();
    await session.join();
    await session.setMic(true);
    await session.setMic(false);
    expect(mics[0]!.stopped).toBe(true);
    expect(session.micOn).toBe(false);
    session.leave();
  });

  it("stops every microphone track and closes the connection on leave", async () => {
    const { session, server, pcs, mics, events } = makeSession();
    await session.join();
    await session.setMic(true);
    session.leave();
    expect(mics[0]!.stopped).toBe(true);
    expect(pcs[0]!.closed).toBe(true);
    expect(server.sent.at(-1)!["type"]).toBe("voice.leave");
    expect(server.listeners.size).toBe(0);
    expect(events.ended).toHaveBeenCalledWith("left");
  });

  it("stops the microphone when the server ends the session (kick, quota, room closed)", async () => {
    const { session, server, pcs, mics, events } = makeSession();
    await session.join();
    await session.setMic(true);
    server.emit({ type: "voice.ended", seq: 99, reason: "quota" });
    expect(mics[0]!.stopped).toBe(true);
    expect(pcs[0]!.closed).toBe(true);
    expect(events.ended).toHaveBeenCalledWith("quota");
    // The server already ended it: no voice.leave is sent back.
    expect(server.sent.some((m) => m["type"] === "voice.leave")).toBe(false);
  });

  it("stops the microphone when the media connection fails", async () => {
    const { session, pcs, mics, events } = makeSession();
    await session.join();
    await session.setMic(true);
    pcs[0]!.connectionState = "failed";
    pcs[0]!.emit("connectionstatechange");
    expect(mics[0]!.stopped).toBe(true);
    expect(events.ended).toHaveBeenCalledWith("error");
  });

  it("pulls only other publishing members, by user id (never SFU ids)", async () => {
    const { session, server } = makeSession();
    await session.join();
    session.sync([participant("me", false), participant("u_a", true), participant("u_b", false)], "me");
    await flush();
    await flush();
    const pull = server.sent.find((m) => m["type"] === "voice.pull")!;
    expect(pull["userIds"]).toEqual(["u_a"]);
    expect(Object.keys(pull).sort()).toEqual(["id", "type", "userIds"]);
    expect(server.sent.some((m) => m["type"] === "voice.answer")).toBe(true);
    session.leave();
  });

  it("a microphone opened after leaving is stopped at once", async () => {
    const { session, mics } = makeSession();
    await session.join();
    const pending = session.setMic(true);
    session.leave();
    await pending.catch(() => undefined);
    expect(mics.every((t) => t.stopped)).toBe(true);
  });
});

describe("Cloudflare voice session: nobody silently stops hearing or being heard", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("re-pulls a participant whose track changed (rejoin, moderator unmute)", async () => {
    const { session, server } = makeSession();
    await session.join();
    session.sync([participant("me", false), participant("u_a", true, "v1")], "me");
    await flush();
    await flush();
    session.sync([participant("me", false), participant("u_a", true, "v1")], "me");
    await flush();
    expect(pulls(server.sent)).toEqual([["u_a"]]); // same track: not pulled twice
    session.sync([participant("me", false), participant("u_a", true, "v2")], "me");
    await flush();
    await flush();
    expect(pulls(server.sent)).toEqual([["u_a"], ["u_a"]]);
    session.leave();
  });

  it("retries a pull the server refused, with backoff", async () => {
    vi.useFakeTimers();
    const { session, server, events } = makeSession();
    server.refuse.set("voice.pull", { code: "voice_busy", times: 1 });
    await session.join();
    session.sync([participant("me", false), participant("u_a", true)], "me");
    await vi.advanceTimersByTimeAsync(10);
    expect(pulls(server.sent)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(pulls(server.sent)).toHaveLength(2);
    expect(server.sent.some((m) => m["type"] === "voice.answer")).toBe(true);
    expect(events.ended).not.toHaveBeenCalled();
    session.leave();
  });

  it("restarts the session when a negotiation breaks half-way (the store rejoins at once)", async () => {
    const { session, server, events } = makeSession();
    server.refuse.set("voice.answer", { code: "voice_failed", times: 1 });
    await session.join();
    session.sync([participant("me", false), participant("u_a", true)], "me");
    for (let i = 0; i < 5; i++) await flush();
    expect(events.ended).toHaveBeenCalledWith("error");
    expect(server.sent.at(-1)!["type"]).toBe("voice.leave");
  });

  it("restarts at once when the server no longer has the session", async () => {
    const { session, server, events } = makeSession();
    server.refuse.set("voice.pull", { code: "voice_not_joined", times: 1 });
    await session.join();
    session.sync([participant("me", false), participant("u_a", true)], "me");
    for (let i = 0; i < 4; i++) await flush();
    expect(events.ended).toHaveBeenCalledWith("error");
  });

  it("a refused publish is rolled back, so the connection still accepts later offers", async () => {
    const { session, server, pcs, events } = makeSession();
    server.refuse.set("voice.publish", { code: "invalid_state", times: 1 });
    await session.join();
    await expect(session.setMic(true)).rejects.toMatchObject({ code: "invalid_state" });
    expect(pcs[0]!.log).toEqual(["offer", "rollback"]);
    expect(session.micOn).toBe(false);
    expect(events.ended).not.toHaveBeenCalled();
    // The next attempt publishes normally.
    await session.setMic(true);
    expect(session.micOn).toBe(true);
    session.leave();
  });

  it("nothing to receive yet is retried quietly and never restarts the session", async () => {
    vi.useFakeTimers();
    const { session, server, events } = makeSession();
    server.refuse.set("voice.pull", { code: "voice_no_tracks", times: Infinity });
    await session.join();
    session.sync([participant("me", false), participant("u_a", true)], "me");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(pulls(server.sent).length).toBeGreaterThan(2);
    expect(events.ended).not.toHaveBeenCalled();
    session.leave();
  });

  it("a remote track announced again keeps playing (it is never stopped)", async () => {
    vi.stubGlobal("MediaStream", FakeStream);
    const { session, pcs } = makeSession();
    await session.join();
    session.sync([participant("me", false), participant("u_a", true)], "me");
    await flush();
    await flush();
    const track = new FakeTrack();
    const event = { transceiver: { mid: "10" }, track };
    pcs[0]!.emit("track", event);
    pcs[0]!.emit("track", event); // e.g. a later renegotiation for another participant
    expect(track.stopped).toBe(false);
    session.leave();
    expect(track.stopped).toBe(true); // released when the session ends
  });
});

describe("camera and communication zones", () => {
  const withCam = (p: VoiceParticipantDto, camTrack: string | null): VoiceParticipantDto => ({ ...p, camera: camTrack !== null, camTrack });

  it("publishes the camera as a video track, separately from the microphone", async () => {
    const { session, server, cams, mics } = makeSession();
    await session.join();
    await session.setMic(true);
    await session.setCamera(true);
    const publishes = server.sent.filter((m) => m["type"] === "voice.publish");
    expect(publishes.map((m) => m["kind"] ?? "audio")).toEqual(["audio", "video"]);
    expect(cams).toHaveLength(1);
    expect(mics).toHaveLength(1);
    expect(session.camOn).toBe(true);
    await session.setCamera(false);
    expect(cams[0]!.stopped).toBe(true);
    session.leave();
  });

  it("pulls cameras with kind video and reports the received streams", async () => {
    vi.stubGlobal("MediaStream", FakeStream);
    const { session, server, pcs, events } = makeSession();
    await session.join();
    session.sync([participant("me", false), withCam(participant("u_a", true), "c1")], "me");
    for (let i = 0; i < 6; i++) await flush();
    const videoPull = server.sent.find((m) => m["type"] === "voice.pull" && m["kind"] === "video");
    expect(videoPull?.["userIds"]).toEqual(["u_a"]);
    pcs[0]!.emit("track", { transceiver: { mid: "30" }, track: new FakeTrack("video") });
    const last = (events.videos as ReturnType<typeof vi.fn>).mock.calls.at(-1)![0] as Record<string, unknown>;
    expect(Object.keys(last)).toEqual(["u_a"]);
    session.leave();
  });

  it("night: transmitting is paused (devices released) and the player's choice comes back at dawn", async () => {
    const { session, mics, cams, pcs } = makeSession();
    await session.join();
    await session.setMic(true);
    await session.setCamera(true);
    await session.setTransmit(false);
    expect(mics[0]!.stopped).toBe(true);
    expect(cams[0]!.stopped).toBe(true);
    expect(pcs[0]!.transceivers.every((t) => t.sender.track === null)).toBe(true);
    expect(session.micOn).toBe(true); // still the player's choice
    // Switching the mic off and on at night opens nothing.
    await session.setMic(false);
    await session.setMic(true);
    expect(mics).toHaveLength(1);
    await session.setTransmit(true);
    expect(mics).toHaveLength(2);
    expect(cams).toHaveLength(2);
    expect(pcs[0]!.transceivers[0]!.sender.track).toBe(mics[1]);
    session.leave();
  });

  it("drops a participant as soon as the server says they are out of earshot", async () => {
    vi.stubGlobal("MediaStream", FakeStream);
    const { session, server, pcs } = makeSession();
    await session.join();
    session.sync([participant("me", false), withCam(participant("u_a", true), "c1")], "me");
    for (let i = 0; i < 6; i++) await flush();
    // The browser created receiving transceivers for the pulled microphone (10) and camera (30).
    const pc = pcs[0]!;
    pc.transceivers.push(new FakeTransceiver("10", new FakeSender(null)), new FakeTransceiver("30", new FakeSender(null)));
    // Night: the server withholds u_a (not audible): no track versions any more.
    session.sync([participant("me", false), { ...participant("u_a", false), audible: false }], "me");
    for (let i = 0; i < 6; i++) await flush();
    const closes = server.sent.filter((m) => m["type"] === "voice.close");
    expect(closes.length).toBe(2); // the microphone and the camera
    session.leave();
  });
});

describe("withOpusDtx", () => {
  it("adds usedtx=1 to the Opus fmtp line once", () => {
    const sdp = "v=0\r\na=rtpmap:109 opus/48000/2\r\na=fmtp:109 minptime=10;useinbandfec=1\r\n";
    const out = withOpusDtx(sdp);
    expect(out).toContain("a=fmtp:109 minptime=10;useinbandfec=1;usedtx=1");
    expect(withOpusDtx(out)).toBe(out);
  });
});
