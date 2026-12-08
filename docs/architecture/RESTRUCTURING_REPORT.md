# Architecture cleanup — engineering report (December 2026)

Branch `refactor/architecture-cleanup`: 15 refactoring commits, one docs commit and one behaviour change (team wins, §8) on top of `main` (3a18acd). Each commit
builds, typechecks and lints on its own. Nothing was pushed, merged, migrated or deployed.

## 1. Problems found

| Area | Problem |
|---|---|
| Worker | `room/RoomDO.ts` (1,546 lines) mixed socket and alarm handling with pure logic (turn timers, chess clock, snapshots, password limits, match results, permission checks) and repeated `room_members` / `game_sessions` SQL. `routes/admin.ts` (793 lines) mixed MFA, user tools, moderation and platform settings. Five copies of the id regexes. Helpers took the whole `Env` although each uses one or two bindings. |
| Game engine | 3-Card Bura imported the poker evaluator for combinatorics; the poker bot and engine imported each other; the `_bura` folder name suggested a shared Bura core that only Bura 3 uses; 22 `as unknown as GameEngine` casts in the registries. The `GameEngine` contract was tested per game only, not uniformly. |
| Shared | Type-level import cycles between DTO modules (`api` ↔ `rooms` ↔ `social`). |
| Security | Two Content-Security-Policy builders (Vite config and `@corpo/security`), kept in step by hand. |
| Web | `pages/Admin.tsx` (1,399 lines) held every admin tab inline. Every board downloaded the Joker score sheet, the Joker last trick and the Japanese Joker table CSS (shared chunk 105 KB raw / 21.1 KB gz). Adding a game meant editing a `switch` in `GameBoard.tsx` that silently fell back to Joker when a case was missing. Dead components, helpers and CSS selectors. |
| Docs | ARCHITECTURE.md listed 10 engines, one migration and 6 board families; security docs pointed at moved code; the DB doc listed removed game ids as current. |

## 2. Final boundaries

See `docs/architecture/ARCHITECTURE.md` §1.1. In short:

- `shared` and `security` depend on no workspace package; `game-engine` depends on `shared` only. None of them imports Cloudflare, React or D1.
- A game folder imports `core/` and its own files only. `core/combinatorics.ts` is the common home for subset enumeration.
- The web app reads `@corpo/shared/client` (zod-free); boards may import their own game's pure helpers inside their lazy chunk.
- `RoomDO` is the single writer of room state; its pure parts live in `room/{state,turn,view,password,results,records,policy}.ts`, none of which imports the Durable Object.
- `routes/admin.ts` composes `admin/{mfa,users,moderation,platform,staff,tools,voice}.ts`.
- Board CSS lives with its board; `table.css`, `premium.css`, `bura.css` hold only shared parts.
- One deliberate type-level cycle remains: `env.ts` imports the Durable Object classes as types (the Cloudflare binding pattern).

## 3. Directory changes

```text
apps/worker/src/room/      + state.ts turn.ts view.ts password.ts results.ts records.ts policy.ts   (RoomDO.ts 1546 → 1236 lines)
apps/worker/src/admin/     + mfa.ts users.ts moderation.ts platform.ts                     (routes/admin.ts 793 → 33 lines)
apps/worker/src/ids.ts     + id formats from @corpo/shared idPattern()
apps/worker/test/unit/     + fixtures.ts room-logic.test.ts room-policy.test.ts (plain Node, vitest.unit.config.ts)
apps/web/src/pages/admin/  + MfaGate.tsx Overview.tsx Users.tsx Moderation.tsx Logs.tsx Platform.tsx   (Admin.tsx 1399 → 255 lines)
apps/web/src/games/        + jokerBoard.css jokerSheet.css japaneseJoker.css   (premium.css 4717 → 2922, table.css 2502 → 2280, bura.css 650 → 616)
packages/game-engine/src/  core/combinatorics.ts core/contract.test.ts; games/_bura/core.ts → games/bura3/core.ts; games/poker/types.ts
packages/shared/src/       + user.ts (UserBadges, PublicUser)
packages/security/src/     + csp.ts (exported as @corpo/security/csp)
```

## 4. Commits

