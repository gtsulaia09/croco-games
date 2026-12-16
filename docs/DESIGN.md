# Corpo Games — Design System: "Minankari" (2026-12 redesign)

This document is the source of truth for the platform's visual system. The first half covers the
platform chrome (lobby, rules, practice, rooms, social, settings, admin, sign-in). The second half
covers the game tables, cards and boards, which keep their own material language.

## 1. Creative direction record

**Selection mode:** owner-directed. The owner asked for a full redesign on a new branch. Their
standing exclusions still hold: dark everywhere with many colours; no purple, violet, indigo,
lavender or neon; no gradients, glow, glass, pills or uniform big radii; no beige editorial look and
no oversized serif; no new dependencies; CSS-only motion; WCAG AA; 320 px phones; Georgian is the
default locale.

| Factor | Observation | Decision it drives |
|---|---|---|
| Audience | Georgian players first, English second; phones and old PCs. | Mkhedruli must look made for the page, not fallen back to. Small payload. |
| Local craft | **Minankari**, Georgian cloisonné enamel: thin gold wire soldered into cells, each cell filled with one flat, opaque enamel colour on a deep ground. | The visual system. Structure is gold wire; colour lives in cells; colours are flat (enamel is never a gradient). |
| Product truth | Card players read four suit colours. | The four enamel inks are the four suits. Every game and every section is "dealt" one. |
| Real assets | Every card, domino and board is drawn by the product. No photos. | The cards stay the brightest objects; the chrome is quiet lapis and wire. |
| Budget | CSP `'self'`, no new deps. | Two self-hosted variable fonts (OFL), CSS only. |

**Visual thesis.** A lapis-blue ground set with gilt wire. The game index is a cloisonné panel: each
game is one enamel cell, the wire showing through 1 px gaps. Four enamel inks (coral, turquoise,
green, ivory) plus marigold for the live action. Condensed heavy type stands like lettering on a
panel.

### Directions considered

| Direction | Verdict |
|---|---|
| **A. Minankari** (lapis + gilt wire + four enamels; cloisonné mosaic; condensed type) | **Chosen**: comes from Georgian craft, gives colour a structure, flat by nature (no gradient temptation). |
| B. Four-Colour Deck, After Dark (the previous design) | Replaced: graphite + ruled list read as a generic dark dashboard; owner asked for a full redesign. |
| C. Felt room (green baize, brass) | Rejected: one colour everywhere; tables stop standing out; a stock "casino" look. |

**Bounded influence:** enamel is used only for colour cells (game cells, section ink, the band under
the hero, the page-head mark, bullets on the rules page). Everything else is lapis and wire.

## 2. Brand personality

Sociable, local, evening. A table among friends, not a casino. Heavy condensed lettering, plain
copy, colour that always means something (a suit, a section, a state).

## 3. One room, two depths, five inks

* **Room (`:root`)**: every page is dark lapis. `color-scheme: dark`.
* **Table (`[data-surface="table"]`)**: around a game table the room dims one more step, so the
  felt and cards are the brightest things. Animated over 240 ms (instant with reduced motion).
* **Sections (`data-section`, set by `AppShell` from the route):** each part of the app is dealt one
  ink; it becomes `--color-primary` there (main button, active nav cell, kicker, page-head mark).

| Section | Routes | Ink |
|---|---|---|
| hearts | `/`, `/games/*`, `/room/*`, `/login` | coral `#f0583f` |
| diamonds | `/practice*`, `/settings`, `/setup`, `/verify` | turquoise `#2ec4c4` |
| clubs | `/friends`, `/invite`, `/admin*` | green `#7cc45a` |
| gold | `/leaderboards`, `/notifications`, `/rules*` | marigold `#e2b54f` |

Spades (ivory `#f1e9d8`) is the fourth enamel of the band and the index; it isn't dealt to a section.

## 4. Colour tokens (`apps/web/src/styles.css`)

