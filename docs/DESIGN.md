# Design: Quiet Table

The site is a place to pick a game and sit down at it. The interface should stay out of the way:
calm surfaces, clear hierarchy, one action colour, and nothing that moves unless you asked it to.
The game tables themselves keep their felt and stay dark in both modes.

Tokens live in `apps/web/src/styles.css` (`@theme` for dark, `:root[data-theme="light"]` and the
`prefers-color-scheme: light` block for light, `[data-surface="table"]` for the tables).

## Principles

1. **Function first.** Every screen answers one question (which game, how to play, who is winning).
   Decoration that does not help answer it is left out.
2. **One action colour.** Green (`--color-primary`) means "start playing". Marigold marks a live
   game you can return to. Everything else is neutral.
3. **Progressive disclosure.** A game tile shows the default mode's Play and Practice buttons and a
   link to the rules. Other modes sit in a `<details>` ("All modes (n)") until opened.
4. **Solid under text, glass only when floating.** Only the sticky header and the phone tab bar
   are translucent (`backdrop-filter: blur(16px)`, behind `@supports`). Panels, tiles, tables and
   dialogs that hold text are solid.
5. **Motion answers a person.** Hover and open states use opacity and transform only, at 150–200ms.
   `prefers-reduced-motion` turns them off globally.

## Colour tokens

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--color-bg` | `#16181b` | `#f6f6f3` | Page |
| `--color-surface` | `#1f2226` | `#ffffff` | Tiles, sheets, inputs |
| `--color-surface-2` | `#262a2f` | `#f0f0ec` | Hover, secondary fills |
| `--color-line` | `#2d3137` | `#dcdcd6` | Borders, dividers |
| `--color-line-strong` | `#3b4047` | `#c7c7c0` | Hovered borders |
| `--color-control-line` | `#6b727b` | `#7d838c` | Input and button outlines (3:1+) |
| `--color-text` | `#ecebe6` | `#1b1d20` | Body text, headings |
| `--color-text-2` | `#b5b9bf` | `#4a4f57` | Secondary text |
| `--color-muted` | `#8d939b` | `#646a73` | Captions, counts |
| `--color-primary` | `#4cbf7a` | `#1d7f47` | Play buttons, focus, active tab |
| `--color-marigold` | `#e3b341` | `#946500` | Live game, ratings |
| `--color-heart` | `#ef6259` | `#c8382f` | Red suits, errors on cards |

No pure black is used in dark mode; the darkest surface is `#121417`.

### Contrast (WCAG 2.2, measured on `--color-surface`)

| Pair | Dark | Light |
| --- | --- | --- |
| text | 13.4:1 | 16.9:1 |
| text-2 | 8.1:1 | 8.2:1 |
| muted | 5.2:1 | 5.5:1 |
| marigold | 8.2:1 | 5.1:1 |
| heart | 5.0:1 | 5.2:1 |
| primary (as text) | 6.9:1 | 5.0:1 |
| label on primary button | 8.1:1 | 5.0:1 |
| control outline | 3.3:1 | 3.8:1 |

## Type

- **Archivo** (variable, normal width) for Latin UI and headings. Headings 700, tracking −0.015em.
- **Noto Sans Georgian** for mkhedruli, with no negative tracking and a taller line height.
- **JetBrains Mono** for numbers and data: ratings, scores, player counts, tab counts, mode notes.
  `.font-mono` also sets `tabular-nums`.
- Sizes use `clamp()`; the hero title is `clamp(1.9rem, 1.35rem + 2.2vw, 3.1rem)`.
- All three are self-hosted (`apps/web/src/fonts`, SIL OFL, licences in `OFL.txt`) because the CSP
  allows only `'self'`.

## Layout

- Home: a short hero (title, one sentence, Play Joker, Practice, players online), then the game
  grid with category tabs.
- Game grid: `.lobby-catalog` is a size container. One column on narrow widths, then
  `repeat(auto-fill, minmax(272px, 1fr))`. Every tile has the same structure, 8px radius and a
  1px line border.
- Rules: a pill row of games, a contents list (sticky on wide screens), and one reading column of
  68ch at most.

## Accessibility

- Visible `:focus-visible` rings on every control.
- Landmarks: header with nav, `main`, and the phone tab bar as a nav.
- Targets: small buttons are 32px with a pointer, 44px on touch (`@media (pointer: coarse)`), as are
  tabs, rule pills and the tile links (Practice, Rules, Modes).
- Icon-only buttons (theme, notifications) carry `aria-label` text in both languages.

## Light and dark

The site follows the system setting until the person picks one with the sun/moon button in the
header. The choice is stored in `localStorage` (`corpo:theme`) and applied as `<html data-theme>`
before the first render (`lib/theme.ts`). Game tables (`data-surface="table"`) always use the dark
token set.

## Games shown

