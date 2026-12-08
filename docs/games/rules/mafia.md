# Mafia (მაფია) — rules as implemented

Engine: `packages/game-engine/src/games/mafia/` (game type `mafia`). Board: `apps/web/src/games/MafiaBoard.tsx`,
lobby role configurator: `apps/web/src/games/mafia/MafiaSetup.tsx`, migration `0011_mafia.sql`.
A social-deduction party game for **4–16 players**: an informed minority (the Mafia, optionally a
rival Triad) against an uninformed majority (the town), plus optional neutral roles with their own goals.

> **About "official" rules.** Mafia has no single governing rulebook: sports Mafia, the
> party game and the many city / club variants disagree on details. Every role and rule below is
> **Corpo's implementation**, written down here so nothing is hidden. Where a role has known
> variants, the variant is a room option rather than a silent choice. Role descriptions shown in
> the game (`mafia.role.<id>.long` in `apps/web/src/i18n/fragments/mafia.ts`) say the same thing.

## Modules

| Module | File | What it does |
| --- | --- | --- |
| RoleRegistry | `roles.ts` | One data-driven definition per role: faction, team, abilities, passives, win condition, options, limits |
| PresetManager / RoleConfigurationValidator | `config.ts` | Presets, `resolveRoles`, the zod config schema, `summarizeSetup` (errors + balance warnings) |
| RoleDistributionService | `game.ts` (`dealRoles`) | Shuffles the resolved role list with the server CSPRNG and deals one role per seat |
| MafiaGameEngine / PhaseController | `game.ts` | The phase state machine, timers, host commands |
| NightActionResolver | `night.ts` | Resolves every night choice at once, in a fixed priority order |
| VotingEngine | `voting.ts` | Nominations, ballots, weights, majority and ties |
| DeathTriggerHandler | `players.ts` (`eliminate`) | A death and everything it sets off (Ghost, Avenger, Nuclear Man, inheritance, reveals) |
| VictoryConditionEngine | `victory.ts` | Win and draw checks after every elimination batch |
| Visibility / chat | `view.ts` | Per-seat views and chat channels: role secrecy is enforced here, on the server |
| Bots | `bot.ts` | Simple bots for practice and empty seats |

## Room options (`config`)

`{}` is a valid config: Classic Mafia scaled to the table. The lobby's configurator edits it; only the host can change it, and only before the match starts.

| Key | Values | Default | Notes |
| --- | --- | --- | --- |
| `preset` | `classic` / `extended` / `city` / `full` / `custom` | `classic` | fills in the roles; every count stays editable |
| `roles` | `null` or `{ roleId: count }` | `null` | `null` deals the preset for however many sit down; explicit counts must add up to the players exactly |
| `roleOptions` | per role, see the tables below | each role's defaults | |
| `rules` | see *Rules* | | |
| `timers` | seconds per phase | see *Timers* | the room's turn timer is not used: every phase has its own |

### Presets

The Mafia side is a third of the table (rounded down, at least one): `criminalCount(players)`.

| Preset | At 10 players | How it scales |
| --- | --- | --- |
| **Classic** | 6 Citizens, 2 Mafia, Don, Sheriff | Don + Mafia (one Mafia below 6 players), Sheriff, the rest Citizens |
| **Extended** | 3 Citizens, 2 Mafia, Don, Sheriff, Doctor, Detective, Bodyguard | Sheriff, Doctor, Detective, Bodyguard in that order while seats remain, then Citizens |
| **City** | Don, Lawyer, Blackmailer, Maniac, Sheriff, Doctor, Escort, Journalist, Mayor, Citizen | adds roles as the table grows: Lawyer 7+, Blackmailer 10+, Maniac 9+, Suicide 12+, Escort 6+, Journalist 8+, Mayor 9+, Sergeant 11+, Bodyguard 12+; at least one Citizen |
| **Full role selection** | Don, Lawyer, Informer, Maniac, Suicide, Sheriff, Doctor, Detective, Escort, Citizen | the widest mix for the size: more Mafia, town and neutral roles join as the table grows, a Triad from 13 players (`presetRoles("full")`) |
| **Custom** | starts from Classic | any combination the validator accepts |

### Setup validation

