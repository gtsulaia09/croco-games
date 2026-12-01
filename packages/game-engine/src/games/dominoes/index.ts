/**
 * Dominoes (28 tiles, two players) — rules: game-rulesPrompt.md "Domino (28-Tile Game)", on top of
 * the established Georgian online model (owner's handbook, 2026-11-25). Full rules as implemented:
 * docs/games/rules/dominoes.md.
 *  - double-six set (28 unique tiles 0-0 … 6-6); seven tiles each, the other 14 are the bazaar;
 *  - hand 1 is opened by the highest double (6-6 > 5-5 > …); if nobody holds a double, by the
 *    highest-pip tile. Later hands: the previous hand's winner; after a blocked hand (riba) the
 *    player who blocked it (სტავკიორი);
 *  - preserved existing rules: the first double of a hand is the stavka (spinner) and opens two more
 *    directions; after every move a multiple of 5 on the open ends scores that many points; with no
 *    playable tile you draw from the bazaar until one fits, the last two bazaar tiles are never drawn;
 *  - last tile played: the winner gets the opponent's pips rounded UP to a multiple of 5
 *    (`roundHandPoints`); pusta-pusta (the opponent's only tile is 0-0) is worth 10;
 *  - blocked hand (riba, `ribaCheck` / `ribaScore`): scenarios 1–5, the blocker starts the next hand,
 *    a blocked hand never ends the match;
 *  - match: target 75 / 175 / 255 / 355 and at most N hands (1–3), see `matchDecision`;
 *  - Party Davi: davi 2, se 3, chari 4, fanji 5, shashi 6 multiply the hand's award; refusing an
 *    offer loses the match;
 *  - clock: 30 s per turn + a 120 s bank per player.
 */
import { z } from "zod";
import { deepClone, fail, placementsFromScores, type EngineContext, type GameClock, type GameEngine, type PublicEvent } from "../../core/engine";
import { pick, shuffle } from "../../core/rng";

export type Tile = `${number}-${number}`;
/** The double-six set: every pair a ≤ b once. The id of a tile is its "a-b" string (a ≤ b). */
export const ALL_TILES: readonly Tile[] = (() => {
  const out: Tile[] = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) out.push(`${a}-${b}`);
  return out;
})();

const PLAYERS = 2;
export const HAND_SIZE = 7;
/** The last tiles of the bazaar may not be drawn (preserved existing rule). */
export const PROTECTED_BONEYARD = 2;
export const TARGETS = [75, 175, 255, 355] as const;
export const MAX_HANDS = 3;
/** Pusta-pusta: the opponent's only remaining tile is 0-0. */
export const PUSTA_TILE: Tile = "0-0";
export const PUSTA_POINTS = 10;
/** Party Davi values 2..6 (1 = no offer accepted yet). */
export const DAVI_MAX = 6;
export const DAVI_NAMES = { 1: "normal", 2: "davi", 3: "se", 4: "chari", 5: "fanji", 6: "shashi" } as const;
export const DOMINOES_CLOCK: GameClock = { turnMs: 30_000, bankMs: 120_000 };

/**
 * Rounding of hand awards (configurable in one place): the opponent's pips go up to the next
 * multiple of `step` (0→0, 1→5, 4→5, 5→5, 6→10, 9→10, 10→10).
 */
export const ROUNDING: { step: number; mode: "ceil" | "nearest" } = { step: 5, mode: "ceil" };
export function roundHandPoints(pipsTotal: number, rule = ROUNDING): number {
  const q = pipsTotal / rule.step;
  return (rule.mode === "ceil" ? Math.ceil(q) : Math.round(q)) * rule.step;
}

export const dominoesConfigSchema = z.strictObject({
  target: z.union([z.literal(75), z.literal(175), z.literal(255), z.literal(355)]).default(175),
  /** Maximum number of hands in the match (see `matchDecision`). */
  hands: z.number().int().min(1).max(MAX_HANDS).default(MAX_HANDS),
  gameType: z.enum(["normal", "partyDavi"]).default("normal"),
  /** Legacy keys of old tables (removed options); accepted and ignored. */
  variant: z.enum(["draw", "block"]).optional(),
  scoreLimit: z.number().optional(),
});
export type DominoesConfig = z.infer<typeof dominoesConfigSchema>;

