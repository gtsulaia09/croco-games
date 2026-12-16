import type { FragmentPair } from "../merge";

/**
 * Text owned by: the "How to play" pages (/rules/:gameType). Loaded lazily with that page.
 *
 * Every game's rules are written from what its engine enforces (packages/game-engine) and checked
 * against public sources where one exists (pagat.com, Wikipedia, bkgm.com, Mattel, TDA). Where the
 * site plays a Georgian table rule or a house default that differs from the common rules, the text
 * says so in a line that starts with "! ". Paragraphs are separated by "\n"; a line that starts with
 * "- " is a list item. See docs/games/RULES_AUDIT.md for sources.
 *
 * games.<id>.<section> = { t: title, b: body }; sections are shown in the order written here.
 */
export const howto: FragmentPair = {
  en: {
    howto: {
      kicker: "How to play",
      title: "{game}: the rules",
      lead: "The rules as this site plays them. Where a Georgian table rule or a room option differs from the common rules, it is marked.",
      pick: "Choose a game",
      onThisPage: "On this page",
      houseNote: "Table rule",
      practice: "Practise against bots",
      play: "Play online",
      games: {
        joker: {
          goal: { t: "The aim", b: "Four players. In every deal each player says how many tricks they will take, then tries to take exactly that many. An exact bid scores well; a miss costs points. You play alone, or in pairs with the player sitting opposite." },
          deck: {
            t: "Cards and deals",
            b: "36 cards, six to ace. The two black sixes are replaced by two jokers.\nA standard match has 24 deals: 1 card, 2 cards and so on up to 8, then four deals of 9, then 8 down to 1, then four more deals of 9. The Nines match is 16 deals of 9 cards. Each block of deals is a pulka.",
          },
          trump: {
            t: "Trump",
            b: "In deals of 1 to 8 cards the next card of the pack is turned up and its suit is trump. A turned joker means no trump (bezi).\nIn deals of 9 cards the player after the dealer looks at their first 3 cards and names a trump suit or bezi.\n! Room option: in 9-card deals the dealer's last card can set trump instead, as in the common rules.",
          },
          bid: {
            t: "Bidding",
            b: "Bids go round from the player after the dealer; the dealer bids last. The dealer may not choose the number that makes all bids add up to the cards in the deal, so somebody must miss.",
          },
          play: {
            t: "Playing a trick",
            b: "Follow the led suit if you can. If you can't, you must trump. With no trump either, play any card. A joker may be played at any time.\nLeading a joker, you name a suit and choose:\n- High (maghali): everyone must give their highest card of that suit. The joker takes the trick unless someone trumps it.\n- Let it take (tsaiqvanos): the highest card of the named suit takes the trick.\nPlaying a joker on someone else's lead, you choose to take the trick (mojokvra; a later joker played high beats an earlier one) or to give it away (gataneba).",
          },
          score: {
            t: "Scoring",
            b: "- Exact bid: 50 for each trick bid, plus 50. A bid of zero made scores 50.\n- Bid every card and take every trick: 100 for each card.\n- Missed bid: 10 for each trick taken.\n- Khishti, a bid of 1 or more with no trick taken: minus 100 for each card in the deal. Room options: a fixed −100, −200, −300 or −500, or none.\nPremia: a player who makes every bid of a pulka adds their best deal of it once more, and every other player loses one deal of that pulka (by default their last one). In pairs the team score is the two partners' totals added together; every rule is still counted per player.\n! The common rules (pagat.com) have no khishti, and their premia only adds. The defaults here follow Georgian table practice.",
          },
        },
        japanese_joker: {
          goal: { t: "The aim", b: "A joker game for two. Each deal has 18 tricks, and you try to take more of them than your opponent. The first player to reach the match target wins: 11 points by default, or 1, 3, 7 or 21." },
          deck: {
            t: "The deal",
            b: "36 cards, six to ace, with the black sixes replaced by two jokers. Each player gets 3 cards, and the declarer looks at them and names a trump suit or bezi (no trump). The first declarer is chosen at random; after that the right to declare alternates.\nEach player then gets 5 more cards in hand (8 in all) and 10 on the table in front of them: five cards face down, each covered by a card face up.",
          },
          play: {
            t: "Playing",
            b: "The declarer leads the first trick. Your first card of every deal comes from your hand; after that you may also play your face-up table cards.\nWhen you play a face-up table card, the card under it goes into your hand without being shown. When only one stack is left on your side, both its cards go into your hand.\nFollow suit if you can, from hand or table. If you can't, you must trump. Otherwise play any card.",
          },
          jokers: {
            t: "Jokers",
            b: "A joker beats every card, including a joker played earlier in the same trick.\nA led joker names a suit and asks for the highest card of it. If your opponent has none of that suit, the suit is not trump and they hold a trump, they must trump, and the trump takes the trick.\n! Room option: allow a joker to be played low on the opponent's card, giving the trick away.",
          },
          score: {
            t: "Scoring",
            b: "After 18 tricks the player with more tricks scores the difference: 11 tricks to 7 scores 4, and 9 to 9 scores nothing.\nWith Party Doubling on, a player may offer before leading a trick to play the deal for ×2, then ×3, then ×4, up to the room's limit. The opponent accepts or declines; declining changes nothing. The multiplier goes back to ×1 every deal.",
          },
        },
        bura3: {
          goal: { t: "The aim", b: "Bura for two with three cards in hand. You win a hand by taking more than 60 of the 120 card points, by calling var with 31 or more, or by showing bura. A won hand scores its value, and the first player to the match target (1, 3, 5, 7, 9 or 11) wins." },
          deck: {
            t: "Cards",
            b: "20 cards: ace, ten, king, queen and jack of each suit. They rank in that order, and score ace 11, ten 10, king 4, queen 3, jack 2.\nBefore the first hand one player calls red or black. If the trump card turns out that colour they lead; otherwise the opponent leads. Later hands are led by the winner of the previous hand.",
          },
          play: {
            t: "Playing",
            b: "Each player has 3 cards. The leader plays 1 to 3 cards of one suit. The other player either beats every card one for one, with a higher card of the same suit or a trump, and takes the trick, or gives the same number of cards face down. Cards given face down are hidden from both players.\nAfter each trick both draw back to 3 cards, the trick winner first. The winner leads next.",
          },
          var: {
            t: "Var and bura",
            b: "After each trick, before anyone draws, either player may call var. If the caller's tricks hold 31 points or more, they win the hand; if not, they lose it. Cards given face down count for whoever took them.\nBura is three trumps. Show it at any time to win the hand at once.\n! Room option: royal bura, three aces including the trump ace, wins the whole match.\nIf the cards run out with no call, more points wins; 60 to 60 is a draw.",
          },
          davi: {
            t: "Raising the stake",
            b: "In a Party Davi game you may raise the value of the hand on your turn: davi 2, se 3, chari 4, phanji 5, shashi 6, one step at a time. The opponent accepts, raises again, or gives up the hand at its value before the call.\nThe hand after a player first comes one point short of the target is played with no raises (the Crawford rule).\nMalutka, three cards of one plain suit, can be shown out of turn or on your turn, by room option.\n! Each player has 30 seconds a move (15 in a fast room) plus a 60-second time bank. Running out of time loses the match.",
          },
        },
        bura5: {
          goal: { t: "The aim", b: "Bura with five cards in hand, one against one or two teams of two. A hand is won with 61 or more of the 120 card points, with var, or with bura. The first side to the match target (6, 11 or 21) wins." },
          deck: {
            t: "Cards and the deal",
            b: "36 cards, ace down to six. Ace 11, ten 10, king 4, queen 3, jack 2; nines to sixes score nothing.\nBefore every hand the second player calls red or black. If the trump card is that colour, their side leads; otherwise the other side does. The trump card lies face up at the bottom of the stock and is drawn last.",
          },
          play: {
            t: "Playing",
            b: "The leader plays 1 to 5 cards of one suit. Each other player answers with the same number: beat every card one for one to take the trick, or give your cards away. In a team game the last player to beat takes the trick.\nAfter each trick everyone draws back to 5, the trick winner first. Play goes on until every hand is empty.",
          },
          var: {
            t: "Var, bura and malutka",
            b: "On your own lead after your side has taken a trick you may call var. With 61 or more points your side wins the hand; with fewer you lose it. Reaching 61 does nothing until you call.\nBura is five trumps: show it at any moment to win the hand.\nMalutka is five cards of one plain suit. Laid over a trick, it makes everyone answer with five cards. By room option it can be laid out of turn or only on your turn.\nIf the cards run out with no call, 61 or more wins; 60 to 60 is a draw.",
          },
          davi: {
            t: "Raising the stake",
            b: "In a Party Davi game you may raise the hand on your turn: davi 2, se 3, chari 4, phanji 5, shashi 6. The next opponent accepts, raises, or gives up the hand. The hand after a side first comes one point short of the target has no raises. In a Normal game every hand is worth 1.",
          },
        },
        phurti: {
          goal: { t: "The aim", b: "A Georgian capturing game for two players or two teams of two. You take cards from the table and score for the most cards, the most clubs, the ten of diamonds and the two of clubs. The first side to 11 points wins (21 by option)." },
          deck: {
            t: "The deal",
            b: "A 52-card pack. Each player gets 4 cards and 4 are laid face up on the table; a jack is never left on the table at the start. When every hand is empty, everyone gets 4 more cards, but no new cards go on the table.",
          },
          play: {
            t: "Capturing",
            b: "On your turn play one card. Capturing is up to you; a card that takes nothing stays on the table.\n- A number card or an ace (ace counts 1) takes table cards that make 11 together with it. You may take several separate groups at once: a 3 can take an 8 and also a 6 with a 2. Groups of the same cards are alternatives, so a 2 facing three nines takes only one of them.\n- A queen takes one queen, and a king takes one king.\n- A jack (phurti) takes every number card, ace and jack on the table, and queens and kings in pairs.\nAfter the last cards are played, whoever made the last capture takes everything left on the table.",
          },
          score: {
            t: "Scoring",
            b: "- Most cards, at least 27: 2 points.\n- Most clubs, at least 7: 1 point.\n- Ten of diamonds: 1 point.\n- Two of clubs: 1 point.\n! Phurti is a Georgian relative of the Persian game Pasur. Pasur's jack never takes kings or queens, and its scoring is different (clubs 7, ten of diamonds 3, sweeps 5 and so on). This site plays the Georgian rules.",
          },
        },
        durak: {
          goal: { t: "The aim", b: "Get rid of all your cards. The last player still holding cards is the durak, the fool. If the last cards go out together, the game is a draw." },
          deck: {
            t: "The deal",
            b: "36 cards, six to ace. Everyone gets 6 cards. The next card is turned for trump and placed under the stock, so it is drawn last. The player with the lowest trump attacks first; if nobody holds a trump, the player after the dealer does.",
          },
          play: {
            t: "Attack and defence",
            b: "The attacker opens with one card, or several of one rank, against the player on their left, the defender. The defender covers each card with a higher card of the same suit or with a trump; a trump is covered only by a higher trump. Attackers may add cards of a rank already on the table.\nA bout has at most 6 attacking cards (5 in the first bout), and never more than the defender holds. If every card is beaten, they are discarded and the defender attacks next. If the defender gives up, they take all the cards and the player after them attacks.\nAfter a bout everyone draws back to 6: the main attacker first, the defender last.",
          },
          variants: {
            t: "Rule sets",
            b: "- Classic: only the opening attack, with no cards added later, 2 to 5 players.\n- Throw-in (podkidnoy): the attacker adds first; once they pass or run out of cards, the defender's neighbours may add too. Nobody else at the table adds.\n- Transfer (perevodnoy): before covering anything, the defender may add a card of the same rank and pass the whole attack to the next player.\n- Combined, the default: throw-in and transfer together, 2 to 6 players.",
          },
        },
        uno: {
          goal: { t: "The aim", b: "Be first to play all your cards. The round winner scores the cards left in the other hands, and the first to the target (100, 200, 300 or 500) wins the match." },
          deck: {
            t: "Cards",
            b: "108 cards in four colours: numbers 0 to 9, Skip, Reverse and Draw Two, plus Wild and Wild Draw Four. Everyone gets 7 cards.",
          },
          play: {
            t: "Playing",
            b: "Play a card that matches the top card by colour, number or symbol, or a Wild. If you can't or don't want to, draw one card; you may play it straight away if it fits.\n- Skip: the next player misses a turn.\n- Reverse: play changes direction. With two players it works as a Skip.\n- Draw Two: the next player draws 2 and misses a turn. Draw cards do not stack.\n- Wild: choose the next colour.\n- Wild Draw Four: choose the colour, and the next player draws 4 and misses a turn. You may play it only when you hold no card of the current colour.",
          },
          rules: {
            t: "Uno and challenges",
            b: "Say uno when you play your second-last card. If someone catches you before the next player acts, you draw 2.\nThe next player may challenge a Wild Draw Four. If it was played illegally, its player draws 4 instead; if it was legal, the challenger draws 6.\nScoring: number cards count their face value, Skip, Reverse and Draw Two 20, Wild cards 50 (special wilds 40).\nModes: classic; teams of two with four players, partners sitting opposite; elimination, where everyone but the round winner adds the points left in their own hand, a player whose total reaches the target is out, and the last player left wins.",
          },
        },
        holdem: {
          goal: { t: "The aim", b: "Win chips by holding the best five-card hand at the showdown, or by betting until everyone else folds. Chips are play money only." },
          deck: {
            t: "A hand",
            b: "The two players after the button post the small and big blind. Everyone gets 2 hole cards. Five shared cards follow: three on the flop, one on the turn, one on the river, each followed by a betting round.\nOn each round you may fold, check, call, bet or raise. Your hand is the best five of your 2 hole cards and the 5 shared cards, in any combination.",
          },
          play: {
            t: "Betting",
            b: "No-Limit: bet any amount up to your stack. Pot-Limit: at most the size of the pot. Fixed-Limit: set bet sizes.\nAn all-in raise that is too small to be a full raise does not reopen the betting for players who have already acted. Side pots are made when a player is all in.\nWith two players the button posts the small blind and acts first before the flop.\nThe minimum buy-in is 20 big blinds.",
          },
          ranks: {
            t: "Hand ranks",
            b: "From highest: royal flush, straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card. Suits never break a tie; equal hands split the pot.",
          },
        },
        omaha: {
          goal: { t: "The aim", b: "Like Hold'em, win chips with the best five-card hand or by making everyone fold. The difference is how the hand is made." },
          deck: {
            t: "Four hole cards",
            b: "Everyone gets 4 hole cards. Your hand must use exactly 2 of them and exactly 3 of the 5 shared cards. Four hearts in your hand and one on the board is not a flush.",
          },
          play: {
            t: "Betting",
            b: "Blinds, the flop, turn and river, and the betting rounds work as in Hold'em. Omaha is usually played Pot-Limit: a bet or raise is at most the size of the pot.",
          },
        },
        dominoes: {
          goal: { t: "The aim", b: "Georgian dominoes for two, scored in fives as in All Fives. Score during play when the open ends add up to a multiple of 5, and at the end of the hand from the tiles your opponent is left holding. The first player to the target wins." },
          deck: {
            t: "Tiles and the bazaar",
            b: "28 tiles from 0-0 to 6-6. Each player takes 7; the other 14 lie face down in the bazaar. If no tile in your hand fits, draw from the bazaar until one does. The last two bazaar tiles are never drawn.\nIn the first hand the highest double opens. Later hands are opened by the previous winner with any tile.",
          },
          play: {
            t: "The stavka",
            b: "The first double played is the stavka. Tiles go on both of its sides first; once both sides are covered, its top and bottom open too, so the line can grow four ways.\nAfter every move, add up the open ends. A double at an end counts both halves. The stavka counts both halves until both of its sides are covered. If the total is a multiple of 5, you score it at once.",
          },
          score: {
            t: "End of a hand",
            b: "Play your last tile to win the hand and score your opponent's remaining pips, rounded up to the next 5. If their last tile is 0-0 (pusta-pusta), you score 10.\nIf nobody can move, the hand is blocked (riba). The player with fewer pips scores the other's pips. On equal pips nobody scores now, and the points go to the winner of the next hand.\nThe match runs to 75, 175, 255 or 355 points over 1, 2 or 3 hands. In a Party Davi game players can raise the stake; refusing a raise loses the match.\n! In the common All Fives rules (pagat.com) a blocked hand is rounded to the nearest 5 and the usual target is 250. The rounding up, the protected last two tiles and the riba rules are Georgian table rules.",
          },
        },
        backgammon: {
          goal: { t: "The aim", b: "Move all 15 of your checkers home and bear them off before your opponent. The room chooses Georgian Nardi, international backgammon or Long Nardi. A match is played to 1, 3, 5, 7, 9 or 11 points." },
          deck: {
            t: "Georgian Nardi and backgammon",
            b: "Both start from the standard backgammon position and move in opposite directions. A checker may land on an empty point, on your own checkers, or on a single opposing checker, which is hit and goes to the bar. Two or more opposing checkers block a point. A hit checker must come back in before anything else moves.\nUse both dice if you can, all four on a double; if only one can be played, play the higher. Bear off once all 15 are in your home board.\nA win scores 1 (oin), 2 if the loser has borne off nothing (mars), 3 if they also still have a checker on the bar or in your home board (koks), times the doubling cube.",
          },
          georgian: {
            t: "What is Georgian about Nardi",
            b: "- Every move is final as soon as you make it.\n- The doubling cube goes 2, 3, 4, 5, 6, and there is no Crawford rule.\n- After you hit a checker in your own home board, you may not cover that point in the same turn.\nInternational backgammon uses the cube 2, 4, 8 up to 64, the Crawford rule, and lets you take moves back until you confirm the turn.",
          },
          long: {
            t: "Long Nardi",
            b: "All 15 checkers start on the head, and both players move the same way round the board. There is no hitting: a point with any opposing checker is closed.\nOnly one checker may leave the head each turn. The exception is the first roll of the game: on 6-6, 4-4 or 3-3 two checkers leave it.\nYou may not build six points in a row unless at least one opposing checker is already past them.\nA win scores 1, or 2 (mars) if the opponent has borne off nothing. There is no cube.",
          },
        },
        mafia: {
          goal: { t: "The aim", b: "A game of hidden roles for 4 to 16 players. The town wins by voting out every member of the Mafia. The Mafia wins once it is as large as the rest of the living players and no other killer is left." },
          deck: {
            t: "Roles",
            b: "Everyone is dealt a secret role. In Classic, a third of the table is Mafia, led by the Don; one player is the Sheriff and the rest are Citizens. Extended adds the Doctor, the Detective and the Bodyguard. Other presets and a custom mix draw on 40 roles; each role's card explains exactly what it does.",
          },
          play: {
            t: "Night",
            b: "At night everyone's eyes are closed. The Mafia agree on a victim, by default chosen by the Don. Roles with night actions use them in secret: the Sheriff checks whether a player is red (innocent) or black (Mafia), the Doctor protects someone, and so on. All night actions are resolved together on the server. On the first night the Mafia only meet each other.",
          },
          day: {
            t: "Day",
            b: "In the morning the table learns who died. Players talk, nominate suspects and give a short defence, then vote. The player with the most votes is executed after their last words; a tie leads to a revote between the tied players by default.\nThe host can change the voting rules, what the table learns about the dead, the timers and every role's options before the match starts.",
          },
        },
      },
    },
  },
  ka: {
    howto: {
      kicker: "როგორ ვითამაშოთ",
      title: "{game}: წესები",
      lead: "წესები ისე, როგორც ამ საიტზე თამაშდება. სადაც ქართული საშინაო წესი ან ოთახის პარამეტრი ჩვეულებრივი წესისგან განსხვავდება, ეს მონიშნულია.",
      pick: "აირჩიე თამაში",
      onThisPage: "ამ გვერდზე",
      houseNote: "საშინაო წესი",
      practice: "ვარჯიში ბოტებთან",
      play: "ონლაინ თამაში",
      games: {
        joker: {
          goal: { t: "მიზანი", b: "ოთხი მოთამაშე. ყოველ დარიგებაში თითოეული ამბობს, რამდენ ხელს წაიღებს, და ცდილობს ზუსტად ამდენი წაიღოს. ზუსტი თქმა კარგ ქულას იძლევა, ვერშესრულება კი ქულებს აკარგვინებს. თამაშობ თავისთვის ან წყვილებში, პირისპირ მჯდომ პარტნიორთან ერთად." },
          deck: {
            t: "კარტი და დარიგებები",
            b: "36 კარტი, ექვსიანიდან ტუზამდე. ორი შავი ექვსიანის ნაცვლად ორი ჯოკერია.\nსტანდარტულ მატჩში 24 დარიგებაა: 1 კარტი, 2 კარტი და ასე 8-მდე, შემდეგ ოთხი ცხრიანი, შემდეგ 8-დან 1-მდე და კიდევ ოთხი ცხრიანი. ცხრიანების მატჩი 16 ცხრაკარტიანი დარიგებაა. დარიგებების თითო ბლოკი პულკაა.",
          },
          trump: {
            t: "კოზირი",
            b: "1-დან 8 კარტამდე დარიგებებში დასტის შემდეგი კარტი იხსნება და მისი მასტი კოზირია. თუ ჯოკერი გაიხსნა, კოზირი არ არის (ბეზი).\nცხრაკარტიან დარიგებებში დილერის შემდეგი მოთამაშე პირველ 3 კარტს უყურებს და ასახელებს კოზირს ან ბეზს.\n! ოთახის პარამეტრი: ცხრაკარტიან დარიგებებში კოზირი შეიძლება დილერის ბოლო კარტმა განსაზღვროს, როგორც ჩვეულებრივ წესებშია.",
          },
          bid: {
            t: "თქმა",
            b: "თქმა დილერის შემდეგი მოთამაშიდან იწყება, დილერი ბოლოს ამბობს. დილერს არ შეუძლია ისეთი რიცხვის თქმა, რომ ყველა თქმის ჯამი დარიგების კარტების რაოდენობას გაუტოლდეს, ასე რომ ვიღაცამ აუცილებლად ვერ უნდა შეასრულოს.",
          },
          play: {
            t: "ხელის თამაში",
            b: "თუ შეგიძლია, ჩამოსულ მასტს აჰყევი. თუ არ გაქვს, კოზირი უნდა დადო. თუ არც კოზირი გაქვს, ნებისმიერი კარტი დადე. ჯოკერი ყოველთვის შეიძლება ითამაშო.\nჯოკერით ჩამოსვლისას ასახელებ მასტს და ირჩევ:\n- მაღალი: ყველამ თავისი უმაღლესი კარტი უნდა დადოს ამ მასტიდან. ჯოკერი წაიღებს ხელს, თუ ვინმემ კოზირით არ გაჭრა.\n- წაიყვანოს: დასახელებული მასტის უმაღლესი კარტი წაიღებს ხელს.\nსხვის სვლაზე ჯოკერის დადებისას ირჩევ, წაიღო ხელი (მოჯოკვრა; მოგვიანებით მაღლა ნათამაშები ჯოკერი ადრინდელს ჯობნის) თუ გაატანო (გატანება).",
          },
          score: {
            t: "ქულები",
            b: "- ზუსტი თქმა: 50 თითო ნათქვამ ხელზე და კიდევ 50. შესრულებული პასი 50 ქულაა.\n- თუ თქვი ყველა და წაიღე ყველა: 100 თითო კარტზე.\n- ვერშესრულებული თქმა: 10 თითო წაღებულ ხელზე.\n- ხიშტი, როცა თქვი 1 ან მეტი და ვერაფერი წაიღე: მინუს 100 დარიგების თითო კარტზე. ოთახის პარამეტრები: ფიქსირებული −100, −200, −300 ან −500, ან ხიშტის გარეშე.\nპრემია: ვინც პულკის ყველა თქმას შეასრულებს, ამ პულკის საუკეთესო დარიგებას კიდევ ერთხელ იწერს, დანარჩენებს კი ამ პულკის ერთი დარიგება ეშლებათ (ნაგულისხმევად ბოლო). წყვილებში გუნდის ქულა პარტნიორების ქულების ჯამია, ყველა წესი კი თითო მოთამაშეზე ითვლება.\n! ჩვეულებრივ წესებში (pagat.com) ხიშტი არ არის და პრემია მხოლოდ ამატებს. აქ ნაგულისხმევი ქართული სათამაშო მაგიდის ტრადიციას მიჰყვება.",
          },
        },
        japanese_joker: {
          goal: { t: "მიზანი", b: "ჯოკერი ორისთვის. ყოველ დარიგებაში 18 ხელია და ცდილობ, მეტოქეზე მეტი წაიღო. მატჩს იგებს, ვინც პირველი მიაღწევს მიზანს: ნაგულისხმევად 11 ქულა, ან 1, 3, 7 ან 21." },
          deck: {
            t: "დარიგება",
            b: "36 კარტი, ექვსიანიდან ტუზამდე, შავი ექვსიანების ნაცვლად ორი ჯოკერით. თითოეული 3 კარტს იღებს, მთქმელი მათ უყურებს და ასახელებს კოზირს ან ბეზს (უკოზიროდ). პირველი მთქმელი შემთხვევით ირჩევა, შემდეგ თქმის უფლება რიგრიგობით გადადის.\nშემდეგ თითოეულს ხელში კიდევ 5 კარტი ემატება (სულ 8) და წინ, მაგიდაზე 10 კარტი ეწყობა: ხუთი დახურული, თითოეულზე თითო ღია კარტი.",
          },
          play: {
            t: "თამაში",
            b: "პირველ ხელს მთქმელი იწყებს. დარიგებაში შენი პირველი კარტი ხელიდან უნდა იყოს; შემდეგ შეგიძლია მაგიდის ღია კარტებიც ითამაშო.\nროცა მაგიდის ღია კარტს თამაშობ, მის ქვეშ მდებარე კარტი, უჩვენებლად, შენს ხელში გადადის. როცა შენს მხარეს ერთი წყობა რჩება, მისი ორივე კარტი ხელში გადადის.\nთუ შეგიძლია, მასტს აჰყევი ხელიდან ან მაგიდიდან. თუ არ შეგიძლია, კოზირი უნდა დადო. სხვა შემთხვევაში ნებისმიერი კარტი დადე.",
          },
          jokers: {
            t: "ჯოკერები",
            b: "ჯოკერი ყველა კარტს ჯობნის, იმავე ხელში ადრე დადებულ ჯოკერსაც.\nჯოკერით ჩამოსვლისას ასახელებ მასტს და ითხოვ მის უმაღლეს კარტს. თუ მეტოქეს ეს მასტი არ აქვს, მასტი კოზირი არ არის და კოზირი აქვს, კოზირი უნდა დადოს და კოზირი წაიღებს ხელს.\n! ოთახის პარამეტრი: მეტოქის კარტზე ჯოკერი შეიძლება დაბლა ჩავიდეს და ხელი გაატანოს.",
          },
          score: {
            t: "ქულები",
            b: "18 ხელის შემდეგ ვინც მეტი წაიღო, სხვაობას იწერს: 11 ხელი 7-ზე 4 ქულაა, 9 ხელი 9-ზე კი არაფერი.\nთუ პარტიის გაორმაგება ჩართულია, მოთამაშეს სვლის დაწყებამდე შეუძლია შესთავაზოს დარიგების თამაში ×2-ზე, შემდეგ ×3-ზე და ×4-ზე, ოთახის ლიმიტამდე. მეტოქე თანხმდება ან უარს ამბობს; უარი არაფერს ცვლის. ყოველ დარიგებაში ფსონი ×1-ს უბრუნდება.",
          },
        },
        bura3: {
          goal: { t: "მიზანი", b: "ბურა ორისთვის, ხელში სამი კარტით. ხელს იგებ, თუ 120 ქულიდან 60-ზე მეტს წაიღებ, თუ 31 ან მეტი ქულით ვარს იტყვი, ან თუ ბურას აჩვენებ. მოგებული ხელი თავის ღირებულებას იძლევა, მატჩს კი ის იგებს, ვინც პირველი მიაღწევს მიზანს (1, 3, 5, 7, 9 ან 11)." },
          deck: {
            t: "კარტი",
            b: "20 კარტი: თითო მასტის ტუზი, ათიანი, მეფე, ქალი და ვალეტი. ძალით ამავე რიგით არიან, ქულით კი: ტუზი 11, ათიანი 10, მეფე 4, ქალი 3, ვალეტი 2.\nპირველ ხელამდე ერთი მოთამაშე იძახის წითელს ან შავს. თუ კოზირის კარტი ამ ფერისაა, ის იწყებს, თუ არა, მეტოქე. შემდეგ ხელებს წინა ხელის გამარჯვებული იწყებს.",
          },
          play: {
            t: "თამაში",
            b: "თითოეულს 3 კარტი აქვს. მავალი ერთი მასტის 1-დან 3 კარტამდე დებს. მეტოქე ან თითოეულ კარტს ჭრის, იმავე მასტის უფროსით ან კოზირით, და ტიკს იღებს, ან იმდენივე კარტს დახურულად აძლევს. დახურულად მიცემულ კარტებს ვერცერთი მოთამაშე ვერ ხედავს.\nყოველი ტიკის შემდეგ ორივე 3 კარტამდე იღებს, პირველად ტიკის მომგები. შემდეგ სვლასაც ის იწყებს.",
          },
          var: {
            t: "ვარი და ბურა",
            b: "ყოველი ტიკის შემდეგ, სანამ დასტიდან აიღებენ, ორივე მოთამაშეს შეუძლია თქვას ვარი. თუ მთქმელის ტიკებში 31 ან მეტი ქულაა, ხელს იგებს, თუ არა, აგებს. დახურულად მიცემული კარტები მას ეთვლება, ვინც ისინი აიღო.\nბურა სამი კოზირია. ნებისმიერ დროს აჩვენე და ხელი მაშინვე შენია.\n! ოთახის პარამეტრი: სამეფო ბურა, სამი ტუზი კოზირის ტუზის ჩათვლით, მთელ მატჩს იგებს.\nთუ კარტი თქმის გარეშე ამოიწურა, მეტი ქულა იგებს; 60 : 60 ფრეა.",
          },
          davi: {
            t: "ფსონის აწევა",
            b: "დავის პარტიაში შენს სვლაზე შეგიძლია ხელის ღირებულება აწიო: დავი 2, სე 3, ჩარი 4, ფანჯი 5, შაში 6, თითო საფეხურით. მეტოქე თანხმდება, თვითონ წევს, ან ხელს თმობს გამოძახებამდელ ღირებულებაზე.\nროცა მოთამაშეს მიზნამდე პირველად ერთი ქულა აკლდება, მომდევნო ხელი აწევის გარეშე თამაშდება (კროუფორდის წესი).\nმალუტკა, ერთი არაკოზირი მასტის სამი კარტი, ოთახის პარამეტრით რიგგარეშე ან მხოლოდ შენს სვლაზე შეიძლება აჩვენო.\n! თითო სვლას 30 წამი აქვს (სწრაფ ოთახში 15) და დამატებით 60-წამიანი რეზერვი. დროის ამოწურვა მატჩს აგებინებს.",
          },
        },
        bura5: {
          goal: { t: "მიზანი", b: "ბურა ხელში ხუთი კარტით, ერთი ერთზე ან ორი გუნდი ორ-ორი მოთამაშით. ხელს იგებს 120 ქულიდან 61 ან მეტი, ვარი ან ბურა. მატჩს ის მხარე იგებს, რომელიც პირველი მიაღწევს მიზანს (6, 11 ან 21)." },
          deck: {
            t: "კარტი და დარიგება",
            b: "36 კარტი, ტუზიდან ექვსიანამდე. ტუზი 11, ათიანი 10, მეფე 4, ქალი 3, ვალეტი 2; ცხრიანიდან ექვსიანამდე ქულა არ აქვთ.\nყოველი ხელის წინ მეორე მოთამაშე იძახის წითელს ან შავს. თუ კოზირის კარტი ამ ფერისაა, მისი მხარე იწყებს, თუ არა, მეორე მხარე. კოზირის კარტი დასტის ძირში ღიად დევს და ბოლოს აიღება.",
          },
          play: {
            t: "თამაში",
            b: "მავალი ერთი მასტის 1-დან 5 კარტამდე დებს. ყოველი სხვა მოთამაშე იმავე რაოდენობით პასუხობს: ჭრის თითოეულ კარტს და ტიკს იღებს, ან კარტებს აძლევს. გუნდურ თამაშში ტიკს ბოლოს გამჭრელი იღებს.\nყოველი ტიკის შემდეგ ყველა 5 კარტამდე იღებს, პირველად ტიკის მომგები. თამაში გრძელდება, სანამ ყველა ხელი არ დაცარიელდება.",
          },
          var: {
            t: "ვარი, ბურა და მალუტკა",
            b: "შენს სვლაზე, როცა შენმა მხარემ ტიკი აიღო, შეგიძლია თქვა ვარი. 61 ან მეტი ქულით შენი მხარე ხელს იგებს, ნაკლებით აგებს. 61-ის მიღწევა თავისთავად არაფერს ნიშნავს, სანამ არ იტყვი.\nბურა ხუთი კოზირია: ნებისმიერ მომენტში აჩვენე და ხელი შენია.\nმალუტკა ერთი არაკოზირი მასტის ხუთი კარტია. ტიკზე დადებისას ყველამ ხუთი კარტით უნდა უპასუხოს. ოთახის პარამეტრით ის რიგგარეშეც შეიძლება დაიდოს, ან მხოლოდ შენს სვლაზე.\nთუ კარტი თქმის გარეშე ამოიწურა, 61 ან მეტი იგებს; 60 : 60 ფრეა.",
          },
          davi: {
            t: "ფსონის აწევა",
            b: "დავის პარტიაში შენს სვლაზე შეგიძლია ხელის აწევა: დავი 2, სე 3, ჩარი 4, ფანჯი 5, შაში 6. შემდეგი მეტოქე თანხმდება, წევს, ან ხელს თმობს. როცა მხარეს მიზნამდე პირველად ერთი ქულა აკლდება, მომდევნო ხელში აწევა არ შეიძლება. ჩვეულებრივ თამაშში ყოველი ხელი 1 ქულა ღირს.",
          },
        },
        phurti: {
          goal: { t: "მიზანი", b: "ქართული ასაღები თამაში ორისთვის ან ორ-ორი მოთამაშის ორი გუნდისთვის. მაგიდიდან კარტებს იღებ და ქულას იწერ მეტი კარტისთვის, მეტი ჯვრისთვის, აგურის ათიანისთვის და ჯვრის ორიანისთვის. იგებს მხარე, რომელიც პირველი მიაღწევს 11 ქულას (პარამეტრით 21-ს)." },
          deck: {
            t: "დარიგება",
            b: "52-კარტიანი დასტა. თითოეული 4 კარტს იღებს და მაგიდაზე 4 ღია კარტი იდება; დასაწყისში მაგიდაზე ვალეტი არასოდეს რჩება. როცა ყველას ხელი დაცარიელდება, ყველა კიდევ 4 კარტს იღებს, მაგიდაზე კი ახალი კარტი აღარ იდება.",
          },
          play: {
            t: "აღება",
            b: "შენს სვლაზე ერთ კარტს დებ. აღება შენი არჩევანია; კარტი, რომელიც არაფერს იღებს, მაგიდაზე რჩება.\n- ციფრიანი კარტი ან ტუზი (ტუზი 1-ად ითვლება) იღებს მაგიდის კარტებს, რომლებიც მასთან ერთად 11-ს შეადგენს. ერთდროულად რამდენიმე ცალკე ჯგუფის აღება შეიძლება: 3 იღებს 8-ს და 6-სა და 2-საც. ერთნაირი კარტების ჯგუფები ალტერნატივაა, ამიტომ 2 სამი ცხრიანიდან მხოლოდ ერთს იღებს.\n- ქალი ერთ ქალს იღებს, მეფე ერთ მეფეს.\n- ვალეტი (ფურთი) იღებს მაგიდის ყველა ციფრიან კარტს, ტუზს და ვალეტს, ქალებსა და მეფეებს კი წყვილებად.\nბოლო კარტების შემდეგ მაგიდაზე დარჩენილს ის იღებს, ვინც ბოლოს აიღო.",
          },
          score: {
            t: "ქულები",
            b: "- მეტი კარტი, მინიმუმ 27: 2 ქულა.\n- მეტი ჯვარი, მინიმუმ 7: 1 ქულა.\n- აგურის ათიანი: 1 ქულა.\n- ჯვრის ორიანი: 1 ქულა.\n! ფურთი სპარსული თამაშის, პასურის ქართული ნათესავია. პასურში ვალეტი მეფესა და ქალს არასოდეს იღებს, ქულები კი სხვაგვარად ითვლება (ჯვრები 7, აგურის ათიანი 3, მაგიდის გასუფთავება 5 და ასე შემდეგ). ეს საიტი ქართულ წესებს თამაშობს.",
          },
        },
        durak: {
          goal: { t: "მიზანი", b: "მოიშორე ყველა კარტი. ვისაც ბოლოს დარჩება კარტი, ის არის დურაკა. თუ ბოლო კარტები ერთდროულად გავიდა, თამაში ფრეა." },
          deck: {
            t: "დარიგება",
            b: "36 კარტი, ექვსიანიდან ტუზამდე. ყველა 6 კარტს იღებს. შემდეგი კარტი კოზირისთვის იხსნება და დასტის ქვეშ იდება, ამიტომ ბოლოს აიღება. პირველად უმცირესი კოზირის მფლობელი უტევს; თუ კოზირი არავის აქვს, დილერის შემდეგი მოთამაშე.",
          },
          play: {
            t: "შეტევა და დაცვა",
            b: "შემტევი მარცხნივ მჯდომ დამცველს ერთი კარტით ან ერთი რანგის რამდენიმე კარტით უტევს. დამცველი თითოეულს იმავე მასტის უფროსით ან კოზირით ფარავს; კოზირს მხოლოდ უფროსი კოზირი ფარავს. შემტევებს შეუძლიათ დაამატონ იმ რანგის კარტი, რომელიც უკვე მაგიდაზეა.\nერთ რაუნდში მაქსიმუმ 6 შემტევი კარტია (პირველ რაუნდში 5) და არასოდეს იმაზე მეტი, რაც დამცველს ხელში აქვს. თუ ყველა კარტი გადაიფარა, ისინი იყრება და შემდეგ დამცველი უტევს. თუ დამცველი ვერ იგერიებს, ყველა კარტს იღებს და მის შემდეგი მოთამაშე უტევს.\nრაუნდის შემდეგ ყველა 6 კარტამდე იღებს: ჯერ მთავარი შემტევი, ბოლოს დამცველი.",
          },
          variants: {
            t: "წესების ნაკრები",
            b: "- კლასიკური: მხოლოდ საწყისი შეტევა, მოგვიანებით მიმატების გარეშე, 2-დან 5 მოთამაშემდე.\n- მიმატებით: ჯერ შემტევი ამატებს; როცა ის პასს იტყვის ან კარტი გაუთავდება, დამცველის მეზობლებსაც შეუძლიათ დამატება. მაგიდის სხვა მოთამაშეები არ ამატებენ.\n- გადაწოდებით: სანამ რამეს გადაფარავს, დამცველს შეუძლია იმავე რანგის კარტი დაამატოს და მთელი შეტევა შემდეგ მოთამაშეს გადასცეს.\n- მიმატებით და გადაწოდებით, ნაგულისხმევი: ორივე ერთად, 2-დან 6 მოთამაშემდე.",
          },
        },
        uno: {
          goal: { t: "მიზანი", b: "პირველმა ითამაშე ყველა შენი კარტი. რაუნდის გამარჯვებული იწერს სხვების ხელში დარჩენილი კარტების ქულებს, მატჩს კი ის იგებს, ვინც პირველი მიაღწევს მიზანს (100, 200, 300 ან 500)." },
          deck: {
            t: "კარტი",
            b: "108 კარტი ოთხ ფერში: ციფრები 0-დან 9-მდე, გამოტოვება, შემობრუნება და აიღე ორი, ასევე ჯოკერი და ჯოკერი აიღე ოთხი. ყველა 7 კარტს იღებს.",
          },
          play: {
            t: "თამაში",
            b: "დადე კარტი, რომელიც ზედა კარტს ფერით, ციფრით ან სიმბოლოთი ემთხვევა, ან ჯოკერი. თუ ვერ ან არ გინდა, აიღე ერთი კარტი; თუ ერგება, შეგიძლია მაშინვე დადო.\n- გამოტოვება: შემდეგი მოთამაშე სვლას გამოტოვებს.\n- შემობრუნება: თამაში მიმართულებას იცვლის. ორ მოთამაშეში გამოტოვებასავით მუშაობს.\n- აიღე ორი: შემდეგი მოთამაშე 2-ს იღებს და სვლას გამოტოვებს. ასაღები კარტები ერთმანეთზე არ ემატება.\n- ჯოკერი: აირჩიე შემდეგი ფერი.\n- ჯოკერი აიღე ოთხი: აირჩიე ფერი, შემდეგი მოთამაშე 4-ს იღებს და სვლას გამოტოვებს. მისი დადება მხოლოდ მაშინ შეიძლება, როცა მიმდინარე ფერის კარტი არ გაქვს.",
          },
          rules: {
            t: "უნო და გასაჩივრება",
            b: "თქვი უნო, როცა ბოლოსწინა კარტს დებ. თუ ვინმე დაგიჭერს, სანამ შემდეგი მოთამაშე იმოქმედებს, 2 კარტს იღებ.\nშემდეგ მოთამაშეს შეუძლია ჯოკერი აიღე ოთხი გაასაჩივროს. თუ ის წესის დარღვევით დაიდო, 4-ს მისი დამდები იღებს; თუ წესიერად, გამსაჩივრებელი 6-ს იღებს.\nქულები: ციფრიანი კარტი თავის ციფრს ითვლის, გამოტოვება, შემობრუნება და აიღე ორი 20-ს, ჯოკერები 50-ს (განსაკუთრებული ჯოკერები 40-ს).\nრეჟიმები: კლასიკური; ორ-ორი მოთამაშის გუნდები ოთხ მოთამაშეში, პარტნიორები პირისპირ სხედან; გავარდნით, სადაც რაუნდის გამარჯვებულის გარდა ყველა საკუთარ ხელში დარჩენილ ქულებს იწერს, მიზნამდე მისული გადის და იგებს ბოლოს დარჩენილი.",
          },
        },
        holdem: {
          goal: { t: "მიზანი", b: "მოიგე ჩიპები შოუდაუნზე საუკეთესო ხუთკარტიანი კომბინაციით, ან ფსონებით, სანამ ყველა დანარჩენი ფოლდს არ გააკეთებს. ჩიპები მხოლოდ სათამაშოა." },
          deck: {
            t: "ერთი ხელი",
            b: "ბატონის შემდეგი ორი მოთამაშე სმოლ და ბიგ ბლაინდს დებს. ყველა 2 ჯიბის კარტს იღებს. შემდეგ ხუთი საერთო კარტი იხსნება: სამი ფლოპზე, ერთი თერნზე, ერთი რივერზე, თითოეულის შემდეგ ფსონების რაუნდით.\nყოველ რაუნდში შეგიძლია ფოლდი, ჩეკი, ქოლი, ბეთი ან რეიზი. შენი კომბინაცია 2 ჯიბის და 5 საერთო კარტიდან საუკეთესო ხუთია, ნებისმიერი შეხამებით.",
          },
          play: {
            t: "ფსონები",
            b: "ნო-ლიმიტი: ნებისმიერი თანხა შენი სტეკის ფარგლებში. პოტ-ლიმიტი: მაქსიმუმ ბანკის ზომა. ფიქსირებული ლიმიტი: დადგენილი ფსონები.\nოლ-ინი, რომელიც სრული რეიზისთვის მცირეა, უკვე მოქმედ მოთამაშეებს ფსონებს ხელახლა არ უხსნის. როცა ვინმე ოლ-ინშია, გვერდითი ბანკები იქმნება.\nორ მოთამაშეში ბატონი სმოლ ბლაინდს დებს და ფლოპამდე პირველი მოქმედებს.\nმინიმალური ბაი-ინი 20 ბიგ ბლაინდია.",
          },
          ranks: {
            t: "კომბინაციები",
            b: "უმაღლესიდან: როიალ-ფლეში, სტრეიტ-ფლეში, კარე, ფულ-ჰაუსი, ფლეში, სტრეიტი, სეტი, ორი წყვილი, წყვილი, უმაღლესი კარტი. მასტი ფრეს არასოდეს წყვეტს; თანაბარი კომბინაციები ბანკს იყოფენ.",
          },
        },
        omaha: {
          goal: { t: "მიზანი", b: "როგორც ჰოლდემში, მოიგე ჩიპები საუკეთესო ხუთკარტიანი კომბინაციით ან ფსონებით, სანამ ყველა ფოლდს არ გააკეთებს. განსხვავება კომბინაციის შედგენაშია." },
          deck: {
            t: "ოთხი ჯიბის კარტი",
            b: "ყველა 4 ჯიბის კარტს იღებს. კომბინაციაში ზუსტად 2 მათგანი და ზუსტად 3 საერთო კარტი უნდა გამოიყენო. ხელში ოთხი გული და მაგიდაზე ერთი გული ფლეში არ არის.",
          },
          play: {
            t: "ფსონები",
            b: "ბლაინდები, ფლოპი, თერნი, რივერი და ფსონების რაუნდები ჰოლდემის მსგავსია. ომაჰა ჩვეულებრივ პოტ-ლიმიტით თამაშდება: ბეთი ან რეიზი მაქსიმუმ ბანკის ზომაა.",
          },
        },
        dominoes: {
          goal: { t: "მიზანი", b: "ქართული დომინო ორისთვის, ქულები ხუთეულებით ითვლება. თამაშისას ქულას იწერ, როცა ღია ბოლოების ჯამი 5-ის ჯერადია, ხელის ბოლოს კი მეტოქის ხელში დარჩენილი ქვებიდან. იგებს, ვინც პირველი მიაღწევს მიზანს." },
          deck: {
            t: "ქვები და ბაზარი",
            b: "28 ქვა, 0-0-დან 6-6-მდე. თითოეული 7-ს იღებს, დანარჩენი 14 დახურული ბაზარშია. თუ ხელში არცერთი ქვა არ ერგება, ბაზრიდან იღებ, სანამ რომელიმე არ მოერგება. ბაზრის ბოლო ორი ქვა არასოდეს აიღება.\nპირველ ხელს უდიდესი დუბლი იწყებს. შემდეგ ხელებს წინა გამარჯვებული ნებისმიერი ქვით იწყებს.",
          },
          play: {
            t: "სტავკა",
            b: "პირველი დადებული დუბლი სტავკაა. ქვები ჯერ მის ორ გვერდზე იდება; როცა ორივე გვერდი დაიფარება, ზედა და ქვედა მხარეც იხსნება და ხაზი ოთხი მიმართულებით იზრდება.\nყოველი სვლის შემდეგ შეკრიბე ღია ბოლოები. ბოლოში მდებარე დუბლი ორივე ნახევარს ითვლის. სტავკა ორივე ნახევარს ითვლის, სანამ ორივე გვერდი არ დაიფარება. თუ ჯამი 5-ის ჯერადია, ქულა მაშინვე გეწერება.",
          },
          score: {
            t: "ხელის დასრულება",
            b: "ბოლო ქვის დადებით ხელს იგებ და მეტოქის დარჩენილ ქულებს იწერ, 5-მდე ზემოთ დამრგვალებულს. თუ მეტოქეს ბოლოს 0-0 დარჩა (პუსტა-პუსტა), 10 ქულას იწერ.\nთუ სვლა არავის შეუძლია, ხელი ჩაიკეტა (რიბა). ნაკლები ქულის მქონე მეორის ქულებს იწერს. თანაბარ ქულებზე ახლა არავინ იწერს და ქულები შემდეგი ხელის მომგებს ერგება.\nმატჩი 75, 175, 255 ან 355 ქულამდე თამაშდება, 1, 2 ან 3 ხელში. დავის პარტიაში მოთამაშეებს ფსონის აწევა შეუძლიათ; აწევაზე უარი მატჩს აგებინებს.\n! ჩვეულებრივ წესებში (All Fives, pagat.com) ჩაკეტილი ხელი უახლოეს 5-მდე მრგვალდება და მიზანი ჩვეულებრივ 250-ია. ზემოთ დამრგვალება, ბაზრის ბოლო ორი ქვა და რიბის წესები ქართული საშინაო წესებია.",
          },
        },
        backgammon: {
          goal: { t: "მიზანი", b: "გადაიყვანე სახლში შენი 15-ვე ქვა და გაიყვანე დაფიდან მეტოქეზე ადრე. ოთახი ირჩევს ქართულ ნარდს, საერთაშორისო ნარდს (ბექგემონს) ან გრძელ ნარდს. მატჩი 1, 3, 5, 7, 9 ან 11 ქულამდე თამაშდება." },
          deck: {
            t: "ქართული ნარდი და ბექგემონი",
            b: "ორივე ბექგემონის სტანდარტული განლაგებით იწყება და ქვები საპირისპირო მიმართულებით მოძრაობს. ქვა შეიძლება დაჯდეს ცარიელ პუნქტზე, შენს ქვებზე ან მეტოქის მარტო ქვაზე, რომელიც მოკვდება და ბარზე გადის. ორი ან მეტი მეტოქის ქვა პუნქტს კეტავს. მოკლული ქვა უნდა შემოვიდეს, სანამ სხვა რამე იმოძრავებს.\nთუ შეგიძლია, ორივე კამათელი გამოიყენე, დუბლზე ოთხივე; თუ მხოლოდ ერთის თამაში შეიძლება, უფროსი ითამაშე. გაყვანა მაშინ შეიძლება, როცა 15-ვე ქვა შენს სახლშია.\nმოგება 1 ქულაა (ოინი), 2 თუ წაგებულს არცერთი ქვა არ გაუყვანია (მარსი), 3 თუ ამასთან ქვა ბარზე ან შენს სახლში აქვს (კოქსი), გამრავლებული დავის კუბზე.",
          },
          georgian: {
            t: "რით არის ნარდი ქართული",
            b: "- ყოველი სვლა გაკეთებისთანავე საბოლოოა.\n- დავის კუბი 2, 3, 4, 5, 6-ით იზრდება და კროუფორდის წესი არ მოქმედებს.\n- თუ შენს სახლში ქვა მოკალი, იმავე სვლაში ამ პუნქტს ვერ დაფარავ.\nსაერთაშორისო ნარდში კუბი 2, 4, 8-ით 64-მდე იზრდება, მოქმედებს კროუფორდის წესი და სვლის დადასტურებამდე მისი დაბრუნება შეიძლება.",
          },
          long: {
            t: "გრძელი ნარდი",
            b: "15-ვე ქვა თავზე დგას და ორივე მოთამაშე ერთი მიმართულებით მოძრაობს. ქვის მოკვლა არ ხდება: პუნქტი, სადაც მეტოქის თუნდაც ერთი ქვაა, დაკეტილია.\nყოველ სვლაზე თავიდან მხოლოდ ერთი ქვა გამოდის. გამონაკლისია თამაშის პირველი გაგორება: 6-6, 4-4 ან 3-3-ზე თავიდან ორი ქვა გამოდის.\nზედიზედ ექვსი პუნქტის აშენება არ შეიძლება, თუ მეტოქის ერთი ქვა მაინც უკვე არ გასცდა მათ.\nმოგება 1 ქულაა, ან 2 (მარსი), თუ მეტოქეს არცერთი ქვა არ გაუყვანია. კუბი არ არის.",
          },
        },
        mafia: {
          goal: { t: "მიზანი", b: "ფარული როლების თამაში 4-დან 16 მოთამაშემდე. ქალაქი იგებს, როცა მაფიის ყველა წევრს კენჭისყრით გააძევებს. მაფია იგებს, როცა ცოცხალ მოთამაშეთა დანარჩენ ნაწილს გაუტოლდება და სხვა მკვლელი აღარ დარჩება." },
          deck: {
            t: "როლები",
            b: "ყველა საიდუმლო როლს იღებს. კლასიკურში მაგიდის მესამედი მაფიაა დონის მეთაურობით; ერთი მოთამაშე შერიფია, დანარჩენები მოქალაქეები. გაფართოებულ ვერსიას ემატება ექიმი, დეტექტივი და მცველი. სხვა ნაკრებები და საკუთარი შერჩევა 40 როლს იყენებს; ყოველი როლის ბარათი ზუსტად ხსნის, რას აკეთებს ის.",
          },
          play: {
            t: "ღამე",
            b: "ღამით ყველას თვალები დახუჭული აქვს. მაფია მსხვერპლს ირჩევს, ნაგულისხმევად მას დონი ასახელებს. ღამის მოქმედების მქონე როლები მას ფარულად იყენებენ: შერიფი ამოწმებს, მოთამაშე წითელია (უდანაშაულო) თუ შავი (მაფია), ექიმი ვინმეს იცავს და ასე შემდეგ. ღამის ყველა მოქმედება სერვერზე ერთად წყდება. პირველ ღამეს მაფია მხოლოდ ერთმანეთს ეცნობა.",
          },
          day: {
            t: "დღე",
            b: "დილით მაგიდა იგებს, ვინ მოკვდა. მოთამაშეები საუბრობენ, ასახელებენ საეჭვოებს, რომლებიც მოკლე სიტყვით იცავენ თავს, შემდეგ კი კენჭს ყრიან. ყველაზე მეტი ხმის მიმღები ბოლო სიტყვის შემდეგ სიკვდილით ისჯება; ფრეზე ნაგულისხმევად თანაბარ ხმიანებს შორის ხელახალი კენჭისყრაა.\nწამყვანს მატჩის დაწყებამდე შეუძლია შეცვალოს კენჭისყრის წესები, რას იგებს მაგიდა დაღუპულებზე, ტაიმერები და ყოველი როლის პარამეტრები.",
          },
        },
      },
    },
  },
};