`summarizeSetup` is shared by the engine (start refusal), the room and the lobby, so they always agree.

- **Errors (the match cannot start):** role total ≠ players (`mafia_role_count`); a role over its
  maximum copies; a table outside 4–16; a role whose partner is missing (e.g. Sergeant without a
  Sheriff / Commissioner); no hostile killing side at all; a side that already has parity at the
  deal (`mafia_invalid_roles`).
- **Warnings (the host may start anyway):** criminals over 40 % of the table, under 20 % at 8+
  players, neutrals over 25 %, no town investigator, more than one solo killer, a Triad without a Mafia.

## Phases

```
intro (night 1: the Mafia meet) → morning → discussion → [nomination] → [defence] → voting
  → (revote) → last words → [revenge] → dusk (poison) → night → morning → … → over
```

- Every phase has a timer and a set of participants; it ends when every participant is done
  (ready, voted, finished speaking) or when the timer runs out — the server then plays `ready`
  for whoever is left. Actions carry the phase id; one from an earlier phase is refused (`stale_phase`).
- **First night** (`firstNight`): `introduction` — the Mafia only meet; `investigations` —
  investigators may also act; `full` — a normal night.
- **Discussion** (`discussion`): `open` table talk on a timer, or `turns` — one timed speech each,
  nominations made during your own speech.
- **Nominations:** `nominationLimit` per player per day (1–3), `selfNomination` off by default.
  No nominees → no vote that day.
- **Defence** (`defense`): each nominee gets a timed speech before the vote.
- **Last words:** the executed player(s) may speak before leaving.
- **Revenge:** a role with a revenge ability that was just eliminated picks a target.
- **Dusk:** poison due by day takes effect.
- A match is a draw after `stalemateRounds` rounds without an elimination, or at day 60.

### Timers (seconds)

| intro | morning | discussion | speech | nomination | defence | voting | last words | night | revenge |
| :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| 25 | 10 | 180 | 45 | 30 | 30 | 45 | 20 | 60 | 20 |

A phase ends early once everyone who has something to do is done. With `fullTimers` (off) the
night (and the introduction) and open discussion always run their full time, so an early end
cannot hint at who acted.

## Voting

- Living players vote, except those silenced or vote-banned for the day. One ballot per voter;
  `allowVoteChange` (off) lets it change; `allowAbstain` (on) allows a blank ballot.
- Ballots are sealed while the vote runs (everyone sees only how many have voted). After the
  vote, `voting = open` publishes who voted for whom; `secret` publishes the counts only and the
  ballots stay hidden until the end-of-match summary.
- A revealed Mayor's vote counts ×2 (or ×3, by option); a hypnotized player's ballot follows the Hypnotist's.
- `majority`: `plurality` (most votes) or `majority` (more than half of the living voters' weight).
- A tie: the Leader's casting vote if one is alive, then `tie` = `revote` between the tied (then
  nobody), `none`, `all` (all tied are executed) or `random`. A Judge may pardon the day's verdict once (twice, by option).

## Night resolution

All night choices are secret and resolved together on the server, in this order (`EFFECT_PRIORITY`):

1. **Blocks** — Escort (cancels all the target's night actions; "lover" mode also protects),
   Biker (cancels killing actions). Blocks cannot be blocked.
2. **Modifiers** — Priest's blessing (cures poison / infection, shields from tonight's status
   effects), Lawyer's defence (target looks innocent), Informer's frame (target looks guilty; a
   defended player stays innocent).
3. **Protection** — Doctor's heal, Bodyguard's guard, Chess Player's prediction.
4. **Attacks** — the Mafia / Triad shared kill, Maniac, Sheriff / Commissioner shots, Kamikaze;
   then status effects for the next day: poison, infection, hypnosis, silence, vote bans.