export type End = "left" | "right" | "up" | "down";
const tileSchema = z.enum(ALL_TILES as unknown as [string, ...string[]]);
export const dominoesActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("play"), tile: tileSchema, end: z.enum(["left", "right", "up", "down"]) }),
  z.strictObject({ type: z.literal("draw") }),
  z.strictObject({ type: z.literal("pass") }),
  /** Party Davi: offer the next value (on your own turn). */
  z.strictObject({ type: z.literal("offer") }),
  z.strictObject({ type: z.literal("accept") }),
  /** Refusing an offer loses the whole match. */
  z.strictObject({ type: z.literal("refuse") }),
]);
export type DominoesAction = z.infer<typeof dominoesActionSchema>;

/** A tile in the main left → right line. */
export interface PlacedTile {
  tile: Tile;
  left: number;
  right: number;
  by: number;
}

/** A tile on a stavka arm, from the stavka outwards. */
export interface ArmTile {
  tile: Tile;
  inner: number;
  outer: number;
  by: number;
}

export type RibaScenario = 1 | 2 | 3 | 4 | 5;

export interface RibaResult {
  /** Every scenario that applied, ascending (2 = equal points, with one of 1 / 3 / 4 / 5). */
  scenarios: RibaScenario[];
  /** Player who blocked the hand (სტავკიორი): starts the next hand. */
  blocker: number;
  /** Player with fewer pips, who receives the opponent's points; null on equal points. */
  receiver: number | null;
  /** Equal points: combined (rounded) total put aside for the next stage's winner. */
  pot: number;
}

export interface HandResult {
  round: number;
  /** Who received the hand's points (riba receiver for a blocked hand); null: nobody. */
  winner: number | null;
  blocked: boolean;
  kind: "domino" | "pusta" | "riba" | "target" | "refusal";
  /** Points awarded for this hand (after the Party Davi value). */
  points: number;
  /** Riba pot of an earlier tied hand, awarded on top to this hand's winner. */
  potAwarded: number;
  /** Party Davi value of the hand. */
  value: number;
  pips: number[];
  riba: RibaResult | null;
}

export interface DominoesState {
  config: DominoesConfig;
  players: number;
  hands: Tile[][];
  /** Shuffled face-down stack: draws take from the end; indexes 0..1 are the protected tiles. */
  boneyard: Tile[];
  line: PlacedTile[];
  /** The hand's stavka (first double played), if any. */
  spinner: Tile | null;
  up: ArmTile[];
  down: ArmTile[];
  toAct: number;
  /** Hand number, 1-based. */
  round: number;
  consecutivePasses: number;
  /** Required opening tile (hand 1: highest double), or null if any tile may open. */
  opening: Tile | null;
  /** Match points. */
  scores: number[];
  /** Points scored during the current hand (fives). */
  handScores: number[];
  phase: "play" | "offer" | "over";
  lastScore: { seat: number; points: number; sum: number } | null;
  lastRound: HandResult | null;
  lastPlayBy: number | null;
  /** Riba with doubles (scenarios 4 / 5): only the required doubles may still be played. */
  riba: { blocker: number; doublesBy: number[] } | null;
  /** Combined riba points of tied blocked hands, waiting for the next stage's winner. */
  ribaPot: number;
  /** Party Davi value of the current hand (1 = none). */
  value: number;
  offer: { by: number; to: number } | null;
  /** Seat allowed to make the next offer (the last acceptor); null = either. */
  offerRight: number | null;
  /** Match winner once decided. */
  winner: number | null;
  endReason: "target" | "hands" | "refusal" | null;
}

export type DominoEnds = Partial<Record<End, number>>;