Mafia was removed from the site on 2026-12-16: no lobby tile, rules page or practice/room route
(`HIDDEN_GAMES` in `lib/availability.ts`). Its engine and server code are untouched, so it can be
brought back by emptying that list.

## Information levels

Every screen sorts what it shows into three levels (2026-12-17 pass):

1. **Always visible**: what the next decision needs. Lobby: the game tiles (art, name, one format
   line). Rooms: the list, Create room, Join with code. In a game: the table, whose turn, your
   hand and your actions.
2. **When it applies**: shown only in that state. Return to game (only with a running table), the
   reconnecting line (only while reconnecting), pre-actions (only while waiting).
3. **On demand**: a game's modes (a popover from the tile), the online-players list (folded to a
   count), room options with defaults ("More settings" in Create room), rarely changed table rules
   ("More rules" in the practice setup), and the poker hand ranking (a window from the best-hand
   button).

Removed from view: the lobby's lead paragraph and fixed "Play Joker" button (the grid is the call
to action), tile descriptions and leader lines (the rules and leaderboard pages hold them), the
rooms page's description and call-to-action panel, the seven room filter pills (now one select),
and the green "online" chip in the room bar.

Each game has one header. The board's status (whose turn, the timer and the game facts such as
blinds or trump) is drawn inside the page bar, between the game name and the bar's buttons, by a
portal (`games/ui/GameBarSlot.tsx`); on narrow bars it takes the bar's second row.

The modes popover uses the Popover API (top layer, light dismiss, Esc) with no JavaScript state.
Anchor positioning and view transitions were left out: the popover is centred, which suits phones,
and route animations would add motion without helping anyone choose.

## Poker table (Hold'em and Omaha)

The poker board lives in `apps/web/src/games/poker/` and draws only what the server sends: the
engine decides every amount, every legal action and the pot-limit maximum.

- **Felt:** after the poker UI kit the user chose in Figma: a green felt (`--pk-felt` #1f5c2e)
  in a wooden rim, with one thin inlay line. Controls and seat plates are charcoal (#24242c on
  #1b1b20) and the one accent is orange (`--pk-accent` #f8961a, flat, on the main button, the
  chosen preset and the acting seat). The table uses flat colours only, with no gradients. The kit's logos, avatars and card art are not
  used; cards, chips and avatars stay our own.
- **Shape:** `pickShape` chooses a wide table (aspect 1.85) or a tall one (0.78) by which gives the
  felt more area. The betting panel always sits under the table, under the hero's cards, and is
  kept short (three columns on wide screens) so the felt keeps its height. Seat, bet and
  dealer-button positions come from `tableLayout(n, shape, holeCards)` for 2 to 10 seats, and the
  tests check that no two boxes overlap and none leaves the felt.
- **Seats:** the hero always sits at the bottom with their cards on their own seat. Cards are
  sized from the felt width: the hero's hand largest (9.2cqw), then the board (8cqw), then
  opponents' backs (6cqw). The hero's cards stand above the name plate and never cover it; a
  folded hero's cards turn grey and faint. Each seat is a
  round avatar with an orange ring overlapping a translucent pill with the name and stack; seats on
  the right half mirror so the avatar faces outwards, and the cards fan above the pill. Status tags
  hang under the avatar, the turn clock is a ring that drains around it, and blinds are a corner
  badge. Each state has
  an icon and a word as well as a colour (Fold, All-in, Out, Offline, Bot, Time to act, winner).
- **Betting panel:** the chance to win, the best-hand button and to-call, then sizing, then
  actions (44px tall). The panel is at least 600px wide where there is room, so it keeps one
  short row of three columns. The chance to win is an estimate in the browser (`equity.ts`): it deals the
  unseen cards at random against the players still in the hand, a few thousand times, and updates
  on the flop, turn and river. It uses only your cards and the board, never anything hidden. The
  best-hand button names the hand and opens a window with the five cards and the hand ranking. While waiting it shrinks to
  the hint and the pre-action toggles; a player who is out of chips gets no panel. Presets: Min, ½, ⅔ and ¾ Pot, Pot, All-in. A send locks the panel until
  the server answers.
- **Hand result:** a banner on the felt says who won, how much and the hand with the ranks that
  decide it ("Flush, Ace high", "Two pair, Kings and Sevens"). Your own win takes the orange fill
  ("You won +340") and a larger "+amount" under your avatar. The winning five stay lit on the board
  and in the winner's hand, the rest dim, the five are repeated as hand + board, and a line names
  the best losing hand ("Beaten: …"). Split pots and side pots are listed per winner.
- **Motion:** deal and flop staggers, turn and river flips, bets sliding in, the sweep to the pot
  and the award to the winner. The device's reduced-motion setting, or a stored "Reduced" choice,
  removes movement but keeps every state visible. The drawer with hand history and table settings
  was removed.
