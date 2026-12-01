# Rules & Engine Audit — 2026-12-01

Scope: every game engine in `packages/game-engine/src/games/`, the room server
(`apps/worker/src/room/RoomDO.ts`) and the room-option forms (`apps/web/src/games/gameOptions/`).
The current rules of each game are in [`rules/`](rules/). This file records how they were checked,
where they differ from published rules, and what is still open.

## 1. Summary

| | |
|---|---|
| Games audited | 10 (`joker`, `japanese_joker`, `bura3`, `bura5`, `holdem`, `omaha`, `dominoes`, `backgammon`, `phurti`, `durak`). No other engine, game id or hidden implementation exists (`GameType`, `registry.ts`, `all.ts`). No UNO code exists. |
| Variants audited | 25: Joker standard / nines × declared / last-card trump × alone / pairs, ხიშტი and პრემია options; Japanese Joker doubling off/×2/×3/×4, `jokerLow`, `lastPileToHand`; Bura3 malutka out-of-turn / by-turn, royal bura; Bura5 1 v 1 / 2 v 2 × malutka modes × any-lead malutka; Hold'em and Omaha × No-/Pot-/Fixed-Limit; Dominoes normal / Party Davi; Georgian Nardi, International Backgammon, Long Nardi; Phurti 1 v 1 / 2 v 2; Durak classic / throw-in / transfer / combined. |
| Source references checked | 10 (listed in §5). |
| Engine rule bugs found | **0** (no CRITICAL, HIGH or MEDIUM findings). |
| Other findings | 3 LOW, all fixed (§4). |
| Tests added | 79: 44 cross-game invariant runs, 15 reference fixtures, 20 room-option checks. |
| Release readiness | Engines: ready. Worker/multiplayer tests could not be run on the audit machine (§7). |

## 2. Method

1. **Rules.** Each engine was read in full against its per-game document and the owner's
   specification (`game-rulesPrompt.md`), then against published sources where they exist (§5).
   Differences are classified as *standard*, *regional*, *house rule* (owner's decision) or *room
   option* in §3.
2. **Universal invariants** — `packages/game-engine/src/audit/invariants.test.ts`. Whole matches of
   every game, variant and player count (2–10 seats) are played by bots of all three difficulties.
   After **every** step the harness checks:
   - conservation — every card / tile / checker / chip exactly once (36/20/52-card packs, 28 tiles,
     15 checkers a side, `Σ chips + Σ committed = seats × buy-in`);
   - legal-move consistency — every action listed for the acting seat is accepted by `apply`; the
     same actions sent by a seat that is not an actor are rejected (sampled every 7th step);
   - the turn timeout fallback is always a legal action;
   - purity — `apply` never mutates its input state;
   - hidden information — no seat's view, no bot view, the spectator view and no event (outside deal
     boundaries, when a hand is revealed by rule) contains another seat's cards, the stock / deck
     order, face-down table cards (Japanese Joker), face-down surrendered cards (3-Card Bura), the
     bazaar (Dominoes) or undealt cards.
   The harness was itself checked by injecting two defects (poker hole cards in every view; Japanese
   Joker covered card shown face up): both were caught.
3. **Reference fixtures** — `packages/game-engine/src/audit/reference-fixtures.test.ts`. Expected
   values written by hand from sources (pagat's Joker scoring examples, the ten poker categories,
   Omaha 2 + 3, side-pot arithmetic, TDA odd chip, Bura's 120 points, Dominoes rounding and riba,
   Phurti 26/27 and 6/7 thresholds, gammon/backgammon) — never computed by the code under test.
4. **UI ↔ server** — `apps/web/src/games/options.test.ts`. Every value each room form offers must be
   accepted by the engine's config schema, and every form default must equal the engine default.
5. **Server.** `RoomDO.applyAction` checks `engine.actors()` before `apply`, parses the action with the
   engine's strict schema, deduplicates by action id (`processed`) and rejects stale revisions
   (`msg.rev !== game.rev`); state is replaced synchronously before any `await`, and each socket
   receives only `engine.view(state, itsSeat)`. Randomness is `cryptoRng()` (CSPRNG, rejection
   sampling, Fisher–Yates); seeded RNG exists only under `src/testing`.

## 3. Per-game results

Status key: **VERIFIED** — rules and implementation verified, tests passed. Where no public source
exists, "verified" means verified against the owner's specification.

### 3.1 Joker — `joker` — VERIFIED
- 4 players, alone or 2 v 2 (0+2 v 1+3). 36 cards, black sixes → two jokers.
- Deals: standard 24 (1→8, 4×9, 8→1, 4×9); nines 16 (4×4×9). Bidding from dealer's left, dealer may
  not make the total equal the cards dealt. Follow suit, else trump, else any; a joker always.
  Led joker high/low with a suit; following joker high/low. Exact bid 50k + 50, pass 50, all tricks
  100 × cards, missed 10 × tricks.
- **Matches pagat.com**: deal schedule, dealer restriction, follow/trump obligations, high-joker
  demand (highest card of the named suit), trump beats a high joker led in a plain suit, later high
  joker wins, low joker wins only if nobody follows, trumps or plays high; all scoring formulas
  (fixture: 200 / 40 / 30 / 400 in a 4-card deal).
- **House rules (owner)**: nine-card trump *declared* by the player after the dealer after three
  cards (pagat lists it as a variation; its base rule is the dealer's last card, `lastCard`);
  ხიშტი −100 × cards (pagat base: 0; pagat variation −200/−500 = `classic`); პრემია with erasing
  (pagat base: bonus only = `simple`; pagat variation doubles best and erases others' highest =
  `eraseHighest`); pairs scoring = partners' sum.
- Pairs: partners never see each other's cards (invariant harness, 4-seat views).

### 3.2 Japanese Joker — `japanese_joker` — VERIFIED (owner's spec; no public source found)
- 2 players, 36 cards with two jokers, 18 tricks. Random first declarer, then alternating;
  3 cards → trump or ბეზი → 5 more to hand (8), 5 face-down + 5 face-up table cards each.
- First card of a deal from the hand; then hand or own face-up table cards. **The covered card goes
  to its owner's hand and is never visible to the opponent** — checked on every step by the
  harness (face-down and moved cards absent from the opponent's and spectator views) and by
  `japanese-joker.test.ts` (hand / open card / exhausted stacks / last stack / `lastPileToHand`).
  36-card accounting per deal holds after every action.
- Follow suit → trump → any; led joker demands the highest card of a named suit; without it (non-
  trump) the opponent must trump and the trump wins; joker on joker wins. Score = trick difference
  × Party Doubling multiplier; match to 1/3/7/11/21.
- Reconnection during a table-card transition: the transition is one atomic `apply`; a reconnecting
  client receives the post-transition view (`sync`).

### 3.3 Three-Card Bura — `bura3` — VERIFIED
- 2 players, 20 cards (T J Q K A), 120 points; strength A > T > K > Q > J, separate from points.
- **Matches pagat / Wikipedia / BuraStars**: points, 31 to win, multi-card leads of one suit, bura
  (three trumps) wins, false declaration loses, raise names davi / se / chari / ფანჯი / შაში.
- **House rules (owner's spec)**: var may be declared on your own turn (leading or answering);
  face-down surrender is hidden from everyone, the taker included; malutka over a 1–2-card lead;
  royal bura (three aces incl. trump ace) wins the match (option, off); first colour call once per
  match.
- **Open question (not changed)**: the audit brief asks for var to be evaluated "right after
  winning a trick, before the cards are replenished"; the owner's spec says "only when it is their
  turn" and the engine follows the owner. Card points are unaffected by the refill, so the result
  of a var is the same either way; only *when* it may be called differs. Needs the owner's ruling.

### 3.4 Five-Card Bura — `bura5` — VERIFIED
- 1 v 1 or 2 v 2; 36 cards, 120 points; colour call every hand; 5 cards; refill winner first,
  trump card last; one-for-one beating; var at 61 on own lead after a won trick; 60 : 60 draw;
  bura (five trumps) any time; malutka rules per mode; davi … shashi with accept / counter /
  surrender; Crawford once per match; target 6/11/21.
- Harness: equal hand sizes after every trick in 2 and 4 seats (stock 26 / 16 always divides).

### 3.5 Texas Hold'em / Omaha — `holdem`, `omaha` — VERIFIED
- 52 cards; Hold'em 2 hole cards (best 5 of 7), Omaha 4 hole cards with **exactly 2 + 3** (all 60
  combinations; fixtures: four-flush board with one suited hole card is not a flush; quads on board).
- Button, blinds, heads-up (button = small blind, acts first preflop, last after), min-raise,
  Pot-Limit max (call + pot), Fixed-Limit (bet + 3 raises), incomplete all-in raise does not reopen
  betting (TDA), uncalled bet returned, side pots by contribution level, odd chip to the first
  winner left of the button (TDA). Chip conservation checked on every step with antes, 2 and 6 seats.
- Virtual chips only; no real-money paths exist.

### 3.6 Dominoes — `dominoes` — VERIFIED (owner's spec; Georgian online model)
- 28 tiles, 7 each, 14 bazaar, last two never drawn; first double = სტავკა; fives scoring; domino =
  opponent's pips rounded **up** to 5; pusta-pusta 10; riba scenarios 1–5 with pot carry-over; a
  blocked hand never ends the match; Party Davi ×2…×6 (refusal loses the match).
- Fixtures: rounding 0/1/4/5/6/9/10/11 → 0/5/5/5/10/10/10/15; riba receiver, pot on equal pips,
  scenario 4 with Davi ×2.

### 3.7 Nardi / Backgammon — `backgammon` — VERIFIED
- **International**: standard layout and movement, hitting / bar / entry, maximum dice and higher-
  die rule, bearing off, gammon ×2 / backgammon ×3, cube 2…64 with ownership, Crawford.
- **Georgian Nardi** (house variant of the owner): same board; cube 1…6; no Crawford; every move
  final; hit-and-cover prohibition in own home board.
- **Long Nardi**: independent engine (no hitting; any opponent stone blocks a point; one stone from
  the head per turn, two on the first turn with 6-6 / 4-4 / 3-3; six-point block only if an
  opponent stone is ahead; mars ×2). Matches Wikipedia "Long Nardy" and bkgm.com "Narde".
- Harness: 15 checkers a side after every step in all three variants.

### 3.8 Phurti — `phurti` — VERIFIED (owner's spec; no public source found)
- 52 cards, 2 or 2 v 2; 4 cards each + 4 table cards, jacks returned and reshuffled; 11-sum
  captures (ace = 1, disjoint groups, no face cards), Q↔Q, K↔K, jack sweeps all but K/Q; last
  capturer takes the rest; most cards 2 (≥ 27), most clubs 1 (≥ 7), 10♦ 1, 2♣ 1; target 11/21.
- Fixture: 27 cards / 7 clubs score, 26 : 26 and 6 clubs do not.

### 3.9 Durak — `durak` — VERIFIED
- 36 cards, 2–6 (classic 2–5), 6 cards (classic 5), trump card under the stock (6 players: dealer's
  last card), lowest trump attacks first, beating rules, limit min(6 — 5 in the first bout —,
  defender's hand), take, refill attacker first / defender last, defender attacks after a defence,
  next player after a take, draw when nobody holds cards.
- **Matches pagat Podkidnoy / Perevodnoy**: all of the above; transfer only before any cover, the new
  defender must hold enough cards, repeated transfers, 6-card maximum.
- **House rules**: every non-defender may throw in at any time (pagat: the principal attacker first,
  others after the first beat, and with 5–6 players only the defender's neighbours); `classic` =
  5 cards, opening combination only, attacker left of the dealer (pagat's Podkidnoy is the
  throw-in game, played here as `throwIn` / `combined`).

## 4. Findings

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | LOW | `docs/games/GAME_RULES.md` kept the superseded 2026-11-25 handbook below its banner, contradicting the current rules (listed removed Short Deck / Omaha Hi-Lo; Japanese Joker's covered card "turned face up" and `jokerLow` "on by default"; old Dominoes rounding / `scoreLimit`; `backgammon` as Long Nardi only). | Rewritten as an index of the ten games that matches the lobby; the old text moved to [`history/GAME_RULES_2026-11-25.md`](history/GAME_RULES_2026-11-25.md) under a "superseded" banner (kept for older saved games). |
| 2 | LOW | `rules/joker.md` pointed to the old handbook for its interpretations and did not say which defaults are house rules vs pagat. | Interpretations moved into `joker.md`; house rules labelled. |
| 3 | LOW | No test tied the room-option forms to the server's config schemas (a form could offer a rule the server rejects, or show a default it does not play). | `apps/web/src/games/options.test.ts`. |

No engine change was needed: no illegal action, card/chip/checker loss, information leak, wrong
score or turn-order defect was found by review, by the invariant harness or by the fixtures.

## 5. Sources

1. pagat.com — Joker: https://www.pagat.com/exact/joker.html
2. pagat.com — Podkidnoy Durak: https://www.pagat.com/beating/podkidnoy_durak.html
3. pagat.com — Perevodnoy Durak: https://www.pagat.com/beating/perevodnoy_durak.html
4. pagat.com — Bura and Kozel: https://pagat.com/aceten/bura.html
5. Wikipedia — Bura (card game): https://en.wikipedia.org/wiki/Bura_(card_game)
6. BuraStars (Georgian Bura app description: 3/5 cards, 31/61, davi…shashi): https://apps.apple.com/us/app/burastars/id1626038937
7. Wikipedia — Long Nardy: https://en.wikipedia.org/wiki/Long_Nardy
8. Backgammon Galore — Narde: https://bkgm.com/variants/Narde.html
9. Poker TDA rules (incomplete raise, odd chip): https://www.pokertda.com/view-poker-tda-rules/
10. Owner's specification: `game-rulesPrompt.md` (Japanese Joker, Bura, Dominoes, Backgammon, Phurti).

Not found in public sources: Japanese Joker, Phurti, the Georgian online Dominoes model and Georgian
Nardi's cube / hit-and-cover rules. For these the owner's specification is the only authority.

## 6. Open rule questions (unchanged behaviour)

1. **3-Card Bura var timing** — see §3.3. Owner's spec (own turn) vs "right after winning a trick,
   before refilling".
2. **Durak throw-in rights** — open to all non-defenders at any time (house) vs pagat's attacker
   priority and neighbours-only with 5–6 players.
3. **Joker defaults** — declared nine-card trump, −100 × cards ხიშტი and erase-last პრემია are table
   rules of the owner, not pagat's base game; pagat's rules remain selectable.

## 7. Verification run (2026-12-01, Windows, Node 24.19)

| Command | Result |
|---|---|
| `eslint .` | pass (with `--ignore-pattern ".claude/**"`: a leftover git worktree under `.claude/worktrees/` makes typescript-eslint find two tsconfig roots — environment, not code) |
| `tsc` (shared, security, game-engine, worker, web) | pass |
| `node scripts/security-checks.mjs` | pass (686 files) |
| tests: shared 59, security 34, game-engine 571, web 84 | pass |
| tests: worker | **not run** — the local `workerd` runtime fails to start (`ERR_RUNTIME_FAILURE`), a machine issue |
| `vite build` (web) | pass |
| `node scripts/bundle-budget.mjs` | pass |
| `node scripts/generate-sbom.mjs` | runs; output not committed (only timestamp / platform-dependent license noise) |

`pnpm` itself is not installed on the audit machine; each script was run with the same tool directly.

**Known limitation**: the room server's multiplayer tests (reconnection, concurrent actions, bot
takeover) live in `apps/worker/test` and need a working `workerd`; they should be run in CI before
release. The engine-level guarantees they rely on are covered here.

## 8. Second audit and fixes (2026-12-01, branch `fix/rules-audit-findings`)

An independent audit (rules researched again from published sources, code read again, all tests
run including the worker tests) found problems mostly in the room server and in conformance with
the owner's spec. The owner approved every fix below and made two rule decisions.

**Owner's decisions:** refusing davi in Bura loses the **hand**, not the match (as Betlive's rules);
Dominoes in-play fives follow standard **All Fives** counting.

| Severity | Finding | Fix |
|---|---|---|
| CRITICAL | A host could kick an opponent mid-match: forfeit, last place, rated loss and ban. | `room.kick` during a match only for site admins (`RoomDO.ts`); the in-match Players dialog is admin-only. |
| HIGH | `join()` did not re-check the room after its D1 write: two players could share a seat, or a join overlapping the start could take a playing seat (and see its cards). | Phase, ban, membership and seat are checked again after the await; the D1 row is rolled back on refusal. |
| MEDIUM | Finishing a match was not idempotent (restart or retry could rate it twice) and a staff void could be overwritten. | Final position saved before recording; `finalizeMatch` skips finished / voided matches; one recording at a time; void refused while recording; the alarm records a finished game after a restart. |
| MEDIUM | A player who left got a draw if the bot on their seat won. | `forfeitAwarePlacements`: forfeited seats always rank last (`room/placements.ts`). |
| MEDIUM | Bura: no Normal game (calls always on). | `gameType` works again in both Bura games; room forms offer it. |
| MEDIUM | 3-Card Bura: no Crawford rule (Betlive, BuraStars). | Crawford hand once per match, Party Davi only. |
| MEDIUM | 3-Card Bura: colour fixed by a creator's room option instead of a live call by a random player (owner's spec). | A secure-RNG-drawn player calls red/black at the start; timeout → random starter. |
| MEDIUM | Dominoes fives differed from All Fives (stavka counted with empty arms; arms open at once; end doubles counted one half). | `openEnds` / `openSum` follow pagat All Fives. |
| LOW | Lost results on a D1 error; never-connected seats never handed to a bot; a refused automatic move froze the table; unrelated events reset the turn timer; a failed start write left no timers. | Retries (3 per call, then from the alarm), disconnect time set at start, retry alarm, timer re-timed only when the acting seat's controller changes, start write failure logged and play continues. |
| LOW | Poker: BB twice in a row on going heads-up; BB skipped after busts; Fixed-Limit cap kept with two players left; same-hand busts tied; no muck. | Heads-up rule (TDA 34), dead button (TDA 32), cap lifted at two players (TDA 48), larger starting stack ranks higher (Robert's 35), automatic muck unless all-in (TDA 16). |
| LOW | 5-Card Bura kept the previous hand's last trick; backgammon deadlock tie favoured seat 0; Joker bot ignored `jokerWins`. | Cleared at hand start; equal pips drawn by RNG; rule exposed in the view and used by the bot. |

Sources used: Betlive Bura rules (PDF), pagat.com (Bura, Durak, Joker, Pasur, All Fives, Muggins),
Poker TDA 2019, Robert's Rules of Poker v11, bkgm.com, Russian Ministry of Sport nardy rules,
Wikipedia (en/ru/ka). Still open for the owner: Japanese Joker doubling penalty and 2 v 2; Joker
ხიშტი / პრემია defaults; Durak throw-in rights; no published source for Georgian Nardi, the Georgian
domino targets / riba / Party Davi, or Japanese Joker.
