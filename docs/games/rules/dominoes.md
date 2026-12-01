# Dominoes (28 tiles), rules as implemented

Engine: `packages/game-engine/src/games/dominoes/index.ts` (tests: `dominoes.test.ts`).
Source of truth: `game-rulesPrompt.md`, "Domino (28-Tile Game)" and the audit task that follows it.

## Table settings
| Setting | Values | Default |
|---|---|---|
| Match target (`target`) | 75, 175, 255, 355 | 175 |
| Number of hands (`hands`) | 1, 2, 3 | 3 |
| Game type (`gameType`) | `normal`, `partyDavi` | `normal` |

The old options `variant` ("block", meaning no bazaar) and `scoreLimit` (50–500) are gone. Old saved tables
still parse: those keys are accepted and ignored. In a game saved mid-match under the old rules, the old
`scoreLimit` becomes the next target at or above it.

## Tiles and the deal
- There are 28 unique tiles, 0-0 to 6-6. A tile's id is the string `"a-b"` with a ≤ b. Its values are
  read from the id, never from where it sits in an array. There are seven doubles and 168 pips in all.
- At the start of every hand the tiles are shuffled with the server RNG. Each player gets 7 tiles and
  the other 14 go face down into the bazaar (ბაზარი).
- Hidden information: a player's view holds only their own hand. The opponent's hand and the bazaar
  appear only as counts. A `draw` event never names the tile. Both hands are shown only in the
  `round_end` event, once the hand is over. The bazaar is never shown.

## Who starts
- Hand 1: the player with the highest double (6-6 > 5-5 > … > 0-0) starts and must lead that double.
- If nobody was dealt a double, the highest-pip tile starts instead. On equal pips, the tile with the
  higher half wins (3-6 beats 4-5). This is an interpretation.
- Later hands: the winner of the previous hand starts with any tile. After a blocked hand, the
  blocker (სტავკიორი) starts, even when the other player received the riba points.

## Placing tiles
- A tile goes on an open end only when one of its halves matches that end. The tile is turned so the
  matching half touches the chain, and its other half becomes the new open end.
- The first double played in a hand is the stavka (spinner). It lies across the line; its two more
  ends, up and down, open only after **both of its sides in the line have been played on** (All
  Fives, pagat.com — the owner chose standard All Fives counting on 2026-12-01).
- After each move, if the open ends add up to a multiple of 5, the player who moved scores that many
  points at once (All Fives). Counting:
  - every end counts its open number; a **double lying at an end counts both halves** (a later 4-4
    at the end of the line counts 8);
  - the stavka counts both halves while one of its sides is still open; **once both sides are
    covered it no longer counts**, and its up / down arms count only after a tile is played on them;
  - a lone opening tile counts both ends (6-4 → 10, 5-5 → 10).
  Examples: 3 | 5-5 | 2 with empty arms scores 5; 2 … 4-4 scores 10. These points go into the match
  score and also show as "hand points".
- The server checks every move: it must be your turn, you must hold the tile, the tile must fit the
  end you chose, and a tile cannot be played twice. A stale or duplicate action is rejected.

## The bazaar
- **Kept from the existing game:** if no tile in your hand fits, you draw one face-down tile, the top of
  the shuffled stack, and keep drawing until a tile fits. The last two bazaar tiles are never drawn.
  If you cannot draw, you pass.
- You cannot draw while you hold a tile that fits, out of turn, or from an empty bazaar (or one that
  has only the two protected tiles left).

## End of a hand: last tile
- The player who lays their last tile wins the hand. They receive the opponent's remaining pips,
  rounded **up** to the next multiple of 5 (`roundHandPoints`, set by `ROUNDING = { step: 5, mode: "ceil" }`):
  0→0, 1→5, 4→5, 5→5, 6→10, 9→10, 10→10, 11→15.
- Pusta-pusta (პუსტა-პუსტა): if the opponent's only remaining tile is 0-0, the winner gets 10. When 0-0
  is held with other tiles, the hand is scored normally.
- Party Davi multiplies this award by the current value.

## Blocked hand: riba (რიბა)
After every move, the riba resolver (`ribaCheck`) asks whether play can go on. It looks at both hands
and at the drawable part of the bazaar. The two protected tiles can never be drawn, so a tile there
cannot continue the game. A double never changes an open end.
- If some non-double fits, in a hand or in the drawable bazaar, play goes on normally.
- If only doubles held by players fit, the hand is in "riba with doubles". Only those doubles may be
  played and nobody draws. The opponent of the player who just moved plays first if they hold one;
  otherwise the player who just moved plays it again. If laying such a double empties the hand, it is
  an ordinary last-tile win.
