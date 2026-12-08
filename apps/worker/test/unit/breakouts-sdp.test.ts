/** Breakout planning, SDP publish validation and the new room commands' rules, in plain Node. */
import { describe, expect, it } from "vitest";
import type { ClientRoomMessage } from "@corpo/shared";
import { breakoutDto, breakoutOf, dropMember, moveMember, planBreakouts, type BreakoutData } from "../../src/room/breakouts";
import { roomCommandDenied, type Actor } from "../../src/room/policy";
import { isSingleAudioOffer, mediaSections, publishOfferIssue } from "../../src/voice/sdp";
import { human, member, room } from "./fixtures";

const identity = (l: string[]) => l;

describe("breakout planning", () => {
  const players = ["a", "b", "c", "d", "e"];

  it("auto spreads players evenly", () => {
    const plan = planBreakouts(players, 2, 4, "auto", identity);
    expect(plan).toEqual({ ok: true, members: [["a", "c", "e"], ["b", "d"]] });
  });

  it("refuses impossible plans", () => {
    expect(planBreakouts(players, 2, 2, "auto", identity)).toEqual({ ok: false, error: "breakout_capacity" });
    expect(planBreakouts(["a"], 1, 4, "auto", identity)).toEqual({ ok: false, error: "breakout_too_few" });
    expect(planBreakouts(players, 2, 4, [{ userId: "x", room: 0 }], identity)).toEqual({ ok: false, error: "invalid_target" });
    expect(planBreakouts(players, 2, 4, [{ userId: "a", room: 0 }, { userId: "a", room: 1 }], identity)).toEqual({ ok: false, error: "invalid_target" });
    expect(planBreakouts(players, 2, 4, [{ userId: "a", room: 2 }], identity)).toEqual({ ok: false, error: "validation_failed" });
    expect(planBreakouts(players, 2, 4, [{ userId: "a", room: 0 }], identity)).toEqual({ ok: false, error: "breakout_too_few" });
  });

  it("manual assignment keeps everyone else in the main room", () => {
    const plan = planBreakouts(players, 3, 4, [{ userId: "a", room: 1 }, { userId: "c", room: 1 }], identity);
    expect(plan).toEqual({ ok: true, members: [[], ["a", "c"], []] });
  });

  it("moving and dropping members respects capacity", () => {
    const data: BreakoutData = { rooms: [{ id: "x", members: ["a", "b"] }, { id: "y", members: ["c"] }], capacity: 2, endsAt: 1, stage: null };
    expect(moveMember(data, "c", 0)).toBe("breakout_capacity");
    expect(moveMember(data, "a", 1)).toBeNull();
    expect(breakoutOf(data, "a")).toBe("y");
    expect(moveMember(data, "a", null)).toBeNull();
    expect(breakoutOf(data, "a")).toBeNull();
    expect(dropMember(data, "b")).toBe(true);
    expect(breakoutDto(data)).toEqual({ rooms: [{ id: "x", index: 0, members: [] }, { id: "y", index: 1, members: ["c"] }], capacity: 2, endsAt: 1 });
  });
});

const head = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
const section = (kind: string, mid: string, dir: string) => `m=${kind} 9 UDP/TLS/RTP/SAVPF 111\r\nc=IN IP4 0.0.0.0\r\na=mid:${mid}\r\na=${dir}\r\n`;

