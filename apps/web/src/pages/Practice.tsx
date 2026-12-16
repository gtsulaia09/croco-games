import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Dumbbell, Info, RotateCcw, ScrollText, Trophy } from "lucide-react";
import { botChatDelay, isGameType, pickBotLine, type ChatMessage, type GameHostCommand, type GameType, type SeatInfo } from "@corpo/shared/client";
import type { GameEngine } from "@corpo/game-engine";
import { useT } from "../i18n";
import { ErrorText, Spinner } from "../components/ui";
import { GameBadgeIcon } from "../components/GameArt";
import { LobbyGrid } from "../components/lobby/LobbyGrid";
import { isVisibleGame } from "../lib/availability";
import { GameBoard } from "../games/GameBoard";
import { ChatPanel } from "../components/ChatPanel";
import { ChatWindow, GameChatContext, GameChatDock } from "../games/ui/gameChat";
import { GameStage } from "../games/ui/GameStage";
import { SoundToggle } from "../games/sound/SoundToggle";
import { botThinkMs, settleAfterEvents } from "../games/ui/pace";
import { useUnread } from "../hooks/useUnread";
import { MatchResultsModal } from "../components/MatchResultsModal";
import { JokerSetup, jokerRulesFromParams, jokerRulesToParams } from "../games/JokerSetup";
import { BuraSetup, buraRulesFromParams, buraRulesToConfig, buraRulesToParams, type BuraKind, type BuraTableRules } from "../games/BuraSetup";
import { BuraRulesModal } from "../games/BuraRules";
import { optionKey } from "../i18n";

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
  uno: 4,
  mafia: 8,
};

/**
 * Shorter matches for practice. Bura is not here: its length is chosen on the setup screen,
 * because a low target (and a stake of 2–6) can end the match on the first hand.
 */
const PRACTICE_CONFIG: Partial<Record<GameType, Record<string, unknown>>> = {
  japanese_joker: { targetPoints: 7 },
  backgammon: { matchLength: 1 },
  dominoes: { target: 75, hands: 1 },
  uno: { target: 200 },
};

/** Games whose practice table may start on another rule variant via `?<option>=` (Duraka and Nardi `?variant=`, Uno `?mode=`). */
const PRACTICE_VARIANT_OPTION: Partial<Record<GameType, string>> = { durak: "variant", uno: "mode", backgammon: "variant", mafia: "preset" };

/** Bots of a phase-timed game (Mafia) act this long after a phase starts. */
const PHASE_BOT_DELAY_MS = 1500;

/** Practice tables that may also be played two against two (`?players=4`). */
const PRACTICE_TEAM_GAMES: readonly GameType[] = ["bura5", "phurti"];

function practicePlayers(gameType: GameType, requested: string | null): number {
  // Mafia may be practised at any table size it supports (`?players=4…16`).
  if (gameType === "mafia" && requested) {
    const n = Number.parseInt(requested, 10);
    if (n >= 4 && n <= 16) return n;
  }
  return requested === "4" && PRACTICE_TEAM_GAMES.includes(gameType) ? 4 : PRACTICE_PLAYERS[gameType];
}