export interface DominoesView {
  phase: DominoesState["phase"];
  round: number;
  /** Hands configured (the match may go on past it only to break a tie / after a blocked hand). */
  maxHands: number;
  target: number;
  gameType: DominoesConfig["gameType"];
  line: PlacedTile[];
  spinner: Tile | null;
  up: ArmTile[];
  down: ArmTile[];
  ends: DominoEnds | null;
  /** Current sum of the open ends (scores when it is a multiple of 5). */
  openSum: number;
  toAct: number | null;
  handCounts: number[];
  boneyardCount: number;
  /** Tiles that may still be drawn (the last two stay in the bazaar). */
  drawable: number;
  scores: number[];
  handScores: number[];
  opening: Tile | null;
  lastScore: DominoesState["lastScore"];
  you: { seat: number; hand: Tile[]; canOffer: boolean } | null;
  lastRound: HandResult | null;
  /** Riba with doubles in progress: only the required double may be played, nobody draws. */
  ribaDoubles: boolean;
  ribaPot: number;
  value: number;
  offer: DominoesState["offer"];
  offerRight: number | null;
  winner: number | null;
  endReason: DominoesState["endReason"];
}

export function tileValues(tile: Tile): [number, number] {
  const [a, b] = tile.split("-").map(Number) as [number, number];
  return [a, b];
}

export const pips = (tile: Tile) => tileValues(tile)[0] + tileValues(tile)[1];
export const isDouble = (tile: Tile) => tileValues(tile)[0] === tileValues(tile)[1];
/** Pip total of a set of tiles (a player's remaining hand). */
export const handPips = (tiles: readonly Tile[]) => tiles.reduce((s, t) => s + pips(t), 0);

type Board = Pick<DominoesState, "line" | "spinner" | "up" | "down">;

/** Both sides of the stavka in the main line have been played on (All Fives: only then its arms open). */
const stavkaCovered = (board: Board) =>
  board.spinner !== null && board.line.length > 0 && board.line[0]!.tile !== board.spinner && board.line[board.line.length - 1]!.tile !== board.spinner;

/**
 * Open ends of the layout. The stavka's up / down arms open only after both of its sides in the
 * line are covered (All Fives, pagat.com); an arm that already holds tiles stays open.
 */
export function openEnds(board: Board): DominoEnds | null {
  if (!board.line.length) return null;
  const ends: DominoEnds = { left: board.line[0]!.left, right: board.line[board.line.length - 1]!.right };
  if (board.spinner) {
    const v = tileValues(board.spinner)[0];
    const covered = stavkaCovered(board);
    if (covered || board.up.length) ends.up = board.up.length ? board.up[board.up.length - 1]!.outer : v;
    if (covered || board.down.length) ends.down = board.down.length ? board.down[board.down.length - 1]!.outer : v;
  }
  return ends;
}

/**
 * Sum of the open ends used for scoring (All Fives, pagat.com): every end counts its open number;
 * a double lying at an end (the stavka while one of its sides is open, or any later double) counts
 * both halves. Once both sides of the stavka are covered it no longer counts; its arms count only
 * when a tile has been played on them.
 */
export function openSum(board: Board): number {
  const { line, up, down } = board;
  if (!line.length) return 0;
  if (line.length === 1 && !up.length && !down.length) return line[0]!.left + line[0]!.right;
  const atEnd = (tile: Tile, value: number) => (isDouble(tile) ? 2 * value : value);
  const first = line[0]!;
  const last = line[line.length - 1]!;
  let sum = atEnd(first.tile, first.left) + atEnd(last.tile, last.right);
  const upEnd = up[up.length - 1];
  const downEnd = down[down.length - 1];
  if (upEnd) sum += atEnd(upEnd.tile, upEnd.outer);
  if (downEnd) sum += atEnd(downEnd.tile, downEnd.outer);
  return sum;
}

function fits(tile: Tile, end: number): boolean {
  const [a, b] = tileValues(tile);
  return a === end || b === end;
}

const fitsAny = (tile: Tile, ends: DominoEnds) => Object.values(ends).some((e) => fits(tile, e));

/** Bazaar tiles that can still be drawn (the top of the stack, above the protected ones). */
const reachableBazaar = (state: Pick<DominoesState, "boneyard">) => state.boneyard.slice(PROTECTED_BONEYARD);

export type RibaCheck =
  /** Play goes on normally: some non-double fits (in a hand or in the drawable bazaar). */
  | { kind: "open" }
  /** Only doubles held by players can continue (scenarios 4 / 5): who holds them. */
  | { kind: "doubles"; holders: number[] }
  /** Nobody can continue from a hand: blocked. `bazaarDoubles`: only bazaar doubles fit (scenario 3). */
  | { kind: "closed"; bazaarDoubles: boolean };

