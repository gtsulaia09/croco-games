# Joker (`joker`) — ჯოკერი

Rules as implemented in `packages/game-engine/src/games/joker` (source: owner's handbook, pagat.com, gogo.ge / parabura.ge).

## Players and cards
- 4 players, playing alone (default) or in **pairs** (2 v 2, see below).
- 36 cards (6–A), with the black sixes replaced by two jokers.

## Format (`ruleset`)
- **Standard**: 24 deals in four pulkas: 1→8 cards, four 9-card deals, 8→1 cards, four 9-card deals.
- **Nines (ცხრიანები)**: 16 deals, four pulkas of four 9-card deals.

## Trump
- In 1–8-card deals the next card of the pack is turned up. A turned joker means no trump (ბეზი).
- In 9-card deals, `nineTrump: "choose"` (default): the player after the dealer sees 3 cards and declares a suit or ბეზი. With `"lastCard"`, the dealer's last card shows trump.

## Bidding
- Bidding starts from the dealer's left. The dealer bids last and may not make the total of the bids equal the number of cards (`dealer_bid_forbidden`).

## Play
- Follow suit. Without it, trump. Otherwise play any card. A joker may always be played.
- **Led joker**:
  - **მაღალი** + a suit: the others must give their highest card of that suit. The joker takes the trick unless it is trumped (when the named suit is not trump and `ledJokerTrumped: "trumpWins"`, the default).
  - **წაიყვანოს** + a suit: the highest card of that suit takes the trick.
- **Following joker**: **მოჯოკვრა** takes the trick (a later high joker beats an earlier one), **გატანება** goes low.

## Scoring (per player)
- Exact bid k: 50k + 50.
- Bid 0 and took 0: 50.
- Bid and took every trick: 100 × cards.
- Missed bid: 10 × tricks taken.
- **ხიშტი** (`hist`), for a bid ≥ 1 with no tricks taken: −100 × cards (default), or a fixed −100 / −200 / −300 / −500.
- **პრემია** (`setBonus`): a player who makes every bid of a pulka adds their best deal of that pulka. Every other player loses one deal of it: their last scoring deal (`eraseLast`, default) or their highest (`eraseHighest`, ბოლო არ იშლება). With `eraseHighest` the pulka's last deal is never erased: the highest is chosen among the earlier deals, and if only the last deal scored, nothing is erased (owner's rule, 2026-12-08). The erased deal is chosen by the engine, the same way for people and bots.

## Pairs (`pairs`, default off)
- Partners sit opposite each other: seats 0 + 2 (Team A) against seats 1 + 3 (Team B). `teams()` returns `[0, 1, 0, 1]`.
- **Every rule stays per player**: bids, the dealer restriction, ხიშტი, premia and erasures are scored for each player exactly as in the individual game.
- **Team score** = the sum of the two partners' totals. The view exposes it as `teams` / `teamTotals`, and the score sheet and table show team totals and partners.
- **Result**: placements are by team. Both partners get their team's placement: the higher team total is 1st, the other 2nd. Equal team totals place everyone 1st. `outcome.scores` stay the per-player totals.

## Ambiguities and interpretations
- **Pairs scoring**: team score = the partners' sum, and no rule changes (owner's decision). Partners do not see each other's cards, and premia and erasures are not shared.
- **Pairs tie**: both teams share 1st place.
- **Last trick**: any player or spectator can open the last trick taken (the four cards in play order, how a joker was played and who took it). Presentation only, from the public view.
- **Score sheet (ოქმი)**: a deal's cell shows the points as written (300, 30, −500) with the bid in its corner; sums are shown in hundreds (300 → 3.0). Erased deals are struck through and a premia deal carries a star. Presentation only: the engine keeps whole points.
- **House rules vs pagat.com**: pagat's base game has no ხიშტი (a failed bid with no trick scores 0, `hist: "none"`), and its premia only adds the best deal without erasing others (`setBonus: "simple"`); its nine-card trump is the dealer's last card (`nineTrump: "lastCard"`). The defaults here (−100 × cards, erase-last, declared trump) are the owner's table rules. See `docs/games/RULES_AUDIT.md`.