5. **Results** — investigations see the modifiers; Spy / Psychoanalyst / Homeless see the visits.
6. **Deaths** — a correct prediction stops Mafia attacks; a Bodyguard takes every attack on the
   guarded player (and may strike back); a heal (or the Lover's night) stops all attacks, or only
   one when `healStopsAll` is off; a Lucky player's extra life stops what is left. Each player dies
   at most once; the first remaining attack is the recorded cause.

The Mafia's (and the Triad's) shared target (`mafiaKill`): `leader` — the Don / Triad Boss decides
(the members' picks are advice); `plurality` — most picks; `unanimous` — all must agree, otherwise no kill.

## Rules (`rules`)

| Key | Values | Default |
| --- | --- | --- |
| `firstNight` | `introduction` / `investigations` / `full` | `introduction` |
| `discussion` | `open` / `turns` | `open` |
| `nominationLimit` | 1–3 | 1 |
| `selfNomination` | on / off | off |
| `defense` | on / off | on |
| `voting` | `open` / `secret` | `open` |
| `allowVoteChange` | on / off | off |
| `allowAbstain` | on / off | on |
| `majority` | `plurality` / `majority` | `plurality` |
| `tie` | `revote` / `none` / `all` / `random` | `revote` |
| `reveal` (what the table learns of the dead) | `none` / `faction` / `role` | `none` |
| `mafiaKill` | `leader` / `plurality` / `unanimous` | `leader` |
| `healStopsAll` | on / off | on |
| `deadChat` | on / off | on |
| `deadSeeRoles` | on / off | off |
| `townMustKillNeutrals` (Maniac, Black Widow) | on / off | on |
| `stalemateRounds` | 2–10 | 4 |
| `fullTimers` (night and discussion always last their full time) | on / off | off |

## Victory

Checked after every elimination batch (night, execution, dusk poison, revenge) and each round:

- **Mafia / Triad:** at least as many members alive as everyone else, and no other killing side left.
- **Town:** no Mafia and no Triad alive (and no Maniac / Black Widow when `townMustKillNeutrals`).
- **Maniac / Black Widow:** alive with at most one other player and no criminal team left.
- **Patient Zero:** the living players are infected (all others, or half, by option).
- **Suicide:** executed by the vote — ends the match only by option, otherwise an individual win.
- **Individual wins** (Hypnotist, Nuclear Man, Ghost, Avenger, Suicide) are added to whoever won.
- **Draw:** nobody alive, two hostile killers facing each other, or the stalemate rule.

Placements for the room: winners 1st, everyone else 2nd; a draw without winners puts everyone 1st.

## Secrecy, chat and the table

- The server builds a separate view per seat (`buildView`): your role and what you learned, your
  team when your role meets (Mafia, Triad), and only public facts about everyone else. Spectators
  get public information only. Night choices, investigation results and secret ballots never leave
  the server until the match is over; the room sends a seat a frame only when its own view changes,
  so timing does not give away who acted at night.
- Chat channels (`chatPolicy`): the Mafia and the Triad talk privately at night; the dead talk to
  each other (`deadChat`) and cannot write to the living; nobody else can post at night.
- Spectators have their own chat and voice channel; they hear the table by day but are never heard by the players.
- Voice and cameras follow the same channels on the server (communication zones, see
  `docs/architecture/VOICE.md`): at night a citizen's microphone and camera pause, the Mafia talk
  in their own room, the dead talk in the Ghost Lounge while still hearing the table.
- Table extras (room-level, not game rules): raised hands (a speaking queue the host can clear),
  emoji reactions (rate-limited, delivered only to those who can hear the sender), host lock (no new
  players or spectators), breakout rooms (host: 1–8 rooms, 30 s–15 min, auto or manual
  assignment; isolated voice and chat; closed by the timer, the host or the next phase), and what
  happens to a dropped player (`disconnectMode`: a bot plays, or the seat simply idles).
- Host controls (room managers only): pause / resume, +30 s, end phase, restart (same setup, new deal).
  If the host stays disconnected for 45 s, hosting passes to the next connected player.
- Reconnecting players get their current view back; the phase timers keep running on the server.
- The end-of-match summary shows every role, every fate, every night action and every ballot.
  The table stays open afterwards: the summary is shown in the waiting room and "Play again"
  marks you ready for a rematch with the same setup.

## Roles

`Max` = maximum copies. Abilities list the action key the client sends, the engine effect and
limits. Generated from `ROLES` and the English role texts.

### Town (24)

| Role | id | Max | Night / day abilities | How it plays in Corpo |
| --- | --- | :-: | --- | --- |
| **Citizen** | `citizen` | 16 | — | An ordinary townsperson with no night action. The town wins when every criminal (and, by rule, every hostile neutral) is gone. |
| **Sheriff** | `sheriff` | 1 | check (check_faction) | Each night checks one player and learns red (innocent) or black (criminal). The Lawyer can make a criminal look red and the Informer can make an innocent look black. With the “may shoot” option the Sheriff may shoot instead of checking. · options: `canShoot` = on/off (default false) |
| **Commissioner** | `commissioner` | 1 | check (check_faction), shoot (kill) | Each night either checks one player (red or black, like the Sheriff) or shoots one player. Never both in one night. |
| **Sergeant** | `sergeant` | 1 | — · passive: inherit | Knows the Sheriff (or Commissioner) and receives their check results. When no Sheriff or Commissioner is left alive, the Sergeant starts checking players every night. · needs: sheriff or commissioner |
| **Doctor** | `doctor` | 1 | heal (heal) | Each night chooses a player to heal; a healed player survives the night's attacks. By default the Doctor cannot heal the same player two nights in a row and can heal themselves once. · options: `selfHeal` = never/once/always (default once); `repeat` = on/off (default false) |
| **Bodyguard** | `bodyguard` | 1 | guard (guard) | Each night guards one player. Every attack on that player hits the Bodyguard instead (a heal on the Bodyguard saves them). With the “strike back” option the Bodyguard also kills one attacker. · options: `counter` = on/off (default false) |
| **Escort** | `escort` | 1 | visit (block) | Each night visits one player: that player's night actions are cancelled. In “Lover” mode the visited player is also protected from attacks that night. · options: `mode` = block/lover (default block) |
| **Beauty** | `beauty` | 1 | charm (vote_ban) | Each night charms one player. That player cannot vote or nominate during the next day. |
| **Journalist** | `journalist` | 1 | compare (compare) | Each night chooses two players and learns whether they are on the same side (the Lawyer's and the Informer's tricks apply). |
| **Detective** | `detective` | 1 | check (check_role) | Each night investigates one player and learns their exact role, or only their faction with the “faction” option. A Lawyer's client looks like a Citizen; a framed player looks like Mafia. · options: `result` = role/faction (default role) |
| **Prosecutor** | `prosecutor` | 1 | check (check_killer) | Each night investigates one player and learns whether they have a killing ability. |
| **Judge** | `judge` | 1 | pardon (pardon, 1×, day) | During a day vote the Judge may secretly pardon: nobody is executed after that vote. One use per match (two by option). · options: `uses` = 1/2 (default 1) |
| **Priest** | `priest` | 1 | bless (cleanse) | Each night blesses one player (themselves too): cures poison and infection, and shields them from that night's silence, charm, hypnosis, poison and infection. |
| **Psychoanalyst** | `psychoanalyst` | 1 | session (track) | Each night has a session with one player and learns whom that player visited during the night. |
| **Spy** | `spy` | 1 | watch (watch) | Each night watches one player and learns who visited that player during the night. |
| **Politician** | `politician` | 1 | — · passive: immunity | The first time the town executes the Politician they survive and their role is revealed. Two immunities by option. · options: `immunity` = 1/2 (default 1) |
| **Mayor** | `mayor` | 1 | reveal (reveal, 1×, day) | Once per match, during the day, the Mayor may reveal their role. From then on their vote counts double (triple by option). · options: `voteWeight` = 2/3 (default 2) |
| **Leader** | `leader` | 1 | — · passive: tiebreak | When a day vote is tied, the candidate the Leader voted for is executed. |
| **Kamikaze** | `kamikaze` | 1 | strike (kamikaze, 1×) | Once per match, at night, the Kamikaze attacks one player and dies in the act. Protection can save the target, not the Kamikaze. |
| **Lucky** | `lucky` | 1 | — · passive: lucky | The first night attack that would kill the Lucky player fails (two by option). Only the Lucky player learns about it. · options: `lives` = 1/2 (default 1) |
| **Biker** | `biker` | 1 | ride (roadblock) | Each night chooses one player whose killing actions (kills, shots, poison) are cancelled. Other actions still happen. |
| **Sleepwalker** | `sleepwalker` | 1 | — · passive: sleepwalk | Has no choice at night: walks to a random player and learns whether they look red or black. Shows up as a visitor to the Spy. |
| **Homeless** | `homeless` | 1 | sleep (witness) | Each night sleeps by one player's door. If that player is attacked, the Homeless learns who attacked. |
| **Chess Player** | `chess_player` | 1 | predict (predict) | Each night predicts whom the Mafia will attack. A correct prediction stops the Mafia's kill, and the Chess Player learns who was sent. |

### Mafia (6)

| Role | id | Max | Night / day abilities | How it plays in Corpo |
| --- | --- | :-: | --- | --- |
| **Mafia** | `mafia` | 6 | kill (team_kill) | Knows the other Mafia members. Each night the Mafia agree on one player to kill; the Don decides by default. |
| **Don** | `don` | 1 | kill (team_kill), check (check_sheriff) | Has the final word on the Mafia's victim. Each night also checks one player to learn whether they are the Sheriff (or any investigator, by option). · options: `checks` = sheriff/investigators (default sheriff) |
| **Lawyer** | `lawyer` | 1 | kill (team_kill), defend (disguise) | A Mafia member who each night defends one Mafia member (or themselves): investigations see that player as innocent that night. |
| **Informer** | `informer` | 1 | kill (team_kill), frame (frame) | A Mafia member who each night frames one non-Mafia player: investigations see that player as Mafia that night. |
| **Blackmailer** | `blackmailer` | 1 | kill (team_kill), silence (silence) | A Mafia member who each night silences one player: the next day they cannot talk in the chat, nominate or vote. |
| **Henchman** | `henchman` | 1 | — · passive: promote | On the Mafia's side but not at their meetings, and looks innocent to the Sheriff. Knows the Mafia by default. When no killing Mafia member is left, the Henchman joins the night kill. · options: `knowsMafia` = on/off (default true) · needs: mafia or don or lawyer or informer or blackmailer |

### Triad (2)

| Role | id | Max | Night / day abilities | How it plays in Corpo |
| --- | --- | :-: | --- | --- |
| **Triad Boss** | `triad_boss` | 1 | kill (team_kill) | Leads the Triad, a second criminal team with its own night meeting and kill. The Triad wins when it equals everyone else and the Mafia are gone. |
| **Triad Member** | `triad_member` | 4 | kill (team_kill) | A member of the Triad: knows the other members and chooses a victim with them each night. · needs: triad_boss |

### Neutral (8)

| Role | id | Max | Night / day abilities | How it plays in Corpo |
| --- | --- | :-: | --- | --- |
| **Maniac** | `maniac` | 1 | kill (kill) | Kills one player each night on their own. Wins as the last killer standing, alive with at most one other player. By default the town must also stop the Maniac to win. |
| **Suicide** | `suicide` | 1 | — · passive: jester | Wants the town to execute them. When executed by the day vote they win; by default the game goes on for the others (the “ends the game” option makes it a win for the Suicide alone). · options: `endsGame` = on/off (default false) |
| **Black Widow** | `black_widow` | 1 | poison (poison) | Each night poisons one player, who dies at the end of the next day (or during the next night, by option) unless the Doctor or the Priest cures them. Wins as the last killer standing. · options: `delay` = day/night (default day) |
| **Hypnotist** | `hypnotist` | 1 | hypnotize (hypnotize) | Each night hypnotises one player: during the next day that player's vote goes wherever the Hypnotist votes. Wins by surviving to the end. |
| **Patient Zero** | `patient_zero` | 1 | infect (infect) | Each night infects one player. Wins when every other living player is infected (or half, by option). Infected players show no sign. · options: `goal` = all/half (default all) |
| **Ghost** | `ghost` | 1 | haunt (vote_ban) · passive: ghost | Each night, alive or dead, haunts one player who cannot vote the next day. Wins by surviving, or when the side that eliminated them loses. |
| **Nuclear Man** | `nuclear_man` | 1 | — · passive: nuclear | When executed by the town, the Nuclear Man explodes and eliminates the players next to him (two seats each side by option). Wins by surviving to the end. · options: `radius` = 1/2 (default 1) |
| **Avenger** | `avenger` | 1 | revenge (revenge, 1×, death) · passive: avenger | When eliminated, chooses one living player to take down. Wins by surviving, or when the revenge hits the side that eliminated them. |

