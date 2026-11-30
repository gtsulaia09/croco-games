import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Dumbbell, Info, RotateCcw, ScrollText, Trophy } from "lucide-react";
import { botChatDelay, isGameType, pickBotLine, type ChatMessage, type GameType, type SeatInfo } from "@croco/shared/client";
import type { GameEngine } from "@croco/game-engine";
import { useT } from "../i18n";
import { ErrorText, Spinner } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { LobbyGrid } from "../components/lobby/LobbyGrid";
import { GameBoard } from "../games/GameBoard";
import { ChatPanel } from "../components/ChatPanel";
import { ChatWindow, GameChatButton, GameChatContext } from "../games/ui/gameChat";
import { GameStage } from "../games/ui/GameStage";
import { useUnread } from "../hooks/useUnread";
import { MatchResultsModal } from "../components/MatchResultsModal";
import { JokerSetup, jokerRulesFromParams, jokerRulesToParams, type JokerTableRules } from "../games/JokerSetup";

const PRACTICE_PLAYERS: Record<GameType, number> = {
  joker: 4,
  japanese_joker: 2,
  bura3: 2,
  bura5: 2,
  holdem: 4,
  omaha: 4,
  dominoes: 2,
  backgammon: 2,
  phurti: 2,
  durak: 4,
};

/** Bots think for a moment, and wait longer after a trick so the table can show and collect it. */
const BOT_DELAY_MS = 700;
const TRICK_PAUSE_MS = 1700;

/** Shorter matches for practice; the rules themselves are the defaults. */
const PRACTICE_CONFIG: Partial<Record<GameType, Record<string, unknown>>> = {
  bura3: { targetPoints: 3 },
  bura5: { targetPoints: 6, gameType: "partyDavi", malutkaMode: "outOfTurn" },
  japanese_joker: { targetPoints: 7 },
  backgammon: { matchLength: 1 },
  dominoes: { target: 75, hands: 1 },
};

/** Games whose practice table may start on another rule variant via `?variant=`. */
const PRACTICE_VARIANT_GAMES: readonly GameType[] = ["durak"];

/** Practice tables that may also be played two against two (`?players=4`). */
const PRACTICE_TEAM_GAMES: readonly GameType[] = ["bura5", "phurti"];

function practicePlayers(gameType: GameType, requested: string | null): number {
  return requested === "4" && PRACTICE_TEAM_GAMES.includes(gameType) ? 4 : PRACTICE_PLAYERS[gameType];
}

