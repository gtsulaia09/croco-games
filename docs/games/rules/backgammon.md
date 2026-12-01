# Nardi / Backgammon (game id `backgammon`)

One game id, three independent rule sets chosen at table creation with the option `variant`:

| `variant`       | Name                     | Module                                                    |
| --------------- | ------------------------ | --------------------------------------------------------- |
| `georgian`      | Georgian Nardi (default) | `packages/game-engine/src/games/backgammon/georgian.ts`   |
| `international` | International Backgammon | `packages/game-engine/src/games/backgammon/international.ts` |
| `long`          | Long Nardi               | `packages/game-engine/src/games/backgammon/long.ts`       |

Georgian and International share the board, dice and move generator in `backgammon/short/`. Every
difference is in the rule-set object (`GeorgianRules` / `InternationalRules`); the shared engine never
tests the variant name. Long Nardi is the original implementation, kept unchanged. The variant is part
of the stored table config and cannot be changed by any action. Games saved before the option existed
(config without `variant`) are Long Nardi.

Other option: `matchLength` 1, 3, 5, 7, 9 or 11 points (default 3).

## Common rules: International Backgammon and Georgian Nardi

**Board.** 24 points, two home boards, two outer boards, a bar, one bear-off area per player. Each
player has 15 checkers of their own colour. The players move in opposite directions: a player's point
*r* is the opponent's point 25 − *r*. Each player's home board is their points 1–6. All 15 checkers are
always accounted for on the board, on the bar or borne off.

**Start position** (the same for both players and both variants): 2 checkers on the 24-point, 5 on the
13-point, 3 on the 8-point, 5 on the 6-point.

**Sides.** Seat 0 (the table creator) is player 0 and seat 1 is player 1. The sides are fixed for the
whole match. Each player sees the board from their own side, with their home board at the bottom right.

**Dice.** One pair of dice, rolled by the server only. A double is played four times.

**Opening roll.** Each player rolls one die. A tie is rolled again, as many times as needed. The higher
die starts and plays both opening dice as their first move (no extra roll).

**Movement.** A checker moves forward by the number on a die. It may land on an empty point, on its own
checkers, or on a point with exactly one opposing checker (a blot). A point with two or more opposing
checkers is blocked. Two dice can move two checkers, or one checker twice when each step lands on an
open point.

**Hitting and the bar.** Landing on a blot hits it: the hit checker goes to the bar. A player with a
checker on the bar must bring it back in (re-enter it) before any other move. The checker enters the
opponent's home board on the point matching the die (point 25 − die). A blocked entry point cannot be
used with that die. A die that cannot be used is lost. Entering on a blot hits it.

**Maximum dice.** The engine works out every legal sequence of moves for the whole turn:
- the player must use as many dice as possible (all four on a double);
- if only one of two different dice can be played and either one could be, the higher die must be played;
- if no die can be played, the turn passes to the opponent automatically.

**Bearing off.** A player may bear off only when all 15 of their checkers are in their home board, with
nothing on the bar. A checker is borne off with the exact die, or with a higher die when no own checker
is on a higher point. Otherwise the die moves a checker inside the home board. A checker hit while its
owner is bearing off must re-enter and come back home before bearing off continues.

**Winning a game.** The first player to bear off all 15 checkers wins. The result is decided by the
server from the final board:
- **Oin (single)**, 1×: the loser has borne off at least one checker.
- **Mars (gammon)**, 2×: the loser has borne off no checkers.
- **Koks (backgammon)**, 3×: the loser has borne off no checkers and still has a checker on the bar or
  in the winner's home board.

The game is worth the multiplier × the current cube value. Points are added to the match score once per
game (`history` keeps one entry per game). The match ends when a player reaches `matchLength`;
otherwise the next game starts with a fresh board, a centred cube and a new opening roll.

**Doubling cube** (only when `matchLength` > 1). The cube starts in the centre at 1.
- The player whose turn it is may offer the next cube value before rolling. The first offer can come
  from either player. After that, only the cube owner may offer.
- Offers are refused after the roll, out of turn, while an offer is pending, by a player who does not
  own the cube, and above the highest value.
- The opponent either **takes** (the cube goes up to the offered value and the taker becomes its owner;
  the offering player then rolls) or **refuses**. A refusal loses the game at the value before the offer
  (kind `dropped`, 1×).

**Error codes.** `not_your_turn`, `cannot_roll_now`, `cannot_move_now`, `illegal_move`,
`must_use_maximum_dice`, `must_enter_from_bar`, `offer_pending`, `double_before_roll`, `cube_disabled`,
`crawford_no_double`, `not_cube_owner`, `cube_at_max`, `no_offer`, `match_over`, and the variant-specific
codes below.

## International Backgammon (`InternationalRules`)

