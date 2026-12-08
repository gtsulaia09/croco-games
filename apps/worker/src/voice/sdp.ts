/**
 * Checks a browser's publish offer before it is relayed to the SFU.
 *
 * A browser keeps ONE RTCPeerConnection for the whole call, so its offer lists every transceiver it
 * has: the tracks it already publishes, the ones it receives (recvonly) and the new one. The
 * offer is accepted only when
 *   - the declared `mid` is a section of the declared kind (audio = microphone, video = camera)
 *     that sends;
 *   - nothing else sends except what this member already publishes (one microphone, one camera);
 *   - there is no data channel and no other media kind.
 * The SFU only registers the declared mid as a track, so nothing else could be forwarded anyway;
 * this keeps a modified client from smuggling extra media into the session.
 *
 * A stopped transceiver (port 0, e.g. the microphone closed by a moderator before a fresh
 * publication) does not send. An offer with a single audio section and no a=mid at all (the
 * earlier message shape) keeps the earlier rule: that one microphone, whatever mid is declared.
 */

export type MediaKind = "audio" | "video";

interface Section {
  kind: string;
  mid: string;
  sends: boolean;
  /** The section names its mid (a=mid); otherwise `mid` is its index. */
  named?: boolean;
}

/** Splits an SDP into its media sections (mid = a=mid, or the section's index when absent). */
export function mediaSections(sdp: string): Section[] {
  const out: Section[] = [];
  let current: Section | null = null;
  // A stopped / rejected section (port 0) never sends, whatever its direction line says.
  let stopped = false;
  for (const raw of sdp.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("m=")) {
      if (current) out.push(current);
      const [kind = "", port = ""] = line.slice(2).split(" ");
      stopped = port === "0";
      current = { kind, mid: String(out.length), sends: !stopped };
      continue;
    }
    if (!current) continue;
    if (line.startsWith("a=mid:")) {
      current.mid = line.slice(6);
      current.named = true;
    } else if (line === "a=sendonly" || line === "a=sendrecv") current.sends = !stopped;
    else if (line === "a=recvonly" || line === "a=inactive") current.sends = false;
  }
  if (current) out.push(current);
  return out;
}

const MAX_SECTIONS = 80;

/** Error code, or null when the offer may publish `mid` as a `kind` track. */
export function publishOfferIssue(sdp: string, mid: string, kind: MediaKind, alreadyPublished: readonly string[]): string | null {
  const sections = mediaSections(sdp);
  if (sections.length === 0 || sections.length > MAX_SECTIONS) return "bad_message";
  if (sections.some((s) => s.kind !== "audio" && s.kind !== "video")) return "bad_message";
  // The earlier message shape: one audio section without a=mid is that one microphone.
  if (sections.length === 1 && !sections[0]!.named && kind === "audio") return sections[0]!.kind === "audio" && sections[0]!.sends ? null : "bad_message";
  const target = sections.find((s) => s.mid === mid);
  if (!target || target.kind !== kind || !target.sends) return "bad_message";
  const allowed = new Set([mid, ...alreadyPublished]);
  if (sections.some((s) => s.sends && !allowed.has(s.mid))) return "bad_message";
  return null;
}

/** The pre-video rule, kept for the old message shape: one audio section and nothing else. */
export function isSingleAudioOffer(sdp: string): boolean {
  const lines = sdp.split(/\r?\n/).filter((l) => l.startsWith("m="));
  return lines.length === 1 && lines[0]!.startsWith("m=audio ");
}
