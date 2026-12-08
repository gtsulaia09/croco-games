/**
 * Room voice chat: signaling over the room socket, isolation between rooms, revocation, the
 * monthly budget and moderation. Cloudflare Realtime is replaced by the fake in vitest.config.ts.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env, runInDurableObject } from "cloudflare:test";
import { budgetBytes, VOICE, voicePeriod } from "@corpo/shared";
import { attach, msgId, openRoomSocket, player, type Client, type SocketHandle } from "./helpers";

const SDP = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
const REALTIME = "https://rtc.live.cloudflare.com/v1";

const baseRoom = {
  gameType: "bura3",
  name: "Voice room",
  visibility: "public",
  maxPlayers: 2,
  allowSpectators: true,
  bots: 0,
  botDifficulty: "easy",
  turnSeconds: 30,
  autoStart: false,
  chatEnabled: true,
  allowInvites: true,
  gameConfig: {},
};

async function createRoom(host: Client): Promise<string> {
  const res = await host.json("POST", "/api/rooms", baseRoom);
  if (res.status !== 201) throw new Error(`create failed ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id as string;
}

async function connect(c: Client, roomId: string): Promise<{ h: SocketHandle; hello: any }> {
  const { res } = await openRoomSocket(c, roomId);
  expect(res.status).toBe(101);
  const h = attach(res.webSocket!);
  const hello = await h.next((m) => m.type === "hello");
  return { h, hello };
}

/** Sends a request and waits for its reply (an error frame or the expected type). */
async function request(h: SocketHandle, msg: Record<string, unknown>, expectType: string): Promise<any> {
  const id = msgId();
  h.send({ ...msg, id });
  return h.next((m) => m.id === id && (m.type === expectType || m.type === "error"));
}

async function joinVoice(h: SocketHandle) {
  return request(h, { type: "voice.join" }, "voice.joined");
}

async function realtimeCalls(): Promise<Array<{ method: string; path: string; body: any }>> {
  return (await fetch(`${REALTIME}/__test/calls`)).json();
}

async function table() {
  const host = await player("vc_host");
  const guest = await player("vc_guest");
  const roomId = await createRoom(host);
  expect((await guest.json("POST", `/api/rooms/${roomId}/join`, {})).status).toBe(200);
  const A = await connect(host, roomId);
  const B = await connect(guest, roomId);
  return { host, guest, roomId, A, B };
}

async function setUsage(bytes: number, period = voicePeriod(Date.now())) {
  await env.DB.prepare(
    "INSERT INTO voice_usage (period, estimated_bytes, updated_at) VALUES (?, ?, ?) ON CONFLICT(period) DO UPDATE SET estimated_bytes = excluded.estimated_bytes, provider_blocked_at = NULL",
  )
    .bind(period, bytes, Date.now())
    .run();
}

beforeEach(async () => {
  await fetch(`${REALTIME}/__test/reset`, { method: "POST" });
  await env.DB.prepare("DELETE FROM voice_usage").run();
  await env.DB.prepare("UPDATE voice_settings SET enabled = 1, monthly_budget_gb = 900 WHERE id = 1").run();
});
afterEach(async () => {
  await env.DB.prepare("DELETE FROM voice_usage").run();
});