describe("publish offer validation", () => {
  it("accepts the microphone after tracks were already received (one connection for the whole call)", () => {
    const sdp = head + section("audio", "0", "recvonly") + section("audio", "1", "recvonly") + section("audio", "2", "sendonly");
    expect(publishOfferIssue(sdp, "2", "audio", [])).toBeNull();
    // The old one-section rule refused exactly this case.
    expect(isSingleAudioOffer(sdp)).toBe(false);
  });

  it("accepts the camera next to an already published microphone", () => {
    const sdp = head + section("audio", "0", "sendonly") + section("audio", "1", "recvonly") + section("video", "2", "sendonly");
    expect(publishOfferIssue(sdp, "2", "video", ["0"])).toBeNull();
  });

  it("refuses wrong kinds, extra sending sections and data channels", () => {
    const twoSends = head + section("audio", "0", "sendonly") + section("video", "1", "sendonly");
    expect(publishOfferIssue(twoSends, "0", "audio", [])).toBe("bad_message");
    expect(publishOfferIssue(head + section("video", "0", "sendonly"), "0", "audio", [])).toBe("bad_message");
    expect(publishOfferIssue(head + section("audio", "0", "recvonly"), "0", "audio", [])).toBe("bad_message");
    expect(publishOfferIssue(head + section("audio", "0", "sendonly") + "m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=mid:1\r\n", "0", "audio", [])).toBe("bad_message");
    expect(publishOfferIssue(head + section("audio", "0", "sendonly"), "7", "audio", [])).toBe("bad_message");
  });

  it("parses sections without a=mid by index (default direction sendrecv)", () => {
    expect(mediaSections(head + "m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n")).toEqual([{ kind: "audio", mid: "0", sends: true }]);
  });

  it("a stopped transceiver (port 0) does not send: re-publishing after a moderator unmute", () => {
    const stopped = "m=audio 0 UDP/TLS/RTP/SAVPF 111\r\nc=IN IP4 0.0.0.0\r\na=mid:0\r\na=sendonly\r\n";
    const sdp = head + stopped + section("audio", "1", "recvonly") + section("audio", "2", "sendonly");
    expect(publishOfferIssue(sdp, "2", "audio", [])).toBeNull();
    expect(mediaSections(sdp)[0]!.sends).toBe(false);
  });

  it("keeps the earlier single-microphone shape (one audio section, no a=mid)", () => {
    const legacy = head + "m=audio 9 UDP/TLS/RTP/SAVPF 111\r\n";
    expect(publishOfferIssue(legacy, "1", "audio", [])).toBeNull();
    expect(publishOfferIssue(legacy, "1", "video", [])).toBe("bad_message");
    expect(publishOfferIssue(head + "m=video 9 UDP/TLS/RTP/SAVPF 96\r\n", "0", "audio", [])).toBe("bad_message");
  });
});

describe("room command rules (lock, hands, reactions, breakouts)", () => {
  const r = room([human(0, "u_host"), human(1, "u_b")]);
  r.members["u_host"] = member("u_host", 0);
  r.members["u_b"] = member("u_b", 1);
  const host: Actor = { userId: "u_host", member: r.members["u_host"]!, isHost: true, siteAdmin: false };
  const guest: Actor = { userId: "u_b", member: r.members["u_b"]!, isHost: false, siteAdmin: false };
  const msg = (m: Record<string, unknown>) => ({ id: "abcdefgh12", ...m }) as ClientRoomMessage;

  it("only the host locks the table and opens breakout rooms", () => {
    expect(roomCommandDenied(r, host, msg({ type: "room.lock", locked: true }), false)).toBeNull();
    expect(roomCommandDenied(r, guest, msg({ type: "room.lock", locked: true }), false)).toBe("forbidden");
    expect(roomCommandDenied(r, guest, msg({ type: "breakout.close" }), false)).toBe("forbidden");
    expect(roomCommandDenied(r, host, msg({ type: "breakout.close" }), false)).toBeNull();
  });

  it("breakout rooms can be switched off for the table", () => {
    const off = { ...r, settings: { ...r.settings, breakouts: false } };
    expect(roomCommandDenied(off, host, msg({ type: "breakout.close" }), false)).toBe("breakouts_disabled");
  });

  it("anyone raises their own hand; only the host lowers someone else's", () => {
    expect(roomCommandDenied(r, guest, msg({ type: "room.hand", raised: true }), false)).toBeNull();
    expect(roomCommandDenied(r, guest, msg({ type: "room.hand", raised: false, userId: "u_host" }), false)).toBe("forbidden");
    expect(roomCommandDenied(r, host, msg({ type: "room.hand", raised: false, userId: "u_b" }), false)).toBeNull();
    expect(roomCommandDenied(r, host, msg({ type: "room.hand", raised: true, userId: "u_b" }), false)).toBe("forbidden");
  });
});
