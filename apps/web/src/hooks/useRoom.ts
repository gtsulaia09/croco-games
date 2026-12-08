import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatMessage, GameClockInfo, MatchResult, Reaction, RoomSnapshot, ServerRoomMessage, VoiceRights, VoiceRoomState } from "@corpo/shared/client";
import { TicketSocket, type SocketStatus } from "../lib/socket";
import type { VoiceServerMessage, VoiceSignaling } from "../voice/types";

export interface GameFrame {
  rev: number;
  view: unknown;
  deadline: number | null;
  clock?: GameClockInfo | null;
  events: unknown[];
}

/** A reaction someone sent (shown for a few seconds at their seat). */
export interface ReactionEvent {
  id: number;
  userId: string;
  reaction: Reaction;
  at: number;
}

/** How long a reaction stays on screen. */
export const REACTION_MS = 3200;

export interface RoomConnection {
  status: SocketStatus;
  closeCode: number | null;
  you: { userId: string; seat: number | null; spectator: boolean; isHost: boolean; canManage: boolean; muted: boolean; voice?: VoiceRights } | null;
  room: RoomSnapshot | null;
  chat: ChatMessage[];
  game: GameFrame | null;
  /** The last game frame of the match, kept after the room closes (Mafia shows its summary from it). */
  lastGame: GameFrame | null;
  result: MatchResult | null;
  lastError: string | null;
  /** Tables kept after a match (Mafia): the finished match's public summary, until the next match. */
  summary: unknown;
  /** Reactions of the last few seconds (only those the server let this member see). */
  reactions: ReactionEvent[];
  /** Voice chat state of the room; null = voice is not available on this server. */
  voice: VoiceRoomState | null;
  /** The room socket as voice signaling (stable for the room's lifetime). */
  voiceSignaling: VoiceSignaling;
  send(msg: Record<string, unknown>): void;
  act(action: Record<string, unknown>): void;
  clearResult(): void;
}

export function useRoom(roomId: string, myUserId: string | undefined): RoomConnection {
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const [closeCode, setCloseCode] = useState<number | null>(null);
  const [you, setYou] = useState<RoomConnection["you"]>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [game, setGame] = useState<GameFrame | null>(null);
  const [lastGame, setLastGame] = useState<GameFrame | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceRoomState | null>(null);
  const [summary, setSummary] = useState<unknown>(null);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const reactionId = useRef(0);
  const socketRef = useRef<TicketSocket<ServerRoomMessage> | null>(null);
  const revRef = useRef(0);
  const voiceListeners = useRef(new Set<(m: VoiceServerMessage) => void>());
  const [voiceSignaling] = useState<VoiceSignaling>(() => ({
    send: (msg) => socketRef.current?.send(msg) ?? "",
    subscribe: (fn) => {
      voiceListeners.current.add(fn);
      return () => voiceListeners.current.delete(fn);
    },
  }));

  useEffect(() => {
    const socket = new TicketSocket<ServerRoomMessage>(
      `/api/rooms/${roomId}/ticket`,
      `/api/rooms/${roomId}/ws`,
      (msg) => {
        if (msg.type === "voice.joined" || msg.type === "voice.sdp" || msg.type === "voice.ended" || msg.type === "error" || msg.type === "ack") {
          for (const fn of [...voiceListeners.current]) fn(msg);
        }
        switch (msg.type) {
          case "voice.state":
            setVoice(msg.voice);
            break;
          case "hello":
            setVoice(msg.voice ?? null);
            setYou(msg.you);
            setRoom(msg.room);
            setChat(msg.chat);
            setGame(msg.game ? { ...msg.game, events: [] } : null);
            setSummary(msg.game ? null : (msg.summary ?? null));
            if (msg.game) setLastGame({ ...msg.game, events: [] });
            revRef.current = msg.game?.rev ?? 0;
            break;
          case "room":
            setRoom(msg.room);
            setYou((y) => {
              if (!y) return y;
              const seat = msg.room.seats.find((s) => s.user?.id === y.userId)?.seat ?? null;
              const isHost = msg.room.hostId === y.userId;
              // A site admin keeps table management; a host loses it when hosting moves on.
              return { ...y, seat, isHost, canManage: isHost || (y.canManage && !y.isHost) };
            });
            if (msg.room.phase !== "playing") setGame(null);
            break;
          case "chat":
            setChat((c) => [...c, msg.message].slice(-200));
            break;
          case "game":
            revRef.current = msg.rev;
            setGame({ rev: msg.rev, view: msg.view, deadline: msg.deadline, clock: msg.clock ?? null, events: msg.events });
            setLastGame({ rev: msg.rev, view: msg.view, deadline: msg.deadline, clock: msg.clock ?? null, events: [] });
            break;
          case "react": {
            const e: ReactionEvent = { id: ++reactionId.current, userId: msg.userId, reaction: msg.reaction, at: Date.now() };
            setReactions((list) => [...list.filter((r) => Date.now() - r.at < REACTION_MS), e].slice(-24));
            setTimeout(() => setReactions((list) => list.filter((r) => r.id !== e.id)), REACTION_MS);
            break;
          }
          case "match.end":
            setResult(msg.result);
            break;
          case "error":
            // Voice errors are shown by the voice controls, not the room banner.
            if (msg.code.startsWith("voice_")) break;
            setLastError(msg.code);
            setTimeout(() => setLastError((e) => (e === msg.code ? null : e)), 4000);
            break;
          default:
            break;
        }
      },
      (s, code) => {
        setStatus(s);
        if (code !== undefined) setCloseCode(code);
      },
    );
    socketRef.current = socket;
    void socket.connect();
    return () => socket.close();
  }, [roomId]);

  useEffect(() => {
    if (myUserId && you && you.userId !== myUserId) setYou(null);
  }, [myUserId, you]);

  const send = useCallback((msg: Record<string, unknown>) => {
    socketRef.current?.send(msg);
  }, []);
  const act = useCallback((action: Record<string, unknown>) => {
    socketRef.current?.send({ type: "game.action", rev: revRef.current, action });
  }, []);

  return { status, closeCode, you, room, chat, game, lastGame, result, lastError, summary, reactions, voice, voiceSignaling, send, act, clearResult: () => setResult(null) };
}
