# Erti (ერთი) — rules as implemented

Engine: `packages/game-engine/src/games/uno/` (game type `uno`). Board: `apps/web/src/games/UnoBoard.tsx`.
A shedding card game for 2–10 players with an original deck and look; the player-facing name is
**Erti** and the last-card call is **"Erti!"**. The internal id is `uno` everywhere (catalog, engine,
registry, migration `0009_uno.sql`, routes, i18n keys).

## Room options (`config`)

| Option | Values | Default | Notes |
| --- | --- | --- | --- |
| `mode` | `classic` / `teams` / `elimination` | `classic` | `teams` needs exactly 4 players (seats 0+2 v 1+3) |
| `target` | 100 / 200 / 300 / 500 | 500 | game target (classic, teams) or knockout total (elimination) |
| `specialWild` | `none` / `swap` / `shuffle` | `none` | adds one Swap Hands or one Shuffle Hands wild |
| `customWild` | `none` / `draw3` / `allDraw2` / `skip` | `none` | adds Customizable wilds with the agreed house rule |
| `customCount` | 1 / 2 / 3 | 3 | how many Customizable wilds |

With every optional option at `none` the game is **Classic**: exactly the 108-card deck below.
`create` rejects any other player count; unknown option keys are rejected by the room.

## Deck (108 cards)

- Four colours (red, yellow, green, blue), each: one 0, two each of 1–9, two Skip, two Reverse,
  two Draw Two (25 per colour).
- Four Wild and four Wild Draw Four.
- Optional newer wilds (never in Classic): Swap Hands (1), Shuffle Hands (1), Customizable (1–3).

Card ids: `R7-2`, `GS-1` (skip), `BR-2` (reverse), `YD-1` (draw two), `W-n`, `W4-n`, `WS-1`, `WH-1`, `WC-1..3`.

## Deal and opening card

- The dealer is random in round 1, then moves one seat clockwise (skipping knocked-out players).
- Seven cards each; the next card is turned up to start the discard pile.
- Opening card effects: Wild Draw Four → returned to the pile, reshuffled, a new card turned.
  Skip → the first player is skipped. Reverse → the dealer starts and play runs counter-clockwise
  (with two players it acts as Skip). Draw Two → the first player draws 2 and is skipped.
  Wild (and Shuffle Hands / Customizable as opening card) → the first player chooses the colour,
  then plays. Swap Hands → the first player chooses the colour and must swap hands with someone.

## A turn

- Play one card that matches the top card by colour, number or symbol, or any wild.
- No stacking: a Draw Two / Draw Four cannot be answered with another draw card.
- Otherwise draw one card. If it is playable it may be played at once (`play` with that card) or
  kept (`keep`); any other card ends the turn. You may also draw while holding a playable card.
- Wild Draw Four is legal only when you hold no card of the current colour (numbers / symbols of
  other colours and other wilds do not count). An illegal one is still accepted and can be challenged.
- When the draw pile is empty the discard pile, except its top card, is reshuffled into a new one.

## Action cards

| Card | Effect |
| --- | --- |
| Skip | next player loses their turn |
| Reverse | direction flips; with 2 players it acts as Skip |
| Draw Two | next player draws 2 and loses their turn |
| Wild | player names the colour |
| Wild Draw Four | colour named; next player may **challenge** or accept (draw 4, lose turn) |
| Swap Hands | colour named; player swaps whole hands with a chosen opponent |
| Shuffle Hands | colour named; every hand is gathered, shuffled and dealt out starting left of the player |
| Customizable | colour named, then the house rule: `draw3` next draws 3 and is skipped; `allDraw2` every opponent draws 2; `skip` next is skipped; `none` plain wild |

### Wild Draw Four challenge

The challenged player's hand is shown to the challenger only (and stays in their own view; others see
just the outcome). Illegal play → the player of the Draw Four draws 4 instead and the challenger
takes their normal turn. Legal play → the challenger draws 6 and loses the turn. The named colour stands.

## "Erti!" — the last-card call

- A player who goes down to one card should call. The call can be armed with the play itself
  (`play` with `uno: true`) or made afterwards with `uno` while still exposed.
- An exposed player (one card, no call) can be caught by any other active player (`catch`) until the
  next player takes a turn action; the caught player draws 2. Calling late, before being caught, is
  allowed (interpretation: the rules penalise only being caught).
- After Swap / Shuffle Hands every resulting one-card hand counts as announced.

## Round end and scoring

A round ends when a player plays their last card. A final Draw Two / Draw Four is still applied
(the victim draws before scoring). Card values: numbers face value, Skip / Reverse / Draw Two 20,
Wild / Wild Draw Four 50, Swap Hands / Shuffle Hands / Customizable 40.

- **Classic:** the round winner scores the sum of every opponent's hand; first to `target` wins.
- **Teams (4 players, 2 v 2):** when one partner goes out, both partners score the opponents' hands;
  first side to `target` wins.
- **Elimination:** everyone except the round winner scores their own hand (penalty points); a player
  whose total reaches `target` is knocked out. The last player standing wins; placings rank later
  knockouts higher, then lower totals.

## Platform behaviour

- Server-authoritative (`RoomDO` generic path): actors are the player to move plus, while someone is
  exposed, every other active player (for `catch`) and the exposed player (for a late call).
- Each seat's view contains only its own hand; opponents show card counts. Deck order never leaves
  the server.
- Turn timeout plays a safe legal action: best colour for a pending choice, accept a Draw Four,
  keep a drawn card, otherwise draw and keep.
- Bots (easy / normal / hard) call, catch, challenge and choose colours heuristically; easy bots
  sometimes forget to call.
