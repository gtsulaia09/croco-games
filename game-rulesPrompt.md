First read, think, remember and then make plan for the following changes.
Work untill all of this changes won't be finished from this prompt file. If you forget something come back to this file and read again. Plan everything that is here.
japanese joker isnt working properly. when i have cards in my hands and cards that are on the table. and if i will take card from the table that is visible to anyone the card under it must be in my hands after i took card from the table. 
Game Objective
First of all need to add functionality of playing in pairs. if players want to play 2vs2 the functionality must be avialable. Players must join in teams
The objective of the game is to be the first player to accumulate the number of points agreed upon at the beginning of the game: 1, 3, 7, 11, or 21 points.
The game uses 36 cards, meaning there are 18 pairs in total. It is played by two players.
Initial Deal and Trump Selection
At the beginning, each player is dealt 3 cards. One of the players must declare the trump suit.
The player who gets to declare the trump first is selected randomly. The player who declares the trump also makes the first move once all cards have been dealt.
There are five possible trump options:

* Clubs
* Spades
* Diamonds
* Hearts
* Bez (No Trump)

Additional Deal and Table Cards
After the trump is selected, each player is dealt an additional 15 cards.
The rules specify that 5 of the additional cards are added to the player's initial 3-card hand, bringing the hand to 8 cards. The remaining 10 cards are placed on the table.
Of the cards placed on the table, 5 are face up and visible, while the other 5 are face down underneath the visible cards.
Cards placed on the table can only be played after the first card of the game has been played.
Scoring
The points earned in each round are determined by the difference between the number of card pairs captured by the two players.
Example: If one player captures 11 pairs of cards and the other player captures 7 pairs, the first player receives 4 points.
Card Strength and Special Rules
The two Jokers are the highest-ranking cards in the game.
A Joker can beat any card, including the other Joker. A player who plays a Joker can also request the highest card of any chosen suit.
The opposing player must follow the request or play a Joker of their own.
If the requested suit is not the trump suit, and the opposing player does not have any cards of the requested suit but does have a trump card, they are required to play a trump card. In this situation, the trump card beats the Joker.
When no trump suit has been declared (Bez), a card can only be beaten by a higher card of the same suit or by a Joker.
When a trump suit has been declared, cards belonging to that suit have priority over cards of all other suits.
Party Doubling
If the Party Doubling feature is enabled, players can offer each other an increase in the stakes during the game.
Depending on the option selected at the beginning of the game, players can propose doubling, tripling, quadrupling, or increasing the stakes further.Implement a Complete Two-Player Card Game
Act as a senior game developer and full-stack engineer. Your task is to implement a fully functional, playable two-player card game using the rules provided below.
This must be a real game implementation, not a static UI, prototype, or visual demonstration. Every card interaction, game rule, turn transition, scoring calculation, and special ability must work correctly.
1. Game Objective
The objective is to be the first player to reach the target score selected before the game starts.
Available target scores:

* 1 point
* 3 points
* 7 points
* 11 points
* 21 points

The game is played between exactly two players.
The deck contains 36 cards in total, including two Jokers, representing 18 pairs.
2. Game Setup
At the beginning of a new game:

1. Initialize and shuffle the 36-card deck.
2. Randomly determine which player gets to declare the trump suit.
3. Deal 3 cards to each player.
4. Allow the selected player to choose one of the following five options:
   * Clubs
   * Spades
   * Diamonds
   * Hearts
   * Bez (No Trump)
5. The player who declares the trump suit must also make the first move after the deal is completed.

The initial trump selection must be random in terms of which player gets the opportunity to declare it, not automatically assigned to the same player.
3. Additional Deal and Table Setup
After the trump suit has been declared, deal an additional 15 cards to each player.
The rules describe the following arrangement:

* Each player's initial 3-card hand is increased by 5 cards, resulting in 8 cards in hand.
* 10 cards are placed on the table.
* Of the table cards, 5 are face up and visible.
* The remaining 5 cards are face down underneath the visible cards.

IMPORTANT: The exact distribution of these additional cards needs to be clarified before finalizing the dealing algorithm. The description may be interpreted in different ways regarding whether the 10 table cards are shared between both players or allocated separately. Do not silently invent a different distribution or create a deal that results in more or fewer than 36 cards being accounted for. Keep the dealing logic isolated and configurable until this rule is confirmed.
4. Card Availability and Table Interaction
Players initially play with the cards in their hands.
Cards placed on the table can only be played after the first card of the game has been played.
Implement the following:

* Clearly distinguish cards in a player's hand from cards on the table.
* Face-up cards must be visible and selectable when legally playable.
* Face-down cards must remain hidden until the rules allow them to be revealed.
* Prevent players from playing cards that are not currently available.
* Update the table state after every valid action.
* Make sure the interface always communicates which cards can legally be played.

Do not allow a player to bypass turn order or play a card that is not legally available.
5. Card Strength and Trump Rules
The two Jokers are the strongest cards in the game.
Joker Rules

* A Joker can beat any regular card.
* A Joker can also beat the other Joker.
* When a player plays a Joker, they can request the highest card of a chosen suit.
* The opponent must follow this request or play a Joker.
* If the requested suit is not the trump suit and the opponent has no card of that suit but has a trump card, the opponent must play the trump card.
* In this specific situation, the trump card beats the Joker.

Implement these rules as actual game validation, not merely as UI instructions.
Regular Card Rules
When a trump suit has been declared:

* Cards belonging to the trump suit have priority over cards of all other suits.
* A trump card can beat a non-trump card.
* A higher card of the same suit beats a lower card of that suit.
* Apply the Joker rules as described above.

When the selected option is Bez (No Trump):

* There is no trump suit.
* A card can only be beaten by a higher card of the same suit or by a Joker.

All card comparisons must be handled by a centralized game-rules engine. Do not duplicate card-strength logic across UI components.
IMPORTANT: The exact rank order of regular cards has not been specified. Do not assume an arbitrary ranking without isolating it in a configurable rule definition.
6. Scoring System
There are 18 pairs of cards in the game.
At the end of a round, calculate each player's captured pairs and determine the difference.
Example:

* Player A captures 11 pairs.
* Player B captures 7 pairs.
* Player A earns 4 points.

The formula is:
Round points = Player's captured pairs - Opponent's captured pairs.
The player with the higher number of captured pairs receives the positive score difference.
The score must be updated automatically at the end of each round.
The game ends when one player reaches or exceeds the target score selected at the beginning of the match.
Show both players' scores clearly throughout the match.
7. Party Doubling Feature
Implement an optional feature called Party Doubling.
When enabled, players can offer each other an increase in the stakes during a game.
Available options depend on the configuration selected before the game starts:

* Double
* Triple
* Quadruple
* Higher multipliers, if configured

The interface must allow a player to make an offer and the opponent to respond.
IMPORTANT: The exact acceptance, rejection, counter-offer, and score-multiplier rules have not been fully specified. Build this feature in a modular way and do not invent penalty or scoring rules. Keep the multiplier configuration separate from the core game engine.
8. Game State and Validation
Build a proper game-state system.
The game should manage:

* Match setup
* Target score selection
* Random first trump declarer
* Initial deal
* Trump selection
* Additional deal
* Player turns
* Cards in each player's hand
* Face-up table cards
* Face-down table cards
* Captured cards and pairs
* Joker requests
* Trump comparisons
* Party Doubling offers
* Round completion
* Score calculation
* Match completion

Every action must be validated against the current game state.
Prevent:

* Playing out of turn
* Playing unavailable cards
* Playing the same card twice
* Invalid Joker requests
* Illegal responses to a Joker
* Incorrect trump comparisons
* Incorrect score calculations
* Starting a new round before the current round has finished

Use deterministic game logic where possible so that the same game state and player action always produce the same result.
9. User Interface and UX
Create a polished, modern card-game interface.
The visual style should feel like a professionally developed online card game, not a generic AI-generated dashboard.
Requirements:

* Large, realistic-looking playing cards.
* Clear distinction between the two players.
* A well-designed central playing table.
* Clearly visible trump suit.
* Visible score indicators.
* Clear turn indicators.
* Smooth card animations.
* Natural card selection and playing interactions.
* Responsive layout for desktop, tablets, and mobile devices.
* Proper loading, waiting, and game-state indicators.
* Clear visual feedback for invalid actions.
* A readable interface in Georgian and English if the existing project supports localization.

Cards must be large enough to read comfortably. Do not sacrifice usability for decorative effects.
The game should look and feel like a real online card game.
10. Technical Requirements
Before making changes:

1. Inspect the existing project structure.
2. Understand the current framework, architecture, state management, and styling conventions.
3. Reuse existing components and utilities where appropriate.
4. Avoid breaking unrelated games or features.
5. Do not replace functional existing code with placeholder implementations.

Separate the implementation into clear modules, for example:

* Card and deck definitions
* Deck generation and shuffling
* Dealing logic
* Game state management
* Turn management
* Card comparison and trump rules
* Joker logic
* Pair calculation
* Scoring engine
* Party Doubling logic
* Game interface components

If the game supports online multiplayer, all important game actions must be validated on the authoritative server. Do not trust client-side state for card ownership, turn order, scoring, or legal moves.
11. Testing Requirements
Write tests for the core game mechanics.
At minimum, test:

* Deck contains exactly 36 unique cards.
* Exactly two Jokers exist.
* The deck contains 18 pairs according to the game's card-pair definition.
* Trump selection works correctly.
* The first player is selected randomly.
* The player declaring trump starts the game.
* Trump cards beat non-trump cards.
* Higher cards beat lower cards of the same suit.
* Jokers beat regular cards.
* One Joker can beat the other Joker.
* The special Joker request rules work correctly.
* Bez mode correctly disables trump priority.
* Illegal card plays are rejected.
* Pair differences are calculated correctly.
* The match ends when a player reaches the selected target score.

Test boundary cases and unusual card combinations, not just normal gameplay.
12. Final Acceptance Criteria
The implementation is complete only when:

* The game can be started and played from beginning to end.
* All implemented rules work correctly.
* Every card interaction has real functionality.
* The deck and dealing logic account for all 36 cards.
* Score calculations are correct.
* The game properly detects the winner.
* The interface works on desktop and mobile.
* No placeholder functionality is used.
* No fake buttons or non-functional controls remain.
* No core game mechanics are simulated or hardcoded just to make the interface look functional.

If a rule is unclear, isolate it in the configuration or game-rules module and clearly document the missing information. Do not invent rules and present them as confirmed game mechanics.
Prioritize correctness, maintainability, responsive UX, and complete gameplay over rushing to produce a visual result.
3-Card Bura
1. Game Setup and Starting Player
At the beginning of the game, a player is randomly selected to choose either a red or black card color.

If the selected player correctly guesses the color, they get to make the first move. Otherwise, the opponent starts the game.

If the selected player does not choose a color within the predefined time limit, the system uses a random number generator to determine which player starts.

Each player receives three cards, dealt one card at a time, alternating between players.

After the cards have been dealt, another card is revealed. This card determines the trump suit for the game.
2. Special Card Combinations
- Malyudka: A combination of three cards belonging to the same suit.
- Bura: A combination of three trump cards.
When creating a game table, players can choose whether to enable Royal Bura.

If Royal Bura is enabled, a combination of three Aces, including the Ace of the trump suit, wins the entire match immediately.
3. Common Additional Rules During Gameplay
Playing Cards
A move can consist of:
- One card. The opponent must also play one card.
- Two cards of the same suit.
- Three cards of the same suit.
When playing two or three cards, they do not necessarily have to be played in ascending or descending order.

If the opponent's card beats your played card, the opponent wins the trick (Vzyatka).

However, if at least one of the played cards remains unbeaten, the player who initiated the move wins the trick.
Winning a Hand
The first player to accumulate 31 points wins the hand.

A player can declare themselves the winner only when it is their turn.

If a player declares that they have won but does not actually have 31 points, they lose the hand.

If a player has a Bura (three trump cards), they win the hand regardless of the number of points they have collected.
Face-Down Card Collection
If the opponent cannot beat the cards you have played, they have the right to surrender their cards to you face down.

You are not allowed to look at these cards. They must remain hidden until you declare that the game is over.

This usually happens after the player declares "Var".

The hidden cards must remain inaccessible to the player until the game-ending declaration.
Card Values
The game uses four suits:
- Hearts
- Diamonds
- Spades
- Clubs
Each card has the following fixed point value:
Card	Points
Ace	11
Ten	10
King	4
Queen	3
Jack	2

Malyudka Rules
If a player receives three cards of the same suit (Malyudka) while the selected game mode is Malyudka by Turn, they must continue playing normally if it is not their turn.

They cannot play all three cards outside their turn.

This restriction does not apply when:
- The selected game mode is Malyudka Out of Turn.
- The player receives three trump cards (Bura).
If both players have Malyudka, the player whose turn it is has priority.
4. Increasing the Game Stakes — Party Davi
Players can increase the game value using the following options:
Option	Value
Davi	2 points
Se	3 points
Chari	4 points
Fanji	5 points
Shashi	6 points

5. Technical Failures
In the event of a technical failure, all placed bets must be cancelled and returned to the respective players.
6. Match Duration and Target Score
The duration of the match is determined by the target score selected before the game begins.

Before creating a table, players must choose their desired match target:
- 1 point
- 3 points
- 5 points
- 7 points
- 9 points
- 11 points
The match continues until one of the players reaches the selected target score.

Important distinction: The 31-point requirement determines the winner of an individual hand, while the selected target score determines the winner of the entire match.
7. Turn Timer and Time Bank
Players have a total available time of 1 minute and 30 seconds for making moves.

The time is structured as follows:
- Each turn provides 30 seconds.
- An additional 1-minute time bank is available.
- The additional time is distributed across turns when a player needs more than the standard 30 seconds.
If a player selects Fast Game Mode, the 30-second time allowance is reduced to 15 seconds.

If a player fails to make a move within the available time, they automatically lose the game, and the previously agreed amount is credited to the opponent.
8. Game Modes
Before the game starts, players can select one of two game types:
1. Normal Game
2. Party Davi
When Party Davi is enabled, players can offer each other increases to the game stakes during gameplay.

Players can make sequential offers using the following progression:

Davi → Se → Chari → Fanji → Shashi

A player can offer the opponent an increase in the stakes.

If a player refuses a Party Davi offer, they lose the entire match, not just the current hand.TASK: FULL AUDIT, TESTING AND CORRECTION OF THE EXISTING 3-CARD BURA GAME
Act as a senior full-stack engineer, game developer, QA engineer, and game-rules specialist.
Your task is to thoroughly audit the EXISTING 3-Card Bura implementation in this project.
Do not immediately rebuild the game from scratch.
First, inspect the existing implementation, understand its architecture, run the game, investigate how its mechanics currently work, and compare every relevant feature against the official rules provided below.
Identify every discrepancy, missing feature, incorrect calculation, broken interaction, and edge case.
Then FIX the existing implementation so that the game follows the rules exactly.
This is a functional and technical task, not just a UI redesign.
The final result must be a complete, playable, tested 3-Card Bura game.
PHASE 1 — INSPECT THE EXISTING IMPLEMENTATION
Before modifying anything:

1. Inspect the complete project structure.
2. Locate all files related to 3-Card Bura.
3. Identify the game engine, card definitions, deck generation, dealing system, turn management, scoring, timers, and multiplayer implementation.
4. Inspect all game settings and table creation options.
5. Identify how player actions are validated.
6. Inspect the existing UI and all game interactions.
7. Run the existing application and play through the game.
8. Inspect existing tests and identify missing test coverage.

Do not assume that existing functionality is correct just because it appears to work visually.
Test the actual game logic.
Create an audit report containing:

* Correctly implemented rules.
* Incorrectly implemented rules.
* Missing rules.
* Broken mechanics.
* Incorrect UI behavior.
* Multiplayer synchronization problems.
* Security and validation problems.
* Missing edge-case handling.

After the audit, proceed directly to correcting the identified problems.
Do not stop after generating the report.
PHASE 2 — OFFICIAL GAME RULES
Use the following rules as the source of truth for this game mode.
Do not import rules from other games in the project, including the separate Joker game or other Bura variants, unless explicitly applicable.
1. Starting Player Selection
At the beginning of a game:

1. Randomly select which player gets to choose the starting color.
2. Present two choices: RED and BLACK.
3. The selected player must choose one of them within the configured time limit.
4. If the selected player guesses correctly, they make the first move.
5. If they guess incorrectly, the opponent makes the first move.
6. If the player does not choose within the time limit, use a secure random number generator to determine the starting player.

The outcome must be generated and validated by the authoritative game logic.
Do not allow the client to manipulate the starting player or the random result.
Test all three situations:

* Correct color prediction.
* Incorrect color prediction.
* Timeout without a selection.

2. Card Deck and Dealing
The game uses four suits:

* Hearts
* Diamonds
* Spades
* Clubs

The specified card ranks and point values are:
| Card | Points |
| Ace | 11 |
| Ten | 10 |
| King | 4 |
| Queen | 3 |
| Jack | 2 |
Validate that the existing deck matches this specification.
The listed ranks imply five cards per suit, or 20 cards in total. Verify this against the existing implementation rather than silently introducing additional ranks.
There are no Jokers specified in this game mode.
Each player must receive exactly three cards.
Deal the cards one at a time, alternating between players.
After the initial deal, reveal the next card to determine the trump suit.
The trump suit must match the suit of the revealed card.
Verify:

* Correct number of cards.
* Correct distribution.
* No duplicate cards.
* No missing cards.
* Correct trump identification.
* No accidental card exposure.
* No player receiving more than three cards.

Keep the deck and dealing implementation centralized.
3. Card Combinations
Implement the following combinations:
Malyudka
Three cards belonging to the same suit.
Bura
Three cards belonging to the trump suit.
Royal Bura
An optional table setting.
When enabled, three Aces, including the Ace of the trump suit, win the entire match immediately.
Royal Bura must be configurable when creating a game table.
When disabled, the special Royal Bura victory condition must not apply.
Make sure Malyudka, Bura, and Royal Bura are handled as separate combinations.
Do not confuse a normal three-card same-suit combination with a Bura.
4. Card Playing and Turn Rules
Implement all permitted playing combinations.
A player may play:

* One card.
* Two cards belonging to the same suit.
* Three cards belonging to the same suit.

The order of cards within a multi-card play does not have to be ascending or descending.
The opponent must respond with the corresponding number of cards.
For example:

* One card versus one card.
* Two cards versus two cards.
* Three cards versus three cards.

Do not allow illegal combinations.
Implement trick resolution correctly.
If the opponent beats the cards played by the initiating player, the opponent wins the trick.
If at least one card remains unbeaten, the initiating player wins the trick.
When resolving multi-card moves, evaluate each corresponding card interaction according to the game's actual card-strength rules.
Do not calculate trick results merely by comparing the total point values of played cards.
The winner of the trick receives the cards and their corresponding card points.
IMPORTANT: Separate card strength from card point value.
The specification defines point values but does not explicitly provide the complete rank-comparison hierarchy or every multi-card comparison edge case. Inspect the existing game rules and tests. Preserve established correct behavior where it is consistent with the specification. Isolate any genuinely unspecified comparison logic in the game-rules module instead of inventing a new rule.
5. Card Values and Scoring
Use exactly these point values:

* Ace = 11.
* Ten = 10.
* King = 4.
* Queen = 3.
* Jack = 2.

Calculate points from the cards captured by each player.
The first player to collect 31 points wins the current hand.
Implement all scoring server-side or in the authoritative game engine.
Test:

