# Croco Games — Design System: "Four-Colour Deck, After Dark" (2026-12 platform redesign)

This document is the source of truth for the platform's visual system. The first half covers the
platform chrome (lobby, practice, rooms, social, settings, admin, sign-in). The second half covers the
game tables, cards and boards, which keep their own material language.

## 1. Creative direction record

**Selection mode:** owner-directed, then context-chosen. A first pass (2026-12, "Two-Ink Deck") put
the platform on white card stock in black and red. The owner then asked for the whole site to be
**dark** and for **different colours everywhere**. Their earlier exclusions still hold: no purple,
violet, indigo, lavender or neon; no gradients, glow, glass, pills or uniform big radii; no
beige editorial look and no oversized serif.

| Factor | Observation | Decision it drives |
|---|---|---|
| Primary activity | Pick a game, pick a mode, play online or practise against bots. Repeated daily, often in the evening. | A dark room that is easy on the eyes. The catalogue stays an index you scan and act on. |
| Audience | Georgian players (Georgian is the default locale) plus English speakers; phones and old PCs. | Mkhedruli must look intentional at display sizes; small payload; 320 px phones. |
| Real assets | Every card, domino and nardi board is drawn as SVG by the product itself. There are no photos. | The product's own cards are the imagery and the brightest things on screen. |
| Product truth | Card players know the **four-colour deck**: each suit printed in its own ink so suits can't be confused. | Colour has a source: four suit inks. Variety is systematic, not decorative. |
| Owner request | Dark everywhere, many colours. | One dark room; each section and each game is "dealt" a suit, so colour changes from page to page and row to row. |
| Budget | Self-hosted fonts only (CSP `'self'`), small CSS budget, no new dependencies. | Reuse the bundled fonts. Motion stays CSS only. |

**Visual thesis.** A card room at night: graphite stock with a faint green cast, and four suit inks
(hearts coral, diamonds azure, clubs jade, spades bone) dealt across the app. Marigold marks the live
action. Real cards sit straight on the page and are the brightest objects in it.

### Three directions considered (dark pass)

| Direction | Personality / composition | Colour | Brand fit /5 | Clarity /5 | Differentiation /5 | Feasibility /5 | Verdict |
|---|---|---|---:|---:|---:|---:|---|
| **A. Four-Colour Deck, After Dark** (Swiss structure + tactile print objects) | Ruled index of games A–9, each dealt a suit; each section of the app dealt a suit; hero stands on a four-ink rule | Graphite + coral / azure / jade / bone + marigold | 5 | 5 | 5 | 5 | **Chosen** |
| B. Felt Room | The whole app on green baize, brass trim | Felt green + brass | 4 | 3 | 2 | 4 | Rejected: one colour everywhere is the opposite of the request; tables stop standing out from the lobby; brass on green repeats the old "dark premium" template |
| C. Night Arcade | Black screen, saturated signal colours, glowing edges | Black + neon | 2 | 3 | 3 | 3 | Rejected: needs glow and neon, both excluded; suggests a casino; colour without meaning |

**Supporting influence and its bounded role:** tactile print. It applies only to objects you can pick
up: the cards, game entries on hover and buttons (3 px die-cut corner, one shadow). Structure stays
flat and square.

## 2. Brand personality

Sociable, local, evening. A deck dealt on a dark table among friends, not a casino. Confident heavy
type, plain-spoken copy, colour that always means something (a suit, a section, a state).

## 3. One room, two depths, five suits

* **Room (`:root`)**: every page is dark. `color-scheme: dark`.
* **Table (`[data-surface="table"]`)**: around a game table (`/practice/:game`, `/room/:id`) the room
  dims one step further so the felt and cards are the brightest things. The change animates over
  240 ms (instant with reduced motion). Every table plays in hearts.
* **Sections (`data-section` on the app root, set by `AppShell` from the route):** each part of the
  app is dealt one suit. Its ink becomes `--color-primary` there, so the main button, active nav
  tab, page kicker, selected tab rule, page-head bar, icons and links all change together.