describe("voice chat signaling", () => {
  it("is offered in the room hello, without credentials or SFU ids", async () => {
    const { A } = await table();
    expect(A.hello.voice).toMatchObject({ blocked: null, roomEnabled: true, spectators: false, participants: [] });
    expect(A.hello.you.voice).toEqual({ manageRoom: true, mute: true, remove: true });
    expect(JSON.stringify(A.hello)).not.toMatch(/sess0|turn-credential|test-only/);
  });

  it("sends TURN credentials only to the member who joined", async () => {
    const { A, B } = await table();
    const joined = await joinVoice(A.h);
    expect(joined.type).toBe("voice.joined");
    expect(joined.iceServers.some((s: { credential?: string }) => s.credential === "turn-credential-secret")).toBe(true);
    const state = await B.h.next((m) => m.type === "voice.state" && m.voice.participants.length === 1);
    expect(state.voice.participants[0]).toMatchObject({ publishing: false, micOn: false, serverMuted: false });
    // Nothing B received carries the credential, the SFU session or the app token.
    await new Promise((r) => setTimeout(r, 50));
    expect(JSON.stringify(B.h.messages)).not.toMatch(/turn-credential|voice\.joined|sess0|test-only/);
  });

  it("joins listen-only, publishes on request and lets others pull by user id", async () => {
    const { A, B } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    const pub = await request(A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    expect(pub).toMatchObject({ sdpType: "answer" });
    await B.h.next((m) => m.type === "voice.state" && m.voice.participants.some((p: any) => p.publishing));
    const pull = await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp");
    expect(pull.sdpType).toBe("offer");
    expect(pull.tracks).toEqual([{ userId: A.hello.you.userId, mid: expect.any(String), kind: "audio" }]);
    const ack = await request(B.h, { type: "voice.answer", sdp: SDP }, "ack");
    expect(ack.type).toBe("ack");
    // Asking again means the browser lost that track: the earlier pull is closed at the SFU first,
    // so the track is never received twice (no doubled egress), and the person stays audible.
    const firstMid = pull.tracks[0].mid as string;
    const again = await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp");
    expect(again.sdpType).toBe("offer");
    expect(again.tracks[0].mid).not.toBe(firstMid);
    await new Promise((r) => setTimeout(r, 50));
    const closes = (await realtimeCalls()).filter((c) => c.path.endsWith("/tracks/close") && c.body?.force);
    expect(closes.some((c) => c.body.tracks.some((t: { mid: string }) => t.mid === firstMid))).toBe(true);
  });

  it("an unanswered SFU offer expires instead of blocking the member for the rest of the call", async () => {
    const { roomId, A, B } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    await request(A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    await B.h.next((m) => m.type === "voice.state" && m.voice.participants.some((p: any) => p.publishing));
    // B's browser never answers this offer (lost socket, timed-out request).
    expect((await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp")).sdpType).toBe("offer");
    expect((await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp")).code).toBe("voice_busy");
    // Twenty seconds later the abandoned offer no longer blocks pulling or publishing.
    const bId = B.hello.you.userId as string;
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(roomId)), async (instance) => {
      const member = (instance as unknown as { room: { voice: { members: Record<string, { pendingAt?: number }> } } }).room.voice.members[bId]!;
      member.pendingAt = Date.now() - 60_000;
    });
    expect((await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp")).sdpType).toBe("offer");
  });

  it("a failed answer never leaves the member stuck: the next pull and publish work", async () => {
    const { A, B } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    await request(A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    await B.h.next((m) => m.type === "voice.state" && m.voice.participants.some((p: any) => p.publishing));
    expect((await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp")).sdpType).toBe("offer");
    await fetch(`${REALTIME}/__test/fail-renegotiate`, { method: "POST" });
    expect((await request(B.h, { type: "voice.answer", sdp: SDP }, "ack")).code).toBe("voice_failed");
    expect((await request(B.h, { type: "voice.pull", userIds: [A.hello.you.userId] }, "voice.sdp")).sdpType).toBe("offer");
    expect((await request(B.h, { type: "voice.answer", sdp: SDP }, "ack")).type).toBe("ack");
    expect((await request(B.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp")).sdpType).toBe("answer");
  });

  it("every publication gets a new track version and its own SFU track name", async () => {
    const { A, B } = await table();
    await joinVoice(B.h);
    await request(B.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    const first = (await A.h.next((m) => m.type === "voice.state" && m.voice.participants.some((p: any) => p.publishing))).voice.participants[0];
    expect(typeof first.track).toBe("string");
    await request(A.h, { type: "voice.moderate", userId: B.hello.you.userId, action: "mute" }, "ack");
    await request(A.h, { type: "voice.moderate", userId: B.hello.you.userId, action: "unmute" }, "ack");
    await request(B.h, { type: "voice.publish", sdp: SDP, mid: "1" }, "voice.sdp");
    const second = (await A.h.next((m) => m.type === "voice.state" && m.voice.participants.some((p: any) => p.publishing && p.track !== first.track))).voice.participants[0];
    expect(second.track).not.toBe(first.track);
    const names = (await realtimeCalls()).filter((c) => c.path.endsWith("/tracks/new") && c.body?.tracks?.[0]?.location === "local").map((c) => c.body.tracks[0].trackName);
    expect(names).toEqual(["mic1", "mic2"]);
    // Only an opaque version is shared: never the SFU session or track name.
    expect(JSON.stringify(second)).not.toMatch(/sess0|mic1|mic2/);
  });

  it("cannot reach another room's voice", async () => {
    const one = await table();
    const two = await table();
    await joinVoice(one.A.h);
    await request(one.A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    await joinVoice(two.A.h);
    // A user id from room one means nothing in room two.
    const res = await request(two.A.h, { type: "voice.pull", userIds: [one.A.hello.you.userId] }, "voice.sdp");
    expect(res).toMatchObject({ type: "error", code: "voice_no_tracks" });
    const pulls = (await realtimeCalls()).filter((c) => c.path.endsWith("/tracks/new") && c.body?.tracks?.[0]?.location === "remote");
    expect(pulls).toHaveLength(0);
    // And a member of room two gets no ticket for room one.
    expect((await two.guest.json("POST", `/api/rooms/${one.roomId}/ticket`)).body.error.code).toBe("not_in_room");
  });

  it("refuses signaling from non-members", async () => {
    const { roomId } = await table();
    const outsider = await player("vc_out");
    expect((await outsider.json("POST", `/api/rooms/${roomId}/ticket`)).status).toBe(409);
    const { res } = await openRoomSocket(outsider, roomId, { ticket: "x".repeat(43) });
    expect(res.status).toBe(401);
  });

  it("revokes voice when a member leaves the room: tracks closed, TURN credential revoked", async () => {
    const { A, B, guest, roomId } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    await request(B.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    expect((await guest.json("POST", `/api/rooms/${roomId}/leave`)).status).toBe(200);
    const state = await A.h.next((m) => m.type === "voice.state" && m.voice.participants.length === 1);
    expect(state.voice.participants[0].userId).toBe(A.hello.you.userId);
    await new Promise((r) => setTimeout(r, 50));
    const calls = await realtimeCalls();
    expect(calls.some((c) => c.path.endsWith("/tracks/close") && c.body?.force === true && c.body.tracks.some((t: { mid: string }) => t.mid === "0"))).toBe(true);
    expect(calls.some((c) => /\/credentials\/turnuser\d+\/revoke$/.test(c.path))).toBe(true);
    // The member is gone: no more tickets, so no more signaling.
    expect((await guest.json("POST", `/api/rooms/${roomId}/ticket`)).status).toBe(409);
  });

  it("ends voice when the member's socket closes", async () => {
    const { A, B } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    B.h.ws.close(1000, "bye");
    await A.h.next((m) => m.type === "voice.state" && m.voice.participants.length === 1);
  });

  it("keeps spectators out of voice unless the host allows them", async () => {
    const { A, roomId } = await table();
    const watcher = await player("vc_watch");
    expect((await watcher.json("POST", `/api/rooms/${roomId}/join`, { asSpectator: true })).status).toBe(200);
    const W = await connect(watcher, roomId);
    expect((await joinVoice(W.h)).code).toBe("voice_not_allowed");
    await request(A.h, { type: "voice.room", spectators: true }, "ack");
    expect((await joinVoice(W.h)).type).toBe("voice.joined");
  });

  it("the host can switch voice off for the table, which ends every session", async () => {
    const { A, B } = await table();
    await joinVoice(B.h);
    // Only the host (or voice staff) may switch it.
    expect((await request(B.h, { type: "voice.room", enabled: false }, "ack")).code).toBe("forbidden");
    await request(A.h, { type: "voice.room", enabled: false }, "ack");
    expect((await B.h.next((m) => m.type === "voice.ended")).reason).toBe("room_disabled");
    expect((await joinVoice(B.h)).code).toBe("voice_room_disabled");
  });

  it("a server mute closes the microphone and refuses publishing; remove keeps the member out", async () => {
    const { A, B } = await table();
    await joinVoice(B.h);
    await request(B.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    // Players cannot moderate the host.
    expect((await request(B.h, { type: "voice.moderate", userId: A.hello.you.userId, action: "mute" }, "ack")).code).toBe("forbidden");
    await request(A.h, { type: "voice.moderate", userId: B.hello.you.userId, action: "mute" }, "ack");
    const st = await B.h.next((m) => m.type === "voice.state" && m.voice.participants.some((p: any) => p.serverMuted));
    expect(st.voice.participants[0]).toMatchObject({ publishing: false, serverMuted: true });
    expect((await request(B.h, { type: "voice.publish", sdp: SDP, mid: "1" }, "voice.sdp")).code).toBe("voice_server_muted");
    await request(A.h, { type: "voice.moderate", userId: B.hello.you.userId, action: "remove" }, "ack");
    expect((await B.h.next((m) => m.type === "voice.ended")).reason).toBe("removed");
    expect((await joinVoice(B.h)).code).toBe("voice_removed");
  });

  // Audit CG-10: voice is for talking to someone, and carries one microphone only.
  it("gives no relay credentials to a member alone at the table and publishes audio only", async () => {
    const host = await player("vc_alone");
    const roomId = await createRoom(host);
    const solo = await connect(host, roomId);
    expect((await joinVoice(solo.h)).code).toBe("voice_not_allowed");
    const { A, B } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    const video = SDP + "m=video 9 UDP/TLS/RTP/SAVPF 96\r\n";
    expect((await request(A.h, { type: "voice.publish", sdp: video, mid: "0" }, "voice.sdp")).code).toBe("bad_message");
    expect((await request(A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp")).sdpType).toBe("answer");
  });

  it("rejects oversized or malformed voice frames", async () => {
    const { A } = await table();
    const bad = (m: any) => m.type === "error" && m.code === "bad_message";
    A.h.send({ type: "voice.publish", id: msgId(), sdp: "not sdp", mid: "0" });
    await A.h.next(bad);
    // Browsers never name SFU sessions or tracks.
    A.h.send({ type: "voice.pull", id: msgId(), userIds: [A.hello.you.userId], sessionId: "sess00000001" });
    await A.h.next(bad);
    // Only voice frames may exceed the normal frame size.
    A.h.send({ type: "chat.send", id: msgId(), text: "x".repeat(200), pad: "y".repeat(6000) });
    const closed = await new Promise<number>((resolve) => A.h.ws.addEventListener("close", (e) => resolve((e as CloseEvent).code)));
    expect(closed).toBe(1009);
  });
});

describe("voice monthly budget", () => {
  it("refuses joins once this month's budget is reached and shows when it renews", async () => {
    await setUsage(budgetBytes(VOICE.defaultBudgetGb));
    const { A, B } = await table();
    expect(B.hello.voice.blocked).toBe("quota");
    const next = new Date();
    expect(B.hello.voice.resetsAt).toBe(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 1));
    expect((await joinVoice(A.h)).code).toBe("voice_quota");
    // Nothing was asked of Cloudflare.
    expect((await realtimeCalls()).filter((c) => c.path.endsWith("/sessions/new"))).toHaveLength(0);
  });

  it("allows joins again in the next month (usage is kept per month)", async () => {
    const last = new Date();
    const previous = voicePeriod(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - 1, 15));
    await setUsage(budgetBytes(1000), previous);
    const { A } = await table();
    expect(A.hello.voice.blocked).toBeNull();
    expect((await joinVoice(A.h)).type).toBe("voice.joined");
  });

  it("ends running sessions at the minute tick once the budget is used up", async () => {
    const { A, B, roomId } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    await request(A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    await setUsage(budgetBytes(VOICE.defaultBudgetGb));
    await runInDurableObject(env.ROOM.get(env.ROOM.idFromName(roomId)), async (instance) => {
      const room = (instance as unknown as { room: { voice: { tickAt: number } } }).room;
      room.voice.tickAt = Date.now() - 1;
      await (instance as unknown as { alarm(): Promise<void> }).alarm();
    });
    expect((await A.h.next((m) => m.type === "voice.ended")).reason).toBe("quota");
    expect((await B.h.next((m) => m.type === "voice.ended")).reason).toBe("quota");
    const usage = await env.DB.prepare("SELECT estimated_bytes FROM voice_usage WHERE period = ?").bind(voicePeriod(Date.now())).first<{ estimated_bytes: number }>();
    expect(usage!.estimated_bytes).toBeGreaterThanOrEqual(budgetBytes(VOICE.defaultBudgetGb));
  });

  it("counts estimated egress in D1 when a session ends", async () => {
    const { A, B } = await table();
    await joinVoice(A.h);
    await joinVoice(B.h);
    await request(A.h, { type: "voice.publish", sdp: SDP, mid: "0" }, "voice.sdp");
    await new Promise((r) => setTimeout(r, 300));
    await request(A.h, { type: "voice.leave" }, "ack");
    await request(B.h, { type: "voice.leave" }, "ack");
    const usage = await env.DB.prepare("SELECT estimated_bytes, session_seconds FROM voice_usage WHERE period = ?").bind(voicePeriod(Date.now())).first<{ estimated_bytes: number }>();
    expect(usage!.estimated_bytes).toBeGreaterThan(0);
  });

  it("treats a Cloudflare billing / quota refusal like a used-up budget", async () => {
    const { A, B } = await table();
    await fetch(`${REALTIME}/__test/quota`, { method: "POST" });
    expect((await joinVoice(A.h)).code).toBe("voice_quota");
    await fetch(`${REALTIME}/__test/reset`, { method: "POST" });
    // Blocked for the rest of the month, even though Cloudflare answers again.
    expect((await joinVoice(B.h)).code).toBe("voice_quota");
  });

  it("the global switch turns voice off", async () => {
    await env.DB.prepare("UPDATE voice_settings SET enabled = 0 WHERE id = 1").run();
    const { A } = await table();
    expect((await joinVoice(A.h)).code).toBe("voice_disabled");
  });
});