* Exactly 31 points.
* More than 31 points.
* Less than 31 points.
* Multiple cards captured in one trick.
* Correct accumulation across multiple tricks.
* No duplicate point counting.
* No lost cards.
* No negative or incorrectly calculated scores.

A player can declare themselves the winner only during their own turn.
If a player declares that the hand is over but has fewer than 31 points, that player loses the hand.
If a player has Bura, they win the hand regardless of their accumulated points.
If Royal Bura is enabled, its special condition overrides ordinary hand and match scoring and grants the specified immediate match victory.
Clearly distinguish:

* Individual hand points.
* The 31-point hand-winning threshold.
* The overall match score.
* The selected target score for the match.

Do not mix these scoring systems.
6. Face-Down Card Collection
Implement the special face-down collection mechanic.
When the opponent cannot beat the played cards, they may surrender their cards face down.
The surrendered cards must:

* Be transferred to the appropriate hidden collection.
* Remain inaccessible to the receiving player.
* Not reveal their card identities or point values.
* Remain hidden until the player declares the end of the game.
* Be handled correctly when the player announces "Var".

The interface must visually distinguish hidden cards from normally captured cards.
The backend must also prevent hidden card identities from leaking through API responses, client-side state, logs accessible to players, or other exposed data.
Do not simply hide card images with CSS while exposing their identities in the frontend.
7. Malyudka Game Modes
Implement the two available Malyudka modes.
Malyudka by Turn
If a player obtains three cards of the same suit when it is not their turn, they cannot immediately play all three cards.
They must continue playing normally until their turn arrives.
Malyudka Out of Turn
A player can use the Malyudka combination even when it is not their turn.
A Bura (three trump cards) is also an exception and can be used according to the established Bura rules.
Both Players Have Malyudka
If both players have Malyudka, priority belongs to the player whose turn it currently is.
Test every possible turn order and combination.
Ensure the selected Malyudka mode actually changes game behavior.
Do not create two settings that look different but behave identically.
8. Bura Priority
Bura consists of three trump cards.
A player holding Bura wins the hand regardless of accumulated points.
Ensure the game correctly detects Bura.
Test:

* Bura on the player's initial hand.
* Bura obtained later during gameplay.
* Bura when it is not the player's turn.
* Bura when Malyudka mode is set to By Turn.
* Both players having relevant special combinations.
* Correct interaction with the Royal Bura setting.

Do not allow ordinary Malyudka rules to override Bura.
PHASE 3 — MATCH SETTINGS AND GAME TYPES
9. Match Target Score
Before creating a table, allow the player to select the match target:

* 1 point.
* 3 points.
* 5 points.
* 7 points.
* 9 points.
* 11 points.

The match ends when a player reaches the selected target.
This target determines the duration of the entire match, not the 31-point requirement for an individual hand.
Verify that the selected target is saved correctly and applied throughout the match.
10. Game Types
Provide two game types:

1. Normal Game.
2. Party Davi.

The selected game type must be saved as part of the game configuration.
Normal Game must not expose Party Davi functionality.
Party Davi must support the available stake-increase options.
11. Party Davi — Stake Escalation
Implement the following progression:
| Name | Value |
| Davi | 2 points |
| Se | 3 points |
| Chari | 4 points |
| Fanji | 5 points |
| Shashi | 6 points |
Players may propose these increases to each other sequentially during gameplay.
Implement:

* Offer creation.
* Offer presentation to the opponent.
* Acceptance.
* Rejection.
* Sequential escalation.
* Current game value display.
* Correct match and hand state transitions.

If a player refuses a Party Davi offer, they lose the entire match, not just the current hand.
This rule is critical.
Do not implement a refusal as a simple hand loss.
Do not assume that accepting an offer automatically ends the game.
Inspect the existing implementation and ensure the escalation sequence and scoring behavior match the intended game rules.
Keep the stakes calculation centralized and configurable.
Do not invent additional multipliers, penalties, or counter-offer behavior.
PHASE 4 — TIMERS AND TIME BANK
12. Standard Game Timer
Players have 30 seconds for each move.
They also have an additional one-minute time bank.
The additional minute is available to cover moves that require more than the standard 30 seconds.
Implement a proper per-player time management system.
The timer must:

* Start when it becomes the player's turn.
* Stop when the player completes a legal move.
* Pause or transition correctly when required by the game state.
* Deduct additional time from the player's remaining time bank.
* Persist the remaining time between turns.
* Never allow players to reuse previously consumed time.
* Be synchronized between both players.

Each player's time bank must be handled independently.
Do not reset the extra time after every move.
13. Fast Game Mode
When Fast Game Mode is selected, the standard 30-second time allowance is reduced to 15 seconds.
Implement the timer as a configuration-based system.
Do not silently change the additional 60-second reserve or its consumption logic unless the existing verified rules explicitly require it.
If a player runs out of available time:

* The player automatically loses.
* The match result is recorded.
* The previously agreed amount is credited to the opponent.

Test normal and fast modes independently.
Test:

* Move completed before timeout.
* Move completed after consuming additional time.
* Exact timeout boundary.
* Time bank exhausted.
* Multiple consecutive slow turns.
* Timer synchronization after reconnection.
* Browser refresh during a running game.

The server must be the authoritative source of timing.
Never rely solely on JavaScript setTimeout or a frontend countdown to determine the winner.
PHASE 5 — TECHNICAL FAILURE AND BET REFUNDS
14. Technical Failure Handling
When a technical failure makes the game impossible to continue, all placed bets must be cancelled and returned to their respective players.
Inspect the existing payment and betting implementation.
Implement this behavior safely.
Requirements:

* No player should lose money because of a verified technical failure.
* Refunds must be processed exactly once.
* Duplicate refund requests must not result in duplicate payments.
* Maintain an auditable transaction record.
* Correctly distinguish a technical failure from a player intentionally disconnecting or timing out.
* Prevent clients from claiming technical failures arbitrarily to trigger refunds.

Use idempotent server-side transaction handling.
If the project has a wallet or payment system, integrate with its existing architecture rather than introducing a second balance system.
PHASE 6 — TABLE CREATION AND CONFIGURATION
15. Game Table Settings
Audit the existing table-creation interface.
It must correctly support:

* Normal Game / Party Davi.
* Match target: 1, 3, 5, 7, 9, or 11 points.
* Malyudka by Turn / Malyudka Out of Turn.
* Royal Bura enabled / disabled.
* Standard / Fast Game Mode.
* Appropriate Party Davi settings when that game type is selected.

Ensure that:

* Settings are validated.
* The selected values are saved.
* Both players see the same game configuration.
* The game engine uses the selected configuration.
* Settings cannot be changed improperly after the match begins.

Do not add meaningless options that do not affect gameplay.
PHASE 7 — MULTIPLAYER AND SECURITY
16. Authoritative Game State
Inspect how the existing multiplayer implementation works.
The backend must validate:

* Player identity.
* Card ownership.
* Turn order.
* Legal card combinations.
* Malyudka conditions.
* Bura conditions.
* Royal Bura conditions.
* Trick resolution.
* Captured card ownership.
* Point calculations.
* Match completion.
* Party Davi proposals.
* Timer expiration.
* Technical failure refunds.

A player must never be able to manipulate their cards, scores, timer, or opponent's game state through browser developer tools or modified requests.
Hidden cards must remain secret.
Both clients must receive consistent game-state updates.
Handle:

* Network interruption.
* Reconnection.
* Duplicate requests.
* Simultaneous actions.
* Stale game state.
* Player disconnection.
* Server-side timeout.

Never allow the same action to be processed twice.
PHASE 8 — UI AND VISUAL QA
17. Existing Game Interface
Do not automatically redesign the entire platform.
Preserve the existing project's overall design language.
However, correct any UI problems that make the game difficult to understand or play.
Check:

* Card size and readability.
* Correct card suits and values.
* Clear trump indicator.
* Player turn indicators.
* Current hand score.
* Overall match score.
* Remaining timer.
* Remaining time bank.
* Special combination indicators.
* Party Davi offer display.
* Hidden card representation.
* Winner and loser states.
* Mobile responsiveness.

The game must work properly on desktop, tablets, and mobile devices.
Card interactions must be intuitive.
Every button must work.
Every option must affect actual game logic.
Do not leave decorative controls or fake features.
18. Georgian Localization
Inspect the existing Georgian localization.
Correct:

* Spelling.
* Grammar.
* Card terminology.
* Game terminology.
* Button labels.
* Error messages.
* Notifications.
* Timer descriptions.
* Match results.

Use consistent Georgian translations for:

* Bura.
* Malyudka.
* Royal Bura.
* Davi.
* Se.
* Chari.
* Fanji.
* Shashi.
* Var.
* Trump.
* Trick.
* Time Bank.

Do not translate established game terminology inconsistently.
PHASE 9 — AUTOMATED TESTING
19. Create a Comprehensive Test Suite
Write automated tests for the core game engine.
At minimum, include:
Deck and Dealing

* Correct suits.
* Correct card ranks.
* Correct point values.
* Correct number of cards.
* Three cards per player.
* Alternating distribution.
* No duplicates.
* Correct trump selection.

Starting Player

* Correct red/black prediction.
* Incorrect prediction.
* Selection timeout.
* Random fallback.
* First move belongs to the correct player.

Card Combinations

* Three cards of the same suit.
* Three trump cards.
* Three Aces with the trump Ace.
* Royal Bura enabled.
* Royal Bura disabled.

Gameplay

* Single-card moves.
* Two-card moves.
* Three-card moves.
* Invalid mixed-suit combinations.
* Invalid number of cards.
* Opponent responses.
* Correct trick winner.
* At least one unbeaten card.
* Correct card collection.
* Face-down collection.
* Hidden card privacy.

Malyudka

* Malyudka by Turn.
* Malyudka Out of Turn.
* Malyudka when it is the player's turn.
* Malyudka when it is the opponent's turn.
* Both players have Malyudka.
* Bura overrides normal Malyudka restrictions.

Scoring

* Ace = 11.
* Ten = 10.
* King = 4.
* Queen = 3.
* Jack = 2.
* Exactly 31 points.
* Less than 31 points.
* More than 31 points.
* Incorrect winner declaration.
* Bura victory.
* Royal Bura match victory.
* Multiple trick accumulation.
* No double counting.

Party Davi

* All five stake levels.
* Correct sequence.
* Offer acceptance.
* Offer rejection.
* Refusal results in match loss.
* Normal Game does not allow Party Davi.
* Correct match result.

Timers

* Standard 30-second mode.
* Fast 15-second mode.
* Additional 60-second time bank.
* Time bank depletion.
* Timeout.
* Reconnection.
* Server-side timer authority.

Technical Failures

* Refund on verified technical failure.
* No refund duplication.
* Correct wallet balance.
* No accidental refund on ordinary loss.

20. End-to-End Testing
Use the existing testing infrastructure, or introduce an appropriate browser automation tool if the project does not have one.
Test the actual application through the user interface.
Simulate two different players.
Play several complete matches.
Test both normal and fast modes.
Test different match targets.
Test all special combinations and Party Davi scenarios.
Do not rely exclusively on unit tests.
The actual game must work from table creation to match completion.
PHASE 10 — FINAL EXECUTION
21. Fix Everything You Find
Once the audit and tests are complete:

1. Fix all discrepancies.
2. Implement missing rules.
3. Correct existing game logic.
4. Fix broken interactions.
5. Correct scoring.
6. Fix timer behavior.
7. Fix multiplayer synchronization.
8. Correct localization.
9. Fix responsive UI issues.
10. Run the complete test suite again.

Preserve existing working functionality.
Do not rewrite unrelated games or platform modules.
Do not replace existing real implementations with mock data, hardcoded outcomes, or placeholders.
Do not create fake multiplayer behavior.
Do not simulate random outcomes using predetermined values.
Do not claim a feature works unless it has actually been implemented and tested.
22. Completion Report
At the end, provide a report containing:

* What was already correct.
* What was incorrect.
* What was missing.
* What you changed.
* What new functionality was implemented.
* What automated tests were added.
* Which tests passed.
* Which tests failed.
* Any unresolved rule ambiguities.
* Any remaining technical limitations.

Include a final verification that a complete match can be played successfully.
IMPORTANT: Your primary objective is to make the existing 3-Card Bura implementation follow these rules exactly. Audit first, test everything, then correct the existing code. Do not stop at analysis, recommendations, or a visual redesign.
3. Important things to verify in your existing game
There are a few particularly important details that I would prioritize during testing:
Priority	What to verify	Why it matters
Critical	31 points vs match target	These are two different scoring systems.
Critical	Bura vs Royal Bura	Bura wins a hand; Royal Bura wins the entire match.
Critical	Party Davi refusal	Refusing means losing the entire match.
Critical	Hidden cards	Their identities must not leak to the opponent.
High	Malyudka modes	By Turn and Out of Turn must behave differently.
High	30 + 60-second time bank	Extra time must not reset after each move.
High	Multi-card tricks	The winner must be calculated from card interactions, not summed card points.
High	Technical refunds	A verified technical failure must not create duplicate refunds.
5-Card Bura — Game Rules
1. Starting Player and Trump Selection
At the beginning of the game, a player is randomly selected to choose either red or black as the trump color.

According to the color-selection procedure, the player who correctly guesses the color gets to make the first move. If the guess is incorrect, the opponent starts the game.

There is also a more specific table-creation rule: the table creator's opponent chooses the trump color (red or black). If the guess is correct, the opponent starts; otherwise, the table creator starts.

Each player is dealt 5 cards, one card at a time, alternating between players.

The selected or revealed trump card is placed as the trump indicator. The remaining cards are placed in a shared draw pile on the table. During the game, cards from this pile are distributed to both players.
2. Card Strength and Trump Rules
A card can beat another card in the following ways:
- A higher card of the same suit beats a lower card of that suit.
- Any trump card beats a lower card belonging to a non-trump suit.
- A trump card can only be beaten by a higher trump card.
The player chooses which card or cards to play from their available hand.
3. Taking Cards
A player can play between one and five cards in a single move.

If a player cannot beat the card or cards played by their opponent, they must let the opponent take the corresponding number of cards:
- One card.
- Two cards.
- Three cards.
- Four cards.
- Five cards.
These cards are transferred face up, meaning the opponent can see exactly which cards they have received.

There is also an additional interaction: a player can beat the opponent's cards and use the "Take" button to allow the opponent to take the played cards, according to the game's taking rules.

The exact conditions for using this button should be consistent with the existing game implementation.
4. Winning a Hand
A player wins the hand by meeting either of these conditions:

Condition A — 61 points

The first player to accumulate at least 61 points and declare "Var" wins the hand.

A player can only declare "Var" when they are eligible to finish the hand.

If a player declares "Var" but has fewer than 61 points, the opponent wins the hand.

Condition B — Bura

A player who collects five trump cards (Bura) wins the hand regardless of their accumulated points.

Draw condition:

If both players have exactly 60 points each, the current hand is declared a draw.
5. Deck Composition and Card Values
The game uses all four suits:
- Hearts
- Diamonds
- Spades
- Clubs
The deck contains cards ranging from Ace to Six:
- Ace
- Ten
- King
- Queen
- Jack
- Nine
- Eight
- Seven
- Six
This means there are 9 cards per suit and 36 cards in total.

Each card has the following fixed point value:
Card	Points
Ace	11
Ten	10
King	4
Queen	3
Jack	2
Nine	0
Eight	0
Seven	0
Six	0

6. Special Card Combinations
Malyutka

A combination of five cards belonging to the same suit.

Bura

A combination of five cards belonging to the trump suit.
7. Malyutka Game Modes
There are two available Malyutka modes:
- Malyutka Out of Turn: A player can play their five-card Malyutka combination even when it is not their turn.
- Malyutka By Turn: A player can play the combination only when it is their turn.
Regardless of which Malyutka mode is selected, Bura can always be played out of turn.
8. Technical Failures
In the event of a technical failure, all placed bets must be cancelled and refunded to the respective players.
9. Game Types and Party Davi
Before the game begins, players can choose between:
1. Normal Game
2. Party Davi
When Party Davi is enabled, players can offer each other increases to the game stakes during gameplay.

Players can make sequential offers:

Davi → Se → Chari → Fanji → Shashi

The available values are:
Option	Value
Davi	2 points
Se	3 points
Chari	4 points
Fanji	5 points
Shashi	6 points

Players can offer these increases to their opponents during the game.

If a player refuses a Party Davi offer, they lose the entire match, not just the current hand.
10. Crawford Rule
The Crawford Rule applies to every 5-Card Bura table, without exception.

When either player is one point away from winning the match, the following hand must be played without Davi.

This means players cannot propose or increase the stakes through Party Davi during the Crawford hand.

The Crawford Rule must be enforced automatically by the game engine, not left to the players to activate manually.# TASK: COMPLETE AUDIT, TESTING AND CORRECTION OF THE EXISTING 5-CARD BURA GAME

Act as a senior game developer, full-stack engineer, QA engineer, and multiplayer game systems specialist.

Your task is to thoroughly inspect, test, and correct the EXISTING 5-Card Bura implementation in this project.

The primary objective is to make the existing game follow the official rules specified below.

IMPORTANT:
- Do not rebuild the game from scratch.
- Do not assume the existing implementation is correct.
- Do not simply inspect the UI and declare the game functional.
- Test the actual game logic, card interactions, multiplayer behavior, scoring, special combinations, timers, and match progression.
- Identify every difference between the existing implementation and the official rules.
- Fix all discrepancies directly in the code.
- Preserve correctly implemented functionality.
- Do not modify the separate 3-Card Bura or Joker game modes.

This is a real game-engine audit and correction task, not a visual prototype.

---

# PHASE 1 — COMPLETE EXISTING PROJECT AUDIT

Before changing anything:

1. Inspect the entire project structure.
2. Locate all modules related to 5-Card Bura.
3. Identify card definitions and deck-generation logic.
4. Inspect card dealing and trump selection.
5. Inspect player turn management.
6. Inspect card comparison and trick resolution.
7. Inspect card drawing and replenishment from the shared deck.
8. Inspect Malyutka and Bura detection.
9. Inspect point calculations and hand completion.
10. Inspect overall match scoring.
11. Inspect Party Davi implementation.
12. Inspect Crawford Rule implementation.
13. Inspect wallet, betting, and refund mechanisms.
14. Inspect multiplayer synchronization and server-side validation.
15. Inspect all existing tests.
16. Run the existing application and play actual matches.

Create an internal audit checklist.

For every mechanic, classify it as:
- Correct.
- Incorrect.
- Missing.
- Partially implemented.
- Implemented but not properly tested.

Do not stop after creating an audit report. Immediately proceed to correcting all identified issues.

Do not modify unrelated games or modules.

# PHASE 2 — OFFICIAL 5-CARD BURA RULES

The following rules are the source of truth.

## 1. Deck Composition

The game uses 36 cards.

There are four suits:
- Hearts.
- Diamonds.
- Spades.
- Clubs.

Each suit contains exactly nine cards:

- Ace.
- Ten.
- King.
- Queen.
- Jack.
- Nine.
- Eight.
- Seven.
- Six.

There are no Jokers and no cards numbered 2, 3, 4, or 5.

The deck must contain exactly:
- 4 suits.
- 9 ranks per suit.
- 36 unique cards.

### Card Point Values

