# Creative direction — "Card room after dark"

Three directions were drawn up from the research in [`design-research.md`](design-research.md).
One was chosen; the reasons and the rejected alternatives are recorded so later work can stay
on course.

## The brief, in one line

A place to sit down at the Georgian table classics with friends, or against bots, on any screen:
calm around the table, rich only on the table.

## Direction A — Supra linen

*The game night at home.* Off-white linen ground, walnut text, pomegranate red and vine green
accents, a Georgian serif for titles, embroidered borders.

- For: warm, unmistakably Georgian, a light theme nobody else in the category has.
- Against: card felts and score sheets would sit on a light page, so every table becomes a dark
  island in a bright room; long sessions at night on phones become glare. The cream-and-serif
  look is also one of the most common generated-design defaults right now. The game CSS (a
  large share of the product) is dark throughout and would need a second palette.

## Direction B — Tbilisi courtyard

*Old-town balconies.* Carved-wood lattice motifs, faded turquoise and ochre, tiled patterns
behind the directory, a display face with Asomtavruli flavour.

- For: memorable, strongly local.
- Against: ornament competes with the cards, which are already detailed illustrations;
  patterned backgrounds hurt the legibility of Georgian body text; heavy decoration costs
  weight on phones. It decorates the product rather than explaining it.

## Direction C — Card room after dark (chosen)

*A private card room in the evening.* The room is walnut; the only cloth is on the tables;
cards are the brightest objects in sight. Brass marks honour (ranks, leaders, focus). Ivory
card stock is the action colour, so the primary button looks like a card you pick up.

- For: it is literally the product's subject — tables, cards, a room you enter. It keeps the
  existing dark game surfaces and makes them the centre instead of a dark slab on another
  dark slab. It lets the real card art carry the identity. It is calm enough for 24 deals.
- Risk: "dark UI with one accent" is itself a generated default. The answer is in the specifics:
  warm walnut instead of neutral black, felt used *only* for tables, ivory rather than a neon
  accent for actions, brass as a rare honour colour, and condensed Georgian type with a
  personality of its own.

## Why C

1. **Subject first.** Everything in it comes from the room the games are played in; nothing is
   a decorative theme.
2. **Hierarchy by material.** Walnut (room) → felt (table) → ivory (cards and the actions that
   act like cards) → brass (honour). Each material means one thing, so colour carries
   information instead of decoration.
3. **Georgian legibility.** One variable family (Noto Sans Georgian) covers Mkhedruli and Latin
   in matching proportions; its width axis gives condensed titles that keep long Georgian
   words on one line, and normal width for reading.
4. **Continuity.** Game boards, cards and score sheets keep working; they gain a room around
   them instead of being repainted.
5. **Cost.** Fewer font families than before (Croco Paper and Croco Code load only on the
   screens that use them), no images, no new dependencies.

## Principles

- **The table is the hero.** The home page opens on a real felt table dealt with real cards.
  Every game in the directory is a small table with the same two ways to sit down.
- **Spend boldness once.** One staged motion on the whole site: the deal on the home table.
  Everything else is still or answers the player.
- **Material means something.** Felt only under games. Ivory only for the main action. Brass
  only for honour and focus. Red only for loss, danger and alerts. Green only for turn,
  presence and readiness.
- **Words in Georgian first.** Sentence case, no tracked capitals, no eyebrows above titles,
  no numbering unless the content is a sequence, no middle-dot meta strings.
- **Quiet data.** Ratings, seats and times are plain tabular figures in the body face. Mono is
  reserved for codes and IDs someone may have to read out.
- **Corners grow with the object.** Tag 6 px, control 8 px, panel 12 px, table 20 px.

## What it should not become

- A casino: no gradients on buttons, no gold glow, no coins, no "win big" language.
- A newspaper: no hairline broadsheet, no all-caps section labels, no column rules for their
  own sake.
- A SaaS dashboard: not every block in an identical card with the same shadow.

## Reviewed against the brief

The first plan placed felt behind the sign-in page's whole poster. Reviewed against principle
"felt only under games" it read as decoration, so the poster became walnut with a felt table
inside it. The first catalog had a Play button per mode (carried over from the old design);
reviewed against "same two ways to sit down" it became a mode radio group with one pair of
buttons.