/**
 * Riba resolver, step 1: can the hand continue after the last placement? Looks at both hands and the
 * drawable bazaar. A double never changes an open end, so once only doubles fit, playing them cannot
 * open the game again.
 */
export function ribaCheck(state: Pick<DominoesState, "hands" | "boneyard" | "line" | "spinner" | "up" | "down">): RibaCheck {
  const ends = openEnds(state);
  if (!ends) return { kind: "open" };
  const reach = reachableBazaar(state);
  if (state.hands.some((h) => h.some((t) => !isDouble(t) && fitsAny(t, ends)))) return { kind: "open" };
  if (reach.some((t) => !isDouble(t) && fitsAny(t, ends))) return { kind: "open" };
  const holders = state.hands.map((h, seat) => (h.some((t) => isDouble(t) && fitsAny(t, ends)) ? seat : -1)).filter((s) => s >= 0);
  if (holders.length) return { kind: "doubles", holders };
  return { kind: "closed", bazaarDoubles: state.boneyard.some((t) => isDouble(t) && fitsAny(t, ends)) };
}

/**
 * Riba resolver, step 2: the scenarios and the points of a blocked hand.
 *  1 — nobody can move: the player with fewer pips receives the opponent's pips (rounded up);
 *  2 — equal pips: nobody scores now; the combined total goes to the next stage's winner;
 *  3 — only bazaar doubles could continue: closed at once, nobody draws;
 *  4 — the required double was held by the blocker, who played it (the opponent did not draw);
 *  5 — the required double was held by the other player, who played it; the blocker is unchanged.
 */
export function ribaScore(input: { pips: number[]; blocker: number; doublesBy: number[]; bazaarDoubles: boolean; value?: number }): RibaResult & { points: number } {
  const { pips: p, blocker, doublesBy, bazaarDoubles } = input;
  const scenarios = new Set<RibaScenario>();
  if (doublesBy.includes(blocker)) scenarios.add(4);
  if (doublesBy.some((s) => s !== blocker)) scenarios.add(5);
  if (bazaarDoubles) scenarios.add(3);
  if (!scenarios.size) scenarios.add(1);
  let receiver: number | null = null;
  let points = 0;
  let pot = 0;
  if (p[0] === p[1]) {
    scenarios.add(2);
    pot = roundHandPoints(p[0]! + p[1]!);
  } else {
    receiver = p[0]! < p[1]! ? 0 : 1;
    points = roundHandPoints(p[1 - receiver]!) * (input.value ?? 1);
  }
  return { scenarios: [...scenarios].sort((a, b) => a - b), blocker, receiver, pot, points };
}

/**
 * Match progression after a hand (an interpretation, see the rules doc): a blocked hand never ends
 * the match; otherwise the match ends when a single leader has reached the target, or when the
 * configured number of hands has been played and the scores are not tied.
 */
export function matchDecision(input: { scores: number[]; target: number; hands: number; round: number; blocked: boolean }): { over: false } | { over: true; winner: number; reason: "target" | "hands" } {
  if (input.blocked) return { over: false };
  const top = Math.max(...input.scores);
  const leaders = input.scores.flatMap((s, i) => (s === top ? [i] : []));
  if (leaders.length !== 1) return { over: false };
  if (top >= input.target) return { over: true, winner: leaders[0]!, reason: "target" };
  if (input.round >= input.hands) return { over: true, winner: leaders[0]!, reason: "hands" };
  return { over: false };
}

function playOptions(state: DominoesState, seat: number): DominoesAction[] {
  const hand = state.hands[seat]!;
  const ends = openEnds(state);
  const out: DominoesAction[] = [];
  if (!ends) {
    for (const tile of hand) if (!state.opening || tile === state.opening) out.push({ type: "play", tile, end: "left" });
    return out;
  }
  for (const tile of hand) {
    if (state.riba && !isDouble(tile)) continue;
    for (const end of ["left", "right", "up", "down"] as const) {
      const v = ends[end];
      if (v !== undefined && fits(tile, v)) out.push({ type: "play", tile, end });
    }
  }
  return out;
}

const drawable = (state: DominoesState) => reachableBazaar(state).length;