| Card | Points |
|---|---:|
| Ace | 11 |
| Ten | 10 |
| King | 4 |
| Queen | 3 |
| Jack | 2 |
| Nine | 0 |
| Eight | 0 |
| Seven | 0 |
| Six | 0 |

Point values and card strength must be separate properties.

Do not calculate card strength by comparing point values.

Verify that every card has the correct suit, rank, and point value.

## 2. Starting Player and Trump Color Selection

There is an important distinction in the source rules:

The general description says that a randomly selected player chooses red or black. The more specific table-creation description states that the table creator's opponent must choose the trump color.

For this implementation, use the more specific table-creation rule as the canonical behavior:

1. Determine the table creator.
2. Give the table creator's opponent the opportunity to choose red or black.
3. The opponent selects one of the two colors.
4. Reveal the result of the color-selection challenge.
5. If the opponent correctly guesses, the opponent starts the game.
6. If the guess is incorrect, the table creator starts the game.

The selected/revealed trump color must determine the trump according to the game's established color-selection mechanism.

Do not introduce a separate random starting-player selection that contradicts this specific rule.

Use the existing configured selection timeout if one already exists. Do not import the 3-Card Bura timer settings into this game without justification.

The color-selection result must be generated and validated by the authoritative game engine.

Test:
- Correct red prediction.
- Incorrect red prediction.
- Correct black prediction.
- Incorrect black prediction.
- Selection timeout.
- Correct starting-player assignment.
- Both possible table-creator identities.

The player must not be able to manipulate the selection result through client-side requests.

## 3. Trump Color and Trump Card

The game uses red or black as its trump-color selection.

Inspect the existing trump implementation and verify precisely how the selected color determines trump cards.

The selected color must remain consistent throughout the entire hand.

The trump indicator must be displayed clearly to both players.

Verify:
- Trump color is correctly selected.
- The revealed trump indicator is correct.
- The trump indicator is not accidentally dealt twice.
- Card comparisons use the correct trump status.
- The trump status remains unchanged during the hand.

If the implementation treats both suits of the selected color as trump, preserve that behavior consistently. Do not silently convert a color-based trump system into a single-suit trump system.

## 4. Initial Deal and Shared Draw Pile

Each player receives exactly five cards.

Deal cards one at a time, alternating between players.

After the initial deal:
- Five cards must belong to Player A.
- Five cards must belong to Player B.
- The trump indicator must be established.
- The remaining cards must form the shared draw pile.

If the trump indicator is taken from the 36-card deck, verify that the remaining inventory accounts for all cards correctly.

The remaining deck is placed on the game table and supplies additional cards to both players during gameplay.

Implement a proper shared-deck management system.

Verify:
- Both players start with exactly five cards.
- Cards are dealt alternately.
- No duplicate cards exist.
- No cards disappear.
- No card is assigned to both players.
- The trump indicator is handled correctly.
- Players receive additional cards from the shared pile.
- The shared pile decreases correctly.
- Both players can finish playing after the draw pile is exhausted.
- No additional cards can be drawn once the stock is empty.

Pay particular attention to the order in which players draw replacement cards after a trick.

Use the established draw order from the current implementation or verified game behavior. Do not invent a new draw-priority rule.

# PHASE 3 — CARD COMPARISON AND PLAYING MECHANICS

## 5. Card Strength

Implement the following card-cutting rules.

A lower non-trump card can be beaten by:

1. A higher card of the same suit.
2. Any valid trump card.

A trump card can only be beaten by a higher trump card.

The standard rank order must be:

Ace > Ten > King > Queen > Jack > Nine > Eight > Seven > Six.

Ensure that card comparison uses rank and trump status, not point values.

Examples:
- A higher Hearts card beats a lower Hearts card.
- A higher Clubs card beats a lower Clubs card.
- A valid trump card beats a non-trump card.
- A lower trump card cannot beat a higher trump card.
- A higher trump card can beat a lower trump card.
- A card of a different non-trump suit cannot automatically beat another non-trump card.

The rules engine must use a centralized card-comparison function.

Do not duplicate comparison logic in frontend components.

## 6. Playing One to Five Cards

Players must be able to choose which cards to play from their current hands.

A move can contain:
- One card.
- Two cards.
- Three cards.
- Four cards.
- Five cards.

Implement selection and validation for all five possibilities.

The rules must support multi-card moves without restricting the player to a single card.

Verify that:
- Players can select individual cards.
- Players can select multiple cards.
- Card selection is limited to the current player's hand.
- Selected cards are removed correctly when played.
- The opponent can respond according to the corresponding card count.
- Illegal selections are rejected.
- The same card cannot be played twice.
- A card cannot be played by a player who does not own it.

Inspect the existing implementation to determine the exact response and resolution sequence for multi-card moves.

Do not replace multi-card resolution with simple total-point comparisons.

When resolving several card interactions, evaluate them individually using the official card-strength rules.

## 7. Taking and Giving Cards

This is a critical mechanic.

When a player cannot beat the card or cards played by the opponent, the opponent receives the corresponding number of cards.

The available quantities are:
- 1 card.
- 2 cards.
- 3 cards.
- 4 cards.
- 5 cards.

The transferred cards must be face up.

The receiving player must be able to see exactly which cards they have received.

Implement the additional "Take" button interaction described by the game rules.

The opponent may also beat the played cards and use the Take button to transfer the cards according to the established game behavior.

IMPORTANT:

Inspect the existing implementation and determine the exact semantics of the Take button.

Do not guess:
- Which player receives the cards.
- When the button becomes available.
- Whether it can be used after a successful cut.
- Whether using it changes the trick winner.
- Whether it is optional or mandatory.

The button must perform the actual game action and must not be decorative.

Test all combinations of:
- One-card transfer.
- Two-card transfer.
- Three-card transfer.
- Four-card transfer.
- Five-card transfer.
- Successful card cutting.
- Failed card cutting.
- Manual Take action.
- Invalid Take action.
- Duplicate Take requests.

Ensure that the card owner and point ownership are updated exactly once.

# PHASE 4 — MALYUTKA AND BURA

## 8. Malyutka

Malyutka is a combination of five cards belonging to the same suit.

Examples:
- Five Hearts.
- Five Diamonds.
- Five Spades.
- Five Clubs.

Implement automatic Malyutka detection.

A player must be able to use this combination according to the selected table settings.

## 9. Malyutka Game Modes

Two modes are available:

### Malyutka Out of Turn

Players can play their five-card Malyutka combination outside their normal turn.

### Malyutka By Turn

Players can only play their Malyutka combination when it is their turn.

Do not allow a player to bypass the turn restriction in By Turn mode.

The selected setting must actually change game behavior.

Test both modes separately.

## 10. Bura

Bura is a combination of five trump cards.

Bura is always playable out of turn, regardless of which Malyutka mode is selected.

Bura has priority over the normal Malyutka restrictions.

A player holding five trump cards must be able to use Bura even when it is not their turn.

Bura wins the current hand regardless of the player's accumulated card points.

Test:
- Bura in Malyutka By Turn mode.
- Bura in Malyutka Out of Turn mode.
- Bura outside the player's normal turn.
- Bura when the draw pile is available.
- Bura after cards have been drawn.
- Correct hand completion after Bura.
- No incorrect Malyutka restrictions applied to Bura.

Do not confuse five cards of the same suit with five trump cards.

# PHASE 5 — SCORING AND WIN CONDITIONS

## 11. Card Point Calculation

Calculate the points of captured cards using the official values:

- Ace: 11.
- Ten: 10.
- King: 4.
- Queen: 3.
- Jack: 2.
- Nine: 0.
- Eight: 0.
- Seven: 0.
- Six: 0.

Points must be assigned to the player who actually receives the cards.

Face-up transfers must also update point ownership correctly.

Never count the same card twice.

## 12. Winning With 61 Points — Var

A player wins the current hand when:
- They have accumulated at least 61 points.
- They declare "Var".

The declaration must be available only when the player is eligible to finish the hand.

If a player declares Var while having fewer than 61 points, the opponent wins the hand.

Do not automatically declare a player the winner merely because their score reaches 61.

The player must use the required Var declaration.

Verify:
- 60 points: not sufficient.
- 61 points: sufficient when Var is declared.
- More than 61 points: sufficient when Var is declared.
- Incorrect Var declaration: opponent wins.
- Var cannot be declared by the wrong player.
- Var is processed exactly once.
- The game does not continue after a valid hand-ending declaration.

## 13. Bura Victory

A player who collects five trump cards wins the hand regardless of card points.

This condition must be independent of the 61-point requirement.

Test Bura with:
- Zero points.
- Fewer than 61 points.
- Exactly 60 points.
- More than 60 points.

Bura must be correctly recognized as a separate winning condition.

## 14. Draw Condition

If both players have exactly 60 points, the current hand is a draw.

Implement the draw result correctly.

Verify:
- Both players have exactly 60 points.
- The hand is not awarded to either player.
- The result is recorded as a draw.
- Match scoring follows the existing verified draw rules.
- The next hand can start correctly.

Do not incorrectly award a winner based on turn order.

## 15. Hand Score vs Match Score

Keep these concepts completely separate:

1. Card points collected during a hand.
2. Hand victory through Var or Bura.
3. Match points accumulated across multiple hands.
4. Party Davi multipliers or values.
5. The overall match-winning condition.

Inspect the existing 5-Card Bura match-scoring implementation.

Preserve its correctly configured match-target settings and scoring behavior.

Do not import the 3-Card Bura target-score options or its 31-point winning condition.

The 61-point threshold belongs to an individual 5-Card Bura hand.

Do not confuse it with the overall match score.

# PHASE 6 — PARTY DAVI

## 16. Game Types

Before a game begins, the player must be able to select:

- Normal Game.
- Party Davi.

Normal Game must not allow Party Davi offers.

Party Davi must provide the stake-increase feature.

The selected game type must be stored in the actual game configuration and enforced by the server.

## 17. Party Davi Values

Implement the following exact sequence:

| Offer | Value |
|---|---:|
| Davi | 2 |
| Se | 3 |
| Chari | 4 |
| Fanji | 5 |
| Shashi | 6 |

Players can offer these increases to each other during gameplay.

Implement:
- Creating an offer.
- Displaying the offer to the opponent.
- Accepting an offer.
- Rejecting an offer.
- Sequential escalation.
- Current offer display.
- Correct match-state updates.
- Correct stake calculations.

The progression must be:

Davi → Se → Chari → Fanji → Shashi.

Do not skip levels or allow invalid sequences.

## 18. Party Davi Rejection

This is a critical rule.

If a player rejects a Party Davi offer, that player loses the ENTIRE MATCH, not just the current hand.

Implement this as an authoritative game-ending action.

Test:
- Rejecting Davi.
- Rejecting Se.
- Rejecting Chari.
- Rejecting Fanji.
- Rejecting Shashi.
- Correct winner assignment.
- Correct financial and match-score handling.
- No continuation of the match after rejection.

Do not treat rejection as a normal hand loss.

Do not invent additional penalties.

# PHASE 7 — CRAWFORD RULE

## 19. Mandatory Crawford Rule

The Crawford Rule applies to every 5-Card Bura table.

It is not optional.

When either player is exactly one match point away from winning the match, the following hand must be played without Davi.

For example:

- If the match target is 5 and a player reaches 4 points, the next hand is a Crawford hand.
- If the match target is 7 and a player reaches 6 points, the next hand is a Crawford hand.
- Apply the same logic to all existing match-target configurations.

During the Crawford hand:
- Party Davi offers must be disabled.
- Players cannot propose Davi.
- Players cannot propose Se.
- Players cannot propose Chari.
- Players cannot propose Fanji.
- Players cannot propose Shashi.
- Players cannot bypass the restriction through direct API calls.
- The UI must clearly indicate that the hand is a Crawford hand.

Implement automatic Crawford detection in the match engine.

The restriction must not depend on players remembering to enable it.

The normal Party Davi behavior must resume after the Crawford hand if the match continues and the established game rules allow it.

Test:
- Crawford activation when Player A is one point away.
- Crawford activation when Player B is one point away.
- Crawford applies to all table configurations.
- Party Davi buttons are disabled.
- Server rejects unauthorized Davi requests.
- Crawford remains active throughout the hand.
- Correct behavior after the Crawford hand.
- No accidental Crawford activation when players are more than one point away.

IMPORTANT: Do not confuse the Crawford Rule with a permanent ban on Party Davi for the entire match.

It applies to the next hand when the condition is reached.

# PHASE 8 — MATCH PROGRESSION

## 20. Match Lifecycle

Inspect how the existing game starts and ends matches.

Ensure the following sequence works:

1. Table creation.
2. Player joining.
3. Configuration validation.
4. Starting player selection.
5. Trump color selection.
6. Initial five-card deal.
7. Game starts.
8. Players make legal moves.
9. Cards are transferred and points are accumulated.
10. Players draw additional cards from the shared deck.
11. Malyutka and Bura conditions are detected.
12. Var declarations are processed.
13. Hand result is calculated.
14. Match score is updated.
15. Crawford eligibility is evaluated.
16. Next hand starts, if necessary.
17. Match winner is declared.

Prevent:
- Starting two hands simultaneously.
- Starting a new hand before the previous one finishes.
- Double-counting match points.
- Duplicate hand results.
- Invalid continuation after a match winner is determined.
- Changing game settings after the game starts.

# PHASE 9 — TECHNICAL FAILURE AND BET REFUNDS

## 21. Technical Failure Handling

In the event of a verified technical failure, all placed bets must be cancelled and refunded to the respective players.

Inspect the existing wallet, transaction, and betting architecture.

Implement safe, idempotent refunds.

Requirements:
- Both players receive their correct refunds.
- No refund can be processed twice.
- Duplicate API requests cannot duplicate payments.
- Transactions are recorded.
- A genuine technical failure is distinguished from a normal defeat.
- A player cannot arbitrarily request a refund by modifying client requests.
- The correct match and wallet states are restored or finalized.

Do not introduce a separate wallet system if one already exists.

Do not simulate money transfers.

Use the actual payment architecture already implemented in the project.

# PHASE 10 — MULTIPLAYER AND SECURITY

## 22. Authoritative Game Engine

Inspect the existing online multiplayer architecture.

All important actions must be validated by the authoritative backend.

Validate:
- Starting player.
- Trump selection.
- Card ownership.
- Legal card selection.
- Number of cards played.
- Card strength.
- Trick resolution.
- Take action.
- Card transfers.
- Shared draw pile.
- Malyutka.
- Bura.
- Var declaration.
- Hand scores.
- Match scores.
- Party Davi.
- Crawford activation.
- Hand completion.
- Match completion.
- Technical failure refunds.

Prevent:
- Playing an opponent's cards.
- Playing nonexistent cards.
- Reusing played cards.
- Manipulating points.
- Using Malyutka illegally.
- Playing Bura incorrectly.
- Bypassing Crawford.
- Rejecting or accepting offers twice.
- Duplicate card transfers.
- Duplicate financial transactions.
- Simultaneous conflicting actions.

The two players must always see a consistent game state.

Support:
- Reconnection.
- Browser refresh.
- Network interruptions.
- Stale client state.
- Duplicate requests.
- Simultaneous requests.
- Player disconnection.

Never trust the client to decide whether a move is legal.

# PHASE 11 — UI AND UX AUDIT

## 23. Existing Interface

Preserve the existing platform's design system.

Do not redesign unrelated sections.

Inspect the complete 5-Card Bura interface and fix any problems that affect usability.

Verify:

- Five-card initial hand display.
- Card selection.
- Multi-card selection.
- Clear trump-color indicator.
- Shared deck visibility.
- Correct card replenishment.
- Card transfer animations.
- Face-up card visibility.
- Current player indicator.
- Player scores.
- Current hand points.
- Match points.
- Var declaration.
- Malyutka notifications.
- Bura notifications.
- Party Davi offers.
- Crawford notification.
- Draw result.
- Winner and loser states.

All interactions must be intuitive.

The user must always understand:
- Whose turn it is.
- Which cards they can play.
- Whether a move is legal.
- Which cards have been transferred.
- How many points they have.
- Whether they can declare Var.
- Whether Bura is available.
- Whether the game is in Crawford mode.

Make sure that:
- Cards are sufficiently large.
- Card ranks and suits are readable.
- No buttons overlap.
- No critical information is hidden.
- Animations do not block gameplay.
- The layout works on desktop, tablet, and mobile.

Do not sacrifice card readability for decorative animations.

## 24. Georgian Localization

Inspect and correct Georgian localization.

Ensure consistent terminology for:

- 5-Card Bura.
- Malyutka.
- Bura.
- Var.
- Trump.
- Red.
- Black.
- Take.
- Davi.
- Se.
- Chari.
- Fanji.
- Shashi.
- Crawford Rule.
- Draw.
- Hand.
- Match.

Fix spelling, grammar, button labels, tooltips, notifications, and error messages.

Do not randomly translate or rename established game terminology.

# PHASE 12 — AUTOMATED TESTING

## 25. Unit Tests

Create or expand automated tests for every core mechanic.

### Deck
- 36 cards.
- Four suits.
- Nine ranks per suit.
- Correct rank order.
- Correct points.
- No Jokers.
- No duplicates.
- Correct card inventory.

### Trump Selection
- Red selection.
- Black selection.
- Correct prediction.
- Incorrect prediction.
- Correct trump indicator.
- Correct starting player.
- Table creator and opponent roles.
- Timeout behavior.

### Initial Deal
- Five cards per player.
- Alternating dealing.
- Correct remaining stock.
- Correct trump-card handling.
- No duplicated cards.

### Card Comparison
- Higher same-suit card wins.
- Lower same-suit card loses.
- Trump beats non-trump.
- Higher trump beats lower trump.
- Lower trump does not beat higher trump.
- Different non-trump suits do not incorrectly beat each other.
- Card points do not affect card strength.

### Playing Cards
- One-card move.
- Two-card move.
- Three-card move.
- Four-card move.
- Five-card move.
- Invalid card quantities.
- Invalid card ownership.
- Invalid multi-card selection.
- Correct opponent response.
- Correct trick resolution.

### Taking Cards
- One-card transfer.
- Two-card transfer.
- Three-card transfer.
- Four-card transfer.
- Five-card transfer.
- Correct face-up visibility.
- Correct card ownership.
- Correct point transfer.
- Take button behavior.
- Duplicate action prevention.

### Drawing Cards
- Correct shared draw pile.
- Replenishment of both hands.
- Correct draw order.
- Stock depletion.
- No drawing after exhaustion.
- No missing cards.

### Malyutka
- Five same-suit cards.
- All four suits.
- By Turn mode.
- Out of Turn mode.
- Invalid out-of-turn move.
- Correct special combination recognition.

### Bura
- Five trump cards.
- Bura in By Turn mode.
- Bura in Out of Turn mode.
- Bura outside normal turn.
- Bura victory regardless of points.

### Scoring
- Ace = 11.
- Ten = 10.
- King = 4.
- Queen = 3.
- Jack = 2.
- Nine to Six = 0.
- Exactly 60 points.
- Exactly 61 points.
- More than 61 points.
- Incorrect Var.
- Correct Var.
- Bura victory.
- 60–60 draw.
- No double-counting.

### Party Davi
- Normal Game restrictions.
- Party Davi activation.
- Davi.
- Se.
- Chari.
- Fanji.
- Shashi.
- Sequential progression.
- Offer acceptance.
- Offer rejection.
- Rejection means match loss.
- Correct match result.