| Section | Routes | Ink |
|---|---|---|
| hearts | `/`, `/games/*`, `/room/*`, `/login` | coral `#ff7a5f` |
| diamonds | `/practice*`, `/settings`, `/setup`, `/verify` | azure `#5cb6ec` |
| clubs | `/friends`, `/invite`, `/admin*` | jade `#4fca94` |
| gold | `/leaderboards`, `/notifications` | marigold `#f2b544` |

Spades (bone) is the fourth ink of the deck rule and the game index; it isn't dealt to a section,
because a bone section would read as monochrome.

## 4. Colour tokens (`apps/web/src/styles.css`)

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#0f1211` | page |
| `--color-bg-elevated` | `#141816` | header, dock |
| `--color-surface` / `-2` / `-3` | `#171c1a` / `#1d2320` / `#0b0e0d` | sheets / hover rows / wells |
| `--color-line` / `-strong` | `#262d2a` / `#38413d` | rules |
| `--color-control-line` | `#66706b` | input and outline-button borders (3.4:1 on surface) |
| `--color-heart` | `#ff7a5f` | hearts ink, brand "Games", default primary |
| `--color-diamond` | `#5cb6ec` | diamonds ink, info |
| `--color-club` | `#4fca94` | clubs ink, success / online (`--color-lime`) |
| `--color-spade` | `#f2efe6` | spades ink, text, `--color-ink` |
| `--color-marigold` | `#f2b544` | live action (`.btn-gold`), ranks, gold |
| `--color-primary` | section ink | see §3 |
| `--color-on-accent` | `#10130f` | text on any filled ink |
| `--color-text` / `-2` / `muted` | `#f2efe6` / `#c4c7bf` / `#939b94` | text |
| `--color-danger` / `warning` | `#ff5c63` / `#f2a03d` | states |
| `--color-felt` | `#132c21` | tables and the sign-in poster only |

**Contrast (computed, WCAG relative luminance), on bg / on surface:** text 16.4 / 15.0, text-2
11.0 / 10.1, muted 6.6 / 6.0, coral 7.4 / 6.7, azure 8.4 / 7.7, jade 9.2 / 8.4, marigold 10.3 / 9.4,
danger 6.2 / 5.7. Dark label text on each filled ink: 7.3 (coral) to 10.2 (marigold). Every
foreground pair passes AA; control borders pass the 3:1 non-text minimum.

## 5. Typography

| Role | Family | Setting |
|---|---|---|
| Display (hero) | `--font-display`: Plus Jakarta Sans 800 + Noto Sans Georgian 800 | `clamp(2.1rem, 1.25rem + 3.3vw, 4rem)`, line-height 1.02 (ka 1.12), tracking −0.035em (ka −0.01em), `text-wrap: balance` |
| Page title (h1) | display | `clamp(1.6rem, 1.2rem + 1.6vw, 2.35rem)`, 800 |
| Section (h2/h3) | display | 1.125–1.5rem, 800 |
| Body / UI | `--font-sans`: Jakarta + Noto Sans Georgian | 15px body, 13–14px UI, weight 500/600/700; ka line-height 1.6 |
| Numerals | `--font-mono`: JetBrains Mono | ratings, counts, clocks, ranks; tabular figures; **never** uppercase-tracked labels |

The serif faces (Fraunces, Noto Serif Georgian) were removed. Their files are no longer referenced,
so no font is downloaded for them.

## 6. Geometry

* **Structure is square.** Page sheets, tables, headers, index rows: radius 0–2 px, 1 px rules.
* **Objects are die-cut.** Buttons, inputs, chips and game cards use `--radius-control: 3px`. It is
  the same proportion as a playing card's corner at UI scale. No pill buttons (round avatars and
  status dots are the only circles).
* **One shadow** (`--shadow-card`): a card resting on paper. It is used on lifted objects only, never
  on sheets.

## 7. Spacing and grid

