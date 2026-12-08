/**
 * Provider-neutral voice chat interface. The room UI only talks to `VoiceSession`; the Cloudflare
 * Realtime implementation (./cloudflare.ts) is loaded lazily when a player joins voice, so another
 * provider can be swapped in behind the same interface.
 */
import type { ServerRoomMessage, VoiceParticipantDto } from "@corpo/shared/client";

/** Voice messages the server sends on the room socket (plus errors / acks, matched by request id). */
export type VoiceServerMessage = Extract<ServerRoomMessage, { type: "voice.joined" | "voice.sdp" | "voice.ended" | "error" | "ack" }>;

/** The room WebSocket as seen by a voice session. */
export interface VoiceSignaling {
  /** Sends a client message; returns its request id. */
  send(msg: Record<string, unknown>): string;
  subscribe(listener: (msg: VoiceServerMessage) => void): () => void;
}

export type VoiceConnection = "connecting" | "connected" | "reconnecting" | "failed";
export type VoiceQuality = "good" | "fair" | "poor" | "unknown";

export interface VoiceSessionEvents {
  connection(state: VoiceConnection): void;
  quality(q: VoiceQuality): void;
  /** Mic input level and every remote participant's level, 0..1, about ten times a second. */
  levels(local: number, remote: Record<string, number>): void;
  /** The microphone could not be opened (permission denied, no device…). */
  micError(code: "denied" | "no_device" | "failed"): void;
  /** The server ended the session (or the connection failed for good). */
  ended(reason: string): void;
  /** The audio output is blocked (suspended AudioContext): nothing can be heard until a user gesture. */
  audio?(blocked: boolean): void;
  /** Received camera streams changed (by user id). */
  videos?(streams: Record<string, MediaStream>): void;
  /** The own camera preview (null while the camera is off). */
  localVideo?(stream: MediaStream | null): void;
  /** The camera could not be opened. */
  camError?(code: "denied" | "no_device" | "failed"): void;
}

/** Media capabilities, injectable for tests. */
export interface VoiceDeps {
  createPeerConnection(config: RTCConfiguration): RTCPeerConnection;
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  /** Created in the click that joined voice (iOS/Safari only play audio from a context made in a user gesture). */
  audioContext: AudioContext | null;
  createAudioElement(): HTMLAudioElement | null;
}

export interface VoiceSession {
  readonly micOn: boolean;
  readonly camOn: boolean;
  /** Join the room's voice channel (listen-only: the microphone stays off). */
  join(): Promise<void>;
  /** Switch the microphone on/off. Never called automatically. */
  setMic(on: boolean): Promise<void>;
  setDeafened(deafened: boolean): void;
  /** Switch the camera on/off (needs the room's video to be allowed). Never called automatically. */
  setCamera(on: boolean): Promise<void>;
  setCameraDevice(deviceId: string | null): Promise<void>;
  /**
   * Whether anyone can hear this member right now (the server's zones: nobody hears a citizen at
   * night). While false the microphone and camera are released and nothing is sent; the player's
   * own on/off choice is kept and restored when transmitting is allowed again.
   */
  setTransmit(allowed: boolean): Promise<void>;
  setInputDevice(deviceId: string | null): Promise<void>;
  setOutputDevice(deviceId: string | null): Promise<void>;
  setParticipantVolume(userId: string, volume: number): void;
  setParticipantMuted(userId: string, muted: boolean): void;
  /** Resume a blocked audio output (call from a user gesture). */
  resumeAudio(): Promise<void>;
  /** The room's participant list changed: receive new publishers, drop gone ones. */
  sync(participants: VoiceParticipantDto[], myUserId: string): void;
  /** Ends the session: stops every track, closes the connection, tells the server. Idempotent. */
  leave(notifyServer?: boolean): void;
}

export interface VoiceSessionOptions {
  signaling: VoiceSignaling;
  deps: VoiceDeps;
  events: VoiceSessionEvents;
  inputDeviceId: string | null;
  outputDeviceId: string | null;
  cameraDeviceId?: string | null;
  noiseSuppression: boolean;
  volumes: Record<string, number>;
  localMuted: string[];
}

export type VoiceSessionFactory = (opts: VoiceSessionOptions) => VoiceSession;