### Crawford
- Player one point from victory.
- Opponent one point from victory.
- Crawford activates automatically.
- Crawford on every table.
- All Davi offers disabled.
- Server-side restriction.
- Correct next-hand behavior.
- Party Davi resumes when appropriate.

### Technical Failure
- Verified technical failure.
- Refund to both players.
- Duplicate refund prevention.
- Correct wallet balances.
- Invalid refund request rejection.

# PHASE 13 — REAL END-TO-END TESTING

## 26. Play Complete Matches

Unit tests are not sufficient.

Run the actual application and simulate two independent players.

Play complete matches through the real interface.

Test:

1. Normal Game.
2. Party Davi.
3. Malyutka By Turn.
4. Malyutka Out of Turn.
5. Bura victory.
6. Var victory at 61 points.
7. Invalid Var declaration.
8. 60–60 draw.
9. All five-card combinations.
10. Draw pile exhaustion.
11. Crawford hand.
12. Party Davi refusal.
13. Technical interruption.
14. Reconnection during a hand.
15. Match completion.

Make sure that both players see the correct state after every action.

Test different match targets supported by the existing project.

Use actual multiplayer sessions, not two simulated players sharing the same client state.

# PHASE 14 — FIX AND VERIFY

## 27. Final Implementation Requirements

After the audit:

1. Correct all broken mechanics.
2. Implement missing rules.
3. Remove contradictory logic.
4. Fix card comparisons.
5. Correct card transfers.
6. Fix shared deck handling.
7. Fix Malyutka and Bura.
8. Correct scoring.
9. Implement Crawford enforcement.
10. Fix Party Davi.
11. Fix technical failure refunds.
12. Correct multiplayer validation.
13. Fix UI inconsistencies.
14. Fix Georgian translations.
15. Run all tests again.

Preserve existing functionality that is already correct.

Do not rewrite the entire project unnecessarily.

Do not use mock card data to simulate real gameplay.

Do not hardcode a winner.

Do not insert fake buttons or placeholder functionality.

Do not declare tests passed without actually running them.

If an existing implementation already meets a rule, keep it rather than rewriting it.

## 28. Rule Ambiguities

Some parts of the supplied rules do not explicitly specify every implementation detail.

Inspect the existing game implementation and established behavior for:

- Whether the red/black selection determines both suits of that color as trump.
- How the actual trump indicator is selected and revealed.
- Which player draws first from the shared pile after a trick.
- The exact behavior and availability conditions of the Take button.
- Whether all multi-card responses must use the same suit or only the initiating move has this restriction.
- The exact match-point award after a won, lost, or drawn hand.
- The existing timeout configuration for color selection and ordinary moves.

Do not invent mechanics and present them as official rules.

Where a detail is genuinely unspecified:
- Inspect the existing behavior.
- Preserve correct established behavior.
- Keep the rule isolated in the game-rules configuration.
- Document the unresolved detail in the final report.

Do not import mechanics or timer values from 3-Card Bura.

## 29. Final Completion Report

When everything is complete, provide:

1. Existing features that were already correct.
2. Rules that were incorrectly implemented.
3. Missing mechanics.
4. All modifications made.
5. Files and modules changed.
6. New automated tests.
7. Test results.
8. End-to-end testing results.
9. Remaining ambiguities.
10. Remaining technical limitations.

Provide a clear confirmation of whether a complete 5-Card Bura match was successfully played and tested.

**FINAL PRIORITY: Make the existing 5-Card Bura game behave exactly according to the official rules above. Inspect, compare, test, fix, and verify. Do not stop at a report or proposed solution.**
3. Important differences to pay attention to
Critical
 These are the areas I would have the coding agent investigate especially carefully:
Mechanic	What must be verified
Trump	Red/black selection and actual trump determination
Deck	Exactly 36 cards, 9 ranks per suit
Initial hand	5 cards per player
Draw pile	Correct replenishment of both players
Card strength	A, 10, K, Q, J, 9, 8, 7, 6
Bura	5 trump cards, wins regardless of points
Malyutka	5 same-suit cards, two different play modes
Var	At least 61 points and explicit declaration
Draw	Exactly 60–60
Party Davi	Refusal means losing the entire match
Crawford	Automatically disables Davi for the next hand
Domino (28-Tile Game)
1. Game Setup and Domino Tiles
The game is played with 28 domino tiles. Each tile has two numbers, ranging from 0 to 6. These numbers determine the fundamental mechanics of the game.

At the beginning of each hand:
- Each player receives 7 tiles.
- The remaining 14 tiles are placed in the draw pile, known as the Bazar (Market).
The player holding the highest double (a tile with two identical high numbers) starts the first hand.

When a match is configured for two or three hands, the winner of the previous hand starts the next hand.

A tile can only be placed next to another tile if the numbers on the adjoining ends match.
2. Objective and Scoring
The main objective is to accumulate points.

Points are calculated by adding the numerical values (pips) on the domino tiles.

The value of the tiles remaining in the opponent's hand is calculated and rounded up to the next 5-point increment, then awarded to the winner of the hand.

The player creating the table selects the number of hands before the game begins. The maximum number of hands is three.

The available overall score targets are:
- 75 points.
- 175 points.
- 255 points.
- 355 points.
The player who first reaches the selected target is declared the match winner.

The winner of a hand receives the corresponding match points.
3. Drawing Tiles from the Bazar
During gameplay, if a player does not have a tile with a number matching either open end of the domino chain, they must go to the Bazar.

The player randomly draws one of the face-down tiles from the Bazar.

The drawn tile becomes part of the player's hand.

The process follows the game's existing drawing rules until the player can continue or the Bazar is exhausted.
4. Ending a Hand
A hand normally ends when one of the players uses their final tile.

The winner receives points based on the opponent's remaining tiles.
Special Case: Pusta-Pusta (0–0)
If the opponent has only one tile remaining and that tile is 0–0, the winner receives 10 points.

The winner of the previous hand starts the next hand.
5. Blocked Game (Closed Game)
A game is declared Blocked (Closed) when a player places a tile in such a way that neither player can make another move.

In this situation:
- The hand is declared blocked.
- The game does not end normally.
- The remaining tiles are evaluated according to the Riba rules.
- Even if a player has already accumulated the required match points, the match cannot be declared finished as a result of that blocked hand.
- The player who blocked the game becomes the starting player (Stavkiori) for the next deal.
6. Technical Failures
In the event of a technical failure, all placed bets must be cancelled and returned to the respective players.
7. Normal Game and Party Davi
Before the game starts, players can select one of two game types:
1. Normal Game
2. Party Davi
When Party Davi is enabled, players can offer each other increases to the stakes during gameplay.

Players can propose the following options sequentially:

Davi → Se → Chari → Fanji → Shashi

If a player refuses a Party Davi offer, they lose the entire match, not just the current hand.
Party Davi Values
Option	Value
Davi	2 points
Se	3 points
Chari	4 points
Fanji	5 points
Shashi	6 points

Example Table Configuration
A table is created with the following settings:
Setting	Value
Stake	1 GEL
Target score	255 points
Number of hands	3
Game type	Party Davi

When Davi is proposed, players agree to play for two points.

The player who accepts the challenge gets the advantage of being able to propose further increases to the opponent:
- X2
- X3
- X4
- X5
- X6
The exact escalation behavior must follow the existing Party Davi implementation.
8. Riba Rules
Riba is a special blocked-game situation with five specific scenarios.
Riba Scenario 1 — Neither Player Can Move
Both players still have tiles, but neither can make a legal move.

The round is closed, and the remaining points are calculated.