4 px base. Content measure `max-w-7xl` (1280 px) with 14 px (phone) / 24 px gutters. The lobby uses
a 12-column grid: the hero copy takes 7 columns and the card spread takes 5 and breaks out of the
hero's bottom rule. The game index is a single ruled column, because it is a list of decisions,
not a gallery.

## 8. Signature motifs: the corner index and the four-ink rule

* **Corner index.** Like the rank and suit in a card's corner, each game in the index carries a
  stacked index **A, 2, 3 … 9**. The nine games are dealt in turn to ♥ ♦ ♣ ♠, so the list runs
  through all four inks. The entry's suit ink (`--suit`) colours the index, slides in as a 3 px
  left edge on hover or focus, and fills the row's Play button on hover. It is decorative
  (`aria-hidden`); the game name remains the accessible label.
* **Four-ink rule.** The lobby hero stands on a 3 px rule split into four equal segments: coral,
  azure, jade, bone. The card spread overlaps it.
* **Page-head bar.** Every page head has a 1 px base rule with a 72 px bar of the section ink on it,
  like a tab.

## 9. Components

| Component | Default | Hover | Focus-visible | Pressed | Disabled / loading |
|---|---|---|---|---|---|
| `.btn-primary` | section ink fill, dark text | ink mixed 22 % toward white | 2 px bone outline, 2 px offset | translate 1 px | neutral: surface-2 fill, muted text / spinner, text hidden |
| `.btn-gold` (live action: return to game, accept invite) | marigold fill, dark text | lighter marigold | same | same | same |
| `.btn-secondary` | surface fill, control-line border, text ink | border and text go to ink | same | same | same |
| `.btn-ghost` | text-2, no border | surface-2 | same | same | same |
| `.btn-danger` | danger fill, dark text | lighter | same | same | same |
| `.input` | surface, control-line border | — | bone border + 1 px inner ring | — | — |
| `.rule-tabs` | muted label + mono count | text | outline | — | — |
| ↳ selected | text label, 2 px section-ink rule under | | | | |
| `.notice-pill` | surface, 3 px left rule (bone by default; state colours by context) | | | | |
| Game index row | row on the index sheet | surface-2, suit edge slides in, art cards fan out | outline on each action | | |

**Mode actions:** rows carry no filled buttons. Signed in: *Play* (outline; fills with the entry's
suit ink on hover) + *Practice* (ghost). Offline: *Practice* (outline). The hero holds the page's one filled
primary, so the eye lands on it first and the index reads as a list to scan, not a wall of buttons.

## 10. Motion

| Moment | Trigger | Duration / easing | Reduced motion |
|---|---|---|---|
| Table dim | route enters or leaves a table | 240 ms `cubic-bezier(.2,.8,.2,1)` on background and colour | instant |
| Suit edge | hover or focus within an index row | 200 ms, transform only (scaleY) | static |
| Card fan | pointer hover or keyboard focus within an index row | 280 ms, transform only | none (static) |
| Hero spread settle | first paint | 420 ms, cards translate 6 px to rest | static |
| Page enter | route change | 160 ms opacity | none |
| Tab rule | selection | 140 ms colour | instant |

No fade-up on scroll, no hover scaling, no continuous background motion. Hidden tabs pause all
animation (`html[data-hidden]`).

## 11. Responsive rules

The hero follows the viewport. The game index follows its **own width** (`.lobby-catalog` is a
`deck` size container), because signed in it shares the row with the friends sidebar.

* **Hero ≥ 1024 px:** 12-column grid, copy on 1–7, card spread on 8–12 overhanging the base rule.
* **Hero 640–1023 px:** copy stacked; the spread is placed bottom-right and the lead is capped at
  52 % of the width so the cards never cover text.
* **Hero < 640 px:** its own composition. Title, lead, CTA, then the spread as a band that bleeds off
  the right edge (clipped at the screen).
* **Index ≥ 1000 px container:** index | art | text | modes (modes in a left-ruled column).
* **Index 600–999 px container:** index | art | text, modes under the text.
* **Index < 600 px container:** index + title + a 112 px thumbnail on one line, the description
  hidden, modes as full-width rows below (tap targets ≥ 32 px high, full row width).
* **Index < 340 px container:** 84 px thumbnail and a smaller title so long Georgian names wrap
  between words.
* Phones get a bottom tab bar instead of the header nav.
* At a table the header and tab bar step aside on phones (unchanged behaviour).

## 12. Accessibility

WCAG 2.2 AA is the target. Contrast is measured above. Focus is always a visible 2 px outline in
the current ink. Keyboard reaches every action. The corner index and the art are `aria-hidden`.
Reduced motion is honoured globally. Georgian and English must both hold at 320 px and at 200 %
zoom (320 px rendered in Georgian, the longer of the two; 200 % zoom is still to be checked by hand).

## 13. Acceptance criteria (design contract)

1. Lobby at 1440 / 1024 / 768 / 375 / 320: no horizontal overflow. The hero headline wraps without
   orphans in both languages. Exactly one filled primary in the hero.
2. Every game and mode in the index reaches the same routes as before (`/practice/...`,
   `/games/...`).
3. Category tabs filter the index. The selected tab shows a section-ink rule and `aria-selected`.
4. A table route renders on the dimmer table surface in hearts. Tables, cards and hands look as before.
5. Every page is dark. Each section shows its own ink on the active tab, kicker, page-head bar and
   main button. No dark-on-dark or light-on-light text; every pair passes AA.
6. `pnpm lint`, `typecheck`, `test` and `build` pass, and the bundle budget holds.

## Game tables, cards and boards

The tables keep their own geometry (oval felts, seats, SVG cards, card flights). Their **skin** was
re-dealt in the 2026-12 dark pass so a table reads as the same room as the lobby: the chrome around it
uses the dimmer `table` surface (see *One room, two depths, five suits*) and every colour inside it comes
from the five suit inks.

### In-game skin (2026-12 dark pass)