- If nothing in either hand fits, the hand is blocked. This is a separate state (`lastRound.blocked`,
  `kind: "riba"`) and is never treated as a normal win.

The blocker is the player who laid the tile that left only doubles, or that closed the game. Laying a
required double never makes someone the blocker. The scenarios are worked out in `ribaScore` and
stored in `lastRound.riba.scenarios`:
1. **Nobody can move.** The player with fewer remaining pips receives the opponent's pips, rounded up
   (× the Party Davi value).
2. **Equal pips.** Nobody scores now. Both players' pips are added together and rounded up, and that
   total goes into the riba pot. The winner of the next hand that has a winner gets the pot once, on
   top of that hand's points. A later riba receiver also counts as that winner. If the next riba is
   tied again, its total is added to the pot.
3. **Only bazaar doubles could continue.** The hand is closed at once, nobody draws, and it is scored
   as in 1 or 2.
4. **The blocker holds the required double.** The opponent does not draw. The blocker lays the
   double, then the hand is scored.
5. **The other player holds the required double.** They lay it, but the blocker stays the same.

More than one scenario can apply at once, for example `[4, 5]` when both players held a required
double, or `[2, 3]`.

A blocked hand never ends the match, even if someone has passed the target. It does not end the match
even when it is the last of the N hands. The next hand is dealt, and the blocker starts it.

## The match
`matchDecision` runs after each hand that is not blocked:
- A single leader at or above the target wins the match.
- Otherwise, once N hands (the setting) have been played, the leader wins.
- If the scores are tied, extra hands are played until the tie breaks. The display then shows
  "Hand n (extra)".
- **Kept from the existing game:** if a player's fives during an open hand take them to the target and
  they are strictly ahead, the match ends at once (`kind: "target"`). This check is skipped while the
  hand is blocked or in "riba with doubles". If a riba pot is still waiting at that moment, nobody gets it.

## Party Davi (პარტია დავი)
- This exists only when `gameType` is `partyDavi`. In a normal game, an `offer` is rejected with `davi_not_enabled`.
- On your own turn, during normal play, you may offer the next value. The values go in strict order:
  davi (დავი) ×2, se (სე) ×3, chari (ჩარი) ×4, fanji (ფანჯი) ×5, shashi (შაში) ×6.
- The opponent must answer. **Accept** sets the value and gives the acceptor the right to make the next
  offer (on their own turn). **Refuse** loses the whole match: the player who offered wins (`endReason: "refusal"`).
- The value multiplies the hand's end award (last tile, pusta-pusta or riba points). It resets to 1
  for each new hand.

## Clock and timeouts
`clock()` gives 30 s per turn plus a 120 s bank per player for the whole match (2 min 30 s in all), as
the room enforces it. There is no forfeit rule. When the time runs out, the room plays
`timeoutAction`:
- with an offer waiting, it accepts;
- otherwise it draws or passes;
- otherwise it plays a random legal tile.

It never offers and never refuses.

## Ambiguities and interpretations
- **No double dealt:** the highest-pip tile starts, with ties going to the tile with the higher half.
- **Drawing:** the existing rule is kept: draw until a tile fits, with the last two tiles protected.
  The draw takes the top of a stack shuffled on the server, so the player cannot pick a tile.
- **Rounding:** "rounded up to the next 5-point increment" is read as rounding up to a multiple of 5.
  The old game rounded a domino award to the *nearest* 5; that is now rounding up as well. The rounding
  can be configured in `ROUNDING`.
- **In-play fives and the stavka** are not in the spec; since 2026-12-01 they follow standard All
  Fives (pagat.com "All Fives", "Muggins") by the owner's decision. Before, a stavka kept counting
  while an arm was empty, its arms opened at once, and a later double at an end counted one half.
- **Hands and target:** the match is at most N hands. It ends early at the target, the higher score
  wins after N hands, and ties lead to extra hands. A blocked hand never ends the match.
- **Riba scenario 2:** the "next stage" is the next hand. Its winner gets the pot of combined pips,
  rounded up, once, with no Party Davi multiplier.
- **Riba scenarios 4 and 5:** "the previous player" is the player who laid the tile that left only
  doubles. If both players hold a required double, both are laid (opponent first), and both scenarios
  are reported.
- **Scenario 3 label:** the hand is labelled scenario 3 when any fitting double is still in the bazaar,
  including among the protected tiles.
- **Party Davi:** offers can be made only on your own turn. The value applies to the current hand's
  end award, not to the fives, and resets every hand. A pot from an earlier tied riba is not multiplied.
- **Technical failure:** there are no real-money bets. The platform admin can void a match.