The player with the lower score receives the opponent's points.
Riba Scenario 2 — Equal Remaining Points
If both players have exactly the same number of remaining points during Riba:
- The next stage begins.
- The winner of that stage receives the combined total of the points calculated during Riba (the sum of both players' remaining points).
Riba Scenario 3 — Only Doubles in the Bazar Can Continue the Game
Both players still have tiles, but the only tiles that could allow them to continue are doubles currently in the Bazar.

The game is closed immediately.

Neither player draws from the Bazar.

The remaining points are calculated.
Riba Scenario 4 — The Player Who Previously Played a Tile Holds the Required Double
Both players still have tiles, and continuing is only possible with a double held by the player who previously played a tile.

The opponent does not draw from the Bazar.

The player holding the required double plays that pair.

The remaining points are then calculated.
Riba Scenario 5 — The Player Who Did Not Previously Play a Tile Holds the Required Double
Both players still have tiles, and continuing is only possible with a double held by the player who did not previously play a tile.

The other player plays that pair.

However, the player who placed the tile before the double was played is still considered the player who blocked the game.

The remaining points are then calculated.
9. Turn Timer and Time Bank
Each player has a total available time of 2 minutes and 30 seconds.

The time is structured as follows:
- 30 seconds are provided for each move.
- An additional 2-minute time bank is available.
- The additional time is distributed across turns when a player needs more than the standard 30 seconds.
The time bank is shared across all turns of the player, rather than being reset after every move.

The timer must be maintained independently for each player.# TASK: COMPLETE AUDIT, TESTING AND CORRECTION OF THE EXISTING DOMINO GAME

Act as a senior full-stack engineer, multiplayer game developer, game-rules specialist, and QA engineer.

Your task is to thoroughly audit, test, and correct the EXISTING 28-TILE DOMINO GAME in this project.

The goal is to make the existing implementation follow the official game rules specified below.

IMPORTANT:
- Do not rebuild the game from scratch.
- Do not assume that existing functionality is correct.
- Inspect the complete implementation before making changes.
- Test the actual gameplay, not just the visual interface.
- Identify missing mechanics, incorrect rules, scoring errors, broken interactions, and multiplayer issues.
- Correct all discrepancies directly in the existing code.
- Preserve functionality that is already implemented correctly.
- Do not modify unrelated games or game modes.
- Do not import rules from Bura, Joker, or any other card game.

This is a complete game-engine audit and correction task.

---

# PHASE 1 — INSPECT THE EXISTING IMPLEMENTATION

Before modifying the code:

1. Inspect the complete project structure.
2. Locate all Domino-related components and modules.
3. Inspect the existing game engine.
4. Inspect the domino tile definitions.
5. Inspect deck generation and shuffling.
6. Inspect initial dealing.
7. Inspect the starting-player selection.
8. Inspect legal tile placement validation.
9. Inspect the matching-number logic.
10. Inspect the Bazar (Market) and tile-drawing functionality.
11. Inspect normal hand completion.
12. Inspect blocked-game detection.
13. Inspect all five Riba scenarios.
14. Inspect point calculations and rounding.
15. Inspect overall match scoring.
16. Inspect the number-of-hands configuration.
17. Inspect Party Davi.
18. Inspect timers and time-bank management.
19. Inspect betting and technical failure refunds.
20. Inspect multiplayer synchronization and server-side validation.
21. Run the existing application and play actual games.
22. Examine the existing test suite and its coverage.

Create an internal audit checklist.

Classify each mechanic as:
- Correct.
- Incorrect.
- Missing.
- Partially implemented.
- Implemented but not adequately tested.

After completing the inspection, immediately fix the identified issues.

Do not stop after producing an audit report.

# PHASE 2 — OFFICIAL DOMINO RULES

The following rules are the source of truth.

## 1. Domino Set and Tile Definitions

The game uses exactly 28 domino tiles.

Each tile has two numerical values, ranging from 0 to 6.

The complete set is a standard double-six domino set:

0-0
0-1
0-2
0-3
0-4
0-5
0-6

1-1
1-2
1-3
1-4
1-5
1-6

2-2
2-3
2-4
2-5
2-6

3-3
3-4
3-5
3-6

4-4
4-5
4-6

5-5
5-6

6-6

Each tile must exist exactly once.

The game must contain exactly:
- 28 unique tiles.
- Two values per tile.
- Seven possible numerical values: 0, 1, 2, 3, 4, 5, 6.
- Seven double tiles.

Do not introduce additional tiles or modify the standard double-six inventory.

Represent each tile internally with a unique identifier and two numerical values.

Do not rely on visual appearance or array position to determine tile identity.

## 2. Initial Dealing

At the beginning of each hand:

- Player A receives 7 tiles.
- Player B receives 7 tiles.
- The remaining 14 tiles are placed face down in the Bazar (Market).

The tiles must be shuffled before dealing.

Ensure:
- Exactly 7 tiles per player.
- Exactly 14 tiles in the Bazar.
- No duplicated tiles.
- No missing tiles.
- No tile is simultaneously owned by two players.
- Opponent's tiles remain hidden.
- Bazar tiles remain hidden until drawn.

The total card inventory must always account for exactly 28 tiles.

## 3. Starting Player

The first hand starts with the player who holds the highest double.

Inspect the existing starting-player implementation and verify that it identifies the correct highest available double.

For example, 6-6 has priority over 5-5, 5-5 over 4-4, and so on.

Do not assume that the player with the highest individual non-double tile gets priority unless the existing officially established rules require it.

For subsequent hands:

- The winner of the previous hand starts the next hand.
- An exception applies when a hand is blocked: the player who blocked the game becomes the starter of the next deal.

Implement these conditions correctly.

Test:
- First hand starting with the highest double.
- Both players holding different doubles.
- Previous hand winner starts the next hand.
- Blocked-game player starts the next hand.
- Correct handling when no player holds a double, if this situation is possible under the existing rules.

Do not silently assign an arbitrary starting player in unusual cases.

## 4. Legal Tile Placement

A tile can only be placed next to an open end of the domino chain if the adjoining numerical values match.

For example:

If the current chain has open ends 2 and 5:
- A tile containing 2 can be placed on the left side.
- A tile containing 5 can be placed on the right side.
- A tile without either number cannot be played.

Implement correct tile orientation.

When a tile is placed:
- Match the correct number.
- Orient the tile appropriately.
- Update the chain.
- Update the two open ends.
- Update the player's hand.
- Synchronize the change with the opponent.

Support double tiles correctly.

The system must not allow:
- Mismatched tile placement.
- Playing tiles that the player does not own.
- Playing the same tile twice.
- Playing tiles out of turn.
- Placing a tile in an invalid chain position.

The game engine, not the frontend, must validate every placement.

# PHASE 3 — GAME OBJECTIVE AND SCORING

## 5. Tile Numerical Values

Every domino tile has two numerical values.

The tile's numerical value is the sum of its two sides.

Examples:
- 0-0 = 0 points.
- 0-6 = 6 points.
- 2-3 = 5 points.
- 4-4 = 8 points.
- 6-6 = 12 points.

Keep the tile's numerical value separate from its visual identity.

Use a centralized function to calculate the total pip value of a player's remaining tiles.

## 6. Hand Completion — Playing the Last Tile

A hand normally ends when one player uses their final tile.

The winner receives points based on the numerical value of the opponent's remaining tiles.

Implement automatic hand completion.

When the final tile is played:
- Stop further moves.
- Identify the winner.
- Calculate the opponent's remaining tile value.
- Apply the official rounding rule.
- Update the winner's match score.
- Record the hand result.
- Prepare the next hand if the match is not complete.

Prevent duplicate hand completion and duplicate point awards.

## 7. Point Rounding

The value of the tiles remaining in the opponent's hand must be calculated and rounded up to the next 5-point increment.

The resulting points are awarded to the hand winner.

Use an isolated rounding function.

Do not use normal mathematical rounding if the official rule requires rounding upward.

IMPORTANT:

Inspect the existing implementation and determine the exact rounding convention.

The supplied description refers to rounding up in 5-point increments and to an upper-ten calculation, so verify whether this means:

- Ceiling to the next multiple of 5.
- Ceiling to the next multiple of 10, with 5-point precision.
- Another established rounding convention in the existing game.

Do not choose an arbitrary formula.

Keep the rounding rule configurable and document the exact behavior used.

Test:
- Zero remaining points.
- One remaining point.
- Four remaining points.
- Five remaining points.
- Six remaining points.
- Nine remaining points.
- Ten remaining points.
- Values that fall between rounding thresholds.
- Large remaining totals.

Ensure that the rounded result is consistent everywhere in the game.

## 8. Pusta-Pusta Special Rule

Implement the special Pusta-Pusta condition.

Pusta-Pusta means that the opponent has only one tile remaining, and that tile is 0-0.

When this condition occurs:
- The winner receives 10 points.
- The special award must be applied according to this rule.
- The next hand starts with the previous hand's winner.

This is a special scoring case.

Do not simply calculate 0-0 as zero and award zero points.

Test:
- Opponent has only 0-0.
- Opponent has 0-0 plus another tile.
- Opponent has other zero-value combinations.
- Normal scoring versus the Pusta-Pusta exception.
- No accidental application of the special rule.

## 9. Overall Match Targets

Before creating the table, players can choose one of the following target scores:

- 75 points.
- 175 points.
- 255 points.
- 355 points.

The selected target must be stored in the table configuration.

The match score must be updated after each completed hand.

The match winner is determined by reaching the selected target according to the established match-scoring rules.

IMPORTANT:

The game also allows the table creator to select the number of hands, with a maximum of three.

These are separate configuration dimensions:
- Target score.
- Number of hands.

Do not confuse them.

Inspect the existing implementation to determine how the number-of-hands setting interacts with the overall target-score system.

Do not invent a new best-of or fixed-round scoring system.

Preserve the established behavior wherever it is consistent with the supplied rules.

Test all available target scores and hand-count configurations.

# PHASE 4 — THE BAZAR (MARKET)

## 10. Drawing Tiles

The Bazar contains the 14 tiles not distributed during the initial deal.

During gameplay, if a player does not have a tile that can legally be placed, the player must draw from the Bazar.

The player receives one randomly selected face-down tile.

Implement true random selection from the remaining Bazar tiles.

When a tile is drawn:
- Remove it from the Bazar.
- Assign it to the correct player.
- Keep the opponent's knowledge of the tile restricted.
- Update the Bazar count.
- Update the player's hand.
- Validate the player's next available action.

The player must not be able to choose or inspect a specific hidden tile before drawing it.

The draw must happen server-side.

Prevent:
- Drawing a tile twice.
- Drawing a tile that is no longer available.
- Drawing when the Bazar is empty.
- Drawing tiles out of turn.
- Manipulating random selection from the client.

IMPORTANT:

The source rule describes drawing one random tile.

Inspect whether the existing game requires another draw if the new tile is also unplayable.

Preserve the verified existing draw behavior. Do not automatically introduce an unlimited draw-until-playable mechanic without evidence.

## 11. Empty Bazar

When the Bazar is exhausted:
- Do not allow additional draws.
- Continue validating legal moves.
- Allow normal placement when possible.
- Detect blocked-game conditions accurately.

Do not force a player to lose or automatically end a hand simply because the Bazar is empty.

# PHASE 5 — BLOCKED GAMES AND RIBA

## 12. Blocked-Game Detection

A game becomes blocked when a player places a tile after which neither player has the ability to continue.

A blocked hand is not the same as a normal hand ending.

Implement a dedicated blocked-game state.

When a game is blocked:
- Stop normal play.
- Determine the correct Riba scenario.
- Calculate remaining tile values.
- Apply the corresponding Riba scoring rules.
- Determine the next starting player.
- Prevent an incorrect normal hand victory.

IMPORTANT:

A blocked game must not immediately finish the entire match, even if one player has already reached the selected overall target score.

The match must follow the special blocked-game progression and only finalize according to the applicable next-stage rules.

Do not treat blocked-game detection as simply checking whether both players have empty hands.

You must inspect possible legal plays and the Bazar state.

# 13. Riba — Five Required Scenarios

Implement all five Riba scenarios as separate, testable game-engine cases.

Do not combine them into a generic blocked-state handler that ignores their differences.

### Riba Scenario 1 — Neither Player Can Make a Move

Both players have tiles remaining, but neither can make a legal move.

The round is closed.

Calculate the remaining points for both players.

The player with fewer points receives the opponent's points.

IMPORTANT:
The supplied rule uses the wording that the player with fewer points is credited with the other player's points. Preserve this literal scoring behavior and inspect the existing implementation for its established interpretation.

Do not silently reverse the award.

### Riba Scenario 2 — Both Players Have Equal Remaining Points

If both players have exactly the same remaining points:

1. Start the next stage.
2. Determine the winner of that stage.
3. Award that winner the combined Riba points from both players.

The combined score is:

Player A's remaining points + Player B's remaining points.

Make sure these points are awarded exactly once.

Test:
- Equal remaining points.
- Correct combined total.
- Winner of the next stage receives the combined total.
- No duplicate scoring.
- Correct next-stage player state.

### Riba Scenario 3 — Only a Double in the Bazar Can Continue the Game

Both players have tiles remaining.

The only tiles that could allow the game to continue are doubles currently located in the Bazar.

In this specific case:
- The game is closed.
- Neither player draws from the Bazar.
- The remaining points are calculated.
- Apply the correct Riba scoring behavior.

Do not allow the normal market draw mechanism to override this exception.

### Riba Scenario 4 — Required Double Belongs to the Player Who Previously Played a Tile

Both players have tiles remaining.

Continuing the game is only possible with a double held by the player who previously placed a tile.

In this situation:
- The opponent does not draw from the Bazar.
- The player holding the required double places that pair.
- Remaining points are calculated according to the applicable scoring rules.

Validate the tile ownership and the exact sequence of actions.

### Riba Scenario 5 — Required Double Belongs to the Player Who Did Not Previously Play a Tile

Both players have tiles remaining.

The only possible continuation requires a double held by the player who did not previously place a tile.

In this situation:
- The other player places that pair.
- However, the player who placed the tile immediately before the double was played is still considered the player who blocked the game.
- The blocked-game starting-player assignment must follow this rule.

Do not assign the blocker simply based on who placed the final double.

Track the relevant previous move and player identity explicitly.

## 14. Riba State Management

Create a dedicated Riba resolver.

It must determine:
- Whether a hand is blocked.
- Which of the five scenarios applies.
- Which player owns the relevant double.
- Whether the Bazar contains a required double.
- Whether players have possible legal moves.
- Which player is considered the blocker.
- How points are calculated.
- Whether a next stage is required.
- Which player starts the next deal.
- Whether the match can continue.

Test all five cases independently.

Test combinations of:
- Doubles in player hands.
- Doubles in the Bazar.
- No legal moves.
- Equal remaining points.
- Unequal remaining points.
- Empty Bazar.
- Previously placed tiles.
- Multiple doubles.

Do not use incomplete conditions that accidentally classify multiple Riba scenarios as the same case.

# PHASE 6 — PARTY DAVI

## 15. Available Game Types

Before creating a table, the player can choose:

1. Normal Game.
2. Party Davi.

Normal Game must not provide Party Davi functionality.

Party Davi allows players to propose stake increases during gameplay.

Ensure that the chosen game type is saved in the actual server-side table configuration.

## 16. Party Davi Sequence

Implement the following exact sequence:

Davi → Se → Chari → Fanji → Shashi.

Available values:

| Offer | Value |
|---|---:|
| Davi | 2 |
| Se | 3 |
| Chari | 4 |
| Fanji | 5 |
| Shashi | 6 |

Players may propose these increases to one another during a match.

Implement:
- Offer initiation.
- Offer presentation.
- Offer acceptance.
- Offer rejection.
- Sequential escalation.
- Current offer display.
- Match-state updates.
- Correct stake calculation.

Do not allow:
- Skipping levels without authorization.
- Repeating an already resolved offer.
- Accepting the same offer twice.
- Unauthorized offers in Normal Game.
- Invalid offer escalation.

## 17. Davi Challenge and X2–X6 Escalation

The game description specifies that:

When Davi is proposed, players agree to play for two points.

The player who accepts the challenge receives the advantage of proposing further increases to the opponent:

- X2.
- X3.
- X4.
- X5.
- X6.

Implement the existing challenge-response sequence.

Inspect the current implementation to determine the exact offer and acceptance order.

Do not interpret X2–X6 as arbitrary independent buttons if the official behavior requires sequential escalation.

Keep the escalation logic centralized.

## 18. Party Davi Rejection

This is a critical rule.

If a player refuses a Party Davi offer:
- That player loses the entire match.
- The opponent is declared the match winner.
- The current hand must not simply be recorded as a normal loss.
- The match must be finalized correctly.

Test refusal at every escalation level.

Do not invent additional penalties.

# PHASE 7 — TURN TIMER AND TIME BANK

## 19. Standard Timer

Each player has a total available time of 2 minutes and 30 seconds.

The time structure:

- 30 seconds per turn.
- An additional 2-minute time bank.

The additional time is consumed when a player needs more than the standard 30 seconds.

The time bank must be persistent and independent for each player.

For each turn:
1. Start the 30-second countdown.
2. When the standard time expires, consume from the player's remaining time bank.
3. Stop the countdown when the player completes a valid move.
4. Preserve the remaining time bank for subsequent turns.

Do not reset the extra two minutes after every move.

Do not give one player the opponent's remaining time.

## 20. Timer Synchronization

The server must be authoritative for all timers.

The UI should display:
- Current turn time.
- Remaining time bank.
- Active player.
- Timeout state.

Ensure:
- Both players see synchronized timers.
- Timers start at the correct moment.
- Timers stop after legal moves.
- Invalid moves do not incorrectly reset timers.
- Page refresh does not restore consumed time.
- Reconnection restores the correct remaining time.
- Duplicate actions cannot reset the timer.

If a player exhausts their available time, follow the existing game's established timeout penalty and finalization behavior.

Do not invent a financial penalty or match result that is not specified in the Domino rules.

# PHASE 8 — TABLE CREATION AND CONFIGURATION

## 21. Table Settings

Audit the table-creation interface.

It must support:

### Match Target
- 75 points.
- 175 points.
- 255 points.
- 355 points.

### Number of Hands
- Existing supported configurations.
- Maximum of 3 hands.

### Game Type
- Normal Game.
- Party Davi.

### Stake
- Configurable monetary stake, using the existing wallet and betting system.

The selected settings must be:
- Validated before table creation.
- Persisted in the backend.
- Visible to both players.
- Applied by the actual game engine.
- Protected against modification after the game starts.

Do not display settings that have no functional effect.

# PHASE 9 — TECHNICAL FAILURE AND REFUNDS

## 22. Technical Failure Handling

If a verified technical failure occurs, all placed bets must be cancelled and returned to the respective players.

Inspect the existing wallet and betting implementation.

Implement:
- Safe refunds.
- Idempotent transactions.
- Correct balance restoration.
- Transaction records.
- Duplicate refund prevention.
- Server-side failure validation.

Prevent users from arbitrarily triggering a refund by modifying client requests.

Do not build another wallet if one already exists.

Do not simulate refunds visually without updating the actual financial system.

# PHASE 10 — MULTIPLAYER AND SECURITY

## 23. Authoritative Game State

All critical game actions must be validated by the authoritative backend.

Validate:
- Player identity.
- Tile ownership.
- Tile placement.
- Matching numbers.
- Turn order.
- Bazar draws.
- Remaining tile count.
- Riba conditions.
- Blocked-game identification.
- Point calculations.
- Rounding.
- Pusta-Pusta.
- Party Davi offers.
- Match completion.
- Timer expiration.
- Technical failure refunds.

Prevent:
- Playing opponent's tiles.
- Playing a tile twice.
- Drawing a specific hidden tile.
- Manipulating the Bazar.
- Changing point totals.
- Bypassing turn order.
- Incorrect Riba activation.
- Duplicate point awards.
- Duplicate match completion.
- Duplicate refunds.

The backend must protect the contents of hidden tiles.

A player's browser must not be able to access all Bazar tile identities or the opponent's hand.

Support:
- Network interruption.
- Reconnection.
- Browser refresh.
- Stale game state.
- Duplicate requests.
- Simultaneous player actions.

Both players must always receive a consistent view of the game.

# PHASE 11 — UI AND UX AUDIT

## 24. Domino Board and Tile Interaction

Inspect the existing Domino interface.

Preserve the platform's existing visual identity.

Improve any elements that make the game difficult to understand or use.

Check:

### Game Board
- Correct domino chain layout.
- Clear left and right open ends.
- Proper tile orientation.
- Correct double-tile presentation.
- Smooth tile placement animations.
- No overlapping tiles.
- Support for long domino chains.

### Player Hands
- Clear separation between both players.
- Readable tile values.
- Proper selection indicators.
- Easy tile placement.
- Hidden opponent tiles.
- Correct hand count.

### Bazar
- Visible remaining tile count.
- Proper face-down tile representation.
- Clear draw interaction.
- Correct empty-market state.

### Scores
- Current hand points.
- Overall match score.
- Selected target score.
- Opponent's remaining tile count, where allowed.
- Current round or hand number.

### Special Situations
- Pusta-Pusta notification.
- Riba notifications.
- Blocked-game notification.
- Which Riba scenario was activated, where appropriate.
- Party Davi offers.
- Current stake.
- Turn timer.
- Remaining time bank.
- Match winner notification.

The interface must clearly communicate whose turn it is and which tiles are playable.

## 25. Responsive Design

The Domino board must work correctly on:
- Desktop.
- Tablets.
- Mobile phones.

Ensure:
- Long domino chains remain usable.
- Players can navigate the board.
- Tiles are large enough to recognize.
- Touch selection works reliably.
- Important controls remain accessible.
- No overlapping controls.
- No clipped scores or timer elements.

Do not sacrifice gameplay usability for decorative animations.

## 26. Georgian Localization

Inspect and correct the existing Georgian localization.

Ensure consistent spelling and terminology for:
- დომინო.
- ბაზარი.
- ქვა.
- დუბლი.
- რიბა.
- პუსტა-პუსტა.
- სტავკიორი.
- ხელი.
- პარტია.
- დავი.
- სე.
- ჩარი.
- ფანჯი.
- შაში.

Correct:
- Button labels.
- Notifications.
- Error messages.
- Game results.
- Table settings.
- Timer descriptions.
- Riba explanations.

Do not randomly translate or rename established game terminology.

# PHASE 12 — AUTOMATED TESTING

## 27. Unit Tests

Create a comprehensive test suite.

### Domino Inventory
- Exactly 28 tiles.
- All 28 combinations.
- Seven doubles.
- No duplicates.
- Correct unique identifiers.
- Correct pip calculations.

### Initial Dealing
- Seven tiles per player.
- Fourteen in Bazar.
- No duplicates.
- No missing tiles.
- Correct hidden information.

### Starting Player
- Highest double.
- All double-ranking cases.
- Previous hand winner.
- Blocked-game player.
- Exceptional cases with no doubles.

### Tile Placement
- Matching left endpoint.
- Matching right endpoint.
- Valid double placement.
- Invalid placement.
- Correct orientation.
- Correct chain updates.
- Invalid ownership.
- Out-of-turn move rejection.

### Bazar
- Random tile draw.
- Correct ownership.
- Correct market count.
- Hidden card privacy.
- Unplayable drawn tile.
- Empty Bazar.
- Duplicate draw prevention.

### Normal Hand Completion
- Last tile played.
- Correct winner.
- Correct remaining tile total.
- Correct score rounding.
- Correct hand transition.

### Pusta-Pusta
- Only 0-0 remains.
- Ten-point award.
- 0-0 plus another tile.
- No false activation.
- Correct next starting player.

### Blocked Game
- Neither player can move.
- Correct blocker.
- No normal hand completion.
- Match target already reached.
- Correct next-hand transition.

### Riba
- Scenario 1.
- Scenario 2.
- Scenario 3.
- Scenario 4.
- Scenario 5.
- Equal remaining points.
- Unequal remaining points.
- Doubles in Bazar.
- Doubles in player hands.
- Correct blocker identification.
- Correct points awarded.
- Correct next starting player.

### Party Davi
- Normal Game restrictions.
- Davi.
- Se.
- Chari.
- Fanji.
- Shashi.
- X2–X6.
- Offer acceptance.
- Offer rejection.
- Match loss on refusal.
- Correct stake calculation.

### Timer
- 30-second turn timer.
- 2-minute time bank.
- Multiple consecutive turns.
- Partial time-bank consumption.
- Exhausted time bank.
- Reconnection.
- Browser refresh.
- Duplicate action.

### Financial
- Correct stake.
- Correct settlement.
- Technical failure.
- Correct refunds.
- Duplicate refund prevention.
- Accurate transaction records.

# PHASE 13 — END-TO-END TESTING

## 28. Play Real Matches

Do not rely exclusively on unit tests.

Run the actual application and test complete games with two independent players.

Test:
1. Normal Domino game.
2. All available target scores.
3. Different hand-count configurations.
4. Normal tile matching.
5. Drawing from the Bazar.
6. Empty Bazar.
7. Normal hand victory.
8. Pusta-Pusta.
9. All five Riba scenarios.
10. Equal-score Riba.
11. Blocked game after reaching the target.
12. Correct starting player for the next hand.
13. Party Davi escalation.
14. Party Davi refusal.
15. Time-bank depletion.
16. Network disconnection and reconnection.
17. Match completion.
18. Technical failure and refund behavior.

Verify that both players see correct and synchronized game states after every action.

Test the actual user interface and backend.

Do not simulate both players using the same client state and claim multiplayer testing is complete.

# PHASE 14 — FINAL CORRECTIONS AND VERIFICATION

## 29. Fix Everything Found During the Audit

Once the audit and testing are complete:

1. Fix incorrect tile logic.
2. Fix initial dealing.
3. Fix starting-player selection.
4. Fix legal tile placement.
5. Fix tile orientation.
6. Fix Bazar drawing.
7. Correct scoring and rounding.
8. Fix Pusta-Pusta.
9. Implement all five Riba scenarios.
10. Correct blocked-game behavior.
11. Fix hand and match progression.
12. Fix Party Davi.
13. Fix timer and time-bank management.
14. Correct multiplayer synchronization.
15. Fix hidden-information security.
16. Fix financial refunds.
17. Correct UI inconsistencies.
18. Fix Georgian localization.
19. Run the complete test suite again.

Preserve all correctly implemented functionality.

Do not rewrite unrelated modules unnecessarily.

Do not use hardcoded winners.

Do not use predetermined domino distributions to simulate a working game.

Do not leave non-functional buttons or placeholder mechanics.

Do not claim a test passed unless it was actually executed.

# PHASE 15 — RULE AMBIGUITIES AND EXISTING BEHAVIOR

## 30. Verify Unspecified Mechanics

Some details in the supplied rules require examination of the existing implementation.

Do not silently invent gameplay rules.

Pay particular attention to:

### Starting Player
How should the game start if neither player receives a double?

### Drawing
After drawing one tile from the Bazar, can the player draw another if the new tile is still unplayable?

### Scoring Rounding
Does rounding mean the next multiple of five or another upper-ten calculation?

### Match Progression
How does the selected number of hands (maximum three) interact with the selected score target?

### Riba Scenario 1
The rule states that the player with fewer remaining points receives the opponent's points. Verify exactly how this is represented in the existing scoring system.

### Riba Scenario 2
What exactly constitutes the next stage, how does it begin, and when is the combined score awarded?

### Riba Scenarios 4 and 5
Verify the exact ownership and placement sequence of the required double, and how the blocker is identified.

### Blocked Match
The supplied rules state that reaching the target score does not immediately finish the match during a blocked hand. Verify the correct next-stage and match-finalization behavior.

For each ambiguity:
- Inspect existing code.
- Inspect existing tests.
- Preserve established correct behavior.
- Isolate unresolved mechanics in the game-rules configuration.
- Document the exact behavior.
- Never present an assumption as an officially confirmed rule.

Do not stop the implementation because of ambiguity. Complete all mechanics that can be reliably implemented.

# 31. FINAL COMPLETION REPORT

At the end of the task, provide:

1. What was already implemented correctly.
2. What rules were incorrect.
3. What mechanics were missing.
4. All fixes made.
5. Files and modules modified.
6. New tests added.
7. Unit-test results.
8. End-to-end test results.
9. Multiplayer test results.
10. Financial and refund test results.
11. Any remaining ambiguities.
12. Any remaining technical limitations.

Provide clear evidence that a complete match has been tested from table creation through final result.

**FINAL PRIORITY: Correct the EXISTING Domino implementation to follow the official 28-tile rules. Audit first, test every mechanic, fix all discrepancies, and verify the complete game. Do not stop at analysis or a visual redesign.**3. Most important things to verify
Critical mechanics
Priority	Mechanic	What can go wrong
Critical	Riba — 5 scenarios	Incorrect blocked-game scoring
Critical	28-tile inventory	Missing or duplicated tiles
Critical	Pusta-Pusta	Missing special 10-point award
Critical	Blocked match	Incorrectly ending a match after reaching the target
Critical	Score rounding	Incorrect points awarded after a hand
High	Bazar	Drawing tiles incorrectly or exposing hidden tiles
High	Starting player	Incorrect starter after a normal or blocked hand
High	Party Davi	Incorrect escalation or match-loss handling
High	Timer	Resetting the 2-minute time bank on every turn

International Backgammon and Georgian Nardi
There are two separate rule sets in your description. They share the basic backgammon mechanics, but have important differences in doubling, turn completion, and legal moves. They should be implemented as two distinct game modes, not combined into one set of rules.
A. International Backgammon Rules
1. General Rules
Backgammon is played between two players on a dedicated backgammon board. The objective is to reach a predetermined match score.

A match may consist of one or several individual games (hands).

Each player uses 15 checkers of a different color. Players move their checkers toward their respective home boards according to the numbers rolled on the dice.

Each player uses two dice (one pair). The players' board sides and home-board positions are determined in advance, either by mutual agreement or by a random selection, such as rolling dice.
2. Starting a Game
At the beginning of each game, both players roll one die.

The player who rolls the higher number makes the first move and plays using the numbers rolled by both players.

If both players roll the same number, the opening roll must be repeated.
3. Moving Checkers
A checker can only be placed on a point where the opponent has no more than one checker.

If a player lands on a point occupied by exactly one opposing checker, that checker is hit and removed from the point.
4. Re-entering a Hit Checker
A hit checker is placed on the bar and must re-enter the opponent's home board.

The player must use a rolled die to enter on the corresponding point.

If all available entry points are occupied by two or more opposing checkers, the player cannot enter and must forfeit any moves they cannot legally make.

A player cannot make other moves while they still have a checker on the bar if re-entry is possible and required.
5. Bearing Off Checkers
A player can start bearing off checkers only after all 15 of their checkers have entered their own home board.

Checkers are removed from the board using the numbers rolled on the dice, according to the corresponding points.

If a player's checker is hit during the bearing-off stage, it must re-enter the board and return to the player's home board before bearing off can continue.
6. Maximum Legal Moves
A player must use the maximum number of legal moves available from the rolled dice.

If it is impossible to play both dice together, but each die can be played individually, the player must use the higher-valued die where the rules require this.

If neither dice value can be played legally, the turn passes to the opponent.

For doubles, all four available moves must be played when legally possible.
7. Dice and Turn Completion
The player's dice must remain on the board until their turn has been completed.

A turn is considered complete only when the player removes their dice from the board.

When a game clock is being used, the turn is considered complete when the player presses their clock button.

A player is not allowed to:
- Remove the opponent's dice.
- Roll their own dice before the opponent has completed their turn.
If these restrictions are violated, the opponent has the right to request that the dice be rolled again.
8. Invalid Dice Rolls
A dice roll must be repeated if:
- A die falls off the board.
- A die does not land flat on the board, with one complete side resting on the surface.
- A foreign object interferes with or moves a die.
9. Winning a Game
The player who bears off all 15 of their checkers before their opponent wins the game.
10. Doubling Cube
The doubling cube is used when a match is played to more than one point.

It allows a player to double the value of the current game.

The doubling sequence follows powers of two:

2 → 4 → 8 → 16 → 32 → 64

The doubling process works as follows:
- Either player may make the first doubling offer.
- After the first offer, further increases can only be proposed by the opposing player.
- Players take turns offering further increases.
- A doubling offer must be made before the player rolls the dice for their turn.
The opponent can either:
1. Accept the offer, increasing the game value and taking ownership of the doubling cube.
2. Reject the offer and resign the current game.
If the offer is rejected, the player who refuses loses the game at the cube value that existed before the offer.

Acceptance is represented by placing the doubling cube on the player's side of the board, with the proposed value facing up.
11. Game-Winning Multipliers
Depending on the final board position, a game victory may be worth one, two, or three points multiplied by the current doubling-cube value.

Oin (Single Game):

The opponent has borne off at least one checker when the game ends.

The winner receives the normal game value.

Mars (Gammon):

The opponent has not borne off any checkers.

The winner receives double the current game value.

Koksi (Backgammon):

The opponent has not borne off any checkers and still has at least one checker on the bar or in the winner's home board.

The winner receives triple the current game value.
12. Crawford Rule
The Crawford Rule applies when either player is exactly one point away from winning the match.

The following game must be played without the doubling cube.

The doubling cube becomes available again in subsequent games if the match continues.

B. Georgian Nardi Rules
1. General Rules
Georgian Nardi is played between two players on a dedicated backgammon board until one player reaches a predetermined match score.

Each player uses one pair of dice.

The players' respective sides of the board and home-board positions are determined in advance, either by mutual agreement or by a random selection, such as rolling dice.

The game may consist of one or several individual games (hands).

Each player has 15 checkers of a different color.

Players move their checkers toward their respective home boards according to the dice results.
2. Starting a Game
At the beginning of a game, both players roll one die.

The player with the higher result starts the game.

If both players roll the same number, the starting roll must be repeated.
3. Moving Checkers
A checker can only be placed on a point where the opponent has no more than one checker.

If a player places a checker on a point occupied by exactly one opposing checker, the opponent's checker is hit.
4. Re-entering a Hit Checker
A hit checker must re-enter through the opponent's home board.

The player must use a rolled dice value to enter on the corresponding point.

If all available entry points are occupied, the player cannot make the move.
5. Bearing Off Checkers
A player can only start bearing off checkers after all 15 checkers have entered their own home board.

Checkers are removed according to the numbers rolled on the dice and the corresponding points.

If a player's checker is hit while bearing off, the player must re-enter that checker and return it to their home board before continuing to bear off other checkers.
6. Maximum Legal Moves
A player is required to make the maximum number of legal moves available from the dice roll.

If both dice cannot be used together, but either die can be used individually, the player must use the higher-valued die when required by the rules.

If neither dice value can be played, the turn passes to the opponent.
7. Turn Completion and Move Restrictions
A player's turn is considered complete only after all available moves have been made.

Once a player has made a move, that move cannot be undone.

Players are not allowed to:
- Remove dice from the board.
- Roll dice before the opponent has completed their turn.
If these restrictions are violated, the opponent has the right to demand a new dice roll.
8. Invalid Dice Rolls
The dice must be rolled again if:
- A die falls off the board.
- A die does not land flat on the board, with one complete side resting on the surface.
- A foreign object interferes with or moves a die.
9. Winning a Game
The player who bears off all 15 of their checkers before their opponent wins the game.
10. Doubling Cube and Stake Increases
The doubling cube is used depending on the tournament format, when a match is played to more than one point.

It allows players to increase the value of the current game.

Unlike the international version, the Georgian rules specify the following sequence:

2 → 3 → 4 → 5 → 6

Players can propose further increases using the doubling cube.

The procedure is:
- Either player can make the first doubling offer.
- After the first offer, further increases can only be proposed by the opponent.
- Players take turns proposing further increases.
- Offers must be made before rolling the dice for their respective turns.
The opponent can accept the offer or resign the current game.

If the offer is rejected, the player who refuses loses the game at the cube value that existed before the offer.

Acceptance is represented by placing the doubling cube on the accepting player's side of the board, with the proposed value facing up.
11. Game-Winning Multipliers
Depending on the final board position, the winning result can be worth one, two, or three times the current game value.

Oin (Single Game):

The opponent has borne off at least one checker.

The winner receives the normal game value.

Mars (Gammon):

The opponent has not borne off any checkers.

The winner receives double the current game value.

Koksi (Backgammon):

The opponent has not borne off any checkers and has at least one checker on the bar or remaining in the winner's home board.

The winner receives triple the current game value.
12. Special Georgian Rule — Hitting and Covering
A player is not allowed to hit an opponent's checker in their own home board and then make a subsequent move to cover or protect the position.

This is a special restriction of Georgian Nardi and must not automatically be applied to International Backgammon.
# TASK: COMPLETE AUDIT, TESTING AND CORRECTION OF THE EXISTING BACKGAMMON GAME

Act as a senior game developer, full-stack engineer, multiplayer systems architect, and professional QA engineer specializing in board games.

Your task is to thoroughly audit, test, and correct the EXISTING BACKGAMMON IMPLEMENTATION in this project.

The game must support two separate rule variations:

1. INTERNATIONAL BACKGAMMON.
2. GEORGIAN NARDI.

Both variants share the fundamental backgammon mechanics, but have different rules concerning doubling, turn completion, and legal checker movements.

Your primary objective is to inspect the current implementation, compare it against both official rule sets below, identify all discrepancies, and fix the existing code.

IMPORTANT:
- Do not rebuild the game from scratch.
- Do not assume that existing mechanics are correct.
- Do not simply redesign the board.
- Inspect the existing game engine and actual multiplayer implementation.
- Test the complete gameplay, including complex dice combinations and edge cases.
- Preserve functionality that is already implemented correctly.
- Implement the two variants independently.
- Do not accidentally apply Georgian-specific restrictions to International Backgammon.
- Do not apply International-only rules, such as Crawford, to Georgian Nardi unless the existing tournament configuration explicitly requires them.
- Do not modify unrelated games.

This is a complete game-engine audit, correction, and verification task.

---

# PHASE 1 — AUDIT THE EXISTING IMPLEMENTATION

Before making changes:

1. Inspect the complete project structure.
2. Locate all Backgammon and Georgian Nardi components.
3. Identify the existing board representation.
4. Inspect checker positioning and movement logic.
5. Inspect dice generation and validation.
6. Inspect opening-roll logic.
7. Inspect legal move generation.
8. Inspect hit-checker and bar management.
9. Inspect checker re-entry.
10. Inspect bearing-off mechanics.
11. Inspect doubles and four-move handling.
12. Inspect move undo and turn completion.
13. Inspect game and match scoring.
14. Inspect doubling cube functionality.
15. Inspect Crawford Rule implementation.
16. Inspect Georgian-specific rules.
17. Inspect player clocks, if implemented.
18. Inspect multiplayer synchronization.
19. Inspect all existing tests.
20. Run the actual game and play complete matches.

Create an audit checklist.

Classify each mechanic as:
- Correct.
- Incorrect.
- Missing.
- Partially implemented.
- Implemented but not properly tested.

After completing the inspection, immediately fix all identified discrepancies.

Do not stop after preparing an audit report.

# PHASE 2 — TWO INDEPENDENT GAME VARIANTS

## 1. Game Mode Selection

The platform must support two clearly separated game variants:

### International Backgammon
Uses the international rules specified in this prompt.

### Georgian Nardi
Uses the Georgian rules specified in this prompt, including its special restrictions.

The selected variant must be stored in the actual table/game configuration.

The backend must always know which ruleset applies to the current match.

Implement a centralized ruleset configuration, for example:

- InternationalBackgammonRules.
- GeorgianNardiRules.

The two modes can share common board, dice, and movement infrastructure, but variant-specific validation must remain independent.

Do not implement both variants as one set of rules with cosmetic differences.

Every difference must affect actual game behavior.

# PHASE 3 — BOARD AND CHECKER MANAGEMENT

## 2. Board Structure

Implement a proper backgammon board.

The board must contain:

- 24 points.
- Two opposing home boards.
- Two outer boards.
- A central bar.
- A bearing-off area for each player.
- 15 checkers belonging to Player A.
- 15 checkers belonging to Player B.

Each player must have a distinct checker color.

Players move checkers around the board in opposite directions toward their own home boards.

The board orientation must be consistent for both players.

Verify that:
- Both players see the correct orientation.
- Movement directions are opposite.
- The home-board regions are correctly assigned.
- Bar positions are correct.
- Bearing-off areas belong to the correct player.
- No checker can occupy an impossible position.

## 3. Initial Checker Position

Inspect the existing initial board configuration.

The international variant must use the established standard international backgammon starting layout.

Each player starts with exactly 15 checkers.

If the Georgian variant uses the same starting layout, preserve it. Do not introduce a different distribution without an established rule.

Implement initial positions using centralized board configuration rather than hardcoded UI coordinates.

Test that each player has exactly 15 checkers accounted for across:
- Board points.
- Bar.
- Already borne-off checkers.

At every moment, the total number of checkers belonging to each player must remain exactly 15.

## 4. Board-Side Selection

Before the game begins, players must determine their respective board sides.

This can be done by:
- Mutual agreement.
- Random selection.
- Rolling dice.

The selected orientation must be stored in the match state.

Do not allow players to change their board side after the match begins.

Both players must see consistent positioning and movement directions.

# PHASE 4 — DICE SYSTEM

## 5. Dice Generation

Both players play using dice.

The International Backgammon description refers to two dice (one pair), while its wording also mentions an alternative dice arrangement. The Georgian rules explicitly specify one pair.

Inspect the existing project configuration and preserve the intended supported dice setup.

Do not accidentally introduce four-dice gameplay without verifying that it is required.

For standard digital gameplay:
- Dice results must be generated by the authoritative server.
- Each die must return a value between 1 and 6.
- Results must be independent and unbiased.
- The client must not be able to choose or modify the result.
- Both players must receive the same authoritative result.
- Animation must reflect the actual server-generated result.

Do not generate dice outcomes only in the frontend.

## 6. Opening Roll

At the beginning of every new game:

1. Each player rolls one die.
2. Compare the two results.
3. The player with the higher result starts.
4. The opening roll determines the first move according to the established opening-roll rules.
5. If the results are equal, both players roll again.

Validate:
- Player A wins the opening roll.
- Player B wins the opening roll.
- Equal opening dice.
- Repeated ties.
- Correct starting-player assignment.
- Correct dice usage for the opening move.

Do not allow the opening-roll winner to reroll the dice arbitrarily.

## 7. Normal Dice Rolls

During a turn, the player rolls the two dice.

Each die provides a separate movement value.

A player may:
- Move two different checkers, one using each die.
- Move the same checker twice, provided both individual moves are legal.
- Use the dice in either legal order.

For doubles:
- The player receives four moves of the same value.
- All four moves must be used when legally possible.

Do not implement doubles as only two moves.

Generate the complete set of legal move sequences.

The game engine must evaluate not just individual possible moves, but all possible combinations of consecutive moves.

# PHASE 5 — LEGAL CHECKER MOVEMENT

## 8. Normal Movement

A checker can land on:

1. An empty point.
2. A point containing the player's own checkers.
3. A point occupied by exactly one opposing checker.

A point containing two or more opposing checkers is blocked.

If a player lands on a point containing exactly one opposing checker:
- The opposing checker is hit.
- It is removed from its point.
- It is placed on the central bar.

A player cannot land on a point blocked by two or more opposing checkers.

Implement these rules as authoritative backend validation.

Test:
- Empty points.
- Own occupied points.
- Opponent single-checker points.
- Opponent blocked points.
- Correct hitting.
- Incorrect hitting.
- Correct checker count.
- Invalid movement direction.

## 9. Hit Checkers and the Bar

When a player's checker is hit, it goes onto the bar.

A player with one or more checkers on the bar must re-enter them before moving other checkers.

Re-entry takes place in the opponent's home board using the corresponding dice value.

The destination must be legal.

If the destination is blocked by two or more opposing checkers, the player cannot enter using that die.

If both entry points are blocked:
- The player cannot move.
- The turn passes if no legal alternative is available.

If one die permits re-entry but the other does not, the player must make the maximum legal number of moves.

Test:
- One checker on the bar.
- Multiple checkers on the bar.
- Both dice can enter.
- Only one die can enter.
- Both entry points blocked.
- One entry point blocked.
- Successful entry.
- Entry onto an opponent's single checker.
- Correct transfer of the opponent's checker to the bar.

Do not allow a player to move another checker while a checker remains on the bar when legal re-entry is still required.

## 10. Maximum Legal Move Rule

A player must make the maximum number of legal moves available from their dice roll.

Implement complete legal-move sequence evaluation.

Rules:

- If both dice can be played, both must be played.
- If only one die can be played, the player must play that die.
- If only one of two different dice can be played, use the higher die when the rules require it.
- If neither die can be played, the turn passes to the opponent.
- When doubles are rolled, all four moves must be played when legally possible.

Do not allow the player to skip a legal higher die in favor of an illegal or lower-priority sequence.

This logic must be centralized in the game engine.

Test every combination of:
- Two different dice.
- Doubles.
- One playable die.
- Two individually playable but incompatible moves.
- Bar-entry restrictions.
- Blocked home-board points.
- Bearing-off situations.

Do not simply validate the first selected checker movement.

The engine must determine all legally valid move sequences.

# PHASE 6 — BEARING OFF

## 11. Bearing-Off Eligibility

A player can begin bearing off only when all 15 of their checkers are inside their own home board.

A checker outside the home board or on the bar prevents bearing off.

Implement exact validation.

## 12. Bearing-Off Mechanics

A player uses dice results to remove checkers from the corresponding points.

Inspect the existing implementation and ensure it follows the established international bearing-off rules.

Test:
- Exact die matches.
- Multiple checkers on a point.
- Higher die used when a higher point is occupied.
- Oversized dice values when no checkers are on higher points, where permitted by the applicable rules.
- Remaining checkers on lower points.
- Bearing off both dice.
- Bearing off with doubles.
- Invalid bearing-off attempts.

Do not allow a player to bear off while any checker is outside their home board.

## 13. Being Hit During Bearing Off

If a checker is hit while the player is bearing off:

1. The checker goes to the bar.
2. The player must re-enter it.
3. The checker must return to the player's home board.
4. Only then can bearing off resume.

The player must not be able to continue bearing off while a checker is on the bar or outside their home board.

Test this complete sequence.

# PHASE 7 — INTERNATIONAL BACKGAMMON RULES

## 14. International Turn Completion

International Backgammon has a specific dice-removal rule.

The player's dice remain on the board until the turn is completed.

The turn is considered complete only when:
- The player removes their dice from the board.
- Or, in a clock-enabled game, the player presses their clock button.

A player must not remove the opponent's dice.

A player must not roll their own dice before the opponent has completed their turn.

If a player violates these restrictions, the opponent can request a reroll according to the rules.

Implement a proper turn state:
- Dice rolled.
- Moves pending.
- Legal moves completed.
- Awaiting dice removal.
- Turn completed.

The opponent must not be able to start a new roll while the previous turn is still active.

IMPORTANT:

The exact undo behavior before dice removal is not specified in the supplied rules. Inspect the existing international implementation and established behavior. Do not invent unrestricted move undo.

## 15. Invalid Dice Rolls

In physical play, a dice roll must be repeated if:
- A die falls outside the board.
- A die does not land flat with a complete side resting on the board.
- A foreign object interferes with or moves the die.

For an online game, use authoritative server-generated dice.

Do not build fake physical-dice detection into a digital game.

If the application supports manual or physical dice input, validate these conditions through that input workflow.

# PHASE 8 — GEORGIAN NARDI RULES

## 16. Georgian Turn Completion

Georgian Nardi has a different turn-completion rule.

A turn is complete only after the player has made all available legal moves.

Once a checker has been moved, the move cannot be undone.

Implement this as an actual ruleset restriction.

Do not simply disable the undo button visually while allowing the backend to reverse moves.

The authoritative game engine must reject undo requests after a move has been committed.

Test:
- First legal move.
- Second legal move.
- Double rolls.
- Invalid move.
- Attempted undo.
- Turn completion.
- Reconnection during an unfinished turn.

The opponent must not be allowed to roll dice before the current player has finished.

## 17. Georgian Special Rule — Hitting and Covering

This is a critical difference between Georgian Nardi and International Backgammon.

Georgian Nardi prohibits a player from:

- Hitting an opponent's checker in their own home board.
- Then making a subsequent checker move to cover or protect that position.

Implement this restriction specifically in Georgian Nardi.

Do not apply this restriction to International Backgammon.

Inspect the existing implementation and determine the exact sequence considered a prohibited hit-and-cover move.

Create a dedicated validation rule.

The rule must be enforced even when a player attempts to submit actions directly through the API.

Test:
- Hitting an opponent's checker in the player's own home board.
- Attempting to cover the position with another checker in the same turn.
- Attempting to use the second die to perform the prohibited cover.
- Attempting the same operation with doubles.
- Legal hits that do not violate the restriction.
- The equivalent move in International Backgammon, where normal international rules apply.

If the exact interpretation of "covering for protection" is ambiguous in the existing implementation, isolate it in the Georgian rules module and document the interpretation used.

Do not disable all hitting in the home board.

The restriction concerns the prohibited combination of hitting and subsequent covering, not ordinary legal hits.

# PHASE 9 — GAME AND MATCH SCORING

## 18. Single Game — Oin

A player wins normally when they bear off all 15 checkers and the opponent has already borne off at least one checker.

The winner earns one game point multiplied by the current doubling-cube value.

## 19. Mars — Gammon

A Mars occurs when:
- One player bears off all 15 checkers.
- The opponent has not borne off any checkers.

The winner receives twice the current game value.

## 20. Koks — Backgammon

A Koks occurs when:
- One player bears off all 15 checkers.
- The opponent has not borne off any checkers.
- The losing player still has at least one checker on the bar or in the winner's home board.

The winner receives three times the current game value.

The exact game result must be calculated from the final board state.

Do not rely on a frontend-selected result.

## 21. Match Score

The match continues until one player reaches the predetermined match score.

A match may contain multiple individual games.

Implement:
- Individual game result.
- Single, Mars, and Koks multipliers.
- Current cube value.
- Match score accumulation.
- Match winner.
- Correct transition to the next game.

The score calculation must be centralized.

Test:
- Single win.
- Mars win.
- Koks win.
- Double cube values.
- Combination of game multiplier and cube value.
- Exact match target.
- Match winner detection.
- No duplicate point awards.

# PHASE 10 — DOUBLING CUBE

## 22. Common Doubling Rules

Both variants support a doubling cube, but their value progression differs.

The doubling cube can be used when the match is played to more than one point.

The first doubling offer can be made by either player.

After an offer is accepted:
- Ownership of the cube transfers to the accepting player.
- Further increases are made according to the alternating doubling rules.
- Only the player entitled to redouble may make the next offer.
- Offers must be made before rolling the dice for the player's turn.

Implement actual cube ownership.

The opponent can:
1. Accept the offer.
2. Reject the offer and resign the current game.

If an offer is rejected:
- The player refusing loses the game.
- The winner receives the game value that existed before the rejected offer.
- The match score is updated.
- The next game begins if required.

Acceptance must update the cube state.

Represent the cube with a visible value and owner.

Do not allow:
- Offers during an active move.
- Offers after rolling.
- Offers from the wrong player.
- Repeated offers without acceptance.
- Accepting or rejecting the same offer twice.
- Doubling when the match rules prohibit it.

## 23. International Backgammon Doubling

International progression:

2 → 4 → 8 → 16 → 32 → 64.

Use the standard powers-of-two progression.

The first doubling can be offered by either player when entitled to start the game turn.

After acceptance, the cube owner may make a further offer on their turn.

Acceptance transfers ownership to the opponent.

The process continues with alternating ownership after accepted redoubles.

If the offer is rejected, award the current pre-offer cube value.

## 24. Georgian Nardi Doubling

Georgian progression:

2 → 3 → 4 → 5 → 6.

Use the Georgian sequence exactly as specified.

Do not replace it with powers of two.

The same common acceptance, rejection, and ownership principles apply unless the existing verified Georgian implementation specifies otherwise.

Keep Georgian and International cube progression in separate rules configurations.

Test all supported levels.

Do not allow the Georgian cube to advance beyond its configured maximum.

# PHASE 11 — CRAWFORD RULE

## 25. International Crawford Rule

Crawford applies to International Backgammon.

When either player is exactly one point away from winning the match:
- The next game is a Crawford game.
- Doubling cube offers are disabled for that game.
- Neither player can double or redouble.
- The restriction is enforced by the server.
- The UI clearly indicates that Crawford is active.

If the match continues after the Crawford game, the doubling cube becomes available again according to standard post-Crawford rules.

Test:
- Player A one point away.
- Player B one point away.
- Automatic Crawford activation.
- Cube controls disabled.
- API rejection of prohibited offers.
- Correct post-Crawford continuation.

## 26. Georgian Nardi

The supplied Georgian rules do not specify a Crawford restriction.

Do not automatically enable the International Crawford Rule in Georgian Nardi.

If the existing tournament configuration supports a Georgian Crawford variation, keep it as a separate explicitly configured option rather than treating it as mandatory.

# PHASE 12 — MULTIPLAYER AND SECURITY

## 27. Authoritative Game Engine

All important game actions must be validated on the authoritative backend.

Validate:
- Player identity.
- Current turn.
- Dice result.
- Dice ownership.
- Checker ownership.
- Checker positions.
- Legal move sequences.
- Bar re-entry.
- Hitting.
- Bearing off.
- Doubles.
- Maximum legal moves.
- Turn completion.
- Georgian hit-and-cover restriction.
- Doubling cube ownership.
- Cube offers.
- Crawford restrictions.
- Game result.
- Match result.

Prevent:
- Moving opponent checkers.
- Moving checkers through blocked points.
- Skipping mandatory moves.
- Playing only one die when two are legally required.
- Ignoring a bar checker.
- Bearing off too early.
- Modifying dice results.
- Undoing prohibited moves.
- Doubling out of turn.
- Bypassing Crawford.
- Changing the ruleset during a game.
- Duplicate move processing.
- Duplicate match-point awards.

The total number of checkers must remain correct throughout the entire game.

Both clients must receive the same authoritative game state.

Implement safe reconnection after:
- Browser refresh.
- Network interruption.
- Temporary disconnection.
- Stale client state.

Never trust frontend calculations to determine a legal move or game result.

# PHASE 13 — DIGITAL DICE AND TURN EXPERIENCE

## 28. Dice Interface

Implement realistic and readable dice interactions.

The interface must clearly distinguish:
- Opening roll.
- Normal dice roll.
- Doubles.
- Unused dice.
- Fully consumed dice.
- Completed turn.

Dice animations must not affect the actual result.

The server must generate the result before the animation displays it.

Prevent players from:
- Rolling before their turn.
- Rolling twice.
- Rolling before completing a previous turn.
- Changing the dice result through browser tools.

## 29. Turn Management

Display:
- Active player.
- Available dice.
- Remaining legal moves.
- Completed moves.
- Turn status.
- Current match score.
- Current cube value.

For International Backgammon:
- Keep dice on the board until the turn is finalized.
- Provide a valid dice-removal interaction.
- Support the clock button where a clock is enabled.

For Georgian Nardi:
- Finalize the turn after all moves are complete.
- Do not provide an undo action after a committed move.

Do not allow the next player to start before the current turn is completed.

# PHASE 14 — UI AND VISUAL QUALITY

## 30. Board Design

Inspect and improve the existing board where necessary.

The board should look like a professionally developed digital backgammon game.

Requirements:
- Clearly visible 24 points.
- Two distinct player home boards.
- Correctly colored checkers.
- Clear bar.
- Separate bearing-off areas.
- Realistic dice.
- Doubling cube.
- Player score indicators.
- Current match target.
- Clear indication of the active player.

The interface should not look like a generic AI-generated dashboard.

Use a refined board-game aesthetic.

Keep the board visually balanced and the checkers large enough to interact with.

## 31. Checker Interaction

Implement intuitive checker interaction.

Players must be able to:
- Select their checker.
- See legal destinations.
- Move to a highlighted point.
- Move using either available die.
- Understand which moves are still mandatory.

Provide clear visual indicators for:
- Legal destinations.
- Blocked points.
- Opposing single checkers that can be hit.
- Hit checkers on the bar.
- Bearing-off destinations.
- Selected checker.
- Available moves.

Do not allow the player to select or move checkers belonging to the opponent.

## 32. Responsive Design

The game must work on:
- Desktop.
- Tablets.
- Mobile phones.

Ensure:
- Board proportions remain usable.
- Checkers are large enough.
- Points remain clickable.
- Dice remain visible.
- Touch interactions work correctly.
- The bar and bearing-off areas remain accessible.
- The board does not become unusable on narrow screens.

Do not sacrifice usability for decorative effects.

## 33. Georgian Localization

Inspect and correct all Georgian translations.

Use consistent terminology:

- ნარდი.
- ქვა.
- კარში.
- მოწინააღმდეგის კარი.
- მოკვლა.
- გაცოცხლება.
- კამათელი.
- სვლა.
- დაფიდან გაყვანა.
- დავის კუბი.
- ოინი.
- მარსი.
- კოქსი.
- კროუფორდის წესი.

Correct:
- Button labels.
- Error messages.
- Notifications.
- Match results.
- Doubling offers.
- Turn indicators.
- Game settings.
- Rule explanations.

Do not randomly translate established terminology.

# PHASE 15 — AUTOMATED TESTING

## 34. Board and Checker Tests

Test:
- Exactly 15 checkers per player.
- Correct initial board setup.
- Correct movement directions.
- Correct home-board assignments.
- Correct bar management.
- Correct bearing-off areas.
- No duplicated checkers.
- No missing checkers.
- Correct checker totals after every move.

## 35. Dice Tests

Test:
- Values from 1 to 6.
- Opening roll.
- Equal opening dice.
- Repeated opening ties.
- Normal two-dice roll.
- Doubles.
- Four moves for doubles.
- Dice cannot be changed by the client.
- Dice cannot be rolled out of turn.
- Duplicate roll rejection.

## 36. Movement Tests

Test:
- Empty point.
- Own occupied point.
- Opponent single checker.
- Opponent blocked point.
- Correct hit.
- Incorrect hit.
- Correct movement direction.
- Two-dice movement sequences.
- Same checker moved twice.
- Two different checkers moved.
- Maximum legal moves.
- Higher-die rule.
- No legal moves.

## 37. Bar and Re-entry Tests

Test:
- One checker on bar.
- Multiple checkers on bar.
- Both dice permit entry.
- One die permits entry.
- Both entry points blocked.
- Successful re-entry.
- Re-entry hitting an opponent checker.
- Other moves prohibited while mandatory re-entry remains possible.

## 38. Bearing-Off Tests

Test:
- All 15 checkers in home board.
- A checker outside home board.
- Checker on bar.
- Exact bearing-off.
- Legal oversized die.
- Illegal oversized die.
- Multiple checkers bearing off.
- Double bearing-off.
- Hit during bearing off.
- Re-entry before continued bearing-off.

## 39. International Backgammon Tests

Test:
- Dice remain on board.
- Dice removal completes the turn.
- Clock button completes the turn.
- Opponent cannot remove dice.
- Opponent cannot roll early.
- Correct reroll request.
- Doubling cube powers of two.
- Correct cube ownership.
- Accepted double.
- Rejected double.
- Mars.
- Koks.
- Crawford.
- Post-Crawford continuation.

## 40. Georgian Nardi Tests

Test:
- One pair of dice.
- Turn completed after all moves.
- Moves cannot be undone.
- Correct re-entry.
- Correct maximum-move calculation.
- Georgian hit-and-cover prohibition.
- Legal hits that do not violate the restriction.
- Doubling progression 2, 3, 4, 5, 6.
- Accepted offer.
- Rejected offer.
- Correct Mars and Koks scoring.

Make sure the Georgian restriction is not accidentally applied to International Backgammon.

## 41. Match Scoring Tests

Test:
- Single win = 1x.
- Mars = 2x.
- Koks = 3x.
- Correct doubling multiplier.
- Correct combination of game result and cube value.
- Match target reached.
- Crawford activation.
- No duplicate score updates.
- Correct next-game transition.

# PHASE 16 — REAL END-TO-END TESTING

## 42. Play Complete Matches

Unit tests are not sufficient.

Run the actual application using two independent player sessions.

Complete actual matches in both variants.

### International Backgammon
Test:
- Normal opening.
- Normal dice.
- Doubles.
- Hit and re-entry.
- Bearing off.
- Single victory.
- Mars.
- Koks.
- Doubling cube.
- Redoubling.
- Cube rejection.
- Crawford game.
- Match completion.

### Georgian Nardi
Test:
- Normal opening.
- One-pair dice configuration.
- Normal movement.
- Hit and re-entry.
- Georgian hit-and-cover restriction.
- Bearing off.
- Mars.
- Koks.
- Georgian doubling sequence.
- Cube rejection.
- Match completion.

Test reconnection during an active turn.

Verify that both players see the same board and match results.

Do not simulate multiplayer by sharing a single frontend state between two fake players.

# PHASE 17 — RULE AMBIGUITIES

## 43. Preserve Verified Rules and Document Unspecified Details

Some details are not fully specified by the supplied descriptions.

Inspect the existing implementation and preserve established correct behavior.

Pay particular attention to:

1. Whether the international dice configuration means one pair or two pairs.
2. The exact starting checker arrangement.
3. The exact bearing-off overshoot rules.
4. The permitted undo behavior in International Backgammon before dice removal.
5. The precise meaning of the Georgian hit-and-cover restriction.
6. Whether Georgian tournament configurations have additional Crawford restrictions.
7. The maximum allowed doubling-cube value.
8. Whether a match target is configured in individual points or another tournament scoring unit.
9. The exact ownership and timing rules for cube offers.
10. The behavior of a game with no legal move after an opening roll.

Do not invent rules and claim that they are official.

Where something is genuinely unspecified:
- Inspect the existing implementation.
- Check existing tests.
- Preserve verified behavior.
- Isolate the decision in the corresponding ruleset configuration.
- Document the exact interpretation in the final report.

Do not stop development because one detail requires clarification. Complete everything that can be implemented reliably.

# PHASE 18 — FINAL CORRECTIONS

## 44. Fix All Identified Problems

After the audit and tests:

1. Fix the board and checker logic.
2. Fix dice generation.
3. Fix the opening roll.
4. Fix legal move generation.
5. Fix mandatory moves.
6. Fix doubles.
7. Fix hitting and bar re-entry.
8. Fix bearing off.
9. Fix International turn completion.
10. Fix Georgian no-undo rules.
11. Implement Georgian hit-and-cover restrictions.
12. Correct doubling progression in each variant.
13. Fix Mars and Koks calculations.
14. Correct Crawford enforcement.
15. Fix multiplayer synchronization.
16. Correct Georgian localization.
17. Fix responsive board interactions.
18. Rerun every automated test.
19. Play complete matches in both variants.

Preserve correctly implemented functionality.

Do not rewrite unrelated components.

Do not use fake dice outcomes.

Do not hardcode winning sequences.

Do not leave non-functional buttons.

Do not claim a mechanic works unless it has been tested.

# PHASE 19 — FINAL REPORT

## 45. Completion Report

When the work is complete, provide:

1. Existing functionality that was already correct.
2. Incorrect rules found.
3. Missing features.
4. Changes made to International Backgammon.
5. Changes made to Georgian Nardi.
6. Files and modules modified.
7. New automated tests.
8. Unit-test results.
9. Multiplayer test results.
10. Complete-match test results.
11. Remaining rule ambiguities.
12. Remaining technical limitations.

Explicitly confirm whether both variants were successfully played from opening roll to match completion.

**FINAL PRIORITY: Make the existing game fully functional and compliant with BOTH rule sets. Keep International Backgammon and Georgian Nardi independent, test every special rule, fix all discrepancies, and verify the complete multiplayer experience. Do not stop at analysis or visual redesign.**

3. The most important differences the agent must preserve
Critical differences
Mechanic	International Backgammon	Georgian Nardi
Dice	Two dice; setup wording needs verification	One pair (two dice)
Move completion	Remove dice or press clock	Complete all moves
Undo	Follow established international procedure	Moves cannot be undone
Doubling sequence	2 → 4 → 8 → 16 → 32 → 64	2 → 3 → 4 → 5 → 6
Crawford	Mandatory	Not specified
Hit and cover in own home	Standard legal rules	Special prohibition
Single win	1×	1×
Mars	2×	2×
Koks	3×	3×

Three particularly important implementation details:
1. Georgian hit-and-cover: This must be a genuine backend restriction. The agent must not simply disable hitting in the home board, because ordinary hits are still allowed.
2. Doubling cube: The international and Georgian sequences must not share the same hardcoded multiplier logic.
3. Maximum legal moves: This is one of the most important backgammon mechanics. The engine must calculate all possible move sequences, including doubles, mandatory bar re-entry, and the higher-die rule. Simply checking whether each die is individually playable is not sufficient.

# Texas Hold’em Poker Rules

## General Overview

Texas Hold’em is considered the most popular type of poker. The objective of the game is to win the pot. The pot is won by the player who makes the best five-card poker hand using their two private cards and the five community cards.

Texas Hold’em is played by a minimum of two and a maximum of ten players, using a standard 52-card deck.

## How the Game Works

At the beginning of each hand, every player receives two cards. These are called **hole cards** or **pocket cards**. Five community cards are then dealt face-up on the table.

Players can use any combination of their seven available cards to create the best possible five-card poker hand and win the pot.

### Betting Structures

Texas Hold’em can be played with different betting structures:

**Fixed-Limit Poker**

The maximum bet and raise amounts are agreed upon before the game begins.

For example, in a 1/2 limit game, bets and raises are 1 unit during the first two betting rounds. During the final two rounds, bets and raises are 2 units.

**Pot-Limit Poker**

In a Pot-Limit 85 game, the maximum bet or raise is limited by the total amount currently available in the pot.

There is no fixed limit on the number of raises in pot-limit games.

**No-Limit Poker**

There is no fixed maximum bet or raise amount. Players can bet any amount, provided it meets the minimum betting requirement, which is equal to the big blind. The maximum amount a player can bet is limited by their available chips.

## Betting Rounds and Dealer Button

Each hand consists of four betting rounds. The initial pot is formed by the mandatory blinds.

The first player to sit at the table becomes the dealer and receives a round marker called the **dealer button**.

The game proceeds clockwise, starting with the player seated immediately to the left of the dealer.

The dealer button moves clockwise from one player to the next after every hand.

## Blinds

The two players seated immediately to the left of the dealer are required to post mandatory blind bets.

These bets are called the **small blind** and the **big blind**. They ensure that there is already money in the pot before the hand begins.

The player immediately to the dealer's left posts the small blind. The next player posts the big blind, which is twice the amount of the small blind.

For example, if the small blind is 1, the big blind must be 2.

If a player does not have enough chips to post the required blind, they go **all-in** with their remaining chips.

When there are only two players at the table, both the small blind and big blind must still be posted. In this case, according to these rules, the dealer posts the big blind and the first betting round begins.

## Pre-Flop

At the beginning of the hand, each player receives two face-down cards. Only the player who receives the cards can see them.

The player seated immediately to the left of the big blind acts first.

The player can choose one of the following actions:

1. **Call** — Match the amount of the big blind.
2. **Raise** — Increase the current bet.
3. **Fold** — Discard the cards and leave the current hand.

Other players take their turns in clockwise order and can make the same decisions when it is their turn to act.

When the action reaches the player who posted the big blind, that player can **check** if nobody has raised before them.

If another player raises, the big blind can choose to call, raise, or fold.

Once all active players have matched the current bet, the pot is established and the game moves to the next betting round.

## The Flop

The dealer places the first three community cards face-up on the table. These three cards are called the **flop**.

All remaining players can use these community cards together with their private cards to create the best possible poker hand.

The player who posted the small blind begins the betting round, or the next active player clockwise if the small blind is no longer in the hand.

Once all active players have matched the current bet, the game proceeds to the next round.

## The Turn

The fourth community card is dealt face-up on the table. This card is called the **turn**.

The third betting round begins.

## The River

The fifth and final community card is dealt face-up on the table. This card is called the **river**.

The fourth and final betting round begins.

Once all remaining players have matched the current bet, the game proceeds to the showdown.

## Showdown

At the showdown, players reveal their cards to determine who has the best five-card poker hand.

Normally, the last player who made a bet or raise during the final betting round reveals their cards first.

If every remaining player checks during the final betting round, the first active player seated to the left of the dealer reveals their cards first.

Other players reveal their cards in clockwise order.

If a player's hand is weaker than the currently winning hand, they have the option to either show their cards or discard them without revealing them.

The player with the strongest five-card poker hand wins the pot.

If two or more players have equally strong hands, the pot is split equally between them. Each player receives their appropriate share of the pot.

---

## Special Game Rules

### Missed Blind Rules

These rules prevent players from joining a game in late positions and avoiding their mandatory blind payments.

If a player wants to join the game immediately without waiting for the big blind to reach their position, they must pay an entry amount equal to the big blind.

Alternatively, they can choose to:

- Post the big blind and join the game.
- Wait until the big blind reaches their position.

If the player chooses to wait for the big blind, they cannot participate in any hands until the big blind reaches their position.

If a player moves to another seat to avoid posting the big blind, they must also miss the small blind and the dealer button.

### All-In

If a player runs out of chips, they are not required to leave the game immediately. They can go **all-in**, meaning they bet all their remaining chips.

When a player goes all-in, the pot may be divided into a **main pot** and one or more **side pots**.

If a player who went all-in loses, the winning player or players receive the pot or pots they are eligible to win.

If the all-in player wins, they receive the main pot. Side pots are awarded to the eligible players who have the next-best hands.

If several players go all-in with different chip amounts, multiple side pots may be created.

A player who has not gone all-in and has the best hand at showdown may win the main pot and any side pots for which they are eligible.

A player who has gone all-in can only win the portion of the pot to which they contributed and for which they are eligible.

### Table Stakes

A **buy-in** is the amount of money a player must bring to the table to participate in a cash poker game.

Every cash game has a minimum buy-in requirement that players must meet before joining.

### Buy-In

The minimum poker buy-in is stated as 20 times the big blind.

For example, in a 1/2 game, the big blind is 2. The minimum buy-in is described in the original rules as 10 × 2.

There is no maximum buy-in requirement.

### Table Stakes Rules

All cash games and tournaments follow table-stakes rules.

Players cannot add chips to their stack while a hand is in progress. They can only add chips between hands.

In tournaments that allow rebuys and add-ons, these can only be performed after the current hand has finished and before the next hand begins.

However, a player may add chips during a hand if they are not participating in that hand.

Players cannot remove chips from the table while the game is in progress. They can only take their chips when they leave the game.

This rule applies regardless of how many chips a player currently has on the table.

Table-stakes rules are designed to protect the integrity of the game and ensure fair play.

For example, if players were allowed to put chips into their pockets whenever they were ahead, the total number of chips available for the game would gradually decrease.

---

# Omaha Poker Rules

Omaha is a poker variant similar to Texas Hold’em, but with one important difference: each player receives **four private cards** instead of two.

Omaha can be played by a minimum of two and a maximum of ten players.

The game uses a standard 52-card deck.

Each player receives four face-down private cards. The dealer then deals five community cards face-up on the table, which are available to all players.

### Creating a Poker Hand

Players must use:

- Exactly two cards from their four private cards.
- Exactly three cards from the five community cards.

These cards must be combined to create the best possible five-card poker hand.

The player with the strongest five-card combination wins the hand.

**Important:** Unlike Texas Hold’em, Omaha players must use exactly two of their private cards and exactly three community cards. They cannot use one, three, or four private cards.

The poker hand rankings and their order are exactly the same as in Texas Hold’em.
# Major Project Refactor: Keep Only Texas Hold’em and Omaha Poker

You must thoroughly inspect and refactor the existing project. The goal is to transform the current game platform into a dedicated poker platform with exactly TWO playable games:

1. **Texas Hold’em**
2. **Omaha Poker**

This is a real implementation task, not just a UI redesign.

## 1. Remove All Other Games Completely

The platform must contain only Texas Hold’em and Omaha.

Completely remove all other games from the project, including:

- Joker
- Japanese Joker
- Bura
- Any other existing card games, poker variants, mini-games, or legacy game modes.

This is NOT simply about hiding their buttons or removing them from the lobby.

You must remove their actual implementation and all game-specific resources, including:

- Game logic and engines.
- Game-specific components and pages.
- Game-specific hooks, state management, and services.
- Game-specific API endpoints and handlers.
- Game-specific database models, schemas, and migrations that are no longer needed.
- Game-specific assets, images, animations, sounds, and card resources that are not used by the remaining games.
- Game-specific routes and navigation entries.
- Unused translations, configuration files, and game constants.
- Dead imports, dependencies, and obsolete code.
- Game-specific tests and fixtures that no longer apply.

Search the entire repository for references to removed games. Do not leave unused code, hidden implementations, dead routes, or abandoned functionality.

**Important:** Do not delete shared platform infrastructure that Texas Hold’em and Omaha need. Preserve and reuse the existing authentication, user accounts, database infrastructure, shared UI components, navigation framework, common card assets, reusable utilities, and other essential platform functionality.

The final application must have only two games, both fully functional.

## 2. Start With a Full Codebase Audit

Before changing anything:

1. Inspect the entire repository and understand its architecture.
2. Identify the frontend and backend technologies.
3. Examine the current game engine, multiplayer architecture, database structure, authentication, state management, and API integrations.
4. Identify which components and services are shared and which belong exclusively to individual games.
5. Determine which existing systems can be reused for Texas Hold’em and Omaha.
6. Create an implementation plan based on the actual codebase.

Do not blindly rewrite the entire project. Preserve working infrastructure and improve the architecture where necessary.

Do not introduce a new technology stack without a compelling technical reason.

## 3. Game Selection and Lobby

The game lobby must display ONLY two game options:

### Texas Hold’em
- Texas Hold’em poker.
- Standard 52-card deck.
- 2–10 players per table.
- Support the betting structures configured by the platform.

### Omaha
- Omaha poker.
- Standard 52-card deck.
- 2–10 players per table.
- Four private cards per player.
- Players must use exactly two private cards and exactly three community cards.

Both games must have their own proper game tables and rules engines.

The lobby must not contain references, buttons, cards, or navigation entries for any removed games.

Make the two remaining games visually distinct, easy to understand, and accessible.

## 4. Texas Hold’em — Full Game Implementation

Implement complete Texas Hold’em gameplay according to standard poker rules.

### Basic Rules

- 2–10 players.
- Standard 52-card deck.
- Each player receives two private hole cards.
- Five community cards are dealt face-up.
- Players create the best possible five-card hand from any combination of their two private cards and five community cards.
- The player with the strongest five-card hand wins the pot.

### Dealer Button and Blinds

Implement:

- Dealer button rotation after every hand.
- Small blind.
- Big blind.
- Automatic blind collection.
- Correct action order.
- Heads-up blind rules.
- Missed blind handling.
- Players joining and leaving tables.

For heads-up games, use standard poker rules: the dealer posts the small blind, the other player posts the big blind, and the dealer acts first pre-flop. The non-dealer acts first after the flop.

Do not implement the incorrect heads-up blind description from the source text.

### Betting Rounds

Implement all four betting rounds:

1. Pre-Flop — Players receive two private cards and betting begins.
2. Flop — Three community cards are revealed.
3. Turn — The fourth community card is revealed.
4. River — The fifth community card is revealed.

After the final betting round, proceed to the showdown when applicable.

### Player Actions

Implement all legal poker actions:

- Check.
- Bet.
- Call.
- Raise.
- Fold.
- All-in.

The available actions must depend on the current betting situation.

Players must not be allowed to perform illegal actions, bet more than their available stack, or act out of turn.

Correctly implement minimum raises, raise amounts, betting limits, and the rules for reopening betting after an all-in.

### Betting Structures

Where supported by the existing platform, implement:

- Fixed Limit.
- Pot Limit.
- No Limit.

Each betting structure must have its own correct betting validation.

For Pot Limit, calculate the maximum permitted bet or raise using the current pot and the amount required to call. Do not simply use the pot's previous displayed balance.

For No Limit, players can bet any legal amount up to their available stack.

The source refers to a "Pot Limit 85" game. This label is ambiguous. Do not invent a special betting mode based on that number. Implement standard Pot-Limit logic and keep the stake configuration separate.

## 5. Omaha — Full Game Implementation

Implement Omaha as a separate, fully functional poker game.

### Basic Rules

- 2–10 players.
- Standard 52-card deck.
- Each player receives exactly four private hole cards.
- Five community cards are dealt face-up.
- Players must use exactly TWO of their private cards and exactly THREE community cards.
- The best five-card combination wins the pot.

**This rule is extremely important.**

Omaha must NOT use Texas Hold’em hand evaluation logic without accounting for the two-private-card requirement.

For example:
- Using only one private card is invalid.
- Using three private cards is invalid.
- Using four private cards is invalid.
- Using exactly two private cards and three community cards is mandatory.

The standard poker hand rankings are identical to Texas Hold’em.

Implement standard Omaha High unless the existing project explicitly requires another Omaha variant. Do not introduce Omaha Hi-Lo or other variants without a clear requirement.

### Betting and Gameplay

Omaha must support:

- Dealer button rotation.
- Small and big blinds.
- Pre-Flop.
- Flop.
- Turn.
- River.
- Check.
- Bet.
- Call.
- Raise.
- Fold.
- All-in.
- Showdown.
- Main pots and side pots.
- Split pots and ties.

The betting engine should be reusable where the rules are shared with Texas Hold’em, but the hand evaluation must remain game-specific.

## 6. Poker Hand Evaluation Engine

Implement a reliable poker hand evaluation system.

Support all standard hand rankings, from strongest to weakest:

1. Royal Flush.
2. Straight Flush.
3. Four of a Kind.
4. Full House.
5. Flush.
6. Straight.
7. Three of a Kind.
8. Two Pair.
9. One Pair.
10. High Card.

The evaluator must correctly handle:

- Ranking comparisons.
- Kickers.
- Equal hands.
- Split pots.
- Ace-high straights.
- Ace-low straights (A-2-3-4-5).
- Multiple possible five-card combinations.
- Duplicate-rank edge cases.
- Correct Omaha card-selection restrictions.

Do not create a simplistic evaluator that compares only card values or suits.

The same evaluation engine can provide reusable ranking utilities, but Texas Hold’em and Omaha must each enforce their own valid card-selection rules.

## 7. All-In and Side Pot Logic

Implement proper all-in functionality.

This is one of the most important parts of the poker engine.

Requirements:

- Players can bet their entire remaining stack.
- A player who is all-in cannot make any further betting decisions.
- Other players can continue betting when they have chips remaining.
- The system must automatically create the main pot and all necessary side pots.
- Multiple side pots must be supported.
- Every pot must track which players are eligible to win it.
- All-in players can only win pots for which they are eligible.
- Side pots must be awarded independently.
- Ties must split the appropriate pot correctly.
- Uncalled bets must be returned to the player who made them.

Never award a side pot to a player who did not contribute to that pot.

Do not implement the simplified assumption that the main pot always goes to the first-place player and the side pot always goes to the second-place player. The actual contribution amounts and player eligibility determine the result.

## 8. Buy-In and Table Stakes

Implement proper table-stakes rules:

- Each table has a configured minimum buy-in.
- The maximum buy-in must be configurable.
- Players cannot add chips to their stack during an active hand.
- Players can add chips between hands.
- Players cannot remove chips from their stack while remaining seated at the table.
- Players can cash out their remaining stack when leaving the table, subject to the existing platform rules.
- Rebuys and add-ons must follow the existing tournament structure, if applicable.

There is an inconsistency in the supplied rules: one section specifies a minimum buy-in of 20 times the big blind, while its example calculates 10 times the big blind.

Do not hard-code conflicting values in multiple locations.

Create a centralized table configuration for the minimum buy-in multiplier and document the selected default. Keep this value easy to change without modifying the poker engine.

## 9. Missed Blind Management

Implement a proper missed-blind system.

Requirements:

- Players joining a running table must follow the blind-entry rules.
- Players must either wait for the big blind or pay the required entry blind.
- Players cannot deliberately change seats to avoid mandatory blinds.
- Track which blinds a player has missed.
- Ensure the dealer button and blind positions remain correct.
- Handle players joining, leaving, reconnecting, and changing seats without corrupting the table state.

## 10. Game State and Multiplayer Reliability

The application must support real gameplay, not just a visual poker simulation.

Inspect the existing multiplayer infrastructure and use it wherever possible.

Requirements:

- Reliable real-time synchronization between players.
- Correct turn management.
- Server-authoritative game state.
- Secure card distribution.
- Server-side shuffle and dealing.
- Private hole cards visible only to their owners.
- Community cards visible to all players.
- Reliable reconnection handling.
- Correct handling of disconnected players.
- Prevention of duplicate actions.
- Prevention of acting out of turn.
- Protection against client-side manipulation.
- Proper synchronization of player stacks, bets, and pots.
- Reliable hand progression and completion.

If the existing project already has multiplayer functionality, integrate with it instead of creating a disconnected or fake implementation.

Do not use hardcoded card sequences, simulated opponents, fake balances, mock API responses, or local-only state as a substitute for actual multiplayer functionality.

If the architecture requires WebSockets or another real-time solution, implement it properly using the existing stack or a suitable compatible alternative.

## 11. UI/UX and Visual Design

Redesign the game interface where necessary to create a polished, modern poker experience.

The design must be consistent across both games.

### Poker Tables

Create realistic, attractive poker tables with:

- Clearly visible player positions.
- Large, readable cards.
- Accurate card suits and values.
- Dealer button.
- Small blind and big blind indicators.
- Player avatars.
- Player names.
- Stack amounts.
- Current bets.
- Main pot and side pot information.
- Clear turn indicators.
- Winner announcements.
- Hand history and game information.

### Player Controls

The action area must make it immediately clear what the player can do.

Provide intuitive controls for:

- Fold.
- Check.
- Call.
- Bet.
- Raise.
- All-in.

Include a bet amount selector with convenient preset values and a slider where appropriate.

Display the maximum and minimum legal bet amounts.

Disable unavailable actions rather than allowing invalid bets.

### Texas Hold’em and Omaha Differences

The interface must visually communicate the differences between the two games.

Texas Hold’em:
- Show two private cards per player.

Omaha:
- Show four private cards per player.
- Clearly explain that exactly two private cards and three community cards must be used.

The Omaha table must have enough space for four private cards without making them too small or difficult to read.

### Responsive Design

The entire poker experience must work properly on:

- Desktop computers.
- Laptops.
- Tablets.
- Mobile phones.

Design the layout specifically for smaller screens rather than simply shrinking the desktop interface.

## 12. Localization and Content

Use the project's existing localization architecture.

Ensure that the two games have accurate and consistent translations in the languages already supported by the platform.

All poker terminology must be translated correctly and consistently.

The rules section must contain complete explanations for:

- Texas Hold’em.
- Omaha.
- Poker hand rankings.
- Blinds.
- Betting rounds.
- Player actions.
- All-in.
- Side pots.
- Buy-ins.
- Table stakes.
- Showdown.

Do not leave incomplete translations, placeholder descriptions, or references to removed games.

The Georgian language must be grammatically correct and use appropriate poker terminology.

## 13. Architecture and Code Quality

Keep the implementation clean, modular, and maintainable.

Recommended separation:

- Shared poker table infrastructure.
- Shared card and deck utilities.
- Shared player and betting logic where applicable.
- Texas Hold’em game engine.
- Omaha game engine.
- Texas Hold’em hand evaluator.
- Omaha hand evaluator with exact 2+3 selection.
- Pot and side-pot calculation.
- Betting validation.
- Dealer and blind management.
- Multiplayer synchronization.
- Game-specific UI components.

Avoid unnecessary code duplication, but do not force both games into identical logic where their rules differ.

Remove unused dependencies and dead code after the refactor.

Do not leave temporary debugging code, unnecessary console output, TODO placeholders, fake data, or incomplete functionality.

## 14. Testing and Validation

Do not consider the task complete simply because the games look correct.

Write and run automated tests for the actual poker logic.

At minimum, test:

**Texas Hold’em**
- Correct two-card dealing.
- Correct community card dealing.
- All four betting rounds.
- Every poker hand ranking.
- Kicker comparisons.
- Ace-low straight.
- Ace-high straight.
- Split pots.
- Fold scenarios.
- All-in scenarios.
- Multiple side pots.
- Heads-up gameplay.
- Betting limits.
- Player turn order.

**Omaha**
- Correct four-card dealing.
- Exactly two private cards plus three community cards.
- Invalid card-selection combinations.
- All standard poker hand rankings.
- Kicker comparisons.
- Split pots.
- All-in scenarios.
- Multiple side pots.
- Correct betting progression.

**Platform**
- Joining a table.
- Leaving a table.
- Reconnecting.
- Multiple players acting simultaneously.
- Correct real-time synchronization.
- No private-card information leaking to other players.
- No references to removed games.
- Correct responsive behavior.

Run the existing tests, add new tests, run the build, and fix all errors introduced by the refactor.

## 15. Final Cleanup and Delivery

Before finishing:

1. Verify that only Texas Hold’em and Omaha are available.
2. Search the entire repository for all removed game names and their associated code.
3. Remove every obsolete game-specific file, component, asset, route, API, and configuration that is no longer needed.
4. Confirm that all shared functionality still works.
5. Verify that both poker games can be played from beginning to end.
6. Check desktop and mobile interfaces.
7. Run the production build and relevant tests.
8. Fix all errors and warnings introduced by your changes.

### Strict Requirements

- Do not just redesign the lobby.
- Do not simply hide the other games.
- Do not leave unused code from other games.
- Do not create mock functionality instead of real implementations.
- Do not use placeholders for important game mechanics.
- Do not simplify poker rules to make implementation easier.
- Do not break authentication, user accounts, or other shared platform functionality.
- Do not replace working infrastructure unnecessarily.
- Do not stop after implementing the visual interface.

**The final result must be a complete, working poker platform with exactly two games: Texas Hold’em and Omaha. All other games and their unused code must be completely removed. Both remaining games must have correct poker mechanics, reliable multiplayer functionality, polished UX/UI, and fully tested gameplay.**
Use the same poker engine for both poker games.

Add new game (Phurti-ფურთი)
# Phurti — Complete Game Rules

## 1. Players and Deck

Phurti is played by either 2 or 4 players. In four-player games, players commonly form two teams of two (2 vs. 2).

The game uses a standard 52-card deck without Jokers.

## 2. Starting the Game and the Initial Jack Rule

The dealer distributes four cards to each player and places four cards face-up in the middle of the table.

**Important:** If any of the four initially revealed cards is a Jack, it must be returned to the deck and replaced with another card. There must be no Jacks on the table before the game begins.

## 3. Taking Turns

On their turn, each player plays one card from their hand.

If the player can capture cards from the table, they may take them. If they cannot capture any cards, or choose not to capture, they place their played card face-up on the table.

## 4. Card-Capturing Rules

### A. Sum of 11

Number cards (2 through 10) and Aces (which count as 1) can capture one or more cards from the table when the total value of the played card and the captured cards equals exactly 11.

Examples:
- Playing a 4 captures a 7.
- Playing a 4 captures a 5 and a 2.
- Playing a 3 can capture an 8 and, in the same turn, an independent combination of 6 + 2.

**Important:** A player can capture multiple independent combinations in a single turn, provided that each combination totals exactly 11 when combined with the card played from their hand.

### B. Face Cards

- A Queen can capture only one Queen.
- A King can capture only one King.
- Face cards cannot be combined with numerical cards to make a sum of 11.

### C. Jack — Phurti

A Jack (J) is called a **Phurti**.

A Jack captures all cards currently on the table, including:
- Number cards.
- Aces.
- Other Jacks.

However, it cannot capture Kings or Queens. Those cards remain on the table.

## 5. Additional Deals and the Final Capture

When all players have used all the cards in their hands, the dealer distributes another four cards to each player.

No additional cards are placed on the table during these subsequent deals.

This process continues until the entire deck has been exhausted.

After the deck is exhausted, the player who makes the final successful capture receives all remaining unclaimed cards on the table, including Kings and Queens.

## 6. Scoring and Winning

Each completed deal is worth up to **5 points**.

Points are awarded as follows:

### A. Most Cards — 2 Points

The player or team that collects the greatest number of cards receives 2 points, provided they have collected at least 27 cards.

If both sides collect exactly 26 cards, neither receives these points.

### B. Most Clubs — 1 Point

The player or team that collects the most Clubs (♣) receives 1 point, provided they have collected at least 7 Clubs.

### C. Ten of Diamonds — 1 Point

The player or team that collects the 10 of Diamonds (10♦) receives 1 point.

### D. Two of Clubs — 1 Point

The player or team that collects the 2 of Clubs (2♣) receives 1 point.

### Winning the Match

The game continues until a player or team reaches **11 points**.

Some variations use a target of 21 points instead.

In four-player games, points are counted by team rather than individually.