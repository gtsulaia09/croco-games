import type { FragmentPair } from "../merge";

/**
 * Text owned by: mafia (მაფია). Role texts describe the behaviour implemented in the engine
 * (packages/game-engine/src/games/mafia, docs/games/rules/mafia.md), not every house rule.
 */
export const mafia: FragmentPair = {
  en: {
    games: {
      mafia: {
        name: "Mafia",
        desc: "Find the Mafia before they find you — secret roles, night actions and day votes.",
        tag: "4–16 players · 40 roles",
      },
    },
    lobby: { mafiaClassic: "Classic", mafiaExtended: "Extended" },
    ui: { catParty: "Party games" },
    gx: {
      mafia: {
        opt: { preset: "Role set" },
        values: { classic: "Classic", extended: "Extended", city: "City", full: "Full role selection", custom: "Custom" },
        hints: {
          classic: "Citizens, Mafia, the Don and the Sheriff. The host can change every role in the room before the start.",
          extended: "Classic plus the Doctor, the Detective and the Bodyguard.",
          city: "A big town: Escort, Journalist, Mayor and more, a Lawyer for the Mafia and a Maniac.",
          full: "As many different roles as the table holds, from every faction.",
          custom: "Start from Classic and pick every role yourself in the room.",
        },
      },
    },
    chat: {
      system: {
        host_pause: "{name} paused the game",
        host_resume: "{name} resumed the game",
        host_skip: "{name} ended the phase early",
        host_extend: "{name} added 30 seconds",
        host_restart: "{name} restarted the game with a new deal",
      },
      channel: { mafia: "Mafia", triad: "Triad", dead: "The dead" },
    },
    errors: {
      mafia_role_count: "The number of roles must equal the number of players.",
      mafia_invalid_roles: "This role setup cannot be played — check the warnings in the role setup.",
      stale_phase: "That phase is already over.",
      chat_closed: "You cannot write in the chat right now.",
      no_ability: "You cannot use that now.",
      no_uses: "That ability is used up.",
      vote_locked: "Your vote is already cast.",
      cannot_vote: "You cannot vote today.",
      abstain_not_allowed: "Abstaining is not allowed — choose a candidate.",
      already_done: "You have already finished this phase.",
      dead: "Eliminated players cannot do that.",
      invalid_phase: "That is not possible in this phase.",
      invalid_target: "That player cannot be chosen.",
      invalid_state: "That is not possible right now.",
      invalid_action: "That move is not allowed.",
      invalid_seat: "There is no such seat.",
      paused: "The game is paused.",
      already_paused: "The game is already paused.",
      not_paused: "The game is not paused.",
      game_over: "The game is over.",
    },
  },
  ka: {
    games: {
      mafia: {
        name: "მაფია",
        desc: "იპოვე მაფია, სანამ ის გიპოვის — საიდუმლო როლები, ღამის მოქმედებები და დღის კენჭისყრა.",
        tag: "4–16 მოთამაშე · 40 როლი",
      },
    },
    lobby: { mafiaClassic: "კლასიკური", mafiaExtended: "გაფართოებული" },
    ui: { catParty: "სოციალური" },
    gx: {
      mafia: {
        opt: { preset: "როლების ნაკრები" },
        values: { classic: "კლასიკური", extended: "გაფართოებული", city: "ქალაქი", full: "როლების სრული არჩევანი", custom: "საკუთარი" },
        hints: {
          classic: "მოქალაქეები, მაფია, დონი და შერიფი. მასპინძელს დაწყებამდე ოთახში ყველა როლის შეცვლა შეუძლია.",
          extended: "კლასიკურს ემატება ექიმი, დეტექტივი და მცველი.",
          city: "დიდი ქალაქი: ესკორტი, ჟურნალისტი, მერი და სხვები, მაფიას — ადვოკატი, და მანიაკი.",
          full: "იმდენი სხვადასხვა როლი, რამდენსაც მაგიდა იტევს, ყველა ფრაქციიდან.",
          custom: "იწყება კლასიკურით, ყველა როლს კი ოთახში თავად ირჩევ.",
        },
      },
    },
    chat: {
      system: {
        host_pause: "{name}: თამაში შეჩერდა",
        host_resume: "{name}: თამაში გაგრძელდა",
        host_skip: "{name}: ფაზა ვადაზე ადრე დასრულდა",
        host_extend: "{name}: დაემატა 30 წამი",
        host_restart: "{name}: თამაში თავიდან დაიწყო, როლები ხელახლა დაირიგა",
      },
      channel: { mafia: "მაფია", triad: "ტრიადა", dead: "მკვდრები" },
    },
    errors: {
      mafia_role_count: "როლების რაოდენობა მოთამაშეების რაოდენობას უნდა უდრიდეს.",
      mafia_invalid_roles: "როლების ამ ნაკრებით თამაში შეუძლებელია — ნახე შენიშვნები როლების არჩევაში.",
      stale_phase: "ეს ფაზა უკვე დასრულდა.",
      chat_closed: "ახლა ჩატში წერა არ შეგიძლია.",
      no_ability: "ამის გამოყენება ახლა არ შეგიძლია.",
      no_uses: "ეს უნარი ამოწურულია.",
      vote_locked: "ხმა უკვე მიცემული გაქვს.",
      cannot_vote: "დღეს ხმის მიცემა არ შეგიძლია.",
      abstain_not_allowed: "თავის შეკავება არ შეიძლება — აირჩიე კანდიდატი.",
      already_done: "ეს ფაზა უკვე დაასრულე.",
      dead: "გავარდნილ მოთამაშეს ამის გაკეთება არ შეუძლია.",
      invalid_phase: "ამ ფაზაში ეს შეუძლებელია.",
      invalid_target: "ამ მოთამაშის არჩევა არ შეიძლება.",
      invalid_state: "ახლა ეს შეუძლებელია.",
      invalid_action: "ეს სვლა დაუშვებელია.",
      invalid_seat: "ასეთი ადგილი არ არსებობს.",
      paused: "თამაში შეჩერებულია.",
      already_paused: "თამაში უკვე შეჩერებულია.",
      not_paused: "თამაში შეჩერებული არ არის.",
      game_over: "თამაში დასრულდა.",
    },
  },
};