function useLocalGame(gameType: GameType, version: number, jokerRules: JokerTableRules | null, players: number, variant: string | null) {
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [state, setState] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const rngRef = useRef<{ int(n: number): number } | null>(null);
  /** After a trick is taken the table shows it for a moment; bots wait until it is collected. */
  const pauseUntil = useRef(0);

  // A stable key, so the game restarts only when a rule really changes.
  const rulesKey = jokerRules ? `${jokerRules.ruleset}|${jokerRules.setBonus}|${jokerRules.hist}|${jokerRules.nineTrump}|${jokerRules.pairs ? 1 : 0}` : "";

  useEffect(() => {
    let cancelled = false;
    setEngine(null);
    setState(null);
    // Joker waits on the setup screen until the player has chosen the table rules.
    if (gameType === "joker" && !rulesKey) return;
    const [ruleset, setBonus, hist, nineTrump, pairsFlag] = rulesKey.split("|");
    void (async () => {
      const [{ loadEngine }, { cryptoRng }] = await Promise.all([import("@croco/game-engine/registry"), import("@croco/game-engine/rng")]);
      const e = await loadEngine(gameType);
      if (cancelled) return;
      rngRef.current = cryptoRng();
      // Shorter matches for practice; the rules themselves are the defaults.
      const wanted = e.configSchema.safeParse(
        gameType === "joker" ? { ruleset, setBonus, hist, nineTrump, pairs: pairsFlag === "1" } : { ...(PRACTICE_CONFIG[gameType] ?? {}), ...(variant ? { variant } : {}) },
      );
      // A hand-edited address (e.g. an unknown variant) falls back to the default rules.
      const config = wanted.success ? wanted.data : e.configSchema.parse({});
      setEngine(e);
      setState(e.create(config, players, { rng: rngRef.current, now: Date.now() }));
      setError(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [gameType, version, rulesKey, players, variant]);

  const humanOut = Boolean(engine && state !== null && (engine.view(state, 0) as { players?: Array<{ busted?: boolean }> }).players?.[0]?.busted);

  useEffect(() => {
    if (!engine || state === null || engine.isOver(state) || humanOut) return;
    const actor = engine.actors(state)[0];
    if (actor === undefined || actor === 0) return;
    const id = setTimeout(
      () => {
        const view = engine.botView ? engine.botView(state, actor) : engine.view(state, actor);
        const action = engine.bot({ view, legal: engine.legalActions(state, actor), seat: actor, difficulty: "medium", rng: rngRef.current! });
        const r = engine.apply(state, actor, action, { rng: rngRef.current!, now: Date.now() });
        if (r.ok) {
          if (r.events.some((e) => e.type === "trick_won" || e.type === "battle_end")) pauseUntil.current = Date.now() + TRICK_PAUSE_MS;
          setState(r.state);
        }
      },
      Math.max(BOT_DELAY_MS, pauseUntil.current - Date.now()),
    );
    return () => clearTimeout(id);
  }, [engine, state, humanOut]);

  const act = useCallback(
    (action: Record<string, unknown>) => {
      if (!engine || state === null) return;
      const parsed = engine.actionSchema.safeParse(action);
      if (!parsed.success) return setError("invalid_action");
      const r = engine.apply(state, 0, parsed.data, { rng: rngRef.current!, now: Date.now() });
      if (r.ok) {
        if (r.events.some((e) => e.type === "trick_won" || e.type === "battle_end")) pauseUntil.current = Date.now() + TRICK_PAUSE_MS;
        setState(r.state);
        setError(null);
      } else setError(r.error);
    },
    [engine, state],
  );

  return { engine, state, act, error, humanOut };
}

export default function Practice() {
  const { gameType } = useParams();
  const t = useT();
  if (!isGameType(gameType)) {
    return (
      <div className="grid gap-5 fade-in">
        <section className="card hero-surface p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-3.5">
            <span className="size-12 rounded-2xl bg-primary/14 border border-primary/30 text-primary flex items-center justify-center shrink-0">
              <Dumbbell size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">{t("practice.title")}</h1>
              <p className="text-sm text-text-2/85 mt-0.5">{t("practice.choose")}</p>
            </div>
          </div>

          <p className="rounded-xl border border-warning/28 bg-warning/8 px-3.5 py-2 text-xs sm:text-sm text-text-2 flex items-center gap-2.5">
            <Info size={14} className="text-warning shrink-0" />
            <span>{t("demo.practiceBanner")}</span>
          </p>
        </section>

        <LobbyGrid online={false} />
      </div>
    );
  }
  return <PracticeGame key={gameType} gameType={gameType} />;
}

const randInt = (n: number) => Math.floor(Math.random() * n);
let localMessageCounter = 0;
const localId = () => `m_local${Date.now().toString(36)}${(localMessageCounter++).toString(36)}`;

/**
 * Practice table talk: a local chat (nothing leaves the browser). The bots post a quote or a joke
 * on the default timer (one line every 5–10 minutes), the player can write, and now and then a
 * bot answers.
 */
function usePracticeChat(players: number, running: boolean, gameKey: number) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const botSay = useCallback(
    (seat?: number) => {
      const bot = seat ?? 1 + randInt(players - 1);
      const line: ChatMessage = { id: localId(), ts: Date.now(), kind: "bot", bot: { seat: bot, name: `#${bot}` }, text: "", key: pickBotLine(randInt) };
      setMessages((m) => [...m, line].slice(-200));
    },
    [players],
  );

  // A new game starts with a clean chat.
  useEffect(() => setMessages([]), [gameKey]);

  // Default timer for bot lines while a game is running.
  useEffect(() => {
    if (!running || players < 2) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        botSay();
        schedule();
      }, botChatDelay(randInt));
    };
    schedule();
    return () => clearTimeout(timer);
  }, [running, players, botSay, gameKey]);

  const send = useCallback(
    (text: string, you: ChatMessage["user"]) => {
      const mine: ChatMessage = { id: localId(), ts: Date.now(), kind: "user", user: you, text };
      setMessages((m) => [...m, mine].slice(-200));
      // Now and then (about one message in three) a bot answers after a moment.
      if (players > 1 && Math.random() < 0.35) setTimeout(() => botSay(), 2500 + randInt(2500));
    },
    [players, botSay],
  );

  return { messages, send };
}