| Token | Value | Use |
|---|---|---|
| `--color-bg` / `-elevated` | `#0b1220` / `#0f1828` | page / header and dock |
| `--color-surface` / `-2` / `-3` | `#121c2d` / `#17233a` / `#080e19` | cells and sheets / hover / wells |
| `--color-line` / `-strong` | `#1e2a40` / `#2d3c58` | neutral rules |
| `--color-wire` / `-hi` | `#c9a45c` / `#e3c47e` | gold wire: active and hover edges, focus ring (hi), bullets, picker selection |
| `--color-wire-mid` | `#8a7448` | outline-button borders (3.8:1 on surface) |
| `--color-wire-dim` | `#4e4535` | resting wire: cell edges, header and dock rules (decorative, never the only cue) |
| `--color-control-line` | `#56698a` | input borders (3.1:1 on surface) |
| `--color-heart` | `#f0583f` | coral enamel, default primary |
| `--color-diamond` | `#2ec4c4` | turquoise enamel, info |
| `--color-club` | `#7cc45a` | green enamel, success / online |
| `--color-spade` | `#f1e9d8` | ivory enamel, text |
| `--color-marigold` | `#e2b54f` | live action (`.btn-gold`), gold, house-rule notes |
| `--color-on-accent` | `#0b1220` | text on any filled ink |
| `--color-text` / `-2` / `muted` | `#f1e9d8` / `#c3c7cf` / `#8e98aa` | text |
| `--color-danger` | `#ff6464` | errors |

**Contrast (WCAG relative luminance), on bg / on surface:** text 15.5 / 14.1, text-2 11.0 / 10.1,
muted 6.4 / 5.9, coral 5.5 / 5.0, turquoise 8.7 / 8.0, green 8.8 / 8.1, marigold 9.8 / 8.9, wire
8.0 / 7.3, danger 6.5 / 5.9. Dark label text on each filled ink: 5.5 (coral) to 9.8 (marigold).

## 5. Typography

Two variable families, self-hosted (SIL OFL, `apps/web/src/fonts/OFL.txt`):
**Archivo** (latin + latin-ext, weight 100–900, width 62–125 %) and **Noto Sans Georgian** (weight
100–900, width 62.5–100 %). Both have a width axis, so Latin and Mkhedruli condense together.

| Role | Setting |
|---|---|
| Hero | Archivo 850 at width 64 %, `clamp(2.6rem, 1.4rem + 4.6vw, 5.4rem)`, line-height 0.94, max 13ch. Georgian: width 76 %, `clamp(2.05rem, 1.2rem + 3.4vw, 4rem)`, line-height 1.1 |
| Page title (h1) | width 72 %, `clamp(1.9rem, 1.35rem + 2vw, 2.9rem)`, line-height 1 (ka width 82 %) |
| Game name in the index | 850 at width 68 % (ka 80 %) |
| Rules headings | 800 at width 74 % (ka 86 %) |
| Body / UI | normal width, 15–15.5 px body, 13–14 px UI; ka line-height 1.6 |
| Numerals | same family, `tabular-nums` everywhere (no monospace face) |

Plus Jakarta Sans and JetBrains Mono were removed with their files.

## 6. Geometry

* **Wire, not boxes.** Structure is 1 px gold wire (gaps in a grid or `box-shadow: 0 0 0 1px`).
  Radii: panels 1 px, controls 2 px, cards 3 px. No pills (avatars and status dots are the only
  circles).
* **Cells are flat.** One colour per cell; no gradients, no glow.

## 7. Spacing and grid

4 px base; content measure 1280 px with 14 / 24 px gutters. The rules page reads in one column of
at most 68ch.

## 8. Signature motifs

* **The cloisonné index.** The game list is a mosaic of enamel cells in wire: 1 column under a
  560 px container, 2 from 560, 3 from 900. With the *All* filter, the first and the last game span
  two cells and lay their felt beside the words. Each cell carries a corner index (rank over suit)
  in its enamel, a 4 px enamel strip under its felt, and its modes at the bottom. Hover or focus
  lifts the cell's wire to full gold and fans the art cards.