function canOffer(state: DominoesState, seat: number): boolean {
  return (
    state.config.gameType === "partyDavi" &&
    state.phase === "play" &&
    state.toAct === seat &&
    !state.riba &&
    state.value < DAVI_MAX &&
    (state.offerRight === null || state.offerRight === seat)
  );
}

function legal(state: DominoesState, seat: number): DominoesAction[] {
  if (state.phase === "over") return [];
  if (state.phase === "offer") return state.offer && seat !== state.offer.by ? [{ type: "accept" }, { type: "refuse" }] : [];
  if (state.toAct !== seat) return [];
  const out = playOptions(state, seat);
  if (!out.length && !state.riba) out.push(drawable(state) > 0 ? { type: "draw" } : { type: "pass" });
  if (canOffer(state, seat)) out.push({ type: "offer" });
  return out;
}

/** First-hand opener: the highest double, else (no doubles dealt) the highest-pip tile. */
export function firstOpener(hands: Tile[][]): { seat: number; tile: Tile } {
  let best: { seat: number; tile: Tile; key: number } | null = null;
  hands.forEach((hand, seat) => {
    for (const tile of hand) {
      const key = (isDouble(tile) ? 100 : 0) + pips(tile) * 2 + Math.max(...tileValues(tile)) * 0.01;
      if (!best || key > best.key) best = { seat, tile, key };
    }
  });
  const chosen = best as unknown as { seat: number; tile: Tile };
  return { seat: chosen.seat, tile: chosen.tile };
}

function deal(state: DominoesState, ctx: EngineContext, opener: number | null, events: PublicEvent[]): void {
  const tiles = shuffle(ALL_TILES, ctx.rng);
  state.hands = Array.from({ length: state.players }, () => tiles.splice(0, HAND_SIZE));
  state.boneyard = tiles;
  state.line = [];
  state.spinner = null;
  state.up = [];
  state.down = [];
  state.consecutivePasses = 0;
  state.lastScore = null;
  state.lastPlayBy = null;
  state.handScores = state.hands.map(() => 0);
  state.riba = null;
  state.value = 1;
  state.offer = null;
  state.offerRight = null;
  state.phase = "play";
  if (opener === null) {
    const first = firstOpener(state.hands);
    state.toAct = first.seat;
    state.opening = first.tile;
  } else {
    state.toAct = opener;
    state.opening = null;
  }
  events.push({ type: "deal", round: state.round, opener: state.toAct });
}

function finishMatch(state: DominoesState, winner: number, reason: NonNullable<DominoesState["endReason"]>, events: PublicEvent[]): void {
  state.phase = "over";
  state.winner = winner;
  state.endReason = reason;
  state.offer = null;
  events.push({ type: "match_end", winner, reason, scores: [...state.scores] });
}

function endHand(state: DominoesState, ctx: EngineContext, events: PublicEvent[], end: { winner: number } | { blocked: true; blocker: number; doublesBy: number[]; bazaarDoubles: boolean }): void {
  const p = state.hands.map(handPips);
  let result: HandResult;
  if ("winner" in end) {
    const loser = 1 - end.winner;
    const pusta = state.hands[loser]!.length === 1 && state.hands[loser]![0] === PUSTA_TILE;
    const points = (pusta ? PUSTA_POINTS : roundHandPoints(p[loser]!)) * state.value;
    const potAwarded = state.ribaPot;
    state.ribaPot = 0;
    state.scores[end.winner]! += points + potAwarded;
    result = { round: state.round, winner: end.winner, blocked: false, kind: pusta ? "pusta" : "domino", points, potAwarded, value: state.value, pips: p, riba: null };
  } else {
    const r = ribaScore({ pips: p, blocker: end.blocker, doublesBy: end.doublesBy, bazaarDoubles: end.bazaarDoubles, value: state.value });
    let potAwarded = 0;
    if (r.receiver !== null) {
      // The receiver of a later riba is that stage's winner: an earlier tie's pot goes to them.
      potAwarded = state.ribaPot;
      state.ribaPot = 0;
      state.scores[r.receiver]! += r.points + potAwarded;
    } else {
      state.ribaPot += r.pot;
    }
    const { points, ...riba } = r;
    result = { round: state.round, winner: r.receiver, blocked: true, kind: "riba", points, potAwarded, value: state.value, pips: p, riba };
  }
  state.lastRound = result;
  state.riba = null;
  events.push({ type: "round_end", ...deepClone(result), hands: state.hands.map((h) => [...h]) });
  const decision = matchDecision({ scores: state.scores, target: state.config.target, hands: state.config.hands, round: state.round, blocked: result.blocked });
  if (decision.over) {
    finishMatch(state, decision.winner, decision.reason, events);
    return;
  }
  const starter = result.blocked ? result.riba!.blocker : result.winner!;
  state.round += 1;
  deal(state, ctx, starter, events);
}