| Commit | Change |
|---|---|
| 95e7c8d | Dead code with no reference anywhere in the repository: unused components (`GameArtwork`, `MiniCardCount`, `TrumpBadge`, `SuitPicker`, `GameChatButton`), helpers (`hasChime`, `isVoiceError`, `resetFallbackLimits`, `chatMutedUntil`, `isValidCard`, `hasAll`, `compareHands`, `isColor`, `isNumber`, `isTeamTable`, `seatName`), constants (`ROOM_SEAT_LIMITS`, `MATCH_LENGTHS`, `MATCH_TARGETS`, `DAVI_NAMES`, `UNO_PLATES`) and three unused id schemas. |
| 1342181 | One CSP builder (`packages/security/src/csp.ts`) used by the Vite build and the tests; output verified byte-identical for all 24 build-environment combinations and for `_headers`. |
| 2215585 | Whitespace left by the removal. |
| 4950569 | Engine ownership: `core/combinatorics.ts`, `bura3/core.ts`, `poker/types.ts` (breaks the bot ↔ engine cycle), typed `erasedEngine()` instead of 22 casts. |
| c76a436 | Shared DTO cycles removed (`user.ts`). |
| cf9aff9 | RoomDO pure logic in `room/*.ts`, SQL in `room/records.ts` (same statements), 13 new unit tests in plain Node. |
| a7925c7 | Admin routes by area (same 65 method + path pairs, same guards, verified against `main`); id regexes from `idPattern()`. |
| 16c9351 | Admin page tabs in `pages/admin/*` (code moved verbatim; only imports and exports changed). |
| 5ab8df0 | Joker / Japanese Joker CSS moved to their boards (see §7). |
| 7ddf9b6 | 45 CSS rules and 11 selectors for classes nothing renders. |
| 66833b5 | Docs reconciled with the code. |
| 69c6087 | `GameEngine` contract suite run against every registered engine (63 tests); interface docs state the contract precisely. |
| e463710 | Room permission checks in `room/policy.ts` (pure, same order and error codes); `RoomDO.handle` checks first, then performs the change. 9 unit tests. |
| 9c46606 | Board registry `Record<GameType, …>` and exhaustive art switches: a new game type does not compile until it has a board and art. |
| eb937cd | Worker helpers take `Pick<Env, …>` of the bindings they use. |

## 5. Compatibility

- **D1**: the refactoring added or edited no migration; every SQL statement moved into `room/records.ts` is textually identical. The team-win change (§8) adds migration `0010_match_participant_team.sql`: one nullable column, no rewrite of existing rows.
- **Durable Object storage**: `room`, `game`, `chat`, `events` keys and the stored shapes (`RoomData`, `GameData`, `SeatData`, `ClockState`) are unchanged, moved verbatim into `room/state.ts`.
- **Protocol / API**: no DTO, schema, route, status code, error code or WebSocket frame changed. Persisted game ids unchanged.
- **Game rules**: no engine behaviour changed (the 663 existing engine tests pass unchanged; 63 contract tests added).

## 6. Security

- No security control was relaxed; the CSP is identical and now has a single source.
- Id format checks before D1 reads use the same pattern as the zod schemas (`idPattern`).
- The room permission rules (host-only start and settings, no host kick during a match, site admins cannot be kicked or muted at a table, game actions only from the seat's own player) are now unit-tested directly.
- `Math.random()` remains only in non-game client code (socket reconnect jitter, cosmetic practice chat); `check:security` passes.
- Room snapshots are unit-tested never to contain the password hash; engine views are checked to be JSON-safe at every stage of full matches.

## 7. CSS move — how it was verified

1. All 692 rules of the original `premium.css` exist exactly once afterwards (same at-rule context, selectors and declarations), in the original order within each file.
2. Every moved rule was checked against every later shared rule with an equal-specificity selector and a common property. One rule (`.pj-side > .scc` in the short-landscape query) stays in `premium.css` because a later shared rule overrides it; the remaining pairs cannot match one element. `jokerSheet.css` is imported before `jokerTeams.css`, which overrides some of its rules, as before.
3. In the built app, for each practice table the computed style of every element and its `::before` / `::after` was compared under the original and the new stylesheets in one synchronous pass (the same pass also matched the production chunks): 0 differences on Joker (desktop, phone, full score sheet open), Japanese Joker, Bura, Durak, Poker, Dominoes and Backgammon.

## 8. SOLID review

The aim was practical: fix a violation where it costs maintenance or correctness, and leave a design
alone where an abstraction would add more than it removes.

### Fixed

| Principle | Where | Change |
|---|---|---|
| SRP | `RoomDO.ts` | Permission rules, turn timing, snapshots, password limits, results and SQL each in their own pure module (`room/*.ts`); the Durable Object keeps sockets, alarms, storage writes and orchestration. |
| SRP | `routes/admin.ts`, `pages/Admin.tsx` | Split by area (MFA, users, moderation, platform, staff, tools, voice) and by tab. |
| SRP | `premium.css` | Joker and Japanese Joker rules moved to their boards. |
| OCP | `GameBoard.tsx`, `GameArt.tsx`, `Invite.tsx` | Boards are a `Record<GameType, …>` registry and the art switches have an explicit return type: adding a game type fails to compile until it is registered, instead of silently showing the Joker board. The engine registries (`allEngines`, `engineLoaders`) were already `Record<GameType, …>`. The worker has no per-game branching: it only calls the `GameEngine` interface. |
| LSP | `GameEngine` | `core/contract.test.ts` runs every registered engine through the same contract: full bot matches at each allowed seat count, a non-empty actor list until the end, schema-valid timeout actions that `apply` accepts, forfeits that change state, JSON-safe views, and a valid outcome. The interface docs now say exactly what the room relies on (only `actors()[0]` is timed; placements are ordered, ties may or may not skip places). |
| ISP | Worker helpers | `appendAudit`, `securityEvent`, `getSettings`, `runRetention`, `voiceGate`, `lobbyStub`, `gameChatStub`, `broadcastAnnouncement`, `disconnectUserEverywhere` … take `Pick<Env, …>` of the bindings they use, so their real dependencies are visible and the compiler checks them. No call site changed. |
| DIP | Engine and DTOs | Cross-game imports and the poker bot ↔ engine cycle removed; shared DTO cycles removed; one CSP source. Domain packages import no infrastructure. Rating maths (`computeRatingChanges`) is pure, and `finalizeMatch` is its D1 adapter. |

### Intentional, not changed

- **`GameEngine` is a wide interface.** Every required member is used by the room on every game. Game-specific capabilities (`botView`, `clock`, `forfeit`, `teams`) are optional members, which is ISP in practice. Splitting the interface would only move the same members into several types that every engine implements together.
- **No repository layer or DI container.** Routes call D1 through small modules (`room/records.ts`, `ratings.ts`, `audit.ts`), and the web calls `lib/api`. Cloudflare bindings are already injected per request through `env`, and the domain packages are pure. An extra repository interface over D1 would have one implementation and no test that needs a fake: the workerd suites run against real D1.
- **`RoomDO` is still 1,236 lines.** What remains shares Durable Object state, storage writes and alarms; splitting it into classes would need shared mutable state passed around and could only be verified with the workerd suites, which do not run on this host.
- **Practice mode has small per-game UI affordances** (the Joker and Bura rules buttons). They are presentation choices, not logic, and a registry for two buttons would be more code than the branches.

### Found and changed on request: team wins

- `ratings.ts` counted a match as a **draw** for every human at the best placement when more than one participant shared it, so in team games (Bura 5 and Phurti with four players, team Joker) a team win was stored as a draw. On the owner's decision a team win now counts as a **win** for both partners; teams sharing first place, and players sharing first place in individual games, still draw. One pure function, `standings()`, classifies every seat, and match recording, admin void and the leaderboard recent form (W/D/L) all use it. Migration 0010 adds `match_participants.team`, so a void takes back exactly what was counted. Rows recorded earlier have no team and keep the result they were counted with; past statistics are not rewritten. **Migration 0010 must be applied before the worker is deployed**, because the new insert writes the `team` column; both deploy workflows already apply migrations first.

## 9. Test results (this branch, HEAD eb937cd)

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | pass (run with `--offline` against the local store) |
| `pnpm lint` / `pnpm typecheck` | pass |
| `pnpm run check:security` | pass (408 files) |
| `@corpo/security` | 36 / 36 (baseline 34; CSP builder tests added) |
| `@corpo/shared` | 59 / 59 |
| `@corpo/game-engine` | 726 / 726 (baseline 663; contract suite added) |
| `@corpo/web` (Vitest) | 86 / 86 |
| `@corpo/worker` unit (new) | 28 / 28 (room logic, room policy, match standings) |
| `@corpo/worker` integration (15 files, workerd) | **not run locally**: workerd fails to start on this Windows host, same as on `main` (environment, see TESTING.md); they run in CI on Linux |
| `pnpm build`, `pnpm run build:pages-demo` | pass |
| `node scripts/bundle-budget.mjs` | pass; initial JS 178.6 KB gz (unchanged), initial CSS 17.1 KB gz (17.2) |
| `pnpm --filter @corpo/web e2e` (Edge) | 32 passed, 2 skipped (the desktop-only 4x-CPU benchmark on the mobile project, by design) |

## 10. Bundle sizes (gzip, `main` → branch)

| Asset | Before | After |
|---|---:|---:|
| Initial JS / CSS | 178.6 / 17.2 KB | 178.6 / 17.1 KB |
| Shared board CSS (every board) | 21.07 KB | 16.11 KB |
| Joker board CSS | 0.57 KB | 3.63 KB |
| Japanese Joker board CSS | — | 1.98 KB |
| `options` chunk | 5.94 KB | 6.49 KB (absorbs the 0.85 KB poker evaluator chunk) |
| All JS / all CSS | 448.4 / 48.9 KB | 448.4 / 48.9 KB |

Non-Joker boards download about 5 KB gz less CSS; Joker downloads the same total. The board registry
produces the same chunks and sizes as the previous `switch`.

## 11. Remaining debt (not changed on purpose)

- `RoomDO.ts` (1,236 lines): see §8.
- `premium.css` (2,922 lines) still mixes the shared design system with Bura-specific rules used by several boards' shared components; a per-family split needs the same rule-by-rule cascade check.
- `pages/admin/StaffPermissions.tsx` (967 lines) and `AdminTools.tsx` (527 lines) can be split the same way as `Admin.tsx`.
- `RoomPage.tsx` keeps `useMediaQuery` / `useInView` inline; they could move to `hooks/`.
- No ESLint rule enforces the boundaries yet (`no-restricted-imports` for cross-game imports and `apps/web` → `@corpo/shared` root).
- `bundle-budget.mjs` reports lazy JS only; lazy CSS is not budgeted.
- The Playwright practice suite plays 10 of the 11 games; UNO has no end-to-end test.
- `SECURITY_TEST_REPORT.md` records an older verification pass and older counts.