function useLocalGame(gameType: GameType, version: number, config: Record<string, unknown> | null, players: number) {
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [state, setState] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const rngRef = useRef<{ int(n: number): number } | null>(null);
  /** After a trick is taken the table shows it for a moment; bots wait until it is collected. */
  const pauseUntil = useRef(0);

  // A stable key, so the game restarts only when a rule really changes. Empty means "still on setup".
  const configKey = config === null ? "" : JSON.stringify(config);

  useEffect(() => {
    let cancelled = false;
    setEngine(null);
    setState(null);
    if (!configKey) return;
    const wantedConfig = JSON.parse(configKey) as Record<string, unknown>;
    void (async () => {
      const [{ loadEngine }, { cryptoRng }] = await Promise.all([import("@corpo/game-engine/registry"), import("@corpo/game-engine/rng")]);
      const e = await loadEngine(gameType);
      if (cancelled) return;
      rngRef.current = cryptoRng();
      const wanted = e.configSchema.safeParse(wantedConfig);
      // A hand-edited address (e.g. an unknown variant) falls back to the default rules.
      const parsed = wanted.success ? wanted.data : e.configSchema.parse({});
      setEngine(e);
      setState(e.create(parsed, players, { rng: rngRef.current, now: Date.now() }));
      setError(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [gameType, version, configKey, players]);

  const humanOut = Boolean(engine && state !== null && (engine.view(state, 0) as { players?: Array<{ busted?: boolean }> }).players?.[0]?.busted);

  useEffect(() => {
    if (!engine || state === null || engine.isOver(state) || humanOut || engine.phaseDeadline) return;
    const actor = engine.actors(state)[0];
    if (actor === undefined || actor === 0) return;
    const id = setTimeout(
      () => {
        const view = engine.botView ? engine.botView(state, actor) : engine.view(state, actor);
        const action = engine.bot({ view, legal: engine.legalActions(state, actor), seat: actor, difficulty: "medium", rng: rngRef.current! });
        const r = engine.apply(state, actor, action, { rng: rngRef.current!, now: Date.now() });
        if (r.ok) {
          // Hold long enough for the card flight / trick sweep before the next bot fires.
          pauseUntil.current = Date.now() + settleAfterEvents(r.events);
          setState(r.state);
        }
      },
      Math.max(botThinkMs(), pauseUntil.current - Date.now()),
    );
    return () => clearTimeout(id);
  }, [engine, state, humanOut]);

  // Phase-timed games (Mafia): as in a room, every awaited bot acts after a pause and the phase
  // timer plays the default action for whoever is still awaited, the player included.
  useEffect(() => {
    if (!engine?.phaseDeadline || state === null || engine.isOver(state)) return;
    const phaseEnd = engine.phaseDeadline(state);
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const run = (who: (seat: number) => boolean, auto: boolean) => {
      const rng = rngRef.current!;
      let s: unknown = state;
      const stuck = new Set<number>();
      for (let i = 0; i < players * 6 && !engine.isOver(s) && engine.phaseDeadline!(s) === phaseEnd; i++) {
        const seat = engine.actors(s).find((a) => who(a) && !stuck.has(a));
        if (seat === undefined) break;
        const now = Date.now();
        const action = auto
          ? engine.timeoutAction(s, seat, { rng, now })
          : engine.bot({ view: engine.botView ? engine.botView(s, seat) : engine.view(s, seat), legal: engine.legalActions(s, seat), seat, difficulty: "medium", rng });
        let r = engine.apply(s, seat, action, { rng, now });
        if (!r.ok && !auto) r = engine.apply(s, seat, engine.timeoutAction(s, seat, { rng, now }), { rng, now });
        if (r.ok) s = r.state;
        else stuck.add(seat);
      }
      if (s !== state) setState(s);
    };
    if (engine.actors(state).some((a) => a !== 0)) timers.push(setTimeout(() => run((a) => a !== 0, false), PHASE_BOT_DELAY_MS));
    if (phaseEnd !== null) timers.push(setTimeout(() => run(() => true, true), Math.max(0, phaseEnd - Date.now())));
    return () => timers.forEach(clearTimeout);
  }, [engine, state, players]);

  const host = useCallback(
    (command: GameHostCommand) => {
      if (!engine?.hostCommand || state === null) return;
      const r = engine.hostCommand(state, command, { rng: rngRef.current!, now: Date.now() });
      if (r.ok) setState(r.state);
      else setError(r.error);
    },
    [engine, state],
  );

  const act = useCallback(
    (action: Record<string, unknown>) => {
      if (!engine || state === null) return;
      const parsed = engine.actionSchema.safeParse(action);
      if (!parsed.success) return setError("invalid_action");
      const r = engine.apply(state, 0, parsed.data, { rng: rngRef.current!, now: Date.now() });
      if (r.ok) {
        pauseUntil.current = Date.now() + settleAfterEvents(r.events);
        setState(r.state);
        setError(null);
      } else setError(r.error);
    },
    [engine, state],
  );

  return { engine, state, act, host, error, humanOut };
}

export default function Practice() {
  const { gameType } = useParams();
  const t = useT();
  if (!isGameType(gameType)) {
    return (
      <div className="grid grid-cols-1 gap-5 min-w-0 fade-in">
        <header className="doc-head">
          <div className="doc-head-main">
            <div className="doc-kicker">
              <Dumbbell size={13} /> <span>{t("lobby.practice")}</span>
            </div>
            <h1>{t("practice.title")}</h1>
            <p className="doc-head-sub">{t("practice.choose")}</p>
          </div>
        </header>

        <div className="notice-pill text-text-2">
          <span className="flex items-center gap-2.5 min-w-0">
            <Info size={14} className="text-primary shrink-0" />
            <span>{t("demo.practiceBanner")}</span>
          </span>
        </div>

        <LobbyGrid online={false} />
      </div>
    );
  }
  if (!isVisibleGame(gameType)) return <Navigate to="/practice" replace />;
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
  const buraKind: BuraKind | null = gameType === "bura3" || gameType === "bura5" ? gameType : null;
  const [jokerRules, setJokerRules] = useState(() => jokerRulesFromParams(params));
  const [buraRules, setBuraRules] = useState<BuraTableRules>(() => (buraKind ? buraRulesFromParams(buraKind, params) : buraRulesFromParams("bura3", params)));
  const [rulesOpen, setRulesOpen] = useState(false);
  // Keep the chosen rules in the address, so a reload or a shared link opens the same table.
  useEffect(() => {
    if (isJoker) setParams(jokerRulesToParams(jokerRules), { replace: true });
    else if (buraKind) setParams(buraRulesToParams(buraKind, buraRules), { replace: true });
  }, [isJoker, buraKind, jokerRules, buraRules, setParams]);
  /** Joker and Bura open on the table-rules screen; "New game" returns to it. */
  const needsSetup = isJoker || buraKind !== null;
  const [started, setStarted] = useState(!needsSetup);
  const players = buraKind ? buraRules.players : practicePlayers(gameType, params.get("players"));
  // Games with rule variants can be opened on one from the lobby (e.g. Duraka `?variant=classic`).
  const variantKey = PRACTICE_VARIANT_OPTION[gameType];
  const variant = variantKey ? params.get(variantKey) : null;
  const tableConfig: Record<string, unknown> | null = !started && needsSetup
    ? null
    : isJoker
      ? { ruleset: jokerRules.ruleset, setBonus: jokerRules.setBonus, hist: jokerRules.hist, nineTrump: jokerRules.nineTrump, pairs: jokerRules.pairs }
      : buraKind
        ? buraRulesToConfig(buraKind, buraRules)
        : { ...(PRACTICE_CONFIG[gameType] ?? {}), ...(variant && variantKey ? { [variantKey]: variant } : {}) };
  const { engine, state, act, host, error, humanOut } = useLocalGame(gameType, version, tableConfig, players);
  const newGame = () => (needsSetup ? setStarted(false) : setVersion((v) => v + 1));
  const startTable = () => {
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
          {buraKind && started && (
            <button
              type="button"
              className="gbar-rules"
              onClick={() => setRulesOpen(true)}
              title={buraKind === "bura3" ? t("gx.bura3.rules") : t("gx.bura5.rules")}
              aria-label={buraKind === "bura3" ? t("gx.bura3.rules") : t("gx.bura5.rules")}
            >
              <ScrollText size={14} className="shrink-0 text-gold" aria-hidden="true" />
              <span className="gbar-rules-text">
                {t("table.target", { n: buraRules.targetPoints })} · {t(optionKey(buraKind, "value", buraRules.gameType))}
              </span>
            </button>
          )}
          {/* One word on the bar; the full explanation is in the tooltip and for screen readers */}
          <p className="gbar-note" title={t("demo.practiceBanner")}>
            <Info size={13} className="shrink-0 text-primary" aria-hidden="true" />
            <span aria-hidden="true">{t("practice.title")}</span>
            <span className="sr-only">{t("demo.practiceBanner")}</span>
          </p>
          {(!needsSetup || started) && (
            <div className="gbar-actions">
              <SoundToggle className="gbar-btn" />
              <button type="button" className="gbar-btn" onClick={newGame} aria-label={t("practice.newGame")} title={t("practice.newGame")}>
                <RotateCcw size={15} aria-hidden="true" /> <span className="gbar-btn-label">{t("practice.newGame")}</span>
              </button>
            </div>
          )}
        </div>

        {error && <ErrorText error={error} />}

        {isJoker && !started ? (
          <JokerSetup rules={jokerRules} onChange={(patch) => setJokerRules((r) => ({ ...r, ...patch }))} onStart={startTable} />
        ) : buraKind && !started ? (
          <BuraSetup kind={buraKind} rules={buraRules} onChange={(patch) => setBuraRules((r) => ({ ...r, ...patch }))} onStart={startTable} />
        ) : !engine || state === null ? (
          <Spinner />
        ) : (
          <>
            {humanOut && !engine.isOver(state) && (
              <div className="gbanner" data-tone="danger">
                <span className="font-bold text-text">{t("practice.busted")}</span>
                <button className="btn-primary btn-sm ml-auto" onClick={newGame}>
                  <RotateCcw size={13} /> {t("practice.newGame")}
                </button>
              </div>
            )}
            {engine.isOver(state) && (
              <div className="gbanner" data-tone="gold">
                <Trophy size={16} className="text-gold shrink-0" />
                <span className="font-extrabold text-text">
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
              <GameBoard
                gameType={gameType}
                view={engine.view(state, 0)}
                deadline={engine.phaseDeadline?.(state) ?? null}
                mySeat={0}
                seats={seats}
                onAction={act}
                host={engine.hostCommand ? { command: host } : null}
                practice
              />
            </GameStage>
            {buraKind && (
              <BuraRulesModal
                open={rulesOpen}
                onClose={() => setRulesOpen(false)}
                kind={buraKind}
                rules={{
                  targetPoints: buraRules.targetPoints,
                  gameType: buraRules.gameType,
                  malutkaMode: buraRules.malutkaMode,
                  royalBura: buraRules.royalBura,
                  malutkaAnySuit: buraRules.malutkaAnySuit,
                  teams: buraRules.players === 4,
                }}
              />
            )}
            <GameChatDock />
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