function PracticeGame({ gameType }: { gameType: GameType }) {
  const t = useT();
  const [version, setVersion] = useState(0);
  const [params, setParams] = useSearchParams();
  const isJoker = gameType === "joker";
  const [jokerRules, setJokerRules] = useState(() => jokerRulesFromParams(params));
  // Keep the chosen rules in the address, so a reload or a shared link opens the same table.
  useEffect(() => {
    if (isJoker) setParams(jokerRulesToParams(jokerRules), { replace: true });
  }, [isJoker, jokerRules, setParams]);
  /** Joker practice opens on the table-rules screen; "New game" returns to it. */
  const [started, setStarted] = useState(!isJoker);
  const players = practicePlayers(gameType, params.get("players"));
  // Games with rule variants can be opened on one from the lobby (e.g. Duraka `?variant=classic`).
  const variant = PRACTICE_VARIANT_GAMES.includes(gameType) ? params.get("variant") : null;
  const { engine, state, act, error, humanOut } = useLocalGame(gameType, version, isJoker && started ? jokerRules : null, players, variant);
  const newGame = () => (isJoker ? setStarted(false) : setVersion((v) => v + 1));
  const startJoker = () => {
    setVersion((v) => v + 1);
    setStarted(true);
  };
  const running = Boolean(engine && state !== null && !engine.isOver(state));
  const chat = usePracticeChat(players, running, version);
  const [chatOpen, setChatOpen] = useState(false);
  const unread = useUnread(chat.messages, "local", chatOpen);
  const toggleChat = useCallback(() => setChatOpen((v) => !v), []);
  const closeChat = useCallback(() => setChatOpen(false), []);
  /** The final-scores popup opens once per finished game (keyed by the game version). */
  const [resultsClosedFor, setResultsClosedFor] = useState<number | null>(null);
  const seats: SeatInfo[] = Array.from({ length: players }, (_, i) =>
    i === 0
      ? { seat: 0, occupant: "human", user: { id: "local", username: t("common.you"), avatar: "a01", badges: { admin: false, moderator: false } }, connected: true, botControlled: false, ready: true }
      : { seat: i, occupant: "bot", botName: `#${i}`, botDifficulty: "medium", connected: true, botControlled: false, ready: true },
  );

  return (
    <GameChatContext.Provider value={{ open: chatOpen, unread, toggle: toggleChat }}>
      <div className="grid gap-2 min-w-0 fade-in">
        {/* One compact table bar: back, game, ruleset, the practice notice, chat and new game */}
        <div className="gbar">
          <Link to="/practice" className="gbar-btn" aria-label={t("common.back")} title={t("common.back")}>
            <ArrowLeft size={16} aria-hidden="true" /> <span className="gbar-btn-label gbar-wide">{t("common.back")}</span>
          </Link>
          <div className="gbar-title">
            <GameBadgeIcon game={gameType} size={20} />
            <h1>{t(`games.${gameType}.name`)}</h1>
          </div>
          {isJoker && started && (
            <button type="button" className="gbar-rules" onClick={() => setStarted(false)} title={t("joker.setupTitle")} aria-label={t("joker.setupTitle")}>
              <ScrollText size={14} className="shrink-0 text-gold" aria-hidden="true" />
              <span className="gbar-rules-text">
                {jokerRules.ruleset === "nines" ? t("joker.ninesShort") : t("joker.standardShort")} · {t(`opt.values.${jokerRules.setBonus}`)} · {t("opt.hist")}{" "}
                {t(`opt.values.${jokerRules.hist}`)}
              </span>
            </button>
          )}
          <p className="gbar-note" title={t("demo.practiceBanner")}>
            <Info size={12} className="shrink-0 text-warning" aria-hidden="true" />
            <span>{t("demo.practiceBanner")}</span>
          </p>
          <div className="gbar-actions">
            {started && <GameChatButton />}
            <button type="button" className="gbar-btn" onClick={newGame} aria-label={t("practice.newGame")} title={t("practice.newGame")}>
              <RotateCcw size={15} aria-hidden="true" /> <span className="gbar-btn-label">{t("practice.newGame")}</span>
            </button>
          </div>
        </div>

        {error && <ErrorText error={error} />}

        {isJoker && !started ? (
          <JokerSetup rules={jokerRules} onChange={(patch) => setJokerRules((r) => ({ ...r, ...patch }))} onStart={startJoker} />
        ) : !engine || state === null ? (
          <Spinner />
        ) : (
          <>
            {humanOut && !engine.isOver(state) && (
              <div className="gbanner" data-tone="danger">
                <span className="font-bold text-white">{t("practice.busted")}</span>
                <button className="btn-primary btn-sm ml-auto" onClick={newGame}>
                  <RotateCcw size={13} /> {t("practice.newGame")}
                </button>
              </div>
            )}
            {engine.isOver(state) && (
              <div className="gbanner" data-tone="gold">
                <Trophy size={16} className="text-gold shrink-0" />
                <span className="font-extrabold text-white">
                  {t("game.finished")} — {t("game.placement")}: #{engine.outcome(state).placements[0]} / {players}
                </span>
                <button className="btn-secondary btn-sm ml-auto" onClick={() => setResultsClosedFor(null)}>
                  <Trophy size={13} /> {t("room.showResults")}
                </button>
                <button className="btn-gold btn-sm" onClick={newGame}>
                  <RotateCcw size={13} /> {t("practice.newGame")}
                </button>
              </div>
            )}
            {engine.isOver(state) && (
              <MatchResultsModal
                open={resultsClosedFor !== version}
                onClose={() => setResultsClosedFor(version)}
                rows={engine.outcome(state).placements.map((placement, i) => ({
                  seat: i,
                  name: i === 0 ? t("common.you") : `#${i}`,
                  isBot: i !== 0,
                  you: i === 0,
                  placement,
                  score: engine.outcome(state).scores[i] ?? 0,
                }))}
                actions={
                  <button className="btn-gold" onClick={newGame}>
                    <RotateCcw size={14} /> {t("practice.newGame")}
                  </button>
                }
              />
            )}
            <GameStage>
              <GameBoard gameType={gameType} view={engine.view(state, 0)} deadline={null} mySeat={0} seats={seats} onAction={act} practice />
            </GameStage>
            <ChatWindow open={chatOpen} onClose={closeChat}>
              <ChatPanel
                messages={chat.messages}
                title={t("room.tableChat")}
                enabled
                myUserId="local"
                canReport={false}
                onClose={closeChat}
                onSend={(text) => chat.send(text, seats[0]!.user)}
              />
            </ChatWindow>
          </>
        )}
      </div>
    </GameChatContext.Provider>
  );
}