* **The enamel band.** The hero stands on a gold-wired band of four enamel cells: coral, turquoise,
  green, ivory.
* **Page-head mark.** Every page head ends on a wire rule with a small gilt bar holding three enamel
  cells (section ink, turquoise, green).
* **Active nav cell.** The active desktop tab sits on a 3 px enamel bar with a wire line above it.

## 9. Components

| Component | Default | Hover | Focus-visible |
|---|---|---|---|
| `.btn-primary` | section ink fill, dark text, wire border + inset bg line (a set stone) | lighter ink, wire-hi border | 2 px wire-hi outline |
| `.btn-gold` | marigold fill, wire-hi border | lighter | same |
| `.btn-secondary` | surface fill, wire-mid border | wire border, surface-2 | same |
| `.input` | surface, control-line border | — | wire border |
| `.rule-tabs` | wire-dim base rule; selected tab has a 3 px section-ink rule | | |
| `.rules-picker` | game names as cells in a wire strip; current game filled with wire, dark text | surface-hover | outline |
| `.rules-note` | house-rule note: surface, 3 px marigold edge, marigold label | | |

## 10. Motion

Unchanged from the previous system: table dim 240 ms, card fan 280 ms on hover/focus, hero spread
settle on first paint, 160 ms page fade, cell wire transition 160 ms. No scroll reveals, no
continuous motion; reduced motion honoured globally.

## 11. Responsive rules

The hero follows the viewport; the game index follows its own width (`deck` container), because
signed in it shares the row with the friends sidebar. Cells that span two columns switch to a
side-by-side layout from a 600 px cell width (`entry` container). The rules page shows its contents
list as a sticky column from 1024 px and as a wrapped row above the text below that. Phones keep
the bottom tab bar (the rules page is reached from each game's cell).

## 12. Accessibility

WCAG 2.2 AA. Contrast measured above. Focus is a visible 2 px wire-hi outline. The corner index and
the art are `aria-hidden`; each cell's *How to play* link names its game. Georgian and English must
hold at 320 px and 200 % zoom (to be checked by hand on this redesign).

## 13. Acceptance criteria (design contract)

1. Lobby at 1440 / 1024 / 768 / 375 / 320: no horizontal overflow in either language.
2. Every game and mode reaches the same routes as before; every game has a How to play link.
3. Category tabs filter the mosaic; spanning cells only with *All*.
4. Tables, cards and hands look as before apart from the lapis rail.
5. Each section shows its own ink; every text pair passes AA.
6. `pnpm lint`, `typecheck`, `test`, `build`, security checks and the bundle budget pass.

## Game tables, cards and boards

The tables keep their own geometry (oval felts, seats, SVG cards, card flights). Their **skin** was
re-dealt in the 2026-12 dark pass so a table reads as the same room as the lobby: the chrome around it
uses the dimmer `table` surface (see *One room, two depths, five suits*) and every colour inside it comes
from the five suit inks.

### In-game skin (2026-12 dark pass)

| Element | Treatment |
| --- | --- |
| Rail | Flat lapis `#142035` with a `line-strong` border and a 1px inlay line in the table's suit ink (`--inlay`); no leather gradient, stitching or brass |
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
| Table rules sheet (`RulesSheet.tsx` + `rulesSheet.css`, `.rsheet`), Joker and Bura | One quiet sheet: each rule is a row (name left, segmented radio group or square switch right; stacked under 560px) on hairlines, the chosen segment and an "on" switch in bone like `.seg-pill`. Everyday rules show (Joker: format, players, premia; Bura: table, match length, game type); the rest fold under "More rules", which opens when a link changed them and, closed, lists what is set. One-line hints only where a choice needs one; one full-width primary Start |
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

- `GameTable`: flat lapis rail with a suit-ink inlay line around a flat felt (see *In-game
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