function place(next: DominoesState, seat: number, tile: Tile, end: End): void {
  const [a, b] = tileValues(tile);
  const ends = openEnds(next);
  if (!ends) next.line.push({ tile, left: a, right: b, by: seat });
  else if (end === "left") next.line.unshift({ tile, left: a === ends.left ? b : a, right: ends.left!, by: seat });
  else if (end === "right") next.line.push({ tile, left: ends.right!, right: a === ends.right ? b : a, by: seat });
  else {
    const match = ends[end]!;
    next[end].push({ tile, inner: match, outer: a === match ? b : a, by: seat });
  }
  if (!next.spinner && isDouble(tile) && (end === "left" || end === "right")) next.spinner = tile;
}

/** Old saved games may lack the newer fields. */
function normalize(state: DominoesState): DominoesState {
  if (state.handScores && state.config.target !== undefined && state.value !== undefined) return state;
  const s = deepClone(state);
  const legacy = s.config as Partial<DominoesConfig>;
  s.config = dominoesConfigSchema.parse({ target: TARGETS.find((t) => t >= (legacy.scoreLimit ?? 175)) ?? 355, hands: legacy.hands, gameType: legacy.gameType });
  s.handScores ??= s.hands.map(() => 0);
  s.riba ??= null;
  s.ribaPot ??= 0;
  s.value ??= 1;
  s.offer ??= null;
  s.offerRight ??= null;
  s.winner ??= null;
  s.endReason ??= null;
  s.lastPlayBy ??= null;
  return s;
}

