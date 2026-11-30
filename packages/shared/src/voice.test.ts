import { describe, expect, it } from "vitest";
import { clientRoomMessageSchema } from "./protocol";
import { budgetBytes, estimateRoomBytesPerHour, estimateVoiceBytes, VOICE, voicePeriod, voicePeriodResetsAt, voiceQuotaExhausted, voiceUsedBytes } from "./voice";
import { PERMISSIONS } from "./permissions";

describe("voice billing period", () => {
  it("is the UTC calendar month", () => {
    expect(voicePeriod(Date.UTC(2026, 10, 30, 23, 59, 59))).toBe("2026-11");
    expect(voicePeriod(Date.UTC(2026, 11, 1, 0, 0, 0))).toBe("2026-12");
    expect(voicePeriod(Date.UTC(2026, 11, 31, 23, 0))).toBe("2026-12");
    expect(voicePeriod(Date.UTC(2027, 0, 1))).toBe("2027-01");
  });

  it("renews at 00:00 UTC on the 1st of the next month", () => {
    expect(voicePeriodResetsAt(Date.UTC(2026, 10, 15, 12))).toBe(Date.UTC(2026, 11, 1));
    expect(voicePeriodResetsAt(Date.UTC(2026, 11, 31, 23, 59))).toBe(Date.UTC(2027, 0, 1));
  });
});

describe("voice budget", () => {
  it("blocks at 100% of the budget and allows again in the next month (a new period starts at zero)", () => {
    const budget = 900;
    const used = budgetBytes(budget);
    expect(voiceQuotaExhausted(used - 1, budget)).toBe(false);
    expect(voiceQuotaExhausted(used, budget)).toBe(true);
    // Usage is stored per period: next month's row starts at 0.
    expect(voiceQuotaExhausted(0, budget)).toBe(false);
  });

  it("never lets the budget exceed Cloudflare's free allowance", () => {
    expect(budgetBytes(5000)).toBe(VOICE.freeTierGb * VOICE.bytesPerGb);
    expect(budgetBytes(0)).toBe(VOICE.minBudgetGb * VOICE.bytesPerGb);
    expect(VOICE.defaultBudgetGb).toBeLessThan(VOICE.freeTierGb);
  });

  it("uses Cloudflare's measured figure only when it is higher than the estimate", () => {
    expect(voiceUsedBytes(100, null)).toBe(100);
    expect(voiceUsedBytes(100, 50)).toBe(100);
    expect(voiceUsedBytes(100, 300)).toBe(300);
  });

  it("estimates egress per received stream with a safety margin", () => {
    expect(estimateVoiceBytes(0, 60_000)).toBe(0);
    expect(estimateVoiceBytes(3, 0)).toBe(0);
    const oneHourOneStream = estimateVoiceBytes(1, 3_600_000);
    expect(oneHourOneStream).toBe(Math.ceil((48_000 / 8) * 3600 * 1.3));
    // A 4-player table ≈ 0.34 GB/h, a 10-player table ≈ 2.5 GB/h (conservative).
    expect(estimateRoomBytesPerHour(4) / 1e9).toBeCloseTo(0.34, 1);
    expect(estimateRoomBytesPerHour(10) / 1e9).toBeGreaterThan(2);
  });
});

describe("voice signaling schema", () => {
  const id = "abcdefgh12";
  const sdp = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n";
  it("accepts the voice messages", () => {
    for (const m of [
      { type: "voice.join", id },
      { type: "voice.leave", id },
      { type: "voice.publish", id, sdp, mid: "0" },
      { type: "voice.pull", id, userIds: ["u_aaaaaaaaaaaaaaaa"] },
      { type: "voice.answer", id, sdp },
      { type: "voice.close", id, mids: ["1"], sdp },
      { type: "voice.mic", id, on: true },
      { type: "voice.moderate", id, userId: "u_aaaaaaaaaaaaaaaa", action: "mute" },
      { type: "voice.room", id, enabled: false },
    ]) {
      expect(clientRoomMessageSchema.safeParse(m).success, m.type).toBe(true);
    }
  });

  it("rejects SFU ids, foreign fields and non-SDP payloads", () => {
    expect(clientRoomMessageSchema.safeParse({ type: "voice.pull", id, sessionId: "abc", trackName: "mic" }).success).toBe(false);
    expect(clientRoomMessageSchema.safeParse({ type: "voice.pull", id, userIds: ["not-a-user"] }).success).toBe(false);
    expect(clientRoomMessageSchema.safeParse({ type: "voice.publish", id, sdp: "<script>", mid: "0" }).success).toBe(false);
    expect(clientRoomMessageSchema.safeParse({ type: "voice.publish", id, sdp: `v=0\r\n${"a".repeat(VOICE.maxSdpLength)}`, mid: "0" }).success).toBe(false);
    expect(clientRoomMessageSchema.safeParse({ type: "voice.room", id }).success).toBe(false);
    expect(clientRoomMessageSchema.safeParse({ type: "voice.join", id, iceServers: [] }).success).toBe(false);
  });
});

describe("voice permissions", () => {
  it("are built (no longer planned)", () => {
    const voice = PERMISSIONS.filter((p) => p.group === "voice");
    expect(voice.map((p) => p.key).sort()).toEqual(["voice.manage_settings", "voice.moderate", "voice.mute_players", "voice.remove_players"]);
    for (const p of voice) expect("planned" in p).toBe(false);
  });
});