- Cube: 1 → 2 → 4 → 8 → 16 → 32 → 64 (highest value 64).
- **Crawford rule (mandatory).** The game after a player first reaches match point − 1 is the Crawford
  game. It is played without the cube: the server rejects offers (`crawford_no_double`), and the board
  shows a "Crawford game" badge. Later games use the cube again. There is only one Crawford game per match.
- **Turn completion: removing the dice.** The dice stay on the board for the whole turn. The player
  stages moves in the client and can take back staged moves (one at a time, or all at once). The turn is
  complete only when the player presses **Remove dice**. That sends the whole sequence, and the server
  validates it as one complete turn. The opponent cannot roll or act before that. A single-move action
  is refused (`remove_dice_to_finish`). Once the turn has been submitted it cannot be undone
  (`nothing_to_undo`). There is no separate chess clock, so "pressing the clock" is the same action.
- No hit-and-cover restriction.

## Georgian Nardi (`GeorgianRules`)

- Cube (დავის კუბი): 1 → 2 → 3 → 4 → 5 → 6 (highest value 6).
- **No Crawford rule.**
- **Every move is final.** Each checker move is sent to the server as its own action and committed at
  once. It can never be undone: `undo` is always refused (`moves_are_final`), and the dice cannot be
  removed early. The turn ends automatically when every playable die has been used. The opponent cannot
  roll before that. Maximum-dice and higher-die rules apply to the turn as a whole: a single move is
  accepted only if the rest of the dice can still be played to the turn's maximum. A batch `move` action
  is also accepted (each move in it is final, as if sent one by one); a timeout uses it to finish the turn.
- **Hit-and-cover prohibition** (`georgianHitAndCover`, error `georgian_hit_and_cover`). After a player
  hits an opposing checker on a point of their own home board (points 1–6), no later move in the same
  turn may land on that point. The hitting checker cannot be covered (protected) in the same turn, either
  with the second die or with the remaining moves of a double. The hit itself is legal. Hits outside the
  home board, and covering them, are unaffected. The point may be covered on a later turn. The rule is
  applied while move sequences are generated, so the maximum-dice rule is counted over the sequences the
  rule allows. The server enforces it for single moves and for batches.

## Long Nardi (`LongNardiRules`)

Unchanged from the original implementation. All 15 stones start on each player's head. The heads are
diagonally opposite and both players move the same way. There is no hitting: a point holding any
opposing stone is closed. One stone may leave the head per turn, or two on a first 6-6, 4-4 or 3-3. Six
consecutive held points are forbidden until an opposing stone has passed them. Both dice must be played
when possible, otherwise the larger. Bearing off starts once all stones are home. A win scores 1 and a
mars 2. There is no cube. The whole turn is confirmed at once.

## Ambiguities and interpretations

1. **Dice:** one pair (two dice) in both short variants; no four-dice play.
2. **Start position:** the standard international layout, also for Georgian Nardi. No different
   established layout was given.
3. **Bearing-off overshoot:** the standard international rule (a higher die only from the highest
   occupied point).
4. **International undo before removing the dice:** only staged, unsubmitted moves can be taken back,
   in the client. The server never holds a half-played International turn.
5. **Georgian hit-and-cover:** interpreted as "no later move of the same turn lands on a point of the
   own home board where this turn hit". This also blocks a different checker landing there after the
   hitting checker moved on. See the section above.
6. **Georgian Crawford:** not applied. No option is provided, because no Georgian tournament
   configuration was specified.
7. **Highest cube value:** 64 (International) and 6 (Georgian). Further offers return `cube_at_max`.
8. **Match target:** counted in game points (multiplier × cube).
9. **Cube timing:** only on your own turn before rolling. The opening move cannot be preceded by an
   offer, because the opening roll is the first roll. A taken cube goes back to the offerer, who then
   rolls. A refused offer is a 1× loss at the pre-offer value (no Mars or Koks).
10. **No legal move:** the turn passes automatically, also in International play. There is nothing to
    "remove", and the dice are shown in the "no legal move" notice. From the start position the
    opening roll always has a legal move.
11. **Georgian opener:** "the higher result starts" is read as in International: the opener plays the
    two opening dice as the first move.
12. **Invalid physical rolls** (a die off the board, cocked, or disturbed) cannot happen online. All
    dice come from the server's random number generator, and a client cannot send dice values (the
    action schema has no dice field). "Rolling before the opponent finished" is impossible because it
    is refused (`not_your_turn`), so there is no reroll request.
13. **Locked board safeguard:** if both players have a checker on the bar and both entry boards are
    fully closed, no move is ever possible again. The game then ends, and the lower pip count wins 1×
    the cube (kind `deadlock`); equal pip counts are decided by the server's secure random draw, so
    no seat is favoured (Long Nardi's 40-stuck-turn guard works the same way). This is an engine
    safeguard, not an official rule.
