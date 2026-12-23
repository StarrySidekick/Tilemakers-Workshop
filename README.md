# Tilemaker's Workshop

> **Read [`INTENT.md`](INTENT.md) first.** It records what this project is for
> and what Timothy wants next, in his own words, dated. Where it disagrees with
> this file about *direction* it is newer and wins; where it disagrees about
> *mechanics* — how the code works, what was decided deliberately, the
> invariants — this file wins.

**Play it: <https://starrysidekick.github.io/Tilemakers-Workshop/>**
· [tile atlas](https://starrysidekick.github.io/Tilemakers-Workshop/atlas.html)

A sandbox for experimenting with tile mechanics and game modes, built to be
**fast to iterate on**. No build step, no dependencies, no image assets — plain
ES modules and a canvas. Edit a file, hit refresh, keep playing.

Twelve modes and a catalogue of 79 Carcassonne rules — 67 of them playable —
all sharing one board engine. Each mode exists to answer a specific question
about what makes tile-laying good; [MODES.md](MODES.md) is where that
reasoning lives, and [docs/EDITIONS.md](docs/EDITIONS.md) is where the printed
game's own edition history is kept. [docs/RELIEF.md](docs/RELIEF.md) scopes a
question that keeps coming up — what it would take to make the tiles actually
three-dimensional — against a working spike rather than a guess.

## Run it locally

**Double-click `Play Tilemaker's Workshop.command`.** It starts a local server and opens the
game. Closing that Terminal window stops it.

Or from a terminal:

```bash
python3 -m http.server 5180
```

It does need to be *served* — ES modules won't load over `file://`, so
double-clicking `index.html` won't work.

## The modes

Pick one from the dropdown. Every mode brings its own tile pool, panel and
buttons.

### The short forms

**Duel** — 2 players, a bounded 5×5, 24 tiles, an open pool you draft from, and
nothing else. No meeples, no pawns, no gold. This is the diagnostic mode: if
placing a tile isn't fun with nothing on top of it, no amount of RPG will fix
that. Five minutes a game.

**Tesserae** — the daily puzzle. One seed derived from the date, so everyone
gets the same thirty tiles on the same 7×7 board on the same day. Solo, against
par.

**Starà** — the daily city-state, from a 5×5 or a 7×7 plan. Solo and without
followers, the same deal for everyone on the same day, on an open table: there
is no border. Each day is a plan: the level maker draws a square city, the best
it can find, and deals it as pieces of one to four squares (Tetris's shapes
among them), each one place: a terrace of houses, a plaza, the cathedral, a run
of aqueduct. The Comune starts in the middle; every piece goes down beside what
is built, streets meeting streets. Only houses score: 1 a square, +1 beside a
plaza (the Comune is one), +1 watered, +1 beside the cathedral. The town wall
goes up round whatever you build, and every stretch of it costs a point, a gate
two (a gate is where a street leaves the city); the street out on the most of
the city's four sides is its high road, 4 a side. The aqueduct is a layer over
everything, laid over houses and streets and out across the country to the
day's spring; whatever it runs over or beside is watered. The score is always
what the city is worth, shown before you seal a piece in the colour of each way
it is paid: houses, plaza (green), water (blue), cathedral (violet), high road
(gold) and the wall (black). You hold three pieces: drag one onto the table and
about it, turn it with the turn button beside it or in the tray, and hold it
still to seal it in red wax. Hold a piece already down to lift it back into
your hand for a point. The plan's worth is the target; at the end the charter
can show you the architect's plan. It has its own screen, medieval and drawn by
hand: a wooden table, the wall seen from above, your hand in the tray, the card
of the place you hold under it. The menu in the corner brings the workshop
back. Under the title, **Ink · Top · Iso** chooses how to look at it: the
hand-drawn table, or the city as a low-poly model in big dithered pixels (the
Nintendo 64 was the target), from straight above or in isometric (Iso again
turns the view). In the model a house stands as many storeys as it is worth.
`index.html?mode=stara` opens the 7×7, `?mode=stara5` the 5×5.

**Contado** — Starà's long form: one city on a land of hills, year after year,
kept in the browser between visits. The pieces, places and scoring are the
daily's. Every year deals a handful of pieces and the Signoria sets a
commission (so many houses, so many beside a plaza or watered, a high road, a
city worth so much); meet it when the year's pieces are down and it pays 5 and
the next year comes, asking more; miss it and the run is over. The land has
two rules of its own: a stretch of wall facing lower ground costs nothing, and
the aqueduct carries water only as high as the spring. Drawn only as the
model, since the inked table cannot show the land. `index.html?mode=contado`
opens it; `docs/STARA-FORMS.md` is how it and the daily relate.

**[Cinta](https://starrysidekick.github.io/Tilemakers-Workshop/?mode=cinta)**:
the daily town. The same tiles in the same order for everyone, all of the order
on show, edges matching as usual. The result is the length plus the width of the
box round everything you laid, low is best, and at the end a town wall goes up
round it. A perfect town exists every day. Undo is free, and there is a practice
town. `node tools/cinta.mjs --measure` gives par against perfect by weekday.

**Giardino** — the daily walled garden, 7×7, on Starà's screen. Every tile is
a plant and every tile laid is a week. A fountain in the middle sends a rill
out of each side; rills must meet rills, and every rill joined to the
fountain runs with water and waters the squares beside it. Thirsty plants
grow only while watered, rosemary only while dry. A plant that has grown its
weeks is picked: its yield, +1 for every friend in the eight squares round it
and −1 for every foe (the Three Sisters, tomatoes and basil, fennel against
everything, and so on, from the gardeners' companion charts). Rosemary and
the fig are picked again every six weeks; whatever is still green at the
frost is lost. The seed packet under the hand says what the plant held up
needs and who it likes. `index.html?mode=giardino` opens it.

**Sprawl** — pieces of two to four cells, in tetromino shapes. A big piece has
to satisfy several neighbours at once, so once a single-cell gap exists almost
nothing fits it — **denial becomes a real strategy**. Sealing an empty cell
makes a *courtyard* worth points. Four wild **fillers** each let you plug a hole
anyway, and you can always **break a piece** and play just one cell of it, so it
never deadlocks.

Pieces are *generated*, not authored: a shape is picked and then filled by
search with tiles whose shared edges agree, so every piece is valid by
construction. `atlas.html?group=pieces` shows a fresh dozen.

**Strata** — build on top of tiles. The top tile owns the edges; what's
underneath still counts. A closed feature scores **× its mean height**, so
building up beats building out and the skyline is the score. Ground-level tiles
earn stone, covering spends it, and you can't cover something that already
scored. Buried tiles still pay 1 to whoever laid them at the end — **covering
an opponent freezes them rather than erasing them**.

**Soffiando**: the cloud kingdom, where the board itself is weather. A turn is
three steps: lay a tile, claim on it or not, and then **blow** with your own
zephyr, pushing the country about underneath everybody. **Every tile has two
faces** (72 tiles, 144 faces) and you choose which to lay: a district backs
onto a road of its shape, a tower half onto another colour's, an Abbazia onto a
road or a district, and the sun's quarters onto the black hole's; a game builds both. **City walls hold
followers** and only the big tower's quarters hold tiles; everything else,
tower halves included, can be pushed. And **nothing is paid for being
finished** (except a road nobody holds, which pays whoever closes it): a
closed *tower* is the scoring round, so the question every turn is
"will a tower close while I am standing in it".

**The rulebook** is the short version, and the one that is checked: every rule
of Soffiando in plain words, numbered, each with a test that plays it on the
engine (`src/modes/soffiando-rulebook.js`, proven by
`node tools/soffiando-rulebook.mjs`, which the harness also runs). It is
published as a page to read on a phone:
[Soffiando Rulebook](https://claude.ai/artifact/BVoPcDWcuKSphtdZ2WJkXr), where
any rule can be commented on, reworded or taken out, new rules suggested, and
every tile of the deck turned on or off or counted up and down. What is
changed there waits in the page until Claude is told to apply it. The
table below is the long version, with the reasons.

| | |
|---|---|
| **Your zephyr** | Every turn ends with a **blow** (Timothy, 2026-10-27: "you have to use your zephyr every turn in addition to placing a tile and placing a meeple"). Put it **in open sky** against any tile, on any side, **never between two tiles** (2026-10-28: "you can't 'cut' with the zephyr"; R turns it): that tile and every tile touching in front of it, up to the first gap, go **one square**, round the seam of the map too, if there are no more of them than your **push power**. It was a stick you could push with instead of claiming (2026-10-26), and a cloud of your own before that |
| **The Calcolo** | A square **stone**, one for the whole table, off the board until it is first set down ("a square stone that can be moved instead of blowing something that turn. it cannot be blown"). **Instead of your blow** you may set it down on **any empty square of sky**, from wherever it was. Nothing is laid there, no tile is pushed or moves on into it, no zephyr blows from it, and the wind never moves it: a push whose front tile would go into its square is **too heavy**, and blows the followers on its tiles instead. So a stone behind a lane holds the lane still, and turns the blow into one that moves only followers |
| **Push power** | **1, and 1 more for every Abbazia on the board**, the same for everybody ("both players start with 1"). Eleven Abbazias in the deck, so it climbs as the game goes |
| **Zephyr tiles** | A zephyr tile does **nothing when it is laid**. Pushed by a blow, it **pushes in its turn**, the way it points, at its own push (1, or 2 for a double zephyr) plus yours, and what that pushes chains on. Each zephyr pushes each of its ways once a blow. The zephyrs dealt **ride on roads and districts** (since 2026-10-28), each blowing across its tile; the crosswind, split wind, trident and compass rose, which push down every way they point, are extras |
| **Too heavy** | A push with more tiles to move than its power, or the big tower's kept 2x2 or the Calcolo where its front tile would go, moves **no tile**: it blows the **followers** on the tiles it would move (as many as its power) a square downwind instead. One blown off the end of the country flies on until it lands on a tile; one that would land on a figure stays put; one that lands on an **empty Abbazia holds it** |
| **Anchors and walls** | An **anchor** (a quarter of a big tower, or a half of a tower that has **closed**) is never pushed, and **holds its lane still** from the zephyr up to it; what is **past it is pushed** (2026-10-28: "have an anchor like a tower keep everything in your lane from moving, but only up until the tower, stuff past it still moves"). An open tower half is pushed like any other tile. A tile with **city walls** on it is pushed like any other, but no follower is ever blown **across a wall** ("castle walls protect meeple") |
| **Moving on** | A tile a push **moved** has to fit **every** neighbour it comes down beside. One that doesn't **moves on**, before anything else happens: the player whose turn it is picks a way, and it slides that way, square by square, to the **first empty square where it fits**. It can't pass through another tile. Only a tile **blocked every way falls**, back on top of the deck, its followers home. On screen it slides after the push has landed, with a ring on it first |
| **Loose seams** | Two tiles side by side whose edges don't meet are **not joined**: no road, city, field or country runs across that seam, so a tile waiting to move on can be an island all by itself |
| **Nothing falls for being alone** | A tile the wind shakes free of everything **hangs there** over open air. Fragments are where islands come from |
| **Catch and throw** | A tile that falls goes back on **top of the deck**, and if it fell on your turn you lay **one more tile** that turn, which is that one, and claim on it, but you do not blow again. Once a turn, however many fall |
| **Towers** | Sixteen tiles, a half on **each face**, **every colour on eight faces**, each half a round stone tower on one edge with its colour inside, and **a half of another colour on the back** ("tiles that have towers on them should have different colored towers on the other side"), so laying one is choosing which colour to build. A half meets **only a half of its own colour** (they were sferas, and any half fitted any other, until 2026-10-27). Two close a tower, and it **fires its colour once**, a scoring pass over the whole board. **Green** the land: **5** to whoever has the most followers standing on each piece of country, the mainland and every island however small, not doubled ("no more farmers actually. the green scoring from towers simply measures who has control of the landmass"; farms paid a point per two tiles of field until 2026-10-28). **Blue** the cities (see Districts). **Red** the Abbazias, like cloisters: a point for every tile round one, to the follower **holding** it; one nobody holds pays nobody. **Yellow** the roads, a point a tile plus 1 for each open city they reach and 2 for each closed one. A tile laid or a push can close one |
| **The big towers** | **Eight tiles**, a quarter of **the sun** on one face and a quarter of **the black hole** on the other: each quarter sits in one corner of its tile, and four that carry the circle on make a **2x2**. Its outer sides are **walled** and, like an Abbazia's, take anything. **A game makes one of each.** The first quarter laid decides which comes first and where; the rest of its 2x2 is **kept** (nothing else is laid there, nothing is pushed or moves on into it), and the other three **must** go into it, wherever it is ("so there completion is inevitable"). Then the next quarter begins **the other one** ("if a sun is already made then you have to make a black hole, and vice versa"). **The sun** fires every colour at once. **The black hole** swallows the twelve squares round it, never the sun, shuffled back into the deck, every follower on them home |
| **Closing what nobody holds** | Pays **nobody** (2026-10-28: "you can't get points from a road that you don't own when you close it"). A road or city closed with nobody in it paid whoever closed it from 2026-10-27, cities until earlier the same day. Everything waits for its tower |
| **Districts** | A city is made of **districts**, each one whole square of one kind: **garden**, **residential**, **keep** or **trade** (the keep took the industrial district's place on 2026-10-28). A district opens onto the sides its city runs on through and is **walled** on the rest; a road may run into a wall and ends there, at a **gate**. Blue pays **1 a district while the city is open, 2 once it is closed**; a **garden** a point more either way ("garden tiles are worth 3p"); a **keep** its district's points **doubled for every piece built on it**. A **closed** city (and every city in the last scoring) gets its bonuses on top: **5** if it has at least one district of every kind, and **2 for every road that meets it at a gate, for every trade district** in it. A **wall takes anything**, like an Abbazia's edge |
| **The keep** | A keep district is a tower that **grows upwards**. Each player has **four keep pieces**; instead of claiming or moving a follower you may put one on **any** keep with fewer than four on it, and each piece **doubles** what that district pays: 1, 2, 4, 8, 16 open, 2 to 32 closed. When the wind **moves its tile** (a push, or moving on), the keep **comes down**: its pieces are lost and it pays as an ordinary district again |
| **Abbazia** | Drawn walled on all four sides. Takes any edge, and **caps** everything it touches: a road ends there, a city walls itself against it. Each adds 1 to everybody's push power. **Nobody claims the one they lay**: a follower **flown** onto an empty one (by a flying machine) or **blown** onto it **holds it outright**, and red pays its holder a point for every tile in the eight squares round it, as a cloister pays its monk ("make abbazzias only get points for adjacent squares like cloisters"). One nobody holds pays nobody. It is an Abbazia on **both faces** ("the abbazias tiles should have abbazias on both sides") |
| **Windmill** | It stands on a road (or in a windmill district), and pays **3** to whoever **holds** that feature once for every push that reaches it, moving it or not, and once more when the feature closes ("windmills should reward 3 points when blown or in a feature"; 2 until 2026-10-28) |
| **Followers** | **Little star people**, **eight each**. You claim only a feature **nobody** is in, yourself included (but see residential districts, below) (2026-10-28: "we're revoking the rule that says that you can place meeple even on things already claimed by enemy meeple"); never a field (**there are no farmers**), never a closed road or city or a tower, and never an Abbazia you lay. **Instead of claiming you may move** one of yours (**M**): **a square**, or **down a road** it stands on as far as the road goes, to a tile with no figure and no Abbazia, taking up what nobody holds there, keeping what it held, or standing holding nothing ("instead of placing a meeple, you can move a meeple instead"). Its square **never crosses a city wall except where a road meets the wall** at a gate, so a city no road runs into cannot be walked out of ("meeple can move past walls, that have to have a road meet the wall to be able to move through them"). **Nobody comes home**: a tower that pays a feature leaves its followers where they are, paid again by every tower of its colour ("followers no longer come back in general, even from roads"), until the wind, a flight or a move takes them elsewhere. A **residential** district takes another of yours in a city you hold, anywhere on the board, even with yours in it already. The wind blows followers **over walls**, into and out of cities and onto and off Abbazias, and into a city somebody else holds |
| **The mainland** | Whatever piece of country is **biggest** |
| **Islands** | **Every** piece of country off the mainland, down to a single tile. Islands pay exactly **double**, all of it but green: green pays **5 for holding each one**, the same as for holding the whole mainland, so every rock you hold is worth a mainland on every green tower. You may not build onto one **unless you are already standing on it**. At the end of the game a flat **10** goes to whoever has a follower standing on more separate islands than anybody else |
| **The Plaza** | The tile the game starts on, in the middle of the map: a paved square with a fountain and a road out of each side. It does nothing else. It was the **Palazzo**, which towed every island a square when the wind moved it (Timothy, 2026-10-27: "i don't want the pallazzo to really do anything anymore. also, let's call is the plaza") |
| **The map wraps** | The sky is **17 squares a side** with the Plaza in the very middle, and its **edges meet**, Pac-Man style: a tile pushed off one side **comes on at the other, still joined** to what it was joined to. Nothing is lost off the map |
| **The deck** | **72 tiles, each with two faces of the same structure** ("Both sides of all the tiles should generally have like the same type of structure, just with some options changed"), each named in a list (`src/modes/soffiando-deck.js`) as `front|back`: **19 with a district on both faces** (the same shape, two kinds: you choose which to build), **18 with a road on both faces** (the same shape, one face often carrying something), 16 tower tiles with a half of a different colour on each face, the eight big tower tiles (sun and black hole), and 11 Abbazias, an Abbazia on both faces. **Specials are on districts and roads alike** ("specials can be on city faces too"): twelve zephyr faces, six windmills, five flying machines, two windvanes on a crossing. **No gust cannons** (2026-10-28). A tile is drawn one face up and turned over for you if only its back fits; **F**, or a tap on the little tile under your hand, turns it over. Every other tile is an extra at 0, one-faced. The Rulebook page lists them all with a toggle and a count each; in a game, the **Tiles** fold of the panel shows each kind and how many are still to come |
| **The Balena** | **Out of the default rules**; a game started with the `balena` option still plays it. A sky whale on one tile, which no push moves. On your turn, **instead of placing a follower**, you may send it **anywhere on the board** |
| **The windvane** | Four ways in and only two of them joined, and **the push picks which two**. Where three or four roads meet there is a **town**: a round square with something in it, and houses in the corners |
| **Flying machine** | Points down a lane, and does one of three things along it: put a **new** follower on any tile out there (an island included, or an empty **Abbazia**, which it then holds), **fetch** one of yours home, or fetch one and **set it down further along**. It crosses open sky, and turns with any zephyr it crosses |
| **The hop** | A road runs off one tile, out over **any amount of open air**, and straight on into the tile beyond, and a follower moving down the road can **step across it**. The two halves still score as two roads |
| **Blown open** | A finished city you were **holding** that the wind opens again costs you **1 a district** |

**The end of the season** fires every colour once, and that is all: a tower
you managed to close on the last turn is not a fifth pass, it is the same four
everyone gets. The islands are counted first, off the board exactly as play
left it.

**The design console — `Shift`+`D`.** Every visual dial in the mode, live, with
a slider or a swatch and a sentence saying what it does: the sheet's tone and
grain and foxing, the sky wash and where the brush pooled, the wobble and tooth
of the hand-drawn line, the chart's ink weights, every colour the country is
painted in, the storm's pacing, the proportions of a star person. **Export JSON**
hands back only what you changed — drop that file in as `assets/design.json` and
the game boots wearing it, for everyone. Adding a new dial is one line in
`src/design.js`; the console builds its own controls from that book.

**The sky is the space, not the ground.** The gaps between tiles are open air —
it is what a tile the wind blows clear of everything hangs in, and what runs
between islands — while the tiles themselves stay ordinary countryside. It is drawn as an old
chart of that sky, and the mode is printed rather than lit: **sky painted onto
parchment** — the sheet first, then the wash laid over it, pooled and uneven the
way a brush leaves it, and then the paper coming back through on top, its laid
lines and its foxing multiplied over the paint. Paint under grain reads as
pigment sunk into a sheet; paint over grain reads as a blue rectangle with a
texture stuck on it. Foxed and stained at the edges, a graticule with heavy meridians every five squares,
the rhumb lines a portolan strikes from its compass nodes in red ink, a rose on
the origin with the Latin winds named round it, and a **bearded wind-head** on
every zephyr, cheeks full, blowing its cone of air the way every sixteenth‑century
chart draws one. The panel is the same sheet as the board. There is no four-sided city anywhere in the
pool, because a city with four ways in and no way to cap it is one the weather
never lets you finish. **Nothing is settled and nothing is banked**: a city is
finished until the weather says otherwise, the mainland is whatever piece is
biggest this turn, what you hold is only worth anything at the moment somebody
closes a tower, and the only tiles that never move are the big tower's quarters.

**World** — the countryside gets the rest of its geography, in four families
you can also switch on inside any other mode:

| | |
|---|---|
| **Mountains** | Pay the *instant* a range grows, scaling with its size — a range of five has paid 2+3+4+5 over its life, so joining two ranges is worth more than either. Nothing can be claimed on them, which makes them the one thing on the board you can't be denied |
| **Forests** | 1 per tile, +1 per log, and **no complete/incomplete distinction at all**. A forest is simply as big as it is and pays the same either way — so they're the safe claim and cities are the greedy one |
| **Lakes** | Worth nothing alone. A city beside one is worth +3 per distinct body of water, which turns "where is the water" into a placement question rather than scenery. Shores and corners only |
| **Rivers** | Carcassonne's, laid before the game proper — and they pay a city the same way a lake does |

### The long forms

**The Marches** — war and area control. The board grows from a keep per player
at opposite ends. Laying a tile beside ground you hold plants your banner; a
company marching onto neutral or enemy ground takes it. Battles are
deterministic — units plus terrain, defender wins ties — with **muster chits**
as the only variable, spent to win a fight you'd otherwise lose.

The good part is supply: territory is counted every four rounds, and a region
only scores **if it can trace a path of your banners back to your keep**. So the
sharpest move is often the tile that *severs* rather than the one that grows.

**Descent** — the roguelike. Four depths, one life. Each depth is a small board
with a stair down shuffled into the back half of its deck; find it before the
tiles run out. Encounters resolve against your might, and losing costs health.

Between depths you pick one of three boons — a stat, a relic that changes a
rule, or **more of a thing the world can contain**. That last kind is the point:
the upgrade currency is the tile pool itself. Each depth also reweights the
deck toward danger, so the difficulty curve isn't a number, it's the deck.

**The Chronicle** — story mode with D&D bones. Each tile you lay produces a
prompt built from what's actually on it, and you pick one of three endings or
type your own. Places get **names** (a seeded generator, so `(3,-2)` becomes
Ashfen Mill), threads fill **clocks** as relevant tiles come up, and an
**oracle** answers yes/no/and/but when the table doesn't know. Export the whole
log as markdown when you're done — the shareable artifact is the point.

**Expedition** — pawns that walk the map instead of meeples that sit on it.
Place a tile, then move a pawn. Landmarks go to the first pawn to reach them,
which makes placement a race.

| Landmark | Effect |
|---|---|
| **Stable** | Your pawn is mounted permanently — 2 tiles per turn |
| **Village** | Rest a turn (pawn goes face-down) to raise a second pawn here |
| **Watchtower** | Once two are standing, pawns warp between any two towers |
| **Cave mouth** | Drop into a private sub-map with its own tile pool and treasure |
| **Market / Keep / Library / Armoury** | City landmarks — collect all four for +8 |

**Adventure (solo)** — a tile-based RPG. Exploration and map-making are the same
act: you decide what the world contains by choosing where the next piece of it
goes. Roads are genuinely faster (two tiles free; two off-road costs a supply),
villages recruit followers, and **finished cities can be entered** through a
road gate to discover their streets district by district. Caves work the same
way, underground.

**Classic** — place a tile, optionally claim a feature, score it when it closes.
Meeples can be turned off entirely, in which case a completed feature pays
whoever closed it — the cheapest way to see how much of Carcassonne is the
meeples.

## The workshop

One panel, every rule the project knows about, stacked in the order they build
on each other. The organising idea is the one the current Carcassonne rulebook
states outright:

> You can also choose to use only some elements from an expansion and not
> others; for instance, you could use only the large meeple from the first
> expansion and the builder from the second, without using any other elements.

So nothing in the catalogue is bundled. Inns & Cathedrals is not one switch, it
is three — the big follower, the inn, the cathedral — and each is a row you can
tick on its own.

That principle is then taken one layer further down than the printed game goes.
**The base layer is a set of switches too.** Cities, roads, fields, cloisters,
followers and pennants are rules Carcassonne happens to ship with, not laws of
physics, and a workshop that can't take the roads out isn't a workshop. They
default on; turning one off pulls its tiles out of the pool and stops it paying:

| off | what happens |
|---|---|
| **Cities** | Every tile carrying a city leaves the deck. 72 tiles become 28 |
| **Roads** | Same, for roads: 72 become 27 |
| **Cloisters** | The monastery and temple tiles leave: 72 become 66 |
| **Fields** | Farmers can't be laid, and no farm pays out |
| **Pennants** | Coats of arms stop counting; a shield is decoration |
| **Followers** | No majorities — a feature simply pays whoever closed it |

Take all of them out at once and you get 72 tiles laid, nobody scoring
anything, which is exactly what it should be: bare tiles.

The panel folds. Seventy-nine rules in a 306px column is only readable because
almost all of it is closed almost all the time — one layer open, the rest a
summary line, and a search box that cuts across the lot. Each row carries a dot
saying whether the rule is **playable**, **approximate**, or **catalogued but
not built yet**, and a `?` linking to the real rule on
[WikiCarpedia](https://wikicarpedia.com/car/Main_Page). A catalogue that hides
its gaps is worse than one that admits them, so the unbuilt rules are listed,
greyed, and honest about it.

Rules are also gated on their own prerequisites: you can't tick the pig with no
fields for it to stand in, and switching cities off switches the cathedral off
with them.

### Special followers

Every expansion that adds a figure adds the same three things: a supply of one,
a rule about where it may stand, and a rule about what it counts for. So they
are one table in `src/mechanics.js` rather than one branch each, and the panel
grows a button per figure you still hold.

The weight lives next to the majority count that reads it, in `board.js`,
because that is the only thing that needs it:

| figure | may stand | counts for |
|---|---|---|
| follower | anything claimable | 1 |
| big follower | anything claimable | 2 |
| mayor | cities only | one per coat of arms in that city |
| abbot | monasteries only | 1 |
| phantom | anything claimable | 1 |

The mayor is the interesting one, and the reason `majority()` had to learn that
**nobody wins with zero**: a mayor in a city with no pennant is worth nothing,
so a single plain follower beats him outright. That is the whole gamble of the
piece, and it is checked in the harness.

The phantom isn't a choice of piece but a second placement: claim normally, and
if you still hold your phantom and the tile has another free feature, the turn
stays in the meeple phase to offer it.

### Farms

The one base-game feature that isn't an edge feature, and the reason the board
carries a second kind of connectivity.

Cities and roads meet along a whole tile edge, so joining them is a matter of
comparing one letter per side. Fields don't: two tiles' fields meet along
*half* an edge, which is exactly why a road running out to the tile edge splits
the field either side of it without the edge letter changing at all. So each
tile's perimeter is cut into eight half-edges, numbered clockwise from the
top-left, and a field is the list of halves it occupies:

```
    0   1
  +---+---+
7 |       | 2
  +       +
6 |       | 3
  +---+---+
    5   4
```

Crossing a seam the clockwise order reverses, so half `2s` meets the
neighbour's `2·opp+1` and half `2s+1` meets its `2·opp`. That is the whole
joining rule.

The field layout of each of the 24 base tiles is written down rather than
derived, because the derivation gets the interesting tiles wrong: on the
city-and-road-through tile the field between the city and the road wraps
*behind* the city, and on the three-way-junction tile the three roads out of
one junction make three separate fields. Both are read straight off the printed
artwork.

Which cities a field feeds **is** derived, from that same ring: a field touches
a city when one of its halves sits immediately beside a half the city owns.
That distinction matters and a simpler "same tile" test misses it — on the
city-and-road tile both fields share a tile with the city, but only the strip
above the road actually runs up against its walls.

A farm never closes and never scores during play, so its farmers never come
home. At the end, each field pays **3 points per completed city touching it** —
4 under the original rules, which is what the edition switch changes — to
whoever has the most farmers lying in it, ties included.

The computer player values a farm at what its cities will probably be worth by
the end, and treats a farmer as costing about twice an ordinary follower, since
it is spent for the rest of the game.

### Bridges

The one rule that looked like board surgery and turned out to be a tile trick.

The blocker was real: the engine derives a cell's edges from its tile type, so
a road carried *over* a field tile seemed to need per-cell edge overrides
threaded through everything. The way in was to notice what a bridge physically
is — not an edit to the landscape but a road held above it. So building a
bridge **replaces the cell's tile with a derived copy of itself**: the same
tile with one extra road feature appended after everything it already had,
and two edges relettered. The same primitive the two-faced flip already uses.

Appending *after* the fields is what makes it safe — every feature index,
meeple reference and scored-part key stays exactly where it was. And it makes
it accurate: the fields underneath are **never divided**, because the bridge
is up in the air. That's the printed rule, falling out of the implementation.

Three bridges each. After placing a tile, throw one across it or a neighbour —
both spanned edges must be open country on the tile itself (a bridge stands on
the field, never on a wall), and whatever its ends meet must be something a
road can meet. The bridge road is claimable, scores as road, and survives
rebuilds because it lives in the cell's type like everything else. The printed
trick of using a bridge to legalise an otherwise-impossible placement isn't
modelled, which is why it's marked approximate.

### What stays on the shelf, and why

Twelve rules are catalogued but deliberately not built, each for a stated
reason rather than neglect:

| rule | why not |
|---|---|
| **The Catapult** | A physical dexterity game — flicking wooden discs across a table. There is no honest digital version of it |
| **The Count** | Needs the separate 2×3 City of Carcassonne board and its district-redeploy economy |
| **Castles** | Converting a closed city into a token that scores off its neighbours' future needs an interposed choice at scoring time |
| **Bazaars** | A live auction; against bots an auto-bid would gut the point of it |
| **Ringmaster** | Rides the circus events; worth doing once the big top has more than one trick |
| **Mists over Carcassonne** | A co-operative game — a mode, not a mechanic |
| **Halflings** | Triangular tiles on a square-cell engine |
| **Wheel of Fortune** | Replaces the start tile with a whole apparatus of its own |
| **Markets of Leipzig** | Four off-board market quarters bidding for cities |
| **The Bets** | Secret simultaneous choices — nothing honest survives automating them |
| **Castles in Germany** | Double-width personal tiles placed from supply |
| **The Maps' start squares** | The border is in (the Maps toggle); the printed multi-start layouts are not |

### The edition switch

Carcassonne has been revised twice and the revisions are not cosmetic — the
farm rule in particular has been three different rules. The **Rules** dropdown
picks which edition's constants the scoring reads: the current (3rd) edition,
where the River and the Abbot are part of the base box and a field pays 3 per
completed city touching it; the 2nd; or the original 2000 printing, where a
completed city was worth 4 to the farmers feeding it, counted once from the city
rather than from each field.

Where those editions actually differ — including the 2024 anniversary relaunch
that renamed and re-mechaniced half the big boxes (The Tower became *Towers &
Thieves*, a completely different game) — is written up in
[`docs/EDITIONS.md`](docs/EDITIONS.md), which is the reference the catalogue is
checked against. It's a synthesis of WikiCarpedia's per-edition pages, fetched
by `tools/wikicarpedia.mjs`.

### What's implemented

Of the 79 rules catalogued, 67 are playable — 34 to the letter, 33 marked as honest approximations whose tooltips say exactly what was simplified. The rest are named, described, dated
and linked, waiting for an implementation.

**Workshop originals** — things this sandbox invented, or lifted out of one of
its own modes. Lifting came out of the cloud kingdom, building on top came out
of Strata, and both are more useful bolted onto Classic, or onto each other.

**Play**

| | |
|---|---|
| **Drafting market** | A face-up row instead of a blind draw. The first is free; reaching past a tile discards it, so cost needs no currency |
| **Lift placed tiles** | Instead of placing, pick up an unclaimed tile that isn't holding the board together, and play it somewhere better |
| **Build on top of tiles** | Strata's rule, anywhere. Cover a tile that hasn't scored and has nobody on it. Three levels maximum |
| **Recall a follower** | Instead of claiming, take one of your followers back off the board |
| **Two-faced tiles** | Most tiles have a reverse — a road is a city on the back. Press `F` before you place |
| **Fog of war** | Tiles far from your figures fade out |

**Scoring**

| | |
|---|---|
| **Hidden agendas** | Two secret objectives each, scored at the end. Every placement becomes a tell |
| **Rising tide** | A waterline climbs the board every three rounds, drowning whatever it reaches. It's a moving bound on the board, so nothing else needed a special case |

**Carcassonne rules**, implemented from the published ones:

| | box | |
|---|---|---|
| **The River** | mini (2001) | Laid first, spring to lake, and it may not double back on itself — two curves in a row bending the same way would make a U-turn. Only an *immediate* reversal is illegal, which is the official reading |
| **Big follower** | Exp. 1 | One large follower each, counting as two when majorities are worked out |
| **Inns** | Exp. 1 | An inn doubles its road — and pays **nothing at all** if the road never closes |
| **Cathedrals** | Exp. 1 | The same bargain for a city. Approximate: the multiplier is 1.5 on a city already paying 2 a tile, not a true 3-a-tile rewrite |
| **Trade goods** | Exp. 2 | Wine, grain and cloth go to whoever *closes* the city holding them, follower or not. Most of each at the end is worth 10 |
| **Builder** | Exp. 2 | Extend a feature you already hold and you get another tile this turn, once per turn |
| **Abbey tile** | Exp. 5 | One abbey each, played instead of your tile into a hole surrounded on all four sides. It scores as a monastery, so it's always worth 9 |
| **Wagon** | Exp. 5 | When a feature scores, your follower steps along the road to the next unclaimed, unfinished thing instead of going home |
| **Mayor** | Exp. 5 | Cities only, and worth one follower per coat of arms — so he holds nothing at all in a city with no pennant |
| **Abbot** | mini (2016) | A follower for monasteries who can be called home on your turn instead of placing, scoring his cloister as it stands. Gardens aren't modelled yet |
| **Pig** | Exp. 2 | Joins a farm you already hold and makes every completed city beside it worth 4 instead of 3 |
| **Phantom** | mini (2011) | A second follower, placed in the same turn as your first, on a different feature of the same tile |
| **Gardens** | mini (2016) | The abbot's second seat, and nobody else may take one. Closes and pays exactly as a cloister does |
| **Vineyards** | Exp. 9 | Adds 3 to any monastery it neighbours, when that monastery closes |
| **Magic portals** | Exp. 3 | Claim any unfinished, unclaimed feature *anywhere on the board* instead of the tile you just laid |
| **Princess** | Exp. 3 | Lay her into a city and send a knight already standing there home |
| **Festival** | mini (2011) | Take one of your own followers straight back off the board, instead of claiming |
| **The King** | Exp. 6 | Whoever finished the largest city scores 1 per completed city on the board at the end |
| **The Robber Baron** | Exp. 6 | The same for roads: longest one finished takes 1 per completed road |

Two of these are simplified where the UI can't yet ask a question. The builder
has no separate figure — any of your followers on the extended feature counts,
which is the same decision without the bookkeeping. And a wagon only offers the
walk to the player whose turn it is; everyone else's followers go home, because
stopping to ask four people in turn is worse than the rule is good.

## Tiles per turn

A dropdown, one to five. Each tile is a full place-and-act step, so in a
walking mode "three" means three tiles and three moves before play passes on.
It is the cheapest way to find out whether a mode is paced wrong — most of
these were built assuming one, and several are better at two.

## Playing against the computer

**Computer** hands the last seats to a bot, so you're always the first player.
It starts on, with one opponent: set it to *None* for a hotseat game, or to
*All* and watch them play each other. It applies immediately, mid-game
included — switch it on and the computer inherits whatever position you'd got
yourself into, which is also the quickest way to find out what it would have
done differently.

**Skill** is three settings of one judgement rather than three bots. *Steady*
is the evaluation straight. *Careless* is the same one shouted over — about
nine points of noise on every candidate move, so it misses things without
playing nonsense. *Sharp* takes the noise off, claims a little more eagerly,
and bothers with the one-off verbs: the abbey, the big follower, flipping a
two-faced tile, lifting a placed one when nothing else will fit.

**Thinking** is the pause between its actions. *Instant* is one action per
frame, which is the setting for watching a whole game go past.

It plays every mode, because it doesn't know what a mode is. Each candidate
move is genuinely played on the board, the position that results is scored from
its seat, and the tile comes straight back off — `Board.remove()` rebuilds
connectivity from scratch, so a trial leaves nothing behind. What it counts is
what closed and what the closure pays, who is standing in what, what an open
feature will *probably* be worth by the end (a city with room to grow is worth
more than a cramped one, and both are worth less with every tile that leaves
the deck), and whether it's leaving something one tile from closing for the
player after it.

Anything a mode scores on its own books is invisible to that, so the modes hand
it the missing points through two hooks — banners and battle odds in The
Marches, landmarks in Expedition, courtyards in Sprawl, height in Strata,
mountain ranges in World. A mode that implements neither gets a bot that plays
the placement game straight and ignores the trimmings, which is a fair
description of what it is.

It searches one move deep and it does not model the deck. Against random legal
play in Classic it takes about 90% of decided games on *Careless* and
effectively all of them on *Sharp*; *Sharp* beats *Steady* about 88% of the
time, which is the only evidence that the three settings are a ladder rather
than three flavours. Against a person who is thinking, it is beatable — that's
the point of it.

### Teaching it a new mode

Reading the board is one thing; knowing what to *care* about is another, and
for a mode whose rules were invented last week nobody knows the answer —
including whoever wrote the mode. Soffiando's advice is therefore a block of
plain numbers, `SOFFIANDO_WEIGHTS`, and `tools/train.mjs` improves them by
playing the mode against itself:

```bash
node tools/train.mjs                  # a session, ~20 minutes on four cores
node tools/train.mjs --rounds 40 --games 16
node tools/train.mjs --report         # just measure the shipped weights
```

Three things about it are worth stating, because each one is a trap somebody
falls into:

- **It selects on winning, not on scoring.** "Make the bot's score as large as
  possible" is the obvious objective and it is badly wrong: both seats play the
  same mode, so anything that inflates the board inflates *both* scores. A
  weight set that closes spheres constantly scores enormously and hands the
  same enormous score to its opponent. Win rate against the incumbent is the
  only signal that separates good play from big numbers.
- **Every match is played twice with the seats swapped.** The first player lays
  the tile that starts the weather, and over sixteen games that is worth more
  than most of the weights are.
- **A challenger has to beat a margin, not merely win.** Forty games puts the
  standard error on a win rate at about eight points; a hill-climb that accepts
  noise walks away from a good answer as happily as it walks toward one.

The session prints where the trained bot's points actually came from, per game
and per colour, which is the nearest thing the workshop has to a statement of
what the winning strategy *is*. Results land in `tools/brains/`.

## Which version am I looking at?

The panel header carries a build stamp — `v0.9.0 · b12` — and it is the first
thing to check when a change doesn't seem to have arrived.

It's stamped into two files by `node tools/stamp.mjs`: `src/version.js`, which
is compiled into the page, and `version.json`, which the page fetches at boot
with the cache switched off. On load it compares them. If they agree, the badge
is quiet gold and you're running what the server has. If they disagree the
badge goes solid amber and reads `v0.9.0 · b11 → v0.9.0 · b12` — your browser
handed you an old copy, click it to reload, and hard-refresh if it comes back
saying the same thing.

That pair is the point. A version number baked into a page can only tell you
what the page thinks it is; it cannot tell you the page itself is stale, which
is the one thing you actually want to know after a deploy.

`node tools/stamp.mjs 0.10.0 -m "what changed"` sets a version and a label; with
no arguments it just bumps the build number. The browser test fails if the two
files ever fall out of step.

## Saving it to a phone

Saved to a phone's home screen, the workshop has its own icon: one tile, a
walled city corner with a road bending past it, gold-rimmed on the board's
night. The same picture is the browser tab's icon. Without one, a phone makes
an icon up (an iPhone a shrunken screenshot, Android a letter).

The workshop is one app. The atlas and Relief are its pages and share its icon:
the atlas is its reference, and Relief is the view of your board that the panel
opens.

- `icons/workshop.svg` is the art, drawn at 1024 across. Edit that, never the
  pictures.
- `app-icons.json` lists the app and the pages that carry its icon.
- The pictures in `icons/workshop/`, the manifest `app.webmanifest` (which
  Android reads) and the four icon lines at the top of each listed page are all
  written from those two files by the `app-icons` script, which lives in the
  Interpersonal-Games repo at `.claude/skills/app-icons/make-icons.mjs`. Run it
  from inside this repo; with the two cloned side by side:
  `node ../Interpersonal-Games/.claude/skills/app-icons/make-icons.mjs --sheet`.
  It draws with Playwright. `--sheet` also draws `.app-icons/sheet.png` (not
  committed): the icon at phone size, square as an iPhone shows it and round as
  Android does.

**A new page goes into `app-icons.json` and the script is run again, in the
same commit.** A page that is a game of its own, saved on its own, gets its own
entry and its own art, and a folder of its own: the script writes one manifest
per folder, and a saved app starts in the folder its manifest is in.

Two things worth knowing on a phone. A phone keeps the icon it saved, so after
the icon changes, remove the app from the home screen and save it again. And on
an iPhone a saved app keeps its own storage, apart from Safari's: the settings,
the design-console look, Descent's unlocks and the first-visit card all start
fresh in the saved app, and do not carry between the two.

## Motion

Nothing on this board teleports any more.

**Scoring.** The number floats off the tiles that paid it, in the colour of
whoever was paid, and those tiles flash underneath. That pairing is the point:
a score you can see is worth less than a score you can *locate* — "+9" tells
you how much, the flash tells you which city. Where a mode scores something
with no place on the board, no number floats, because a "+14" over an
unrelated tile is worse than none; the panel row bumps instead, and that works
in every mode. **At the end**, where a dozen features settle in a single frame,
they're paid out one at a time, a quarter-second apart, so the final score is
a result rather than a number changing.

**Arriving and leaving.** A tile flies in from the preview — the thing you were
just looking at — and lands slightly oversized, settling. In Strata it keeps
going and rises onto the stack it covered. A follower hops in on an arc and
hops back off when it's recalled; one that walks on (the wagon) crosses to its
new feature rather than reappearing there. Pawns and companies walk their move.
Tiles that leave do it visibly too: a gust in Soffiando tumbles them off the edge,
and the rising tide slides them under with the water going over them.

**Territory.** In The Marches a banner running out through a region shows you
the shape of what you now hold, the levy count lights each region up before it
says what it paid, and ground that can't trace a path home is drained of colour
— it scores nothing, so it shouldn't look like ground that does.

**The camera** eases to the computer's move when it lands off-screen, and stops
the instant you touch the board. **The sea** lags the waterline and slides up to
meet it. Small ones: a square closing onto a landed tile, a ring where a
follower is claimed, a red one for an illegal move, and treasure rings inside
caves — which need their own pass, because an interior draws through its own
camera.

`src/fx.js` holds all of it: inert items with a kind, a position in world
units, a birth and a lifespan, spawned from the *same* event stream that drives
the sound, so neither subscriber knows the other exists. Two things make
animation possible in a renderer that otherwise paints only the current state —
**veils** (a tile in flight must not also be sitting at its destination, so an
effect can hide what it's animating, by key, until it lands) and **a birth in
the future** (staggering is just an offset birth, which is how the endgame walks
the board and how a banner sweeps a region). Drawing lives in `render.js` with
the rest of the painting. **Score effects** in the panel turns the lot off, and
it starts off if your system asks for reduced motion.

Still scoped: the camera doesn't follow the endgame tally, so features light up
off-screen; and the deliberate omissions are screen shake, particle bursts and
confetti — wrong game, and they'd be the only loud thing in a palette that's
restrained on purpose.

## Playing

| | |
|---|---|
| Place tile | drag the tile off the panel, or click a highlighted cell |
| Commit a staged tile | click it again, press `Enter`, or **Place it here** |
| Take it back | `Escape`, or drag it somewhere else |
| Lift a placed tile | `L`, then click it |
| Use the big follower | `B`, then claim |
| Pick from the row | click it, or `1`–`4` |
| Rotate | `R` (or right-click, or shift+scroll) |
| Flip a two-faced tile | `F` |
| Claim a feature | click a spot on the zoomed tile, or `1`–`9` |
| Enter a city | stand on its gate, press `E` |
| Skip / hold | `Space` |
| Move a pawn | click your pawn, then a gold target |
| Pan / zoom | drag / scroll, or one finger / two |
| Recenter | `C` |
| Feature overlay | `D` |
| Hide the panel | `Tab`, or **Lean** in the header |

### Laying a tile

The default flow is drop, turn, commit. Drag the tile out of the panel (or off
the floating HUD in lean mode) and let go over a square: it *stages* there
rather than playing, drawn solid under a dashed gold ring. Only the rotations
that actually fit that square are offered — the ring says how many there are,
and `R` cycles those and nothing else, so on a square with one legal facing
there is nothing to hunt for.

**Tapping the staged tile turns it.** Every tap, as many times as you like; it
never commits. Committing is one thing and one thing only: the **✓** in the
confirm panel, which comes up in the corner where the claim step's box appears,
showing the tile big at the rotation it is actually going down at. `Enter` does
the same from a keyboard, `Escape` takes it back, and dropping somewhere else
moves the staging. Tap and tap-again used to be stage and commit, which made the
one gesture you reach for to see a tile the other way round the same gesture
that ended the decision.

Turn the confirm step off with **Confirm before placing** in the panel and a
click lays the tile the instant it lands, as it always did.

### Claiming

The corner box does two consecutive halves of the same turn — first "is this
where the tile goes?", then "what do you take on it?" — so they share it rather
than each having one. With **Zoomed claim step** on, laying a tile opens a large
copy of it there with one dot per claimable feature — a bigger target than the board
marker, and legible on a phone. A four-way road with its four fields piles its
anchors within a few pixels of each other, so the dots are pushed apart until
each is its own target and any that moved draws a thin leader back to the spot
it means. Hovering names the feature; the dots are numbered, and `1`–`9`
claims by number. The board rings the tile in question and stops drawing its
own markers while the panel is up, so there is only ever one set of targets.

### Lean mode

`Tab` (or **Lean** in the header) hides the side panel and gives the board the
whole window. What you still need follows you: a small HUD in the bottom-left
carries the tile in hand, whose turn it is, the phase, the scores, and the same
action buttons the panel would show — and the tile in it is draggable, so the
whole turn is playable without the panel. `Tab` again brings it back. On a
phone, where the panel is a bottom drawer rather than a column, lean mode
collapses the drawer the same way.

Panel settings — mechanics, tile groups, mode, bots, sound, motion, and the two
switches above — are remembered in `localStorage` between visits.

### On a touch screen

Safari keeps a ~300ms window open after every tap to see whether a second one
follows, and reads that second tap as zoom-in. Turning a tile is the one thing
you press twice in a row on purpose, so rotating in a hurry used to zoom the
whole app. Everything now carries `touch-action: manipulation`, which drops
that window — panning and pinch-zoom still work, the browser just stops
watching for a double tap — and the board, the draggable tile and the claim
canvas keep `touch-action: none` because they run their own gestures. Safari's
separate `gesture*` pinch (two fingers, or a trackpad on a Mac) is refused over
the play area for the same reason: the board zooms, not the page.

## The tile pool

Tiles are grouped, and each group toggles on and off independently:

- **Carcassonne base set** — the original 72
- **Road experiments** — continuous crossroads (two roads crossing without
  meeting, so a crossroads no longer *closes* anything), dead-ends that seal a
  field off, double bends, fork-and-bypass
- **City experiments** — city tunnels with a road passing under, four separate
  cities on one tile, twin corner cities
- **Outposts** — stables, villages, watchtowers, cave mouths
- **City landmarks** — markets, keeps, libraries, armouries
- **Adventure sites** — wayshrines, ruins, campsites, merchants
- **War terrain** — keeps, forts, hills, fords, beacons, muster fields
- **Dangers** — stairs down, bandit camps, wolf dens, barrows
- **Cloud kingdom** — zephyrs (including four that blow more than one way at
  once, and two that push twice as hard), towers in green, blue, red and yellow,
  the sun and the black hole, temples, windmill turbines, Abbazias, flying
  machines, windvanes and city end caps (Soffiando's pool)
- **Mountains** — spurs, ridges, bends, massifs, passes, and one peak
- **Forests** — edges, corners, deep forest and old growth, some with logs
- **Lakes** — shores, corners, narrows, headlands
- **Inns & cathedrals**, **trade goods** — the expansion tiles, switched on
  with their mechanic

Changes apply on the next new game. Each mode picks sensible defaults when you
switch to it.

## How it's put together

```
src/tiles.js       tile data — the only file you touch to add tiles
src/mechanics.js   the à-la-carte rules catalogue, and their shared helpers
src/pieces.js      polyomino generation for Sprawl
src/theme.js       the entire colour scheme, in one place
src/board.js       grid, placement, connectivity, removal, stacking, scoring
src/art.js         procedural tile + landmark drawing (no assets)
src/light.js       where the light comes from — one sun for the whole board
src/shape.js       area silhouettes — the corner-to-corner rule that makes tiles match
src/sprites.js     tile sprite cache, so the art is drawn once and then blitted
src/wind.js        Soffiando's weather: one gust, and everything it moved
src/pixel.js       Soffiando's pixel art: 51 x 51 tiles, sky and coastlines
src/game.js        the host: turn flow, deck, players, modifiers
src/modes/         one file per mode, behind a small set of hooks
src/ai.js          the computer player — one class, one action at a time
src/fx.js          transient effects: floating scores, flashes, rings
src/interior.js    caves and city streets — a sub-map on the same loop
src/render.js      camera, canvas painting, overlays, hit-testing
src/main.js        DOM wiring
tools/             headless and browser test harnesses
relief.html        the board in 3D — a monument view of any game (docs/RELIEF.md)
icons/             the home-screen and tab icon: its art and every size (see "Saving it to a phone")
app-icons.json     which pages carry that icon; app.webmanifest is written from it
```

### The core idea

A tile is **data, not a picture** — a list of features plus a list of marks:

```js
{ id: 'Oa', n: 3, group: 'outposts', name: 'Stable',
  feats: [ road([N, S]) ],
  marks: [ mark('stable') ] },
```

**Features** are edge-connected: they span tiles, merge with neighbours, and
score. `sides` says which edges they reach. Two road stubs meeting at a village
centre are two *separate* features — that's exactly what makes a 3-way junction
terminate three roads.

**Marks** are landmarks that sit on a tile and never span tiles. They do nothing
in Classic; they're what every other mode is built on. Anchoring a mark to a
feature index puts it inside that feature (so a market sits in its city).

Connectivity is a union-find over `(tile, featureIndex)` pairs where each
component counts how many edge-slots are still open. Joining two tiles closes
two slots; zero means complete. That one counter is the whole completion
rule — identical for a 2-tile road and a 40-tile city.

### A mutable board

Union-find can't split, so removing a tile can't be incremental. It doesn't need
to be: `cells` is the source of truth and connectivity is **recomputable**.
`Board.rebuild()` throws the components away and replays every visible cell in
placement order — O(n) with n in the low hundreds, which is free at this scale.

That one primitive is what lets tiles be **lifted** (Soffiando), **covered**
(Strata), **flipped** (two-faced) and **drowned** (rising tide). Two pieces of
state have to survive a rebuild, so neither lives on the component: meeples live
on their cell, and "already scored" lives in `scoredParts` as a set of
cell-feature keys.

### Adding a tile type

One line in `src/tiles.js`. It gets art, meeple spots, edge matching, landmark
placement and scoring for free:

```js
{ id: 'Ze', n: 2, group: 'cities', name: 'City corner + 3-way road',
  feats: [ city([N, W]), road([E]), road([S]) ] },
```

Check it in `atlas.html` (which takes `?group=cities` to show one group), then
use **Force next tile** to deal it to yourself immediately.

### Adding a mode

Write `src/modes/<name>.js` exporting a class extending `Mode` plus a `.spec`,
and add it to the list in `src/modes/index.js`. Nothing else changes — the
dropdown, hint, player-count limits, panel and buttons are all built from the
spec and the hooks.

```js
export class Skirmish extends Mode {
  deck()            { return buildDeck(['base'], this.game.rng, 'D', 30); }
  seeds()           { return [{ x: 0, y: 0, id: 'D' }]; }
  afterPlace(cell)  { return 'move'; }        // or null to just end the turn
  onClosed(d, by)   { this.game.award(d, false, by); }
  actions()         { return [{ label: 'Rally', fn: (g) => g.endTurn() }]; }
  panel()           { return '<p>…</p>'; }    // null keeps the score table
}
Skirmish.spec = { id: 'skirmish', name: 'Skirmish', Mode: Skirmish, groups: ['base'] };
```

Every hook has a do-nothing default, so a mode file only writes what it changes.
Walking modes add `visiblePawns`, `reachable`, `select` and `moveSelected`, and
the renderer draws figures and move targets from those.

Two more are worth writing if your mode keeps score its own way:
`botPlaceBonus(cells, player)` and `botMoveValue(pawn, dest)` return points on
the same scale as everything else, and are the only thing standing between a
computer player and a mode whose scoring it can't see. Both default to zero, so
skipping them costs you a bot that plays the placement game and ignores your
banners.

`cellOverlay(cell)` is the other one worth knowing about: it's how a mode paints
per-cell state without touching the renderer — a banner, a height, cloud, or
whether that ground can still trace a path home.

### Testing

Eleven modes is more than you can click through, and a change in `board.js`
breaks the one you weren't looking at.

```bash
node tools/harness.mjs              # every mode + modifier, headless
node tools/harness.mjs marches 200  # one mode, 200 seeded games
node tools/smoke.mjs                # each mode booted in a real browser
node tools/smoke.mjs --shots        # …and screenshotted to tools/shots/
node tools/relief.mjs --shots       # the 3D spike, posed and screenshotted
node tools/pixel.mjs                # Soffiando's pixel tiles, sheet + board, to tools/shots/
node tools/soffiando-rulebook.mjs   # every rule in Soffiando's rulebook, played on the engine
node tools/rulebook-page.mjs out.html  # the rulebook as a page, to publish
node tools/train.mjs                # tune Soffiando's bot by self-play
node tools/train.mjs --report       # …or just measure what it does now
node tools/stamp.mjs -m "what's new"  # bump the build stamp before pushing
```

The harness plays random legal moves to completion and fails on anything that
throws, hangs or gets stuck with no legal action. It also prints turn counts and
score spreads, which is the cheap way to notice that a mode is degenerate before
you sit down to play it. The smoke test covers the half that only exists in a
browser: that each mode renders, builds its panel and survives being clicked.

Then it does both again with the computer player driving every seat, and plays
it against random legal play in Classic — because "it never hangs" and "it is
any good" are different claims, and the second one only means anything against
something. A bot that can't beat random play is broken rather than gentle. The
browser test has its own version of the question: that a bot takes its turns off
the render loop unprompted, and that the action buttons go dead while it does.

Input and motion only exist in a browser, so they're checked there too. The
input block drives real pointer events rather than calling the game — a tap
places, a drag pans, a spread zooms in and a pinch zooms out — and its
load-bearing assertions are the negative ones: neither a drag nor a pinch may
leave a tile behind, because a gesture read as a tap is the bug you'd ship.
The motion block asks each effect to happen in the one mode where it can: a
closure puts a number and a flash on the board and bumps the panel row, the
tide takes a tile under, The Marches lights up a region as it counts it,
Soffiando's wind actually shoves the board, and the endgame pays its features out
over seconds rather than in a single frame.

`package.json` exists only so Node treats `src/` as ES modules for those two
scripts. The game itself still has no build step and no dependencies.
(`tools/smoke.mjs` and `tools/relief.mjs` want Playwright, which is the one
dev-only exception: `npm install --no-save playwright`.)

### Re-vibing the look

`src/theme.js` holds every colour plus the dusk vignette. The current look is
Twilight Princess: desaturated and warm-shifted, olive rather than emerald
greens, grey-brown stone, and a dusk vignette with a faint amber wash over the
whole frame. Saturation stays low so the gold accents and twilight teal are the
only things that read as bright.

### How the board is drawn

The board is lit by a single sun, fixed in world space, low in the north-west.
Everything that stands up is drawn as an object with a face toward it and a
face away — a curtain wall with a shaded foot and a lit walkway, a hipped roof
whose four pitches each take their colour from how squarely they face the sun,
a tower, a tree. Roads and rivers and water get no lighting at all, because
they don't stand up.

An earlier pass tried to fake height by shading the *boundary* of flat regions.
That was the wrong model: a city is not a raised slab of ground, it's walls and
roofs, and shading its outline just drew a bright line along every seam.

#### Areas have to line up

Cities, forests, mountains and lakes cover some subset of a tile's four sides
and must match whatever is on the other side of every seam. `src/shape.js`
builds that outline, and there is exactly one rule:

> **An area covers every side it reaches, corner to corner.**

Because edge matching guarantees a city edge only ever meets another city edge,
and both tiles cover that edge completely, the two halves are continuous along
the whole seam with nothing left over at either end. The shape is a pure
function of the tile's own sides — no neighbour lookup, no negotiation between
tiles, nothing to keep in sync.

Corners take care of themselves. A tile corner is a single point: an area
reaching two adjacent sides fills it, and one reaching a single side comes to
that point and turns. The four tiles around a vertex already agree about which
of the four edges leaving it are city, so their outlines meet without anyone
having to check.

It took two wrong turns to get here, both worth recording. The original art had
four hand-drawn shapes that disagreed about where they met an edge — a cap city
crossed corner to corner while a band city only crossed `0.14→0.86` — so a band
next to a cap left a sliver of city facing a sliver of field at both ends of
the seam. The fix after that pulled every shape back from any corner it didn't
wrap: the shapes then agreed with each other, but every seam still had the same
awkward stub, and it cost a per-tile corner mask computed from the neighbours.
Running corner to corner is simpler *and* correct, and deleted that machinery
outright.

One more rule: where an outline leaves a tile edge it leaves **perpendicular**
to it. Two cap cities stacked one above the other then read as a single oval
rather than two domes touching. A gap of exactly one skipped side is the
awkward case — a plain curve with perpendicular tangents would lie flat along
the edge and swallow the tile — so it routes through a waypoint pulled in off
the middle of that edge, which is what carves the grass wedge on a
city-across tile: widest in the middle, tapering to nothing at the corners.

#### Walls only exist where the city ends

Each silhouette exposes a `rim`: the part of its outline that is a real
boundary rather than a tile edge. The curtain wall follows the rim, so a city
continuing into the next tile has no wall at the seam and a block of city is
one town behind one wall. A feature covering all four sides of a fully wrapped
tile has no rim at all — correct, since it's the middle of something bigger.

Bastions sit at the middle of each stretch of rim, always well inside a tile: a
tower on a seam would have to be agreed with the neighbour, and one at a corner
would come out as two opposite quarter-circles whenever only two of the four
tiles there had a wall.

Tile art depends on nothing but type, rotation and terrain, so there is a
finite set of pictures the game can ever draw: `src/sprites.js` renders each
once and blits it thereafter. A full board draws in 0.33 ms/frame, against
1.29 ms for the original much simpler art, because the old renderer re-ran
every vector path every frame. Past 512px a tile falls back to running the
paths directly.

Two smaller things follow from the same rule. Tiles have no outline drawn round
them, because that would put the grid straight back over the middle of a merged
city. And the field hatch is *crossed* rather than a single diagonal, so that
it looks the same after the quarter turn that places the tile.

### Sound
### Sound

Placeholder effects are **synthesised at runtime** — oscillators, filtered noise
and envelopes, no audio files. That keeps the no-assets rule and means you can
retune a sound by editing a number instead of re-recording. Voicing leans warm
and muted to match the palette: triangle waves through lowpass filters rather
than bright square/saw.

All 14 voices live in the `VOICES` table at the bottom of `src/audio.js`:

`place` `rotate` `meeple` `score` `step` `warp` `landmark` `rest`
`caveEnter` `caveExit` `treasure` `deny` `turn` `over`

Frequent sounds are deliberately tiny (a rotate tick peaks around 0.03) and
rewards are loud (treasure ~0.33), so the constant ones stay out of the way.
Use the **Test** dropdown in the panel to audition any of them.

**Real audio files override the placeholders.** Drop files into `assets/sfx/`
and list them in `assets/sfx/manifest.json`:

```json
{ "place": "tile-clack.wav", "score": "chime.mp3" }
```

Anything not listed keeps its synth voice, so you can replace the set one sound
at a time and A/B against the placeholder. A missing manifest is not an error.

Sound is driven by gameplay events rather than by the UI poking at it — `Game`
emits (`game.on(fn)`) and `main.js` maps events to voices, so the engine stays
free of audio and the same events can drive animation later.

### Sandbox tools

- **Free placement** — ignore edge matching, so you can build any board state
- **Feature overlay** (`D`) — `tiles·openEdges` per feature, `✓` when closed
- **Force next tile** — deal yourself a specific tile
- **Seed** — reproducible shuffles
- `window.LAB` exposes `game`, `renderer`, `THEME` and `MODES` live

## What's next

[MODES.md](MODES.md) has the full reasoning behind each mode, what it was built
to find out, and what's still scoped but unbuilt. The short version of what the
engine is still missing:

**Fields as real features.** Farmers, and richer area control in The Marches,
both need fields modelled as their own segments — split by roads, bounded by
city walls, so a road-bend tile has *two* distinct fields. That means features
carrying half-edges (eight slots, not four) rather than a new feature type. It's
a change to the tile format, so it wants doing before the pool grows much
further. The Marches currently does area control by banner instead, which works
but is coarser.

Adding forests, mountains, lakes and rivers was the test of that: each is a new
feature type and each cost one line in a table plus one drawing function,
because they all inherit edge matching, merging and the completion counter for
free. Fields are the only thing that doesn't fit, and it's because they need
*half*-edges, not because they're a new type.

**Prompts for the auto-resolved choices.** Three rules currently take the
obvious option because there's nowhere to ask: Marches auto-spends muster chits
to win a fight, the builder has no separate figure, and only the active player
is offered a wagon walk. Each is one dialog away from being the real rule, and
in Marches's case the bluff *is* the mechanic.

**A computer player that looks ahead.** The one in `src/ai.js` searches a
single move and evaluates the position honestly, which is enough to beat random
play in every mode and to give you a game in Classic. What it can't do is play
around a tile it hasn't drawn, or notice that the tile it wants is the one it's
about to hand you. Depth needs a model of the deck, which the engine could give
it — the remaining pool is `game.deck` — but that's a real search, not an
evening. It also can't see a *severing* move in The Marches, the sharpest thing
in that mode, because pricing one means running the supply trace per candidate.

Also absent: networked play, and persistence beyond Descent's unlocks.