export const dominoesEngine: GameEngine<DominoesState, DominoesAction, DominoesConfig, DominoesView> = {
  type: "dominoes",
  configSchema: dominoesConfigSchema as unknown as z.ZodType<DominoesConfig>,
  actionSchema: dominoesActionSchema,
  seatLimits: () => ({ min: PLAYERS, max: PLAYERS }),
  clock: () => DOMINOES_CLOCK,

  create(config, players, ctx) {
    if (players !== PLAYERS) throw new Error("Dominoes is played by two players");
    const state: DominoesState = {
      config,
      players,
      hands: [],
      boneyard: [],
      line: [],
      spinner: null,
      up: [],
      down: [],
      toAct: 0,
      round: 1,
      consecutivePasses: 0,
      opening: null,
      scores: [0, 0],
      handScores: [0, 0],
      phase: "play",
      lastScore: null,
      lastRound: null,
      lastPlayBy: null,
      riba: null,
      ribaPot: 0,
      value: 1,
      offer: null,
      offerRight: null,
      winner: null,
      endReason: null,
    };
    deal(state, ctx, null, []);
    return state;
  },

  actors: (raw) => {
    const state = normalize(raw);
    if (state.phase === "over") return [];
    if (state.phase === "offer") return [1 - state.offer!.by];
    return [state.toAct];
  },
  legalActions: (state, seat) => legal(normalize(state), seat),

  apply(state, seat, action, ctx) {
    if (state.phase === "over") return fail("match_over");
    const next = deepClone(normalize(state));
    const events: PublicEvent[] = [];
    if (next.phase === "offer") {
      if (action.type !== "accept" && action.type !== "refuse") return fail(seat === next.offer!.by ? "not_your_turn" : "offer_pending");
      if (seat === next.offer!.by) return fail("not_your_turn");
      const offer = next.offer!;
      if (action.type === "accept") {
        next.value = offer.to;
        next.offerRight = seat;
        next.offer = null;
        next.phase = "play";
        events.push({ type: "davi_accepted", seat, value: next.value });
      } else {
        events.push({ type: "davi_refused", seat, value: offer.to });
        next.lastRound = {
          round: next.round,
          winner: offer.by,
          blocked: false,
          kind: "refusal",
          points: 0,
          potAwarded: 0,
          value: next.value,
          pips: next.hands.map(handPips),
          riba: null,
        };
        finishMatch(next, offer.by, "refusal", events);
      }
      return { ok: true, state: next, events };
    }
    if (next.toAct !== seat) return fail("not_your_turn");
    if (action.type === "accept" || action.type === "refuse") return fail("no_offer");
    if (action.type === "offer") {
      if (next.config.gameType !== "partyDavi") return fail("davi_not_enabled");
      if (!canOffer(next, seat)) return fail("cannot_offer");
      next.offer = { by: seat, to: next.value + 1 };
      next.phase = "offer";
      events.push({ type: "davi_offer", seat, value: next.offer.to });
      return { ok: true, state: next, events };
    }
    const options = legal(next, seat);
    if (action.type === "draw") {
      if (!options.some((o) => o.type === "draw")) return fail("cannot_draw");
      next.hands[seat]!.push(next.boneyard.pop()!);
      events.push({ type: "draw", seat });
      return { ok: true, state: next, events };
    }
    if (action.type === "pass") {
      if (!options.some((o) => o.type === "pass")) return fail("cannot_pass");
      next.consecutivePasses += 1;
      events.push({ type: "pass", seat });
      if (next.consecutivePasses >= next.players) {
        // Defensive: placements already detect every block, so two passes in a row cannot happen.
        const check = ribaCheck(next);
        endHand(next, ctx, events, { blocked: true, blocker: next.lastPlayBy ?? seat, doublesBy: [], bazaarDoubles: check.kind === "closed" && check.bazaarDoubles });
      } else {
        next.toAct = 1 - seat;
      }
      return { ok: true, state: next, events };
    }
    if (!options.some((o) => o.type === "play" && o.tile === action.tile && o.end === action.end)) {
      if (!next.hands[seat]!.includes(action.tile as Tile)) return fail("tile_not_in_hand");
      return fail(next.riba ? "riba_double_required" : "tile_does_not_fit");
    }
    const tile = action.tile as Tile;
    place(next, seat, tile, action.end);
    next.hands[seat] = next.hands[seat]!.filter((t) => t !== tile);
    next.consecutivePasses = 0;
    next.opening = null;
    next.lastPlayBy = seat;
    if (next.riba) next.riba.doublesBy.push(seat);
    events.push({ type: "play", seat, tile, end: action.end });
    const sum = openSum(next);
    if (sum > 0 && sum % 5 === 0) {
      next.scores[seat]! += sum;
      next.handScores[seat]! += sum;
      next.lastScore = { seat, points: sum, sum };
      events.push({ type: "score", seat, points: sum });
    } else {
      next.lastScore = null;
    }
    // 1. Last tile: the hand ends normally (domino / pusta-pusta).
    if (next.hands[seat]!.length === 0) {
      endHand(next, ctx, events, { winner: seat });
      return { ok: true, state: next, events };
    }
    // 2. Riba resolver: can anyone still continue?
    const check = ribaCheck(next);
    if (check.kind === "closed") {
      events.push({ type: "blocked", seat: next.riba?.blocker ?? seat });
      endHand(next, ctx, events, { blocked: true, blocker: next.riba?.blocker ?? seat, doublesBy: next.riba?.doublesBy ?? [], bazaarDoubles: check.bazaarDoubles });
      return { ok: true, state: next, events };
    }
    if (check.kind === "doubles") {
      // Only the required doubles can be played; nobody draws. The player who placed the tile
      // before the doubles stays the blocker.
      if (!next.riba) {
        next.riba = { blocker: seat, doublesBy: [] };
        events.push({ type: "riba_doubles", blocker: seat });
      }
      next.toAct = check.holders.includes(1 - seat) ? 1 - seat : seat;
      return { ok: true, state: next, events };
    }
    next.riba = null;
    // 3. Reaching the target with fives during an open hand ends the match at once (preserved rule).
    if (next.scores[seat]! >= next.config.target && next.scores[seat]! > next.scores[1 - seat]!) {
      next.lastRound = { round: next.round, winner: seat, blocked: false, kind: "target", points: 0, potAwarded: 0, value: next.value, pips: next.hands.map(handPips), riba: null };
      finishMatch(next, seat, "target", events);
      return { ok: true, state: next, events };
    }
    next.toAct = 1 - seat;
    return { ok: true, state: next, events };
  },

  view(raw, seat) {
    const state = normalize(raw);
    return {
      phase: state.phase,
      round: state.round,
      maxHands: state.config.hands,
      target: state.config.target,
      gameType: state.config.gameType,
      line: deepClone(state.line),
      spinner: state.spinner,
      up: deepClone(state.up),
      down: deepClone(state.down),
      ends: openEnds(state),
      openSum: openSum(state),
      toAct: state.phase === "over" ? null : state.phase === "offer" ? 1 - state.offer!.by : state.toAct,
      handCounts: state.hands.map((h) => h.length),
      boneyardCount: state.boneyard.length,
      drawable: drawable(state),
      scores: [...state.scores],
      handScores: [...state.handScores],
      // Only the holder learns which tile must open (others see it when it is played).
      opening: seat !== null && state.opening && state.hands[seat]!.includes(state.opening) ? state.opening : null,
      lastScore: state.lastScore ? { ...state.lastScore } : null,
      you: seat === null ? null : { seat, hand: [...state.hands[seat]!], canOffer: canOffer(state, seat) },
      lastRound: state.lastRound ? deepClone(state.lastRound) : null,
      ribaDoubles: state.riba !== null,
      ribaPot: state.ribaPot,
      value: state.value,
      offer: state.offer ? { ...state.offer } : null,
      offerRight: state.offerRight,
      winner: state.winner,
      endReason: state.endReason,
    };
  },

  isOver: (state) => state.phase === "over",
  outcome: (raw) => {
    const state = normalize(raw);
    const scores = [...state.scores];
    if (state.winner !== null) return { placements: scores.map((_, i) => (i === state.winner ? 1 : 2)), scores };
    return { placements: placementsFromScores(scores), scores };
  },
  /** Conservative: accept a pending offer (refusing would lose the match); otherwise draw / pass, or a random legal tile. */
  timeoutAction: (raw, seat, ctx) => {
    const options = legal(normalize(raw), seat).filter((o) => o.type !== "offer" && o.type !== "refuse");
    return options.find((o) => o.type !== "play") ?? pick(options, ctx.rng);
  },

  bot({ view, legal: options, difficulty, rng }) {
    // Refusing an offer loses the match: always accept.
    const accept = options.find((o) => o.type === "accept");
    if (accept) return accept;
    const plays = options.filter((o): o is Extract<DominoesAction, { type: "play" }> => o.type === "play");
    const hand = view.you!.hand;
    // Party Davi: raise when the hand looks won (few light tiles left against a full opponent hand).
    if (difficulty !== "easy" && options.some((o) => o.type === "offer") && view.value < (difficulty === "hard" ? 4 : 3)) {
      const opp = view.handCounts[1 - view.you!.seat] ?? 0;
      if (hand.length <= 2 && opp >= hand.length + 3 && plays.length > 0) return { type: "offer" };
    }
    if (!plays.length) return options.find((o) => o.type === "draw" || o.type === "pass") ?? options[0]!;
    if (plays.length === 1) return plays[0]!;
    if (difficulty === "easy") return pick(plays, rng);
    const board: Board = { line: view.line, spinner: view.spinner, up: view.up, down: view.down };
    const score = (p: (typeof plays)[number]) => {
      const tile = p.tile as Tile;
      const sim: Board = deepClone(board);
      place(sim as DominoesState, 0, tile, p.end);
      const sum = openSum(sim);
      let s = (sum > 0 && sum % 5 === 0 ? sum * 3 : 0) + pips(tile);
      if (difficulty === "hard") {
        if (isDouble(tile)) s += 4; // doubles are hard to place later
        const newEnds = Object.values(openEnds(sim) ?? {});
        const rest = hand.filter((t) => t !== tile);
        s += rest.filter((t) => newEnds.some((e) => fits(t, e))).length * 2;
      }
      return s;
    };
    return plays.slice().sort((x, y) => score(y) - score(x))[0]!;
  },

  stage: (state) => (state.phase === "over" ? "finished" : `hand ${state.round}/${state.config.hands ?? MAX_HANDS} · ${state.boneyard.length} in bazaar`),
};