| Element | Treatment |
| --- | --- |
| Rail | Flat graphite `#1a1f1d` with a `line-strong` border and a 1px inlay line in the table's suit ink (`--inlay`); no leather gradient, stitching or brass |
| Felt | One flat colour + the shared noise texture + inset shading, no radial "lamp". Default green `#13382a`; per game: Durak wine `#361820` (heart inlay), Phurti `#17423a`, Uno, Omaha and sapphire tables navy (diamond inlay) |
| Felt print / labels | Display sans, sentence case, 5% white — no tracked uppercase serif |
| Turn (anyone) | Marigold: seat plate border + inset 3px edge, solid avatar ring, timed ring is a marigold conic sweep. No glow, spin or pulse |
| Your turn chip | Marigold fill, on-accent text, rotated pip; no pulse |
| You | Coral (heart): your name, your score-sheet row tint and heading |
| Just acted | Spade edge + solid ring for a moment (`ACTED_FLASH_MS`) |
| Hand, legal card | Marigold 1.5px ring in place (cards don't jump); hover lifts 22px with a 2.5px marigold ring |
| Chips, tags, dealer button, dice tray, domino rack | Flat fills, `radius-control` corners, no pills; the purple poker chip is now burnt orange `#d0662c` |
| Backgammon | Graphite frame, green leather field, ivory and coral points, ivory/ebony checkers, marigold highlights — all flat fills in `BackgammonDefs` |
| Rules sheet (`BuraRules`) | Each section is dealt the next suit (`.rules-sec`): 3px suit edge and a 14px weight-800 heading in that ink |
| Bura table setup (`.jsetup`) | Rule groups dealt H → D → C → S; legend carries a suit pip; a chosen option fills with 13% of its suit, a suit border and a filled pip |
| Joker table rules (`.jrules`, `jokerSetup.css`) | One quiet sheet: each rule is a row (name left, segmented radio group right; stacked under 560px) on hairlines, the chosen segment in bone like `.seg-pill`. Format, players and premia show; trump and khishti fold under "More rules" (open when a link changed them; closed it lists their values). One-line hints only for premia and khishti; one full-width primary Start |
| Good / bad / warning | Club, danger `#ff5c63`, warning — never raw greens or reds |

`cards.css` and `unoCards.css` are untouched: card faces keep their print colours, and Uno keeps its
four brand colours for its colour tags.

### Where things are

| File                                                       | What                                                                                                                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/src/games/cards.tsx` + `cards.css`               | `PlayingCard` (SVG faces: large corner indices, pip layouts, illustrated court figures, jester jokers, emerald back)                                                  |
| `apps/web/src/games/ui/`                                   | Shared table components: `GameTable`, `GameHud`, `PlayerSeat`, `PlayerHand`, `GameNotification`, `ActionSheet`, `useTrickStage`, card-flight `motion.ts`, `labels.ts` |
| `apps/web/src/games/premium.css`                           | Table, seats, trick cross, declarations, hand fan, score-sheet palette (shared by the boards)                                                                         |
| `apps/web/src/games/jokerBoard.css`, `jokerSheet.css`, `japaneseJoker.css` | Joker last trick, Joker score sheet, Japanese Joker table (loaded with their boards)                                                         |
| `apps/web/src/games/bura.css`                              | Bura stock, trick sets, captured piles, action bar                                                                                                                    |
| `apps/web/src/games/JokerScoreboard.tsx` + `jokerSheet.ts` | Compact and full Joker score sheet (model unit-tested)                                                                                                                |
| `apps/web/src/components/lobby/`                           | `GameLobbyCard`, `LobbyGrid`, card-art scenes built from real `PlayingCard`s                                                                                          |
| `apps/web/src/games/table.css`                             | Shared `GameTable` rails and felts, seats, HUD, and the poker, dominoes and nardi tables                                                                               |

### Cards

- Width is one CSS variable (`--cw`); height is always `1.4 × width`, so cards never distort.
- Role sizes follow the board width (container units) and are capped by the viewport height so the
  whole table fits on screen: `hand` 64–120 px (≈100–118 px on desktop, ≈70 px on phones),
  `trick` 54–104 px, `pile` 44–86 px, `mini` 30 px. Base size rules use `:where()` so a board can
  always override a size without fighting stylesheet order.
- Corner indices are 24% of the card width, so rank and suit stay readable in an overlapping fan.
- Hand order: jokers first, then the trump suit, then the other suits alternating black / red;
  inside a suit highest to lowest (Bura: A, 10, K, Q, J…). Presentation only.

### The hand

`PlayerHand` is an overlapping fan whose overlap is computed in CSS from the hand's own width
(never below a readable step; very long hands scroll horizontally).

| State                           | Look                                                             |
| ------------------------------- | ---------------------------------------------------------------- |
| Your turn, legal card           | marigold ring in place (no lift, so the hand never jumps)        |
| Hover (mouse)                   | lifted 22 px, slightly enlarged, marigold ring, brought to front |
| Not legal now                   | shaded, still readable, not clickable                            |
| Selected (Bura) / armed (touch) | lifted 26 px and brought to the front                            |

Mouse: one click plays a legal card. Touch screens: the first tap lifts the card ("tap again to
play"), the second plays it — the same safety JokerStars uses, without slowing desktop play.

### Tables

- `GameTable`: flat graphite rail with a suit-ink inlay line around a flat felt (see *In-game
  skin*), a faint emblem in the middle. `shape="oval"` for four seats (stadium),
  `shape="duel"` for two players.
- `PlayerSeat`: avatar with a turn ring (a countdown sweep when the server sets a move deadline,
  red under 5 s), dealer chip, name, offline / bot flags, game numbers, face-down card counter.
  The avatar is the anchor for card flights.
- Cards fly from the hand (or the seat) to the felt; a finished trick stays for a moment with the
  winning card outlined in marigold, then sweeps to the winner (`useTrickStage`). Joker and Bura keep
  the last trick of a deal in their views (presentation-only `lastTrick`) so the final trick is
  shown too; Bura's `lastTrick` is redacted exactly like a live trick.
- `GameNotification` slides short messages onto the top rail (trick taken, deal finished,
  bura / var results) — never over cards or controls.
- Decisions that need a choice (joker modes, joker demands) open an `ActionSheet` over the table.

### Joker

- Four seats: you at the bottom, opponents left, top and right. Each seat shows the declaration
  bubble, tricks taken against the declaration (pips), the total in gold and the cards left.
- Centre of the felt: the trick laid in a cross (each card toward its player), the turned trump
  card on the left, the declared-total plaque on the right (`7/9 · შეტენვა −2` / `წაგლეჯვა +1`).
- Declarations are made on the felt: "პასი" and 1…N, the dealer's forbidden value is struck
  through, and the panel shows how much is declared and how much is left to fill.
- **Declared 0 is shown as "პასი"** (`bidLabel` in `ui/labels.ts`) on the bid buttons, seat
  bubbles, compact sheet and full sheet. The engine and the API keep `0`; points of 0 stay `0`.
- Score sheet: a compact panel (a strip above the table; a side panel with the current set on wide
  screens) and a full sheet (all sets, every deal with points, declaration → tricks, set
  subtotals with bonuses, sticky player header and totals, current deal highlighted).

### Japanese Joker

Duel table: each player's five stacks show the covered card peeking out under the open card.
Playable open cards are lifted with a marigold edge and can be played straight from the table; a
card revealed by a flip carries a gold marker; a legend explains open / covered / playable /
revealed. Trump and the trick count (`11 : 7 / 18`) sit beside the duel trick.

### Bura

Three-card: opponent's face-down hand, the stock with the trump card turned crosswise under the
deck, trick sets placed toward each player (the set currently winning is outlined), captured
piles on the seats, the 31 meter when the memory aid is on. Five-card: partner opposite,
opponents left and right with team tags, a team score plaque and the deal value (×1…×6) in the
HUD. Lead / Beat / Throw / Var / Continue / Accept / Raise / Fold live in an action bar between
the table and the hand.


### Responsive layout

Boards are container queries on `.pboard`. Phones (< 640 px of board): the app header and tab bar
step aside at the table (each table bar has its own back button), the HUD is one line, side seats
become compact columns, the declaration panel may extend over the side seats (every bid stays
visible in the score strip). Nothing needs drag; touch targets are ≥ 44 px.

### Motion

Transform / opacity only: deal (staggered), card flights, trick hold-and-sweep, declaration
bubble pop, notices, sheets. The turn ring rotates on the compositor. `prefers-reduced-motion`
and hidden tabs stop all of it (global rules in `styles.css`; flights check it in `motion.ts`).

### JokerStars research (2026-11-26)

Studied as a functional UX reference (not copied): a free "fun" table, classic 4-player Joker.

- Lobby per game with Fun / Rated / Password tabs; mode tiles (Classic, 4 nines, 2 nines) show
  the khishti value and seat-fill icons; clicking a tile queues you.
- Table: four circular avatars around a rounded table, a "bid | taken" chip under each avatar,
  a dealer "D", a countdown ring on the active player; a declaration flashes on the avatar.
- The declaration panel sits in the centre and shows "needed to fill: N"; pass is a dash and the
  dealer's forbidden value is greyed — **adopted** (as "პასი" and the declared plaque).
- The trump card lies face up beside the trick with a running "შეტენვა: N" (under-declared) label —
  **adopted** as the declared-total plaque.
- Trick cards form a cross toward each player; a finished trick flies to the winner as a face-down
  stack — **adopted** with larger cards and a gold winner highlight before the sweep.
- The score sheet is always on the table: per player a declaration and a points column, rows per
  deal, set subtotals in hundreds, failed bids as "---" — **adopted** as the compact + full sheet,
  drawn as a paper ოქმი (ivory paper, ruled lines, red margin): deal cells keep the written points
  (300, 30, −500) with the declaration in the corner, every sum counts in hundreds (3.0, 0.3), erased
  deals are struck through and a premia deal carries a star (owner's request 2026-11-27).
- Cards are small and need tap-to-lift, tap-to-play; a slow player is marked away and a bot takes
  over — **improved**: large cards, single click on desktop, two taps only on touch screens.
