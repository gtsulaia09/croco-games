# Duraka (დურაკა) — rules as implemented

Engine: `packages/game-engine/src/games/durak/` (game type `durak`). Board: `apps/web/src/games/DurakBoard.tsx`.
Traditional Russian Durak. One game = one match; there are no teams.

## Variants (`config.variant`)

| Variant | Players | Hand | Throw-in | Transfer |
| --- | --- | --- | --- | --- |
| `classic` | 2–5 | 6 | no (opening combination only) | no |
| `throwIn` | 2–6 | 6 | yes | no |
| `transfer` | 2–6 | 6 | no | yes |
| `combined` (default) | 2–6 | 6 | yes | yes |

`create` throws for any other player count.

## Deck, deal, trump

- 36 cards, 6 … A in four suits; rank order 6 < 7 < 8 < 9 < 10 < J < Q < K < A.
- The dealer is chosen at random. The pack is shuffled with the room RNG and dealt one card at a time
  clockwise (seat + 1) starting with the player to the dealer's left.
- The next card is turned face up and slid under the stock: its suit is trump and it is the last
  card drawn. Six players × 6 cards use the whole pack: then the last dealt card (it goes to the dealer)
  names the trump; it stays in the dealer's hand and is shown to everybody as `trumpCard`.
- The trump never changes.

## First attacker

- Every variant (including `classic`): the holder of the lowest trump (shown in the
  `first_attacker` event and on the table); if nobody holds a trump, the player to the dealer's left.
- Afterwards: a successful defence → the defender attacks next; a take → the next player still in the
  game clockwise after the defender. A defender who went out is replaced by the next player clockwise.

## A battle

1. **Attack.** The attacker leads one card or several cards of one rank (never mixed ranks). The
   defender is the next player still in the game clockwise.
2. **Defence.** Every attacking card is covered individually by a higher card of the same suit or by
   any trump (a trump only by a higher trump). Each covering card is bound to its attack card; a
   covered card cannot be covered again. Several cards may be covered in one action.
3. **Throw-in** (`throwIn`, `combined`). The attacker side (`lead`) throws in first. Neighbours of
   the defender (left and right) may throw in only after the lead has passed, or when the lead has no
   cards left. With 5–6 players, seats that are not neighbours cannot throw in. Ranks must already be
   on the table (attack or cover cards). After the defender declares Take, throw-ins continue until
   every eligible thrower passes; those cards are taken too.
4. **Transfer** (`transfer`, `combined`). Before covering anything, the defender may lay one or more
   cards of the attacking rank; the whole attack then moves to the next player still in the game
   clockwise, who becomes the defender (with two players: back to the attacker). Repeated transfers are
   allowed. The new defender must hold at least as many cards as there are attacking cards after the
   transfer, otherwise the transfer is illegal and not offered.
5. **Take.** The defender may take all cards on the table at any time while cards are uncovered.
6. **End.** All covered and every eligible thrower has passed (or nothing more can be added) →
   *beaten*: the cards go to the discard pile for good (public). After a Take and the throw-ins →
   *taken*: the defender adds every table card to the hand. Classic and Transfer have no throw-ins,
   so a battle ends the moment everything is covered or the defender takes.

### Limits

Attacking cards in one battle (cover cards do not count) ≤ 6, ≤ 5 in the first battle of the game, and
≤ the defender's hand size at the start of the battle (after a transfer: the new defender's hand size at
the transfer). The initial attack obeys the same limit.

### Turn order (room contract)

`actors()[0]` is the primary actor (timer and bots); other listed seats may act out of turn.

- empty table → the attacker (must attack);
- uncovered cards, no Take → the defender (cover / transfer / take); in throw-in variants the lead
  may throw in early; neighbours join the actor list only after the lead has passed (or is empty);
- everything covered, or Take declared → throw-in round among eligible seats (lead ∪ neighbours of
  the defender): the lead first, then clockwise; the first who has not passed since the last change
  throws in or passes. Any new card (attack, cover, throw-in, transfer) or a Take restarts the round
  (lead first again). Pass is labelled "Beaten" for the attacker side, "Pass" for the others and
  "Done" after a Take.
- Who must act is decided from public information only (hand counts / passes — not private ranks);
  a player with no cards is skipped.

## Drawing

After every battle each player refills to the hand size: the opening attacker of the battle first,
then clockwise, the (final) defender last. When the stock runs short, players draw what is left; the
face-up trump card is always the last card drawn (event `trump_drawn`). Nothing is drawn once the stock
is empty.

## Going out, the durak, results

- While the stock has cards nobody is out (a player at 0 refills).
- Once the stock is empty, a player with no cards is out and is skipped for attacking, defending,
  throwing in and as a transfer target.
- When exactly one player still holds cards, that player is the **durak** (loses). When the final
  battle leaves nobody with cards, the game is a **draw**.
- Placements: players in the order they went out; players who went out in the same battle share a
  place; the durak is last. A draw gives every player place 1.
- Scores: cards left at the end (0 for everybody except the durak).
- The view keeps a summary: finishing order, durak (or draw), final card counts, the durak's
  remaining cards (revealed at the end), battles played, `startedAt` / `finishedAt`.

## Timeout (room turn timer)

Defender → Take; attacker on an empty table → lowest plain card (else lowest trump); thrower → Pass.

## Hidden information

Views contain only the viewer's own hand; the stock order is never sent (only its size and the
face-up trump card). Cards that were on the table (including taken ones) and the trump card are
public. Events never contain a drawn card. Bots get exactly the seat's view.

## Bots

- **Easy:** lowest legal card, covers one card at a time with the cheapest card, takes when it cannot
  cover, throws in its lowest plain matching card.
- **Medium:** cheapest full cover (trumps cost more), keeps trumps, takes cheap cards early instead of
  spending high trumps, throws in every plain matching card, transfers when covering would cost trumps.
- **Hard:** medium plus counting of unseen cards (the discard pile and the table are public),
  estimates of the defender's chance to beat a card, keeps high trumps while the stock lasts, and an
  exact search of two-player endgames (once the stock is empty the opponent's hand is known), with a
  node budget (worst case ≈ 60 ms per move).

## Ambiguities and interpretations

- **Classic:** only the opening combination; no throw-ins, no transfers (coordinator decision).
- **Transfers with several cards:** a defender may transfer with one or more cards of the attacking
  rank (the spec says "a card"; laying more is standard Perevodnoy and still subject to the limits).
- **Draw order after transfers:** starts with the battle's original attacker; if the attack came back
  to the original attacker (now the defender), they draw last.
- **Throw-in order after a transfer:** the transferring player leads the throw-in round.
- **Going out in one battle:** everybody who reaches 0 cards in the same battle (with the stock
  empty) shares a place, even if one emptied their hand earlier in that battle.
- **Take only while something is uncovered:** once every card is covered the defender cannot take
  (error `nothing_to_take`); new throw-ins give the choice again.
- **Out-of-turn passes are not accepted:** only the primary thrower passes; eligible others may throw
  in only once the lead has passed (or is empty). Distant non-neighbours never throw in.
- **First battle with six players:** the 5-card first-battle limit applies as usual.
- **Classic hand size / first attacker:** 6 cards and lowest-trump opener (Pagat-style), not the
  older 5-card / left-of-dealer house variant.
