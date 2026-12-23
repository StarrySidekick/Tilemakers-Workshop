# The modes

Tilemaker's Workshop is a place to find out which tile mechanic is worth building a whole
game around. This file is the reasoning behind each one: **what it changes
mechanically**, what it cost against the engine, and — most importantly —
**what question it answers**. A prototype that doesn't answer a question isn't
worth building.

**All twelve are built**, plus a thirteenth — World — a fourteenth, Starà,
a fifteenth, Giardino, and a mechanics menu.
Eight became modes; four became mechanics, because a rule that works on every
mode is worth more than one that works on its own. Each section below keeps its
original design, with a note at the top recording what actually shipped and
where the build differed from the plan — the places they diverge are the
interesting part.

| | Shipped as | Question it answers |
|---|---|---|
| 1. The Marches | mode | Is the board better as a contested surface than a scoring one? |
| 2. Cirrus → **Soffiando** | mode | Is a small board you keep *editing* better than a big one you keep *growing*? — and then: is it better still if the board edits *itself*? |
| 3. Sprawl | mode | Does the board get more interesting when the *holes* matter? |
| 4. Descent | mode | Does exploration hold up with a real fail state? |
| 5. The Chronicle | mode | Are the tiles good *prompts*? |
| 6. Strata | mode | What does a Z axis buy — replacement, or elevation? |
| 7. Tideline | modifier `Rising tide` | Does every mode here just need a clock? |
| 8. Market | modifier `Drafting market` | How much of the game is the randomness of the draw? |
| 9. Duel | mode | Is placing a tile fun with *nothing else* attached? |
| 10. Agendas & fog | modifiers | Does anything change when players can't read each other? |
| 11. Tesserae | mode | Is there a version someone opens every morning? |
| 12. Two-faced | mechanic | Is a tile a noun, or a state? |
| 13. World | mode + 4 tile families | What does the countryside still not have? |
| 14. Starà | two modes (5×5, 7×7) + their own interface | Is Carcassonne a daily puzzle once the table has an edge? |
| 15. Giardino | mode, on Starà's interface | Can the tiles be living things, and time the thing you place against? |
| 17. Cinta | mode | Is fitting a fixed order into the smallest length and width enough for every day? |

Play them and the questions answer themselves. What's at the bottom is what the
engine still can't do.

**Twelve ship, and three of them are not on this list.** `Classic`, `Expedition`
and `Adventure` are in the registry with no design section here, which is 780
lines of mode with no written record of the question it was asking. That gap, and
a proposal about which modes are still earning their row in the dropdown, are in
[`docs/MODE-REVIEW.md`](docs/MODE-REVIEW.md).

---

## What the engine gave us for free

Worth stating plainly, because it decided which of these were cheap and which
were expensive:

- **Edge matching is generic.** `Board.canPlace` compares edge letters. Caves
  and city interiors already reuse it with `r`/`f` meaning *passage*/*rock*
  instead of *road*/*field*. Any new terrain vocabulary is free.
- **Completion is one counter.** A component tracks `open` edge-slots; zero
  means closed. Identical for a 2-tile road and a 40-tile city. Any new
  feature type that spans tiles inherits this.
- **Interiors are a reusable machine.** `Interior` is a whole second board with
  its own pool, entrance and exit, on the same place-then-move loop. Dungeons,
  ships, towers, arenas — all of it is a tile list plus a backdrop.
- **A tile is data.** One line in `tiles.js` gets you art, meeple anchors, edge
  matching and scoring.

And the three things it couldn't do, which most of the list below depended on:

| Missing | Blocked | Status |
|---|---|---|
| Removing a tile (union-find is append-only) | Cloud kingdom, stacking, tideline, two-faced | **Done** — `Board.rebuild()` |
| Multi-cell footprints (`place` assumed 1×1) | Polyomino mode | **Done** — `canPlacePiece` / `placePiece` |
| Fields as real features (half-edge connectivity) | Wargame area control, farmers | **Done** — eight half-edges in `tiles.js`; Marches still uses banners by choice |

See [Shared engine work](#shared-engine-work) for how each was actually done.

---

# Your six

## 1. The Marches — war, battle, area control

> **Built** — `src/modes/marches.js`. Area control ended up being done by *banner* flood-fill rather than by field, which needs no tile-format change and gets the supply rule working today; fields would make it finer-grained. The campaign is capped at twelve rounds and territory is counted every fourth, because continuous income compounded into meaningless four-figure scores. Muster chits are auto-spent when they'd win a fight — against a human, choosing to spend and bluffing about it is the interesting half, and that needs a prompt. Cut-off ground is now drained of colour on the board, which the mode badly needed: supply is the rule the whole design turns on, and until the board said which of your tiles were paying you it was something you had to work out by eye every round.

**Question it answers:** is the board more interesting as a *contested surface*
than as a scoring one?

**The hook.** Every tile you lay is both terrain and a claim. The map is the
war — you win by cutting people off from their own territory, not by having
the biggest army.

**Core loop.** *Muster → Place → March → Resolve.* Two keeps start at opposite
ends (the board grows from two seeds instead of one, which alone changes the
whole geometry — everything meets in the middle). Placing a tile adjacent to
your own units plants your banner on it. Then you move one unit; moving into
an enemy tile is a battle.

**Battle.** Start deterministic: strength = units in the stack + terrain
(city +2, hill +1, forest +1 to defender, road 0), ties go to the defender.
No dice at first — the drama should come from the placement layer, and dice
would mask whether it does. Then add **muster chits**, a small hidden reserve
you can spend to win a fight, so battles become bluffs. The loser retreats
along a road; no road out means destroyed. *That's the rule that makes
road-building strategic in a way Classic never does.*

**Area control, and the good part.** At end of each round, score contiguous
same-banner regions: size, doubled if the region contains a city landmark.
But a banner tile with no path of banner tiles back to your keep is **cut
off** and scores nothing. So the sharpest move in the game is placing a tile
that *severs* rather than one that grows — a field tile dropped to break a
road, a city wall laid across a corridor. Connectivity is already the thing
this engine is best at.

**New tiles.** Fords and bridges (edges that connect only for movement),
hills, mountain passes with genuinely impassable edges, forts, watch-fires.
This is the mode that needs the **movement graph to differ from the placement
graph** — a mountain edge matches for placement but blocks marching.

**Engine work.** Banners (`cell.owner`), unit stacks (generalise pawns), a
flood fill over `cells` for regions (no union-find needed — banners change,
components would have to split), battle resolution, per-round scoring, and
multi-seed starts. Medium-large; regions are the cheap half, units the
expensive half.

**Risk.** Two-player with a fixed round count first. Three-player area control
kingmakes badly, and you'd blame the mechanic instead of the count.

---

## 2. Cirrus — the cloud kingdom, where tiles can be lifted

> **Built, played, and rebuilt as SOFFIANDO** — `src/modes/soffiando.js`, with the weather engine in `src/wind.js`. The original is below, unchanged, because the reason it was replaced is the interesting part.
>
> Cirrus worked and it answered its question: a board you keep editing *is* better than one you only grow. But the editing was all yours. Every change to the board was a player deciding to make it, which made the mode a puzzle with a fidget attached rather than a place with weather in it. The drift was the only thing the board did on its own, and once you learned to keep everything at degree 2 it stopped happening.
>
> **Soffiando moves the verb from the player to the sky.** You place and claim as in Carcassonne — meeples are back, majority scoring is back — and the churn comes from the tiles themselves:
>
> - **Zephyrs** blow their whole lane one square downwind when played. Tiles that land touching nothing (corners count) fall out of the sky and go back in the deck. A zephyr caught by the wind fires in its turn, so a line of them is a chain.
> - **Temples** replace monasteries: nobody claims them, they score nothing, and when the country closes around one it exhales — *every* lane on the board moves the way it faces. Shoving one with a gust pays 2.
> - **Windvanes** and **vestibules** have four ways in and only two of them joined, and the wind picks which two. Every edge matches so they always fit; what changes is what runs through them, which means what's finished can become unfinished.
> - **Skywalls** are the only thing that stops any of it. Crystallised tiles don't move either, so everything you finish becomes a windbreak and the board grows a skeleton it can't lose.
> - **Flutitantes** are what's left of lifting: terrain on a hull, the only tiles you may move yourself, and the only ones that survive being stranded in open sky.
> - The base set's **3-way junctions are swapped for open ones** that carry a road through instead of ending it. Fewer closures, fewer crystals, more weather.
>
> Three things the rebuild forced on the engine, all of which are improvements everywhere. `Board.link` now refuses to join a seam whose edges disagree — placement can't produce one, but wind can shove a road into a city wall, and without the guard the union-find merged them. `Board.shift` moves a tile keeping its follower, its owner and its place in the replay order. And the host now asks the mode `anythingLeft()` instead of reading `market`, which was pointing at the *previous* player's hand and could end a hand-dealt game while you were holding three playable tiles.
>
> **Second pass.** Zephyrs doubled to twelve and spread across every kind of ground, so the wind isn't something that only ever arrives on empty fields. A gust now runs the full length of its lane — crystallised ground doesn't move and doesn't stop it either — and a skywall only shelters its lee when it's standing *across* the wind, which turns a wall from a fact into a decision about which way the country may be shoved. Cloisters are gone entirely; every one is a temple. A city pays 1 a tile like a road. The hand of three became a single drawn tile.
>
> Two new pieces, both of which cut against the mode's own grain in useful ways. The **Abbazia** takes any edge and caps whatever it touches, so it's the one reliable way to *finish* anything — and it's blowable, so a feature you already banked can come un-capped, un-finish, and be scored again. That needed `Board.unmark`, the first thing in the engine that can make a scored feature unscored. The **flying machine** sends a follower down a lane onto any feature out there, contested or not, riding any zephyr it crosses; a zephyr pointing the wrong way is a wall for fliers.
>
> The deck is seventy-two tiles, a full Carcassonne set's worth, and the clock that stops a game is counted in TILES LAID rather than rounds played. It has to be: tiles blown off the board come back, so "until the deck runs out" isn't a promise the mode can keep, and a round cap means something different at two players than at four. Ninety-six placements is the backstop; a real game lands around seventy-eight.
>
> **What it still needed.** Twenty bot games at the full length: median score 9, mean 27.5, top 183. That gap was the finding. Closures were rare — the weather worked and the economy didn't — but *rattling* wasn't: a temple paid 2 every time a gust shoved it, there were half a dozen temples on a full board, and thirty-odd gusts a game. Paying only once per temple per turn took the worst case from 625 to 183, and the rattle economy still dwarfed the closure economy in the games where the wind got going.
>
> **Third pass: three economies instead of one.** Rattling is gone. In its place, three ways to be paid that can't all be chased at once.
>
> - **The temple is claimable again, and pays by the tile.** 1 to its keeper for every tile a player *lays* in the eight squares around it, 2 for every tile the wind *blows* in — and it cannot be moved, so a keeper is the one figure on the board the weather can't take. Capped at one payment per temple per tile per turn, which is what kills the oscillation exploit: without it, two zephyrs pointed at each other walk the same tile in and out of the same parish all turn.
> - **Followers are blown like tiles.** They no longer come off the board when their road is shoved; they travel the lane's distance and take up whatever they land in, including nothing at all, in which case they lie on the tile holding nothing until the country under them changes. Only open sky sends one home. This is the rule that made the mode feel like weather rather than like a board with weather on it — your position moves, not just your terrain.
> - **The sfera counts the islands.** Two half-spheres joined lock forever and the sky looks down *once*: the majority on any piece of country that has broken off the mainland takes a point per tile. It resolves at the end of the turn the sphere closed on, after everything else that turn did, which is the whole tactic — blow a rival's figure off the rock, or fly one out to it, *before* the count.
>
> Plus: gusts **stack** to three squares when they run over zephyrs pointing their way, four more zephyrs (sixteen now) in place of the mass weather event, cities back to 2 a tile, five extra city end caps, and no four-sided city.
>
> **Scarcity is what lets the count pay full price, and that took a wrong turn to find.** Built first as a standing rule — once any sphere closed, islands paid at the end of *every* round thereafter — it measured at 0 to 492 island points a game across twenty games. Whoever's follower happened to be standing on the big piece when it broke off collected its size thirty times over and nothing else in the game mattered; the brake it needed (a tile pays a given player once) worked, but it was a brake bolted onto an annuity. Tying the count to the sphere instead is the better shape of the same idea and needs no brake at all: twelve sfera makes six spheres, so six counts, and a thing that happens six times in a game can afford to be worth a lot. Around 3.7 spheres actually close in a bot game, and each count pays about 6 points to somebody.
>
> **Where the third pass landed.** Twenty bot games, per game: temple 28.1, island 20.6, cities 11.8, roads 0.6, skyholds 0.5 — 62 points across two players, scores 0–105, three streams that can't all be chased at once. Closures up from 0.65 to 2.25 a game, and a sharp bot beating random play 37–3 in forty.
>
> **Fourth pass: the skeleton comes out.** Three changes, and the third is the one that matters.
>
> - **A chain reaction was throwing the board away, and it wasn't emergent, it was a missing rule.** Two zephyrs facing each other took turns firing: A shoved the lane north, which reached B, which fired south, which reached A, which fired north, ten times over until everything at both ends of the lane had sailed off into open sky. The fix says out loud what the stacking rule already implied — a gust is amplified by a zephyr blowing *its* way and by nothing else. One blowing across still fires, down its own lane, which is the chain reaction worth having. One blowing straight back does nothing; the two brace. And no zephyr blows twice in one storm, tracked against the cell rather than the square, because the wind moves zephyrs while the storm is still going. A cascade is now finite rather than merely capped.
> - **Four winds that blow more than one way.** A crosswind, a split wind, a trident and a compass rose — one of each — opening two, three and four lanes at once out of the same square. The mark carries a list of directions instead of one, so `storm()` takes a list of openers and the whole fan is a single weather event rather than four in a row.
> - **Nothing crystallises.** Closing a feature used to turn its tiles to permanent land, and that was load-bearing in the wrong direction: every closure grew the board a skeleton the wind couldn't touch, so a long game quietly stopped being weather. Now the rooted list is a temple and a joined pair of sfera, and that's all — the skywall moves too, so the shelter it casts is a thing that slides around. A city you scored can be pulled apart, and when it is, it's open country again worth finishing a second time.
>
> **What taking the skeleton out actually did.** The board shatters. Islands at the end of a game went from 3.3 to 7.7, and island income from 20.6 to 50.1 a game — over half the total, because a sphere closing now finds a sky in eight pieces rather than three. Tiles genuinely lost stayed flat at 5 a game, which is the interesting part: the wind isn't destroying more, it's *fragmenting* more. Per game now: island 50.1, temple 31.1, cities 12.1, skyholds 1.9, roads 0.6 — 96 across two players, scores 11–118, and a sharp bot beating random 36–4. Whether a permanently shattered sky is the mode or a step too far is a table question, not a harness one; the knob if it's too much is putting crystallisation back on skyholds alone, so finished *landmarks* root and finished ordinary country doesn't.

> **Fifth pass: the sky gets a floor, a fleet and a windmill.** The biggest single change is that the mode stopped pretending to be a countryside — the ground is drawn as open sky now, which alters no rule and fixes the fiction, because a tile blown off the edge of a green meadow is a nonsense and a tile blown off the edge of the sky is the whole mode.
>
> - **Two real bugs.** The sfera was scoring every island *except* the largest, so a sphere closed on the mainland — which is where you close nearly all of them — paid nothing at all and the mechanic looked broken. It now counts the island it is actually standing on. And zephyrs looked frozen because crystallisation was pinning any zephyr tile whose road or city had closed; a zephyr never crystallises now, on the principle that weather you can nail down has stopped being weather.
> - **Crystals are back, and asymmetric.** Finished features turn to permanent land again, but a crystallised CITY is solid all the way up — it stops a gust dead and shelters its lee, which is the job the skywall used to do — while a crystallised ROAD is flat ground the wind goes straight over. Cities are the walls you build; roads are the floor you build them on. Skywalls are gone, and so are skyholds, vestibules and flutitantes.
> - **Corners no longer hold a tile up**, and a tile that falls goes into the HAND of whoever set the wind off rather than back into the deck. That turns blowing the board apart from vandalism into a supply line, and gives the mode a face-up row again — your hand is the market picker, which is why it needed no new UI.
> - **The sky ship.** One per player, in their colour, moored to the outside of a piece of country and never into an internal hole. Every feature that finishes on that piece pays 2 more; the ship fits anywhere and does nothing to what it touches, which needed a third edge kind alongside the wildcard — `DOCK`, an edge that matches everything and neither joins nor caps. Once moored it is becalmed until a gust reaches it, so the ship wants to sit where the weather never goes and can only leave if the weather comes.
> - **The tower turbine**, built into a city wall, pays 1 to whoever holds that city for every gust that runs through it — the first thing in the mode that wants the weather to keep arriving. Its sails can't live in the tile sprite, because a sprite is one picture and these turn, so the sprite draws the tower and the hub and the renderer spins the sails on top.
> - **Straight roads are weathervanes now**: hit side-on, a road swings to lie along the wind. Three-way junctions went back to ending their roads, with a village on them. Four multi-way zephyrs, the Abbazia redrawn walled edge to edge so you can see that it caps, and no four-sided city anywhere in the pool.
>
> **And a finding that matters more than any of them.** Counting the sphere's own island is the rule as asked for, and it is now 74% of all the points in the game: 204 of 274 a game, because the sphere's island is usually the mainland and the mainland is forty-odd tiles. The rest — temple 41, city 15, ship 10, turbine 2, road 2 — is rounding next to it. The measurable consequence is that the mode stopped rewarding play: a sharp bot against random play went from **37–3 to 23–17**. It isn't that the bot got worse; it's that the game is now mostly decided by who happens to hold the majority on the mainland when a sphere closes, which is a thing you can barely steer. Every knob points the same way — count only country that has BROKEN OFF, or pay a fraction of a point per tile, or count the sphere's island only up to some size — and they're all one line.

> **Sixth pass, mostly a bug and a look.** The sky moved from the tiles to the SPACE between them — the backdrop is open air with slow parallaxed cloud behind it, and the tiles went back to being ordinary countryside. That's the right split: the gaps are what a tile falls into and what runs between islands, so they're the thing that should read as sky. Exactly one tile is still drawn as sky, the ship's mooring, because it's the one tile that fits against anything and joins nothing.
>
> **And the freeze.** Two computer players would lock the tab up. It wasn't the bots and it wasn't a loop — a follower the wind puts down on a tile with nothing claimable on it holds no feature, and the renderer looked up an anchor point for a feature index of `null`, threw, and killed the requestAnimationFrame chain. A dead chain is indistinguishable from a hung tab: the board stops, the bots stop, and nothing says why. It's fixed twice over — that follower is drawn in the middle of its tile inside a broken ring, which is also the first time the board has said out loud "this figure is holding nothing", and the frame is wrapped so any future render bug is a dropped frame and a console line rather than a freeze. Worth doing: a sandbox you iterate on this fast will throw in a draw call again.
>
> Turbines also kept turning after their city closed, which took writing the holder onto the tile at the moment of closing — closing hands the followers back, so by the time the mill wants paying there is nobody standing in the city to read a majority off.

> **Seventh pass: the count gets a flat rate, and the sky gets a chart.** Paying an island a point a tile was three quarters of every point in the game and had taken the mode's skill ceiling down with it — a sharp bot beat random 23–17, when it beat it 37–3 before islands existed. The fix is a FLAT THREE per island, every island counted rather than only the sphere's, and it works: island income fell from 204 a game to 54, the split is now island 54 / temple 42 / city 17 / ship 9, and the bot is back to **31–9**. Flat also changes what you play for — three points doesn't care how big a piece of country is, so a count rewards standing on several pieces of sky rather than parking on the biggest one.
>
> **The Palazzo** is the exception that gives the flat rate a shape: the tile the game starts on, same connections as any start tile and no more rooted than anything else, and whichever island it has ended up on counts 6. The seat of government is a thing the wind pushes around and everyone chases.
>
> **Catch and throw.** A tile the wind knocks loose already fell into the hand of whoever set the wind off; now catching one on your own turn buys you a second placement that turn, while the hole the wind just made is still open. Capped at once a turn — a caught zephyr would otherwise buy the placement that catches the next one, forever.
>
> **Flying machines cross open sky.** They used to stop at the first gap, which meant the one piece on the board built for reaching somewhere unreachable couldn't reach an island. Now the flight goes straight over open air and lands anywhere along its lane; it still needs a tile under it to catch a zephyr and turn, so gaps are crossed but not steered through.
>
> **The backdrop is a portolan.** A flat blue wash with a hairline grid read as a spreadsheet you could sail on; it's now a chart of the sky — a graticule with heavy meridians every fifth square, the rhumb network a portolan strikes from a ring of compass nodes, and a rose on the origin with the Latin winds named round it. All in world space, so it pans and zooms with the board and reads as the paper the kingdom is printed on.
>
> One lesson worth recording. Restructuring the renderer spliced out four methods including `drawCellOverlay`, and because the frame is now wrapped in a try/catch, the result was a board that silently drew one tile instead of a tab that froze — logged once to the console and then invisible. The net did its job and it also hid the bug for two screenshots. If a frame ever *keeps* throwing, read the console before you read the code.

> **Eighth pass: take the floor out and put a whale on it.** The mode had accumulated three separate ways of nailing tiles down — crystallisation, the locked sfera pair, the anchored ship — and every one of them was a rule that made the board *stop*. All three are gone. Every tile on the board can be pushed, finished or not, and the only brake left is a piece anybody can pick up and carry.
>
> - **The Balena.** A sky whale the size of a district. Whatever tile it lies on cannot be moved by any wind — zephyrs included, which nothing else in the engine has ever outranked — and no gust passes through it, so everything in its lee is sheltered. On your turn, *instead of* placing a follower, you may move it three squares wherever you like. Trading a follower for a turn of shelter is a real price: the follower earns for the rest of the game and the whale only stops things happening.
> - **The ships are out, and with them the hand.** The sky ship was a good idea in a mode that has run out of room for it, and the hand it made necessary — tiles blown off the board landing in your fingers, dealt back as a face-up row — turned every turn into a small draft. Fallen tiles go to the bottom of the deck now, you draw one like anywhere else, and the catch-and-throw-back bonus survives as a second *placement* rather than a second *choice*. That is most of the UI weight gone from the mode.
> - **The Palazzo means something.** It used to be a tile with a scoring modifier stapled to it. Now it defines the **mainland**: whatever piece of country the seat stands on is the kingdom, and every other group of two or more tiles is an *island*. You may not build onto an island and you may not walk a follower onto one — placement is filtered by a new `onto` option on `Board.canPlace`, which is one set lookup and which every path that asks "can this tile go anywhere" already runs through. And when the wind gets hold of the Palazzo itself, every island slides one square the way the seat went, which is how you close a gap you were never allowed to build across.
> - **Islands pay half again as much** — roads 2 a tile, cities 3, farms 5 a city — and ten flat points at the end go to whoever stands on more separate islands than anybody else. Since you can't *choose* to be on one, every one of those points was paid for by having been blown somewhere, or by a flying machine.
> - **Cities pay, and un-pay.** 2 a tile, only ever to somebody standing in the city, and the followers **stay** — a city here is a thing that can be blown open and finished again, and the figure in it is the only record of whose it was. Blowing one open reverses the payment exactly. That needed a numbered book entry per closure, stamped on every tile of the city: refunding the *surviving tiles* gives back the wrong number the moment a tile of the city has fallen off the edge of the world, and "effectively reversing the points gained" is what the rule says. The windmill is the counterweight — 2 to whoever closes the city, per turbine standing in it, and no wind ever takes that back. It is the only durable point in the mode.
> - **Roads are nobody's.** You don't claim one, you finish it, for 1 a tile. What makes a road worth building is what it *arrives* at: every city or temple it runs into pays 2 to whoever holds it, which is as often as not the player across the table. It's the first thing in the game you build in order to pay somebody else, and it is by some distance the most interesting new decision.
> - **Farmers, at last, and harvested rather than counted.** The sfera stopped scoring islands and became one thing: closing a sphere harvests the field the sfera is lying in, at 3 a finished city, and the farmers walk home. That is the only figure in the mode that ever leaves a scored feature under its own steam. It also meant giving every cloud tile a field, worked out the same way the base set's are — a pool where half the tiles had no ground on them would be a pool where farms stopped at the weather.
>
> **Two wind bugs, both visible at the table.** A zephyr blowing the same way as the gust was boosting the wind and then being moved by the *boosted* figure — a tile blown two squares by its own breath. The boost now applies beyond the absorbed zephyr and never to it. And a zephyr caught head-on used to do nothing at all, on the theory that the two brace; that was a patch for a runaway chain the once-per-storm rule already prevents. Every zephyr the wind reaches now fires in its own direction, so a storm rebounds and turns corners, and a line of zephyrs is the chain reaction it looked like it should be.
>
> **Where it landed.** Thirty sharp-bot games, two players, per game: temple 49.2, city 20.4 *gross*, farm 15.9, road 13.2, archipelago 12.7, turbine gusts 10.3, windmill 6.9, road tolls 3.2 — and **city clawback −17.7**. Scores 20–120, mean 57.8, about 94 tiles laid, 6.2 spheres harvested, 4.7 islands standing at the end, the Palazzo towing the archipelago 6.7 times and the whale moved 18 times.
>
> The number to argue about is that clawback. **Eighty-four per cent of everything cities pay gets taken straight back**, which leaves a city worth about 3 points net over a whole game — for a follower you never get back, because a follower stays in the city it finished. That is exactly what the rules say and it may well be the point: the windmill is the durable half, and 6.9 a game of unloseable windmill income next to 3 a game of net city is a clear statement about which of the two you should be building for. But if cities want to be worth claiming at all, the knob is the clawback rate rather than the payout — giving back one a tile instead of two would leave the reversal legible and the city worth garrisoning.
>
> The temple is still 43% of the economy, unchanged from the pass before and still the thing most worth pointing a knob at next.
>
> **And one in the harness**, worth writing down because it was a false positive that would have hidden real ones. The stuck-detector compares a coarse fingerprint of the game before and after each move. In a mode where the country moves, a real move can lay a tile, have the wind blow a *different* one out of the sky, put that one back in the deck and deal it straight back — a completely rearranged board with every coarse counter where it started. `board.seq`, which only ever goes up, is now in the fingerprint.


> **Ninth pass: a city you lose is still a city you had, and the sphere gets a colour.** Three changes, all of them about what the *end* of a thing is worth.
>
> - **The city clawback drops from the full payment to a point a tile.** The eighth pass measured 84% of everything cities paid getting taken straight back, leaving a city worth about 3 points net over a whole game for a follower you never get back. The rule is now: 2 a tile the FIRST time it closes, and 1 a tile up and down forever after as the weather opens and shuts it. So a city you finish and then lose is still ahead, and what the wind takes is the difference between holding it and having held it. The ledger had to go per-TILE to say that — a city is not a stable object here, the wind splits one into two and shoves two into one, and only the tiles carry anything through it. A tile that has been in a finished city before is worth 1; one that never has is worth the full rate, so a fresh wing built onto an old city pays properly for the new ground and nothing twice for the old. It also fixed the split case the whole-payment version got wrong for free: each piece of a shattered city is charged for its own tiles, and the piece that sailed off the edge of the world is charged as it falls.
> - **An endgame, at last.** Carcassonne's, bent to a board that never settled. Islands are counted off the board exactly as play left it — before the harvest, because a farmer that walks home during the tidying-up was standing on that island when the wind dropped. Every farm still being worked is harvested once more. And a city that never finished at all pays 1 a tile, while one that finished and was blown open pays nothing more: it was paid in full, it gave a point a tile back, and that is the whole of its account. The per-tile ledger is what tells those two apart, which is the second thing it bought.
> - **Three sferas, and ANY half fits any other.** Green, blue and red, and the colour decides what the harvest COUNTS on the field the sphere is lying in: green 1 a tile of farmland, blue 2 a finished city the field feeds, red 2 a temple standing on it. BOTH halves of a closed sphere fire, which is the rule that makes the whole thing a decision rather than a lottery — two greens double the ground, a green against a blue takes a smaller field and the cities on it, and a colour you have no partner for is still worth playing against whatever you can reach. The green half in your hand wants a big empty field, the blue one wants to be beside your own building, the red one wants the parish you were already garrisoning; what you can actually pair it with decides which of those you get.
>
>   Built first the other way — a colour only meeting its own colour, three edge letters and the sphere unambiguously one thing. It was tidier and it was worse: it made the sfera in your hand a tile you either found the right partner for or did not, with no play in between. Letting the halves mix is one line fewer and turns every pairing into a small design problem.
>
>   Five shapes in each colour, one of each. The halves that never pair are not waste: at the endgame every unpaired half lying in a field fires as though it had found a partner, so a sfera you could not place against another is a standing instruction about the ground it is lying on.
>
> **Where that landed.** Thirty sharp-bot games, two players, per game: farm 57.4, temple 52.8, city 24.4 net (19.5 paid, −8.5 clawed back, 6.7 for cities that never closed, 6.7 windmills), road 20.3 including 3.6 of tolls, archipelago 11.7, turbine gusts 8.3. Scores 21–203, mean 87.4, 8.0 spheres a game and 2.3 halves left unpaired on the board.
>
> Cities went from 3 points net a game to 24, which is the clawback change working. The farm went from 15.9 to 57.4 and is now the largest single stream — but only just, with the temple at 52.8 behind it, and the two of them are 63% of the game between them rather than one of them being 43% on its own. That is a better shape than it was. Of the farm's 57, only 5.8 comes from the endgame harvest: it is an economy you work during the game, not a lump at the end.
>
> The temple is still the thing most worth pointing a knob at next. It is the only income in the mode that arrives without anything closing.


> **Tenth pass: the sferas become the whole economy, and two bugs that had been shaping the board all along.**
>
> **The bug that mattered.** Tiles were standing in open sky with nothing beside them, and it had been happening for passes: the falling rule only ever asked the tiles that MOVED whether they were still touching anything. A tile the wind never reached is left hanging the moment the neighbours propping it up slide out from under it — which is not a rare case, it is what a gust does to the lane *next* to the one it blows. 179 stranded tiles across twelve games, now zero. The check runs over every tile on the board after a gust and repeats, because dropping one can leave the next one hanging; the whale's tile is exempt, and so is the last tile on the board.
>
> **And a rule that fixes holes at the source.** A zephyr now goes WITH its own wind — one square downwind, into the gap its own lane just opened. Without it a zephyr was a permanent hole-maker: it shoved the country away from itself and then sat in the middle of the space it had made. The ones that blow several ways at once don't travel, because there is no answer to which of four directions a compass rose would go; it stands still in the hole it makes of its own neighbourhood, and now usually falls through it, which is a fitting end for a compass rose. Two DOUBLE ZEPHYRS join the pool, opening at two squares rather than one.
>
> **Nothing is paid for being finished any more.** This is the big one. The sferas are the scoring engine, and closing a sphere is the event the whole mode turns on: each of its two halves fires a scoring pass over one kind of thing, over the WHOLE BOARD, paying whoever is standing in each one. Green the farms, blue the cities, red the temples, yellow the roads — a fourth colour, and roads are claimable again like anywhere else. Both halves fire and any half fits any other, so two yellows score the roads twice over and a yellow against a blue does the roads and the cities once each.
>
> What that does to the turn is worth stating plainly: the question is never "can I close this" but "will a sphere close while I am still standing in it". Finishing a city is not a payday, it is a rate change — 2 a tile instead of 1 on every blue sphere still to come. And it deleted a lot of machinery: the per-tile city ledger, the clawback, the reopen refunds, the road tolls, the separate endgame city rule. Two things still pay outside the spheres, both deliberately small: the temple's offering per arriving tile, and the windmill's 2 for closing its city.
>
> Followers now STAY, everywhere and always — a feature scores over and over, so the figure standing in it is the record of whose it is. Nine each rather than seven, because they never come back. Exactly two things take one off the board: a gust that carries it out over open sky, and your own flying machine going out to fetch it. The machine grew accordingly — it can put a new follower down its lane, fetch one of yours back to the supply, or fetch one and set it down again further along the same flight, which is the only way a figure in this mode ever moves anywhere on purpose.
>
> **The deck had to grow.** The cloud pool is 65 tiles now, and cut to 72 that left seven base tiles — a board with nothing on it for three of the four colours to count. 88, which gives about twenty-one ordinary cities, roads and fields.
>
> **And then the temple's offering went too.** It was the last income that arrived without a sphere — a point for every tile laid in the parish, two for every one the wind blew in — and it had been the biggest single stream in the mode for four passes running. Red is now a temple's only source, which changes what a temple IS rather than just what it earns: red pays a point per tile of the parish, so a temple is the one thing on the board whose value is its neighbours. Laying beside your own is an annuity; laying beside a rival's is a gift. The offering said the same thing in a much worse voice, because it paid at the moment of arrival and could be farmed by two facing zephyrs walking the same tile in and out.
>
> Taking it out also forced the computer player to be told what things are worth, which was overdue. It had been reading the board's ordinary Carcassonne values — which price a field at nothing and a temple at nothing, two of the four things actually worth holding here — so it is now given each feature's own colour rate times how many times that colour is still likely to fire.
>
> **Where it landed.** Thirty sharp-bot games, two players, per game: yellow 369, blue 322, green 279, red 245, windmills 7.1, turbine gusts 6.9, archipelago 9.0. Scores 107–270, mean 186, about 8 spheres a game.
>
> The four-way split is even enough that no colour is a trap and none is the obvious pick, which is the thing worth having; yellow leads because a road picks up the cities it reaches as well as its own tiles, so it compounds where the others don't. Scores are still roughly eightfold what they were before the sferas took over the economy, because a pass over the whole board firing sixteen times a game pays for everything you hold every single time. That is what the rules say and it may well be the point — but if the numbers want to be Carcassonne-sized rather than pinball-sized, the knob is the rates themselves, not the structure. Halving every rate leaves the split untouched.


> **Eleventh pass: teach the computer player the rules, and find out what winning looks like.**
>
> Soffiando's rules were four passes old and nobody had ever played it well — including the harness, which was reading the board correctly and then valuing what it saw by Carcassonne's assumptions. So the mode's advice to the bot became a block of fifteen plain numbers, `SOFFIANDO_WEIGHTS`, and `tools/train.mjs` plays the mode against itself to improve them. Three things about how it is built are worth writing down, because each is a trap:
>
> - **It selects on WINNING, not on scoring.** "Make the bot's score as large as possible" is the obvious objective and it is badly wrong: both seats play the same mode, so anything that inflates the board inflates both scores. A weight set that closes spheres constantly scores enormously and hands the same enormous score to its opponent.
> - **Every match is played twice with the seats swapped.** The first player lays the tile that starts the weather, and over sixteen games that is worth more than most of the weights are.
> - **A challenger has to beat a margin.** Forty games puts the standard error on a win rate at about eight points, and a hill-climb that accepts noise walks away from a good answer as happily as it walks toward one.
>
> **It found a real bug in ten minutes, and the bug is the interesting part.** The trainer has a sweep mode that moves one weight at a time, halved and doubled. The `farm` weight came back at exactly 50% and a mean margin of exactly zero in BOTH directions — which, with the seats swapped, is the signature of two players behaving identically. The weight was not wired to anything: `Bot.expectedValue` had a hard-coded branch pricing a field by the completed cities touching it, Carcassonne's own farm rule, without ever asking the mode. Soffiando's farms pay by the TILE. The bot had been valuing the biggest income in the game by a rule that has nothing to do with it, for four passes, and nothing else would ever have caught it. The fix is one guard: a mode that prices a feature type itself is the authority on it. The bot's mean score went from 158 to 195 on that line alone.
>
> The same signature caught two dead weights. `whale` was a pure positive scale on a value used only in an argmax and a sign test, so it could not change a decision; it is a THRESHOLD now — how good the shelter has to be before the Balena is worth a follower placement. `turbineFree` guarded a branch nothing reaches, and is gone.
>
> **What winning actually looks like.** A sensitivity sweep and a self-play climb, run separately, agreed on every direction; the composed set beats the guesses it started from in **62.5% of 120 games at a mean margin of 19 points**. Read off the weights, the mode says:
>
> - **FARMS ARE THE GAME.** Twice as important as first assumed, and the strongest single signal in the sweep by a distance — halving it loses 75% of games, doubling it wins 69%. A trained bot takes 317 points a game from green and 26 from yellow.
> - **Temples come second**, and roads are worth about half what they look like — despite yellow being the biggest stream when two identical bots play, which is the point: yellow pays everybody, and paying everybody is not a strategy.
> - **A windmill in a city you hold is worth twice the guess**, which makes it the one small permanent thing worth fighting over.
>
> Two trained bots at full depth run a mean of 196 a game with a highest single score of 382, and 499 was seen during training. The lopsidedness — 317 from farms against 26 from roads — is the balance finding: the four colours are near-even when nobody is trying, and a long way from even once somebody is.


> **Twelfth pass: put the followers back in the box, and give roads somewhere to go.**
>
> The eleventh pass measured the mode and the measurement said two things. Roads were claimed 1.9 times a game against fields held 44 tiles deep, and the trained bot took 317 points a game out of green and 26 out of yellow. Both numbers have the same cause and it is not the rates: a gust cuts a road in half and the two halves can never rejoin, because the seam that used to be a road is now a road facing empty sky and the board will not weld a mismatched edge. Fields reconnect freely — ground is ground. So the mode paid roads by exactly the quantity the weather was built to destroy, and the bot noticed long before I did.
>
> **The sky bridge is the fix, and it is a scoring rule rather than a terrain rule.** A road that runs off one tile, across one empty square, and straight on out of the tile beyond is one road: it scores as one and a follower may walk across it. The gap stays open air — the wind neither notices the bridge nor stops at it, and a tile can be blown clean through where it stands. That separation is the whole of why it works. Making the gap into ground would have given the wind a new kind of obstacle to reason about and turned every cut road into a permanent structure; making it a *fact about connectivity* costs the weather nothing. It lives in `Board.bridgeRoads()`, which unions the two road parts and takes 2 off the pair's open count, and it runs from `place()` as well as `rebuild()` — the incremental path links without rebuilding, so a freshly built board had no bridges at all until it did.
>
> **And followers come home again — but only off something finished.** The eighth pass made them permanent, on the argument that a feature which scores over and over needs a standing record of whose it is. That argument is right and the consequence was still wrong: a figure put down on turn three collected from every sphere for the rest of the game and never moved, so the mode was a race to claim in the first ten turns and then a long wait. The rule now is the one distinction the mode already had lying around: a sphere paying a **finished** city or road hands its followers back, one paying an unfinished one leaves them standing. Eight each instead of nine. Finishing something is still not a payday — it never pays a point — but it is now how you get your people back, which is a second reason to close things in a mode that had removed the first one.
>
> Two figures are exempt because the rule cannot reach them. A **farmer** stands in a field and a field is never finished. And one **lying flat** is a follower you have retired into its city on purpose: it never comes home, and the city it holds pays the lower rate — a point a tile, finished or not — for as long as it is the only thing holding it. That is a real bargain rather than a bonus. It is the answer to "I want to keep this one" in a mode where keeping anything now costs you the piece, and it costs you the piece.
>
> **The walk** is the other half of the same idea. A follower whose feature just finished may go out along a road connected to where it stood instead of coming home — as far as the road runs, hopping the bridges, until it reaches something. A dead end is the road itself, claimed. A city stops it on the first tile it enters. You may not walk into an occupied feature or down a road somebody else is standing on. It is Carcassonne's wagon with the mode's own geometry underneath it, and it does two jobs at once: it is the only way a figure moves anywhere under its own steam, and it is the only thing in the mode that makes a road worth *building through* rather than merely worth holding.
>
> The rest of the pass is tightening:
>
> - **Farms pay the majority only**, and a field somebody else is already farming is closed to you. Ties split it. A field that pays everyone standing in it is a field nobody has to contest, and green was the biggest income in the game.
> - **No second figure into something you already hold.** It had never been a rule and it should always have been one.
> - **Straight roads no longer swing onto the wind.** The windvane does, and it is now the only tile the weather re-cuts. A road you built should stay where you built it; the vane is the exception you can see coming, because it is drawn as one.
> - **The windmill pays the feature's owner**, not whoever laid the closing tile, and it stands on roads as well as in cities: 2 for every gust through it and 2 more when the feature closes. A mill is a thing you own, not a race you win.
> - **A held city the wind blows open again costs a point a tile.** Nothing was paid for finishing it, so this is not a clawback; it is the price of having been the one standing in it when the weather arrived.
> - **The Abbazia finishes what it caps**, rather than only capping it — and that turned out to be a genuine ordering bug rather than a rule change. `link()` decided whether to apply a cap by asking whether the neighbour was already in the union-find, using an id of `"x,y#null"` for the featureless Abbazia itself, so an Abbazia laid *before* the road it capped never capped it and that road could never close. It now tracks the cells it has wired.
> - **Four of every sfera, not five**, and the endgame fires the four colours once — a sphere you close on the last turn is not a fifth pass.
> - **You may build onto an island you are standing on.** Being blown out there was meant to be an opportunity rather than a sentence.
>
>
> **Where it landed, and it landed on the thing it was aimed at.** A fresh sensitivity sweep — one weight at a time, halved and doubled, 80 games each — says **`road` doubled wins 63%**, the strongest single move on the board, against a weight the eleventh pass had trained *down* to 0.55 because roads were not worth holding. Composed with the other two the sweep liked (`farm` doubled again, `gust` doubled), the set beats the shipped one in **57.1% of 120 games at a mean margin of 12**. Its income, per game: green 306, red 80, **yellow 75**, blue 16. Yellow has gone from 26 to 75 and it is now the second real stream rather than the thing nobody claimed.
>
> Blue collapsing from 118 to 16 is the follower rule showing its teeth, and it is worth being honest about: a city only pays double once it is finished, and finishing it now takes your follower off it, so the bot mostly stops holding cities and lets the walk carry the figure somewhere else. That may be too sharp. The knob is `cityDone`, not the return rule — but it is the number to watch at a real table.
>
> Scores roughly halved, 196 a game to 105, which is what the brake was for. Random play runs 41 and bot play 91 against 131/172 before the pass. The gap between the two has *widened*, which is the good direction: more of the score is now arriving because somebody meant it.


> **Thirteenth pass: the wind stops shuffling the lane and starts tearing the end off it.**
>
> Every pass so far has treated a gust as a conveyor: everything downwind slides
> along together, so a zephyr rearranged a whole row and changed almost nothing
> about it. The country came out the far end in the same order it went in, one
> square over. It looked enormous and it did very little, and the tell was that
> nobody at the table could ever say what a particular zephyr would *do* beyond
> "shift that lot".
>
> **The wind does nothing to the country it passes through.** It runs down the
> lane and takes the LOOSE END: the run of tiles downwind of the zephyr stops
> somewhere — a gap, open sky — and the last tiles before that gap are the ones
> that come away. Country backed up against more country is country the wind
> can't get under, which is a sentence you can plan around. **How many and how
> far is the power**: a gust arriving at power *N* pops the last *N* tiles off
> and carries each of them *N* squares, as a raft, still touching each other
> because they all travel the same distance. A row of five with a zephyr on the
> right blowing west loses its leftmost tile, one square. Put a second
> west-blowing zephyr in that row and the wind arrives at two: the leftmost
> **two** tiles come away, two squares each.
>
> **And power no longer stops at three.** It gained a square per same-facing
> zephyr and capped, which made a lane of four zephyrs identical to a lane of
> three. It now also gains **a square for every corner the storm turns** — a
> woken zephyr opens one power harder than the wind that woke it — so a chain
> through a knot of zephyrs is a storm that keeps getting worse, and the raft it
> tears off the next end keeps getting wider. What still bounds it is that no
> zephyr contributes the same direction to one storm twice, and that every
> square of power costs a distinct zephyr. `MAX_STRENGTH` is a backstop now
> rather than a rule.
>
> **A tile the wind moved has to still fit what it landed against.** The falling
> rule only ever asked whether a tile was touching anything; a road shoved up
> against a city wall was touching plenty and joined to none of it, and it hung
> there in the sky as a permanent dead seam. It falls now — and unlike a tile
> that simply drifted loose, **it does not come back**. Nobody collects it and
> nobody plays it again. One legal connection is enough to stay up; none is the
> end of the tile. The report says which kind of loss it was, because the two
> are not worth the same to the mode: `adrift` goes to the bottom of the deck
> and can be caught, `mismatch` leaves the game. Followers on anything that
> falls, either way, go back to their owners — they used to go down with it.
>
> **The zephyr no longer travels with its own wind.** That rule existed because
> a zephyr shoved the country away from itself and then sat in the gap it had
> made; under the new wind it opens no gap beside itself, so riding into one
> only ever blew the zephyr into open sky. Followers still travel exactly as
> they did — one on the raft rides it, and every other follower in the lane is
> picked up and put down downwind on whatever is there. That asymmetry is the
> mode in one line: **the wind moves people; it does not move the ground under
> them.**
>
> **Scoring a feature empties it, finished or not.** The twelfth pass gave
> followers back off finished things, which left the farmer — the single biggest
> income in the game — standing in a field nothing can ever finish, permanently.
> Farms, cities, roads and temples all hand the figure back now. The temple's
> keeper no longer waits for a full parish it will probably never get. Only a
> follower **lying flat** stays, which is exactly what you bought when you laid
> it down.
>
> **And the Balena swims anywhere.** Three squares meant the whale could only
> shelter the neighbourhood it was already in, and the tile you actually wanted
> saved was reliably four squares away — a brake anybody can pick up is only a
> brake if it can reach the thing that needs stopping.
>
> Two pieces of art went with it. The temple was drawn inside a walled ring,
> which reads from across the table as a coin: it is a roof on columns now,
> steps and a pediment and the pennant on the ridge, because that silhouette is
> the one everybody already knows. And the drifting cloud banks came off the sky
> chart — soft white blobs sliding over a drawn map, smudging the graticule and
> reading as dirt on the glass. The chart is the backdrop; nothing floats in
> front of it.


> **Fourteenth pass: nothing falls for being alone — and it did not do what it was for.**
>
> The falling rule was the mode's great eraser. A tile touching nothing dropped
> out of the sky and went back into the deck, which meant every fragment the
> weather made was deleted before it could become country: the board healed back
> into one mass every turn, and the archipelago was something you read about in
> the rules rather than something you saw. So it is gone. A tile the wind shakes
> free of everything hangs there over open air, and so does the one it strands
> behind it. The ONE thing that still falls is a tile the wind moved that no
> longer FITS — touching country and joined to none of it — and that one is a
> loss, not a return.
>
> **It made fewer islands, not more, and the reason is worth writing down.**
> Twelve bot games on the same seeds, before and after:
>
> | | tiles fall | nothing falls |
> |---|---|---|
> | islands at the end | 1.8 | **0.6** |
> | lone rocks adrift | 0.0 | **1.8** |
> | tiles lost | 14.3 | 3.4 |
> | gusts a game | 47.8 | 37.8 |
> | mainland, of ~85 | 78.0 | 81.8 |
>
> Three things, and only the first is really about the rule. **The fragments the
> wind makes are singletons.** A power-one gust — the common case by a distance —
> pops exactly one tile off the end, and one tile adrift is by rule not an
> island; it is a rock. The 1.8 tiles a game that used to fall are now sitting
> there as rocks, which is the same board with the deletions painted back in
> rather than a board with more country on it. **Nothing goes back into the
> deck**, so the deck is no longer replenished and a game is eight tiles and ten
> gusts shorter, which is less weather. And **nothing shrinks the mainland any
> more**, so it only grows.
>
> The lever this actually wants is the *definition*, not the falling: `land()`
> filters adrift groups to two tiles or more, on the reasoning that a lone tile
> adrift is not somewhere you could live. Drop that to one and the 1.8 rocks
> become 1.8 islands, and — the part that compounds — a rock you are standing on
> becomes somewhere you may BUILD, so it can grow into country instead of sitting
> there forever. That is a real design decision with teeth (island rates are
> double, and the end-game archipelago bonus counts islands held), so it is
> written down here rather than taken.
>
> The catch-and-throw went with the falling, because nothing comes back into the
> deck for anybody to catch.


> **Fifteenth pass: three rules that turn the fragments into an archipelago.**
>
> The fourteenth pass took the eraser out and got fewer islands, not more. The
> diagnosis was in the numbers and it was three-part: the wind's commonest act
> pops exactly ONE tile off a loose end, so nearly every fragment it makes is a
> singleton; a singleton was by rule not an island, so it scored nothing and —
> the part that mattered — could never be built on; and a gust stopped at the
> first gap, so it only ever nibbled the near edge of the country and never cut
> anything. Three rules, one for each.
>
> **The wind crosses gaps.** A gap is open air, not a wall. A gust now takes the
> loose end of *every* run down its lane, and its strength carries over the open
> water between them — the same wind on both sides of a strait. One gust is one
> nibble per run rather than one nibble, and a board that is one tile thick in
> two places is a board a single gust can cut in two places. Only the whale still
> ends a lane.
>
> **What the wind can get under goes whole.** `gust()` takes a `rooted` set from
> the mode — the country too big to lift, which in Soffiando is the Palazzo's
> mainland and nothing else. Everything else adrift that the gust reaches travels
> *entire*: perpendicular arms, followers and all, set down downwind as one
> thing, sliding until it comes to rest **alongside** what stops it rather than
> short of it. That last word is the mechanism. Rocks meet and become islands,
> islands meet and become bigger islands — and an island driven back into the
> mainland is swallowed by it, which is the price of the whole thing being
> weather rather than a ratchet.
>
> **Every fragment is an island, down to one tile.** *A lone tile adrift is not
> an island, it is a tile adrift* was a good sentence and it was the reason the
> archipelago never grew. A rock you have somebody standing on is now somewhere
> you may lay a tile — so the wind makes the seed and the players grow it, which
> is the only mechanism in the mode where the weather and the placement rules
> pull the same way.
>
> **The ablation, twelve bot games on the same seeds.** Every combination was
> measured rather than argued about, and the argument would have got it wrong:
>
> | | islands | island tiles | biggest | rocks left | mainland | top score |
> |---|---|---|---|---|---|---|
> | fourteenth pass | 0.6 | — | — | 1.8 | 81.8 | 125 |
> | + gaps crossed | 4.2 | 23.6 | 12.0 | 9.2 | 47.8 | 88 |
> | + gaps, whole lifts | 2.6 | 18.1 | 13.3 | 5.1 | 59.8 | 119 |
> | + gaps, lifts, rock=island | **6.9** | **25.3** | **15.7** | 4.3 | 57.1 | 108 |
> | + gaps, rock=island | 10.9 | 21.1 | 7.2 | 7.8 | 58.9 | 98 |
>
> Gap-crossing alone makes the most *fragments* and the worst game: half the
> board ends up in pieces nobody can reach and the score falls by a third. The
> whole-lift is what turns fragments into country — it more than halves the dead
> rocks and grows the biggest island — but on its own it also merges islands back
> into the mainland, so the count goes down. All three together is the one row
> that is best or near-best on every column that matters: **11× the islands, a
> biggest island of 16 tiles on an 82-tile board, and a score that gives up 14%
> rather than a third.**
>
> Twenty games on the shipped set confirm it: **7.5 islands a game, 25 tiles of
> island on an 82-tile board, a biggest island of 13, and 2.5 islands with
> somebody standing on them** — against 0.6 islands and nobody standing anywhere
> a pass ago. The archipelago is a thing you look at now.
>
> What it costs is spheres: 4.7 a game down to 3.1, and the score with them,
> because a fragmented board is a board where two sfera halves are harder to
> bring together and where a third of the country is out of reach of your hand.
> That is the number to watch — if the mode wants its scoring engine back the
> knob is the sfera pool or the pairing rule, not the weather. The other honest
> caveat is that the computer player has no opinion about islands at all: it
> prices what it holds at the island rate and otherwise plays as if the mainland
> were the whole board, so every number here is what the archipelago does to
> players who are not trying to make one.
>
> **And the sky bridge is gone, all but the step.** A road that ran off one
> tile, across one empty square and straight on out of the tile beyond used to
> be ONE road — it scored as one, and a plank was drawn across the gap to say
> so, because there was nothing else on the board to tell you. It looked like a
> plank floating in mid-air, which is what it was. The two halves score apart
> now; what stays is the WALK, which steps over a one-square gap the way it
> always did. `Board.bridgeRoads()` becomes `roadHops()` and records the hops
> instead of unioning them, and the walk follows them itself.
>
> The twelfth pass added the bridge because roads were paid by exactly the
> quantity the weather destroys, and it is worth checking whether taking it out
> undoes that. It does not: twenty games with and without differ by nothing that
> is not noise — islands 7.5 against 8.0, top score 99 against 104. Whatever was
> holding roads up by then, it was not the plank.


> **Sixteenth pass: the gust becomes a cannon, and the mode gets printed rather than lit.**
>
> **Where the wind actually snags, measured rather than guessed.** Every zephyr
> played across ten bot games was instrumented and bucketed by what the engine
> did with it. The answer is not a bug: **42% of zephyrs blow down a lane with
> nothing in it at all.** A zephyr is oriented when you lay it and you lay at the
> frontier, so nearly half of them point out over the edge of the country. The
> whale accounts for 2% — 1% ends a lane outright, 1% pins an island the gust got
> under — and everything else moved something. What was wrong was that the mode
> said nothing at all in the empty-lane case, and a silent nothing reads as a
> broken rule. It says so now.
>
> **THE GUST CANNON**, six tiles in the deck. A zephyr in every way the engine
> cares about — direction, absorption, chaining, and one that somebody else's
> gust *wakes* still fires like a cannon — except in what it does at the loose
> end. It does not carry the tiles; it **fires** them, and a fired tile travels
> until the square in front of it is occupied, however far away that is. So a
> raft crosses a strait it could never have crossed a square at a time, the
> leading tile going furthest and the ones behind piling up against it. Fired
> down a lane with nothing in it, a tile never stops, which is to say it falls
> out of the sky: that is the one thing the wind destroys, and it is what gives
> the empty-lane case teeth. Followers are unchanged by all of it — a person is
> not a projectile. The ordinary zephyr keeps carrying its loose end `power`
> squares, exactly as before.
>
> **And what falls comes back — once.** Whatever the wind takes out of the sky
> goes on top of the deck, and whoever set the wind off may throw **one** of them
> straight back down that turn, while the hole is still open. That is the old
> catch-and-throw, restored on a rule that can actually feed it, and it now
> counts a tile that landed where it fits nothing as readily as one fired into
> nothing.
>
> **The mainland is whatever is biggest.** It was whichever piece the Palazzo
> stood on, which meant a gust that blew the seat onto a two-tile rock demoted
> the entire kingdom to an island and doubled every rate on the board in one
> move. Size is the reading a player makes anyway. The Palazzo keeps the job it
> is actually good at: when the wind gets hold of the seat, every island slides
> one square with it.
>
> Then a run of rules that all say the same thing — *the sky is crossable*:
>
> - **A follower put down on a zephyr is IN that wind.** It carries on down the
>   new zephyr's lane at that zephyr's strength, and again if that lands it on
>   another. Being blown across a board full of weather is a journey rather than
>   a step.
> - **The walk crosses any amount of open air**, not one square, as long as a
>   road points off the cliff on both sides. It is how somebody reaches an island
>   without a flying machine, which is the thing an archipelago most wants. What
>   it can never cross is country: a road that runs into the back of a tile has
>   arrived.
> - **Five flying machines** rather than three.
> - **An Abbazia with somebody standing on it is a temple.** It has no features
>   at all — that is the whole of what makes it a cap — so it can never be
>   claimed when you lay it. But the wind can put a follower down on one, and red
>   then pays it for its parish like any other temple. Being blown into one is
>   the only way anybody ever gets there, which is exactly the kind of thing this
>   mode should reward.
>
> **And the whole mode is printed rather than lit.** It was a blue sea-chart under
> the same twilight palette as everything else, and it wanted to be the plate
> that chart was struck from. So: **parchment**, foxed and stained at the edges,
> the graticule and the rose in brown ink, the rhumb lines in the red a portolan
> actually uses, a light warm wash and a hairline border on every tile, and the
> panel repainted onto the same sheet — one `body.parchment` class over the CSS
> variables, so the other eleven modes keep their twilight untouched.
>
> Two drawings carry it. **The zephyrs are wind-heads**: a bearded face in a ring
> of curls, cheeks full, blowing a ruled cone of air, which is how every
> sixteenth-century chart draws wind and is a far better tile than three curls
> and an arrow ever were. And **followers are little star people** — the classic
> silhouette goes to mush at board size, and a five-pointed star already stands
> the way a person does: head at the top, arms out, legs down. The farmer's spot
> is shoved off any city wall on its tile as well, because a figure drawn
> touching a curtain wall reads as standing *in* the city, which is the one claim
> that spot cannot make.
>
> **The cannon was built twice, and the first build is the interesting one.** It
> went in as a redefinition of *every* gust, and that collapsed the archipelago
> outright: islands 8.0 down to **1.4**, island tiles 24 down to 3.9, mainland up
> from 57 to 68 of the board. The reason is structural and it is the opposite of
> what it looks like. A fired tile travels *until it hits something*, which means
> it almost always comes to rest **against** country — and the mainland is a blob
> with bays, so the commonest shot on the board is one fired across a bay into
> the far side of the same landmass. As a universal rule the cannon is a
> filling-in machine: it makes the kingdom rounder, not more broken.
>
> As **six tiles** it is the opposite, and it is the best the archipelago has
> ever been. Twenty bot games:
>
> | | before cannons | 6 cannon tiles | cannon as every gust |
> |---|---|---|---|
> | islands | 8.0 | **9.9** | 1.4 |
> | island tiles | 24.0 | **33.1** | 3.9 |
> | biggest island | 12.5 | **14.4** | 3.0 |
> | mainland, of ~85 | 57.4 | **52.4** | 68.3 |
> | tiles lost a game | 6.7 | 8.6 | 14.3 |
> | top score | 104 | 105 | 118 |
>
> Rare artillery flings a loose end clear across the sky and seeds a colony out
> there; constant artillery just posts the country back to itself. The rate is
> the mechanic.


> **Seventeenth pass: the art gets an instrument panel, and the whole mode is struck from one plate.**
>
> Three tools first, because art was being reviewed by squinting at screenshots:
> `docs/refs/` holds the owner's five reference scans with their palettes and
> ink densities MEASURED (the Blaeu paper samples to `#e8c888`, the engraved
> wind-heads are 48% ink — numbers, not vibes; `tools/art.mjs --measure`
> re-runs the sampling). `tools/art.mjs` renders a contact sheet of every cloud
> tile at 24/40/64/240px, because art reviewed only at atlas size ships mush at
> play size. And `tools/paper.py` SYNTHESISES the sheet — FFT-periodic value
> noise for cockle, wire and chain lines, pulp flecks — into a tileable
> `assets/paper.png`. Deterministic, seeded, no generator anywhere near it.
>
> **The chart palette.** Soffiando's country is recoloured to the measured
> reference tones — sage wash on buff land, bare-paper roads inside ink edges,
> vermillion roofs, the portolan's near-grey sea — as a palette overlay in
> theme.js that `usePalette()` swaps in per frame. The sprite cache keys on the
> palette name, so every other mode keeps twilight untouched. The sferas were
> the last modern object on the board — radial-gradient glass balls — and are
> now ENGRAVED: flat glaze inside an ink rim, meridian hatching, a lit
> crescent, the way a chart draws a globe gore. The backdrop and the panels are
> the synthesised paper; the fake 3px "laid lines" died unmourned.
>
> **And the storm became watchable.** The rules still resolve synchronously —
> the harness never waits — but each gust's effects are stamped onto a visual
> clock a 650ms beat after the last: an ink comet sweeps the lane the gust
> actually reached (red for a cannon), every zephyr it wakes flashes a ring
> just before its own gust plays, and the tiles slide on their gust's beat
> rather than all at once. A chain that turns three corners is now a sequence
> you watch turn three corners. Tiles moving on a delayed beat are drawn
> sitting at their origin until it arrives, so nothing blinks out of the world.


> **Eighteenth pass: the drawn line.**
>
> Everything in art.js is machine geometry — arcs and rects, every edge dead
> straight — and a sixteenth-century plate has no straight lines in it. Redrawing
> two thousand path calls with hand-wobble would be a rewrite that never ends,
> so the wobble is applied to the PICTURE instead: `ink.js` runs a rendered
> sprite through a smooth, seeded value-noise displacement field, which bends
> every edge in the image at once — outlines, hatching, roofs, breath-cones —
> exactly the way a nib wanders. It runs once per cached sprite (chart palette
> only), so the per-frame cost is zero; the preview and claim canvases get the
> same pass on their event-driven redraws, and the contact sheet applies it too,
> because the sheet has to show what the game shows. Amplitude ~1.5% of the
> tile, wavelength ~9%: a steady hand, not a crayon.
>
> **The cartouche.** The panel header sits in an engraved title-plate now — a
> double rule, four corner volutes, a diamond-and-scroll fleuron — drawn as
> inline SVG in the stylesheet, the way every chart in the references frames
> its title.
>
> **And the storm accelerates.** The first gusts of a chain take their full
> 650ms beat; each later one comes 90ms sooner, floored at 340ms, so a six-gust
> storm reads as weather picking up pace rather than a queue. Two fixes that
> fell out of watching it: a tile waiting for its beat is drawn SOLID at its
> origin (the fly-in fade was for tiles arriving from the panel, and a
> mid-board ghost read as a bug), and it stays flat while it waits, rising only
> mid-flight.


> **Nineteenth pass: the line learns the difference between a meadow and a wall.**
>
> Four corrections from the first session played on the drawn line, all of them
> the kind you only find by looking:
>
> - **The effect vanished at the closest zoom.** Max zoom is 320 CSS px, and at
>   a device-pixel ratio of 2 that outruns the sprite cache's 512px ceiling —
>   past the last bucket the renderer falls back to clean vectors, so the
>   hand-drawn line silently disappeared exactly where you were looking
>   closest. Buckets now run to 1024.
> - **The wobble calmed down** — amplitude 1.5% of the tile to 0.9%, wavelength
>   a third longer.
> - **Calculated shading is gone from the chart.** The three shading channels —
>   sunward wash, shaded face, every cast drop-shadow — go fully transparent on
>   the chart palette (the inline hard-coded shadow colours in art.js now route
>   through `THEME.cast` so the palette controls all of them), the star
>   people lose their sheen gradient, and the Balena becomes a woodcut
>   sea-monster: flat wash, ink line, pale belly, no shadow. A print has no
>   sun. Any future shading gets DRAWN — hatching or stipple — not computed.
> - **Architecture stands straight.** A wobbled building reads as melting, so
>   sprites render in two passes: the GROUND — country, roads, spheres, the
>   wind-heads — drawn and gently bent, then the ARCHITECTURE drawn straight
>   over it, then a whisper of short-wavelength, sub-pixel TOOTH over
>   everything. The tooth is the other facet of a drawn line besides wander:
>   a straight line stays straight, but its edge takes the grain of the paper
>   the way ink does. Displacement sampling went bilinear at the same time —
>   nearest-neighbour turned every bent edge into a staircase that read as
>   chewed rather than drawn.


> **Twentieth pass: the design book, and a console to read it with.**
>
> Every visual constant in the game was a literal buried three files deep,
> tuned by guesswork and rediscovered by grepping — the foxing table in
> render.js, the wobble amplitude in ink.js, the storm beat in soffiando.js, the
> chart palette in theme.js, the parchment variables in style.css. They are now
> ONE table in `src/design.js`: 56 entries, each with a name, a type, a range,
> a default and a sentence saying what it does.
>
> `src/designer.js` generates a control for every entry straight from that
> table — slider for a number, swatch for a colour, the note underneath — so
> **adding a tunable is one line and it turns up in the console with its own
> documentation.** Shift+D opens it. Export writes only the differences from
> the defaults, which is a small readable JSON you can paste into a
> conversation as readily as drop in a folder; `assets/design.json`, if
> committed, is loaded at boot and becomes the baseline for everyone. Import
> takes one back, Reset returns to the book, and the session is remembered in
> localStorage so a look survives a reload while you are still deciding.
>
> The contract that makes it work is one line long and worth stating because it
> is the thing that breaks: **read at use, never at module load.** A value
> cached in a `const` at import time cannot be tuned, which is exactly the
> problem the book exists to end. Changing anything drops the sprite cache
> (tiles bake the palette AND the hand-drawn line into a bitmap), forces the
> palette to rebuild, and repaints the previews — paid on drag, not per frame.
>
> The storm's pacing got its dials at the same time and the shape they wanted
> turned out to be a DECAY: beats shorten as a chain goes on, because by the
> third corner you have understood the shape and only want to see where it ends
> up. 650ms, ×0.82 a beat, never below 220.


> **Twenty-first pass: measuring the islands, and three bugs they were hiding.**
>
> Soffiando became the primary game (see `INTENT.md`), and the brief is
> islands: make them with the wind, get followers out to them by more than one
> route, score them. So the archipelago was instrumented, every arrival and
> departure attributed to its cause, across about 1,500 bot games. The full
> write-up is [`docs/SOFFIANDO-ISLANDS.md`](docs/SOFFIANDO-ISLANDS.md); the
> short version is that islands are already 45% of the points and almost none
> of the ways of reaching one were ever happening.
>
> - **The island rule counted anybody's follower.** One rival stranded on a
>   rock opened it to the whole table: 2.5 followers a game at two players and
>   5.8 at three walked in on somebody else's route. It counts yours now.
> - **The walk was unreachable.** It opened inside `afterPlace`, which then
>   told the host the next phase was the follower step, and the host
>   overwrote it. Twenty-five walks offered in twelve games, none taken by
>   anybody. With that fixed and the bot taught to walk, walking is
>   immediately the commonest deliberate route onto an island, at 2.2 a game.
> - **A full log froze the bot.** The log keeps 80 lines and the bot's
>   "did anything happen" check read its length, which stops moving once it
>   is full. `game.said` counts every line ever written instead.
>
> And a measurement bug with a long shadow: the trainer's income breakdown
> counted the payments the bot makes while *imagining* a sphere, and came out
> 5.7 times the real income. That is how the eleventh pass read 317 points a
> game from green off games whose mean score was 196. The trained weights
> stand (the trainer selects on wins), but the per-colour income figures in
> the eleventh and twelfth passes do not. The real split is farms 46%, roads
> 19%, cities 13%, temples 9%, everything else 12%.


> **Twenty-second pass: the cloud kingdom in pixels.**
>
> Timothy asked for Soffiando's tiles in the hand he draws Composer's Key in:
> a 51 x 51 grid, line work at 3 px for structure and 2 px for ornament, a
> slow wobble on every stroke, open spirals that grow out of the end of a
> stalk, hard pixels, and this time in colour, for a swirly kingdom in the
> clouds. Composer's Key's art skill had already turned his style into
> measured rules (its `references/style-card.md`), so this pass followed them
> rather than guessing, and ported its pen.
>
> **`src/pixel.js` draws every tile, the sky and the coastlines.** Each colour
> is one layer, drawn white, thresholded to hard pixels and tinted, which is
> how Unity tints a white sprite and why no edge ever gets a blended colour.
> The ground is drawn once and turned by moving pixels, not resampling them;
> the BUILDINGS are then stood upright on the turned ground, because a house
> drawn front on and turned with its tile lies on its side and reads as an
> arrow. Every connector is fixed (a road crosses its edge on columns 21 to
> 29, a half-sphere is centred on its edge, a city covers its side corner to
> corner as shape.js already insists), so a run of tiles is one picture.
>
> Three things on the board are new, and all three are about islands. The
> **sky** is pixel too, in 51 px squares with a dot at every grid corner,
> which is how you count a wind's lane. Every tile edge facing open sky gets a
> **coast**, a bank of cloud standing off it, heavier underneath because a
> floating island is held up from below. And the coast is **warm on an island
> and cool on the mainland**, which says the rule you most need to know
> (you may not build there unless you stand there) in the picture rather than
> in the dashed rim it replaces.
>
> Two lessons from the contact sheet, both already in the Composer's Key style
> card and both learned again anyway. A spiral under about r 4.5 at 2 px fills
> in to a solid teardrop, so the curls are open hooks: one turn, ending at
> half their radius, each turning AWAY from the middle of its fan (turned
> inward, a curl winds back over its own stalk). And below ten pixels a path
> stops being a drawing: thresholded houses came out as hearts and mushrooms,
> so houses and towers are placed by hand, a pixel at a time.
>
> `node tools/pixel.mjs` renders the sheet (every tile at 6x, all four turns,
> and at play size) and a small assembled board.
>
> **Then the figures, and the corners.** The followers and the Balena came
> onto the grid too. A follower is a 25 px star person in its player's colour
> inside an ink line, lit at its edges a whole pixel at a time, with a face;
> a farmer is the same sprite turned a quarter. Every follower in the game
> goes through `drawMeeple`, so one switch there covers the board, the claim
> panel and a follower hopping across the board. The whale is a sky whale a
> little wider than its square, pale-bellied, breathing a curl of cloud, and
> it bobs by whole sprite pixels with a two-frame tail, because a pixel sprite
> that slides by fractions of a pixel stops looking like pixels.
>
> Timothy spotted the coasts stepping at every outside corner. Each strip ends
> in half a billow for the next strip to finish, and at an outside corner
> there is no next strip, so two half-billows ended flat against each other.
> Those corners get a whole billow now, and every coast is laid in three
> passes (all the outlines, then all the cloud, then the curls) so billows
> from different strips merge instead of one outline landing on the next
> one's cloud. The panel is still parchment.


> **Twenty-third pass: cities become districts, walls stand up to the wind.**
>
> Timothy's rules of 2026-10-24, all of them built (his words are in
> `INTENT.md`):
>
> - **The Balena is out of the default rules.** `options.balena` still plays
>   it; without it there is no whale, no button and no line in the panel.
> - **Cities are districts.** Every city tile is one whole square of one
>   kind (garden, temple, residential, industrial, trade), open on the sides
>   its city runs on through and walled on the rest. Twenty-five new tiles,
>   five shapes of each kind; the four sfera "x" tiles and the turbine
>   corner became districts too, and the base set's multi-sided cities are
>   no longer dealt. The old city caps are **flat walls** now, on the tile
>   across the seam, and a wall is not somewhere you can stand.
> - **Walls stand up to the wind.** A tile with a wall square across a gust
>   cannot be pushed by it; one running along the wall moves it. The rule is
>   a `pinned` hook the mode hands `storm`, so the wind engine still knows
>   nothing about cities, and the same test stops a whole island drifting if
>   any of it is pinned. `wallSides` lives in `tiles.js` so the rules and
>   the art read the same walls.
> - **One wrong edge and a blown tile falls.** `fitsSomething` became
>   `fitsAll`, and the Palazzo's tow checks it too.
> - **A follower blown off a ledge keeps flying** downwind until it lands on
>   country. Wind arrivals on islands went from 0.3 a game to 1.4.
>
> **The city scoring was measured before it was chosen.** The first version
> took "compounding levels" literally: a point a district, times 1, 2, 3, 5
> or 8 for one to five kinds, doubled when walled. Thirty bot games a side
> against `main`:
>
> | scoring | mean score | cities' share |
> |---|---|---|
> | `main` (the old cities) | 101 | 13% |
> | districts × 1/2/3/5/8 | 174 | 62% |
> | districts × 1/1/2/3/5 | 121 | 47% |
> | half the districts × 1/2/3/5/8 | 115 | 42% |
> | **districts + 0/1/3/6/10** | **105** | **35%** |
>
> The multiplier made the whole game about cities and ran scores up by
> seventy percent. The one that shipped pays a point a district plus a
> variety bonus that grows by one more with every new kind, still doubled
> when walled: totals stay where they were, cities are the second income
> after farms (39%), and a five-kind city pays three times what a five-tile
> city of one kind does. `VARIETY` in the mode is the table, if the
> multiplier is wanted back. Gusts per game fell from 69 to 48 and tiles
> lost rose from 8.6 to 11.1: walls pin, and one wrong edge is now enough to
> fall.
>
> **The art.** Each district is its own colour and texture: gardens green
> with trees, flower beds and a hedge curl; the temple quarter gold
> flagstones with a columned temple, obelisks and a statue; homes the old
> pink plaster with houses and a manor; the works brick, with a sawtooth
> factory, a smoking stack and a shed; the market warm cobbles with striped
> stalls, crates and barrels. Buildings are hand-placed sprites stood upright
> after the turn and now drawn back to front, so a house lower down the tile
> hides the foot of one behind it. A **wall** is a crenellated band flat
> along the edge, teeth facing away from the city, half a pier at each end so
> two tiles make one across a seam, and a round pink tower where two walls
> meet. **Crossroads are towns**: a cobbled round square with a fountain,
> well, statue, maypole, tree or pair of lamps in it, and houses, stalls,
> hay and trees in the corners, drawn one of eight ways by the tile's place
> in the order of play (`cell.seq`, passed as `look`), so two crossroads on
> one board are rarely the same town. The tile in hand is drawn as the town
> it will become.


> **Twenty-fourth pass: a cloud each, an edge to the sky, and no lone walls.**
>
> Four more of Timothy's, the same day (his words are in `INTENT.md`):
>
> - **Every player has a cloud.** A whole cloud the size of a tile, with a
>   face, cheeks in its player's colour, breathing a stream of wind curls the
>   way it faces. It starts in hand. Instead of a follower you may set it
>   down on open sky beside the country, facing any way (R turns it), and it
>   blows as it lands. To the wind engine it is a **spirit**: a zephyr that
>   stands on a square instead of a tile (`spirits` in `gust` and `storm`).
>   A gust reaching one that blows its way is absorbed and hardens past it;
>   one that blows any other way is woken and the storm turns down its lane,
>   a power harder; and its own gust is hardened by the zephyrs it crosses.
>   A storm a cloud starts carries that cloud's spirit, so it can never wake
>   itself. The wind never moves a cloud, and tiles slide under one as under
>   the sky. Two decisions that were mine: you choose the facing each time
>   you set it down, and it may only be set down beside the country, since a
>   cloud further out in the same lane blows exactly the same country.
> - **The map is 16 x 16**, `bounds` on the spec, one off the middle because
>   the board is even. Outside it is the aether, deep and starry, and the
>   squares of it facing the map carry the border. A tile the wind carries
>   over the edge is **gone for good** (`why: 'aether'`): not back on the
>   deck, not caught and thrown back. A cannon fired at nothing goes over the
>   edge now too. And testing it found an old bug: a gust whose ONLY effect
>   was to lose tiles returned before its losses were handled, so a cannon
>   that fired its loose end at nothing never put the tile back on the deck.
> - **No lone walls, for now.** Every tile whose wall is the point of it is
>   out of the pool (plain walls, two walls, a wall over a road, the walled
>   town, the tower turbine); the sfera halves and the winds that carried a
>   wall are dealt as their twins without one, so there are as many spheres
>   and zephyrs as before. The base set tops the deck back up to 112.
>   `options.capWalls` deals them all again.
> - **The Abbazia is drawn walled on all four sides**, with a tower in each
>   corner, like a district. Only drawn: it is still a cap, not a city, and
>   its walls do not pin it.
>
> Thirty bot games a side, two players:
>
> | | before | edge, no lone walls | and the clouds |
> |---|---|---|---|
> | tiles on the board at the end | 84 | 77 | 65 |
> | tiles blown off the map a game | 0 | 9.5 | 15.7 |
> | gusts a game | 49 | 44 | 84 |
> | clouds set down / woken a game | | | 20 / 13 |
> | spheres closed a game | 3.3 | 3.1 | 2.5 |
> | walled share of city payouts | 17% | 10% | 9% |
> | mean score | 105 | 103 | 105 |
>
> The clouds nearly double the weather: the bot sets its cloud down about
> one turn in four and other storms wake a cloud thirteen times a game. The
> edge takes ten tiles a game on its own and sixteen with the clouds, so the
> board ends a quarter smaller. Without lone walls a city is harder to close,
> and walled cities fall from 17% of city payouts to 10%. Scores did not
> move. The bot's cloud is priced by the same `gustValue` it uses for a
> zephyr in hand (`bestCloud`), and it blows it when nothing is worth
> claiming or when the gust is worth four times the bar.


> **Twenty-fifth pass: the rulebook.**
>
> Timothy had lost track of the rules (2026-10-25), so Soffiando now keeps a
> rulebook the way Grove Chess does: 66 numbered rules in plain words in
> `src/modes/soffiando-rulebook.js`, each with a test that plays it on the
> engine (`tools/soffiando-rulebook.mjs`, run by the harness), each saying
> where it came from, and a page built from it to read on a phone. Faults
> injected into a copy of the engine (fallen tiles to the bottom, variety as
> a multiplier, one matching edge enough, walls that do not pin, no map edge,
> clouds that are not zephyrs, followers kept when paid, red doubled
> everywhere) were each caught by the rule they break.
>
> Writing it down found four things the docs had wrong:
>
> - **Catch and throw was not throwing the tile back.** The sixteenth pass
>   put fallen tiles "on top of the deck" so the catch lays that very tile,
>   but the code still put them on the bottom, as the eighth pass had: the
>   extra tile was a random one. Fixed; the deck is drawn from its end.
> - **The Palazzo tows itself.** Blown off the mainland it is an island like
>   any other, so its own tow moves it a second square. Written into rule 42
>   as it plays; whether it should is Timothy's call.
> - **A windmill pays whoever holds its feature after the gust**, so a holder
>   standing on the mill in the gust's lane has been blown off it and is not
>   paid. Written into rule 24.
> - **With lone walls out, yellow's city bonus is almost gone**: a road runs
>   into a city only on a tile carrying both, and the Palazzo is now the only
>   such tile. Written into rule 49.
>
> And three stale lines: lying flat had not paid "the lower rate" since
> districts, a city blown open costs a point a district rather than a tile,
> and the walk is offered for any feature a sphere pays, not only a finished
> one.
>
> **Twenty-sixth pass: 72 tiles, a map that wraps, gates in the walls.**
>
> Timothy, 2026-10-25: "make sure we stick to 72 tiles, and add to the
> artifact a list of all our tiles, and any extra, and toggle for them all";
> "i need the ability to comment on rules to then save changes to them";
> "farmland can now be placed against a city wall, as well as roads, as if
> the road is running straight from the middle of the castle wall"; "map
> needs to be 17x17 in order to allow the palazzo to be perfectly in the
> middle"; "instead of flying off the side of the world, tiles that are
> pushed off the map appear on the other side pac-man style, still
> connected".
>
> - **The deck is a list** (`src/modes/soffiando-deck.js`): 72 tiles, each
>   named and counted, every other tile an extra at 0. Which 72 was Claude's
>   call: every sfera half (the spheres are all the scoring, and a shorter
>   game needs as many), an end, a corner and a through-piece of each
>   district kind, a quarter of the deck weather with every special wind,
>   and the plain country cut. `options.deck` changes counts by tile;
>   `capWalls` is gone, since the list says which walls are dealt.
> - **The map is 17 by 17**, the Palazzo in the very middle, and **it wraps**
>   (`Board`'s `wrap`): every lookup folds the square back onto the map, so
>   the east edge's tiles are the west edge's neighbours for laying, joining,
>   islands and the wind alike. An island across the seam is one island and
>   moves as one (`Board.shiftAll`, because it has no far end to move
>   first). Past each edge the board draws a faint copy of the far edge.
> - **A lane still stops at the edge.** Claude first had the wind go on
>   round the world to its zephyr's back; measured over twelve bot games
>   that was 152 gusts and 35 falls a game against main's 102 and 33.
>   Stopping the lane at the edge and letting only what it pushes, fires or
>   blows cross the seam gave 100 and 19. Cannon shots and blown followers
>   do go round, and always come down: a shot at nothing meets its own
>   cannon's back.
> - **Walls stand on the edge**, with an edge letter of their own (`WALL`,
>   `#`): a wall meets farmland, a road (which it closes, at a gate drawn
>   by the renderer) or another wall. District tiles lost the strip of
>   farmland that ran under their walls and joined the farms on both sides
>   of a city through it. Yellow pays a road for the city behind its gate.
> - **The rulebook page takes changes.** Each rule has a comment, new words
>   and "take it out"; each part has "suggest a new rule"; each tile has a
>   toggle and a count, with the deck's total against 72. They are kept in
>   the artifact's database (`book/changes`), read and built when Timothy
>   says "apply the Soffiando Rulebook".
>
> | twelve bot games, two players | main | this pass |
> |---|---|---|
> | tiles laid | 96 (the backstop) | 91 (the deck runs out) |
> | gusts | 102 | 100 |
> | tiles fallen | 33 | 19 |
> | tiles lost off the map | 17 | 0 |
> | spheres closed | 1.5 | 1.8 |
> | islands at the end | 6.5 | 6.8 |
> | roads paid for a city | 0.6 | 1.8 |
> | score a player | 76 | 72 |
>
> Rules 3, 4, 6, 17, 30, 34, 37, 42, 49 and 56 changed; 67 (the map wraps)
> and 68 (walls and gates) are new; 33 (blown off the edge, gone) is
> retired.
>
> **Twenty-seventh pass: a stick in the cloud's place, and what no longer
> fits moves on.**
>
> Timothy, 2026-10-26: "when I make the physical game, being like an actual
> little like stick that you use to push tiles ... you're going to be able to
> push like entire lanes of tiles, which could be really interesting. But I
> also want to still somehow make it so that it's possible for islands to
> form really often." Claude offered three ways (the stick as a knife at a
> seam of your choosing; cracks instead of falls; anchors that split a
> push) and he chose the first two, "yea i like one and two". Built first as
> two switches and measured (below); then "we need to weave these rules into
> the actual game, not as toggles", and: "Instead of the tiles that crack
> falling ... into nowhere land, if there's room for that tile to move, then
> you can basically move the tile one space away [of] your choice so that it
> is no longer mismatched with anything. If it is completely surrounded by
> tiles, then yes, it still falls into nowhere land." Asked, he chose that it
> must move when it can, and that one with room but no square beside it that
> fits "keeps going".
>
> - **Pushing joins; separating makes islands.** A row of touching tiles in
>   front of a stick goes as one train, which presses country together. Two
>   things separate it: a SPLIT, where part of a lane moves and the part
>   behind stays, and SHEAR, a lane sliding past the lanes beside it so
>   every tile in it meets a new neighbour and most of those edges disagree.
>   The wind's loose-end rule was already a stick in disguise: count the
>   power back from the gap, put the stick in the seam there, push.
> - **The stick** (rules 70 and 71) takes the cloud's place (rules 55 to 58
>   retired): instead of claiming, once a turn, against any tile and side,
>   the train in front of it (to the first gap, round the seam too) goes a
>   square, three tiles at most (`STICK_MOST`). Not wind: no zephyrs, no
>   windmills, no followers carried but its riders, no tow. Walls across it
>   hold it. In the engine, `trainOf` and `shove` in `src/wind.js`.
> - **What no longer fits moves on** (rule 31, which was "it falls"): a tile
>   the wind, the Palazzo or a stick moved that meets a neighbour it does not
>   match waits for the player whose turn it is to pick a way, and slides
>   that way to the first empty square where every edge meets (or nothing is
>   beside it). It cannot pass through a tile; with one way it just goes;
>   only one with every way blocked falls. It happens before anything else:
>   the follower step, a walk a sphere opened, the end of a push's turn all
>   wait for it (the `astray` phase; `resolveAstray`, `moveOn`, `fallLoose`).
> - **Until then the seam joins nothing** (rule 69; `Board.cracks`,
>   `Board.seamHolds`): no feature, field or country across an edge that
>   does not meet, so a loose tile is not the mainland's while it waits.
> - **The bot** weighs a push by making it and taking it back (`tryPush`,
>   `holding`), with what no longer fits moved on the nearest way; and it
>   chooses where a loose tile goes the same way (`botMust`, which every
>   level answers, since the rules force the choice).
> - **The Game panel shows a mode's own switches** (`spec.switches`); in
>   Soffiando only the Balena is one now.
>
> As switches first, twelve bot games a setting, two players:
>
> | | main | cracks | stick | stick + cracks |
> |---|---|---|---|---|
> | islands on the board, on average | 3.3 | 3.6 | 4.4 | 4.1 |
> | islands at the end | 5.3 | 6.5 | 9.0 | 8.6 |
> | tiles off the mainland at the end | 17.8 | 21.3 | 21.0 | 20.7 |
> | tiles fallen | 18.4 | 0 | 37.7 | 0 |
> | spheres closed | 4.8 | 4.1 | 3.3 | 2.7 |
> | score a player | 120 | 128 | 69 | 71 |
>
> How heavy a train may be, with cracks: islands on average 3.9 at one
> tile, 4.6 at two, 4.1 at three, 4.2 at five, 4.4 for a whole lane; tiles
> off the mainland at the end 16.9, 26.2, 20.7, 20.2, 30.3. A stick that
> pushes whole lanes does not stop islands forming; the limit decides how
> big they are, hardly how many.
>
> And as the game now plays, the stick in the cloud's place and what no
> longer fits moving on, against main (twelve bot games each):
>
> | | main | this pass |
> |---|---|---|
> | islands on the board, on average | 3.3 | 5.0 |
> | …of three tiles or more | 0.9 | 1.2 |
> | islands at the end | 5.3 | 8.6 |
> | tiles off the mainland at the end | 17.8 | 23.6 |
> | tiles fallen | 18.4 | 5.2 |
> | tiles that moved on | 0 | 18.8 |
> | clouds or pushes | 20.9 | 43.8 |
> | claims | 36.4 | 23.6 |
> | spheres closed | 4.8 | 3.1 |
> | score a player | 120 | 79 |
>
> Half again as many islands on the board, and a tile that no longer fits
> nearly always finds somewhere to go: four falls in a game where there were
> eighteen. What it costs is the same as the switches showed: the bots use
> the stick about every other turn, mostly to put their own followers out on
> an island, so they claim less, fewer spheres close and they score two
> thirds as much. Whether people push that often, and whether the stick
> wants a cost, is for the table to say.
>
> Rules 8, 9, 31 and 42 changed; 69 (a loose seam joins nothing), 70 (the
> stick) and 71 (a push is not wind) are new; 55 to 58 (the cloud) are
> retired.
>
> **Twenty-eighth pass: towers, the blow every turn, the sun and the black
> hole.**
>
> Timothy, 2026-10-27, a list he called "crazy changes, but i want to try
> them". Asked four things, he chose: a zephyr tile pushes only in your
> chain; a road or city nobody holds pays its closer on the spot; red pays
> the Abbazias' neighbourhoods; the sun fires every colour and the black
> hole swallows the ring round it.
>
> - **The blow** (rules 70, 72 to 75): every turn ends with one, after the
>   follower step (`holdTurn`, the `blow` phase, `blowAt`). Against any
>   tile, any side; the run in front to the first gap goes a square if it is
>   no longer than the PUSH POWER, 1 and 1 an Abbazia on the board. A zephyr
>   tile it pushes pushes in its turn at its own push plus yours, and chains
>   (`blow` in `src/wind.js`); a cannon fires. Too heavy, or a tower in it:
>   no tile moves, the followers it reaches go a square. The old storm (loose
>   ends, absorbing, waking, whole islands) is retired from the mode; the
>   engine still has it for other modes.
> - **Towers hold tiles, walls hold followers** (rules 22, 75): a tower is
>   never pushed; a walled tile is, but no follower crosses a wall.
> - **Towers** (sferas until now; rules 43, 44): a half meets only its own
>   colour (`edgeLetter`, `seamJoins` in tiles.js), and a tower fires its
>   colour once. **The sun and the black hole** (rules 76 to 78): four
>   quarters each, a 2x2 whose edges meet only their mirror.
> - **Closing what nobody holds pays the closer** (rule 79, `payCloser`).
> - **Followers**: five each; an open road or city may be joined, by
>   anybody, yourself too (`mayShare`, a host hook), a closed one never.
> - **Red** pays each Abbazia a point a tile round it to whoever has most
>   followers there; temples and temple districts are Abbazias (eleven).
>   **Blue** adds 2 a garden. **The Plaza** replaces the Palazzo and tows
>   nothing; islands no longer move whole.
> - **The page**: tower, sun, black hole and Plaza art; the move-on slides
>   after the push it follows, with a ring first, and the slides' veil was
>   keyed by a square's middle and hid nothing (every wind-moved tile stood
>   at its new square while it slid); settings, rules and log folded away;
>   a tile list with what is still to come.
>
> What it plays like, bots, two players, 24 games:
>
> | | last pass | this pass |
> |---|---|---|
> | score a player | 79 | 96 |
> | towers (spheres) closed | 3.1 | 1.6 |
> | claims | 23.6 | 14.3 |
> | tiles that moved on | 18.8 | 22.1 |
> | tiles fallen | 5.2 | 6.4 |
> | islands at the end | 8.6 | 11.0 |
>
> Where the points come from: closing roads and cities nobody holds 48%;
> red at the end of the game 23%, and during it 5%; the archipelago 7%;
> blue at the end 7%, green at the end 5%; everything else 1 or 2% each.
> Three players: 42%, red 35% all told.
>
> Why: **the towers hardly close.** A half meets only its own colour and no
> push moves it, so its partner has to be drawn and laid exactly against
> it: about 4.8 draws a game could close one, and the bots take 1.4 (the
> others would pay a rival more). 13 of the 16 halves are still unpaired at
> the end; the sun never formed in 24 games, the black hole once. With so
> few towers, followers rarely come home: in hand, 2.8 of 5 early, 0.8 by
> the middle, 0.3 late. So most of what closes from the middle on has
> nobody in it, and pays whoever closes it. Push power climbs 2.4 early,
> 6.1 mid, 10.1 late; a blow is too heavy 16% of the time.
>
> Rules 1 to 4, 6, 8 to 10, 13, 14, 17, 20, 22 to 24, 27 to 31, 35, 38,
> 43, 44, 46, 48, 50 to 52, 66, 67 and 70 changed; 72 to 79 are new; 18,
> 19, 21, 25, 26, 36, 42 and 71 retired.
>
> **Twenty-ninth pass: two faces, halves that blow, both big towers every
> game.**
>
> Timothy, later on 2026-10-27: "let a blow move tower halves. also make it
> so you must place a sun or black hole attached correctly to another, so
> there completion is inevitable. - also, much larger change make tiles
> double sided, and you choose what side to play when you place them."
> Asked, he chose opposites for the backs and quarters that always fit.
> Then, the same evening: "there has to be eight tiles becuase there needs
> to be the choice of what to build and both need to be present by the end
> of the game ... if a sun is already made then you have to make a black
> hole, and vice versa", and "the sun and black hole tiles should have
> castle walls on the field sides so they can be placed sort of no matter
> what".
>
> - **Two faces** (rules 3, 5, 80): 72 tiles, every one `front|back` in the
>   deck list. 37 districts back onto a road of their shape (a dead end,
>   `Kde`, is new: the `roads` group's `Rb` has no field and Adventure deals
>   it), 16 tower halves onto a zephyr or a cannon, 11 Abbazias onto a
>   windmill, a flying machine or a windvane, and eight tiles carry a sun
>   quarter on one face and a black hole quarter on the other. The host
>   keeps the key of the tile in hand (`tileKey`) and of every tile laid
>   (`cell.key`), so one that falls or is swallowed goes back two-faced; a
>   tile whose front fits nowhere is dealt back up (`offer`), and only one
>   that fits nowhere either way is set aside. The page shows the back small
>   under the hand (a tap turns it over, as F does), names it, and lists
>   both faces.
> - **Tower halves blow** (rules 44, 75): only a quarter of a big tower
>   holds a push still, so a push can close a tower; the bot prices a blow's
>   closings (`tryBlow`).
> - **Both big towers, each sure to close** (rules 6, 7, 74, 76, 78, 81,
>   and 31): a quarter's outer sides are walled, drawn as the Abbazia's are,
>   and like the Abbazia's take anything (`capOut`; a plain wall would
>   refuse an open city). The first quarter decides which big tower comes
>   first, and where; the rest of its 2x2 is kept (`keptFor`): nothing else
>   laid there (`judgeBig`, the board's new `judge` hook in `canPlace`),
>   nothing pushed, fired (`keepOut` in `blow`) or moved on into it. The
>   other three go only into it, turned to face in, touching a quarter,
>   wherever it is. Then the next quarter must begin the other one
>   (`bigTowers`). The black hole never swallows a sun quarter.
> - A sunken tile under the tide option could be offered to lie flat in,
>   pay red or take the whale (the tide's earlier bug, found again by the
>   harness once its driver turned tiles over at random); fixed the same way.
>
> What it plays like, bots, two players, 24 games:
>
> | | last pass | this pass |
> |---|---|---|
> | score a player | 96 | 95 |
> | towers closed | 1.6 | 2.5 |
> | of them sun and black hole | 0.04 | 2.0, both in every game |
> | claims | 14.3 | 20.1 |
> | tiles that moved on | 22.1 | 38.0 |
> | tiles fallen | 6.4 | 13.6 |
> | tiles swallowed | not measured | 4.9 |
> | islands at the end | 11.0 | 15.4 |
>
> **Both big towers closed in every game** (24 of 24, and 12 of 12 at three
> players). **No tower was ever closed by a push**: halves pushed out of
> line mostly move on, and two halves of one colour facing each other
> across one gap almost never happen. **Ordinary towers nearly vanished**,
> 0.5 a game (none at three players), because the bots lay the tower half
> 5.8 times a game out of 16 and the zephyr on its back 14.1: **78% of the
> tiles laid go back face up**, and the face they want is the road. Only
> 5.1 districts are laid a game, of 37 tiles that carry one, so blue pays
> about 1%. A road is easy to lay and easy to close, and closing one nobody
> holds pays on the spot: 53% of all points. The rest: green 15%, red 16%,
> the archipelago 6%, yellow 8%. Three players: 52% to closers, 64 a
> player.
>
> Rules 3, 5, 6, 7, 31, 44, 74, 75, 76 and 78 changed; 80 and 81 are new.
>
> **Thirtieth pass: two colours to a tower tile, zephyrs on the roads.**
>
> Timothy, 2026-10-28: "tiles that have towers on them should have
> different colored towers on the other side". Asked where the zephyrs on
> their backs should go, he chose that they ride on roads.
>
> - **Tower tiles** (rule 3): sixteen, a half on each face, two colours, the
>   same shape both sides (plain, road, district); every colour on eight
>   faces, every pair of colours on some tile. Laying one is choosing which
>   colour to build, and every tower tile goes down as a tower.
> - **Zephyrs ride on roads** (rules 3, 28): twelve of the 24 straights and
>   bends on a district's back carry a zephyr, a double zephyr or a cannon,
>   blowing across the road (the cannon bend, `Kgb`, came out of the
>   extras). The zephyrs with no road, among them every one that points more
>   than one way, are extras.
> - **The backstop waits for the big towers** (rule 63): it ended one game
>   in twelve with a big tower half made and its quarters still in the deck.
>   Now, at 96 laid, the quarters left come up next and the season ends
>   once they are down.
>
> Bots, two players, 24 games:
>
> | | last pass | this pass |
> |---|---|---|
> | score a player | 95 | 115 |
> | ordinary towers closed | 0.5 | 4.7 |
> | sun and black hole | 2.0 (23 games of 24) | 2.0 (every game) |
> | tower halves laid | 5.8 | 21.8 |
> | districts laid | 5.1 | 11.0 |
> | chain pushes | 73 | 44 |
> | claims | 20.1 | 24.6 |
> | islands at the end | 15.4 | 17.5 |
>
> Where the points come from: closing what nobody holds 45% (53% last
> pass); red 18%, green 13%, yellow 12%, blue 5%, the archipelago 5%,
> windmills 2%. Three players (12 games): closers 38%, red 27%.
>
> **What is hardly used**, a game:
> - **A closer paid again for the same road or city: 5.4 times, 29
>   points**, about a quarter of all closer pay. Closed things are blown
>   open about 50 times a game (`reopen`), and closing one again pays again;
>   a tower closes once (rule 44), a road or city does not.
> - **Joining a road or city somebody holds: 0.8** of 24.6 claims.
> - **Followers blown by a heavy blow: 1.1**; 10% of blows are too heavy.
> - **A city blown open costing its holder (rule 53): never** in 24 games.
> - **Windvane swings: 1.3; windmills: 2% of points**, 3.8 laid.
> - **The flying machine: 0.6 claims along a flight** of 3.4 laid.
> - **No tower has ever been closed by a push.**
> - The bots never lay a follower flat (rule 16) or lift one with a flying
>   machine (rule 62): they have no code for either, so that says nothing
>   about the rules.
> - Lost with the field zephyrs: chains that branch (a crosswind or compass
>   rose pushing down several lanes); chain pushes fell from 73 to 44.
>
> Rules 3, 28 and 63 changed.
>
> **Thirty-first pass: walls take anything, held Abbazias, no cutting,
> anchors, and a bot that learned.**
>
> Timothy, later on 2026-10-28, a list; asked four things, he chose the
> windmills, flying machines and windvanes on road and district faces, "a
> smattering of features" on the Abbazias' backs, "complete towers, and big
> tower quarters" as anchors, and how a held Abbazia pays.
>
> - **Walls take anything** (rules 6, 68), as an Abbazia's edge does, and cap
>   it: a city that runs into a wall is closed there (`edgesMeet`,
>   Board.link). **Lying flat is gone** (rule 16 retired; 8, 13). **Eight
>   followers** (rule 1). **Windmills pay 3** (rules 24, 59).
> - **Held Abbazias** (rules 10, 39, 48, 61): never claimed by laying one; a
>   follower flown onto an empty one (`flightTargets`, a claim with no
>   feature, which the host now takes) or blown onto it holds it, and red pays
>   the holder a point a tile round it and a point a follower round it
>   (`abbaziaPoints`). One nobody holds pays the neighbourhood as before.
> - **No cutting** (rule 70): your zephyr blows from open sky, never from
>   between two tiles (`openBehind`). **Anchors** (rules 74, 75): a big tower
>   quarter or a closed tower's half holds its lane still up to it, and what
>   is past it is pushed (`pushOnce`, `laneOf`); an anchor no longer makes a
>   push too heavy.
> - **The deck** (rule 3): windmills (four on roads, two windmill districts),
>   flying machines (three, at dead ends) and windvanes (two, on crossings)
>   on the road faces of district tiles; the Abbazias backed by roads and
>   districts of every shape.
> - **The bot**: knows a flight onto an Abbazia (`botTileClaim`) and a heavy
>   blow that lands its follower on one (`landingOf`), blows only from open
>   sky, and was RETRAINED by self-play (tools/train.mjs, 16 rounds): the new
>   weights beat the old in 75% of 60 games on unseen seeds, by 27 points.
>   Farms fell from 4 to 1.2. A second session found nothing better (47%).
> - The page: the board showed no follower targets at all while the claim
>   panel aimed at the tile just laid, so a flying machine's targets along its
>   flight could not be clicked; it shows them now.
>
> Where the points come from, the trained bots, two players, 30 games (score
> 206 a player): **closing a city nobody holds 48%**, blue 27%, closing a
> road 15%, red 13% (2% of it held Abbazias), windmills 5%, yellow 3%, the
> archipelago 2%, green 1%, and **cities blown open cost their holders
> 14%**. By what paid it: closing, on the spot, 62%; towers 19%; the sun 16%;
> the end 11%; windmills 5%. Three players (16 games, 111 a player) and four
> (12 games, 94) the same within a few points.
>
> **A third of the closer pay is paid again for something already paid** (6
> times a game, 79 points): closed things are blown open 60 to 67 times a
> game, and closing one again pays again. The trained bot lays the district
> face (44 a game; 5 the pass before) and the zephyr road almost never (2.7
> a game), so chains fell to 12 pushes and islands at the end to 5. Held
> Abbazias: 0.8 a game by a blow, 0.1 by a flight. Blows held by an anchor:
> 16 a game.
>
> Rules 1, 3, 6, 8, 10, 13, 24, 39, 48, 59, 61, 68, 70, 74 and 75 changed; 16
> retired.
>
> **Thirty-second pass: a city pays nobody for closing; flying machines on
> every kind of tile.**
>
> Timothy, 2026-10-28: "ok let's make cities not give points but closing,
> just like normal claiming rules and from towers", read as not BY closing:
> a city closed with nobody in it pays nobody, and a held one is paid by blue
> or the sun, as any claim is (rules 46, 79; `CLOSER_PAID`). Roads, which he
> did not name, still pay their closer. And "flying machines shouldn't be
> competing with district faces, they should be on all different kinds of
> tiles": new tiles with a machine in a field (`Kff`), on a road (`Kfr`), on
> a bend (`Kfb`) and in a garden or trade district end (`Kfg`, `Kft`); two
> district ends carry one on both faces, three Abbazias on their backs, and
> none is the back of a plain district (rule 3).
>
> The bot was trained again for the new scoring (20 rounds): the one
> challenger it took lost on unseen seeds (37.5% of 32), so the weights of
> the thirty-first pass stand.
>
> Trained bots, two players, 30 games (126 a player, 206 the pass before):
> blue 53%, red 27% (3% of it held Abbazias), closing a road 25%, windmills
> 10%, yellow 6%, the archipelago 3%, green 1%; **cities blown open cost
> their holders 24%**. By what paid it: the sun 31%, the end 29%, towers 29%,
> closing a road 25%, windmills 10%. Three players (16 games, 67 a player):
> blue 52%, red 33%, roads closed 27%, and blown-open cities **-32%**.
> Flying machines laid 2.6 a game (0.6 before), 0.7 claims along a flight and
> 0.2 Abbazias reached by one; Abbazias claimed by a blow 0.7. A closer paid
> again for the same road: 2.8 times, 8 points.
>
> Rules 3, 46 and 79 changed.
>
> **Thirty-third pass: move a follower; cities keep theirs; closing pays
> nobody; nobody's feature is joined.**
>
> Timothy, 2026-10-28, on what a city is for: "when you stay in a city ...
> you're risking the chance to score continuously from towers, but at risk of
> losing points because you're still in the city and the city could get
> opened. So you're kind of testing fate, because you could just leave the
> city if you wanted to." The rules emptied every feature a tower paid
> (rule 13), so nobody could stay; a city now keeps its followers and blue
> pays them every time it fires. Roads and farms still empty: no wind can
> open those, so staying in them would be income with no risk.
>
> The way out is the new move (rule 82): "instead of placing a meeple, you
> can move a meeple instead ... they can move one space for their turn. And
> if they move using a road, they can move all the way down the road." A
> square, or down a road on the tile it stands on (gaps crossed as a walk
> crosses them), never onto a figure or an Abbazia (asked: "only blown or
> flown"). It keeps what it held, takes what nobody holds, or stands holding
> nothing. Walls do not stop it, or a closed city could never be left. Two
> clicks, as the flying machine does (`striding`, `flightTargets`), and a
> follower picked up and not put down goes back (`settleStride`).
>
> Also: "you can't get points from a road that you don't own when you close
> it" (rule 79 retired, `CLOSER_PAID` gone); "towers score cities 1 point per
> tile, whether it's closed or open", the bonuses "only for completing the
> city and at the end when scored" (rule 52 retired, rules 51 and 65); and
> "we're revoking the rule that says that you can place meeple even on things
> already claimed by enemy meeple", asked: nobody's at all, yourself included
> (`freeToTake`, which claims, flights and moves all ask).
>
> The bot prices a move against its best claim by the board each leaves
> (`botStride`, `holding`). Trained again (20 rounds): the one challenger it
> took won 40.6% of 32 unseen games, so the weights stand, with `stride` at 1.
>
> **What it did to the points.** Bots, two players, 30 games, 126 a player:
> **red's Abbazia neighbourhoods 57%**, yellow 19%, windmills 10%, green 7%,
> the archipelago 4%, **blue 4%**, held Abbazias 1%, cities blown open -1%.
> Paid by the end 36%, the sun 32%, towers 23%, windmills 10%. Three players
> (16 games, 57 a player): red's neighbourhoods 49%, yellow 23%, windmills
> 11%, blue 7%, blown open -4%. The bots move 27 times a game at two players
> (16 off a road, 8.5 off a field, 1.5 out of an open city, **0.4 out of a
> closed one**) and 22 at three. With the move switched off in the bot (20
> games), red's neighbourhoods were 42% and blue 7%: followers staying on the
> board feed the neighbourhood majorities, and the move walks them there.
> The gamble the pass was for, staying in a closed city or walking out,
> hardly happens: a city pays 1 a district, so the bots hold few.
>
> Rules 8, 10, 13, 46, 51, 61 and 65 changed; 82 is new; 52 and 79 retired.
>
> **Thirty-fourth pass: green is the land, Abbazias are cloisters, and walls
> keep followers in.**
>
> Timothy, 2026-10-28: "make abbazzias only get points for adjacent squares
> like cloisters". Red now pays only the follower standing on an Abbazia, a
> point for every tile in the eight squares round it; one nobody holds pays
> nobody. That took away the neighbourhood majority that was 57% of all
> points in the pass before.
>
> "make it so meeple can move past walls, that have to have a road meet the
> wall to be able to move through them. this means cities with no roads
> attached them cannot leave that city that way": a move's square never
> crosses a city wall, on either tile, unless a road meets the wall there
> (`gateOpen`; a gate, rule 68).
>
> He asked what farmers score, and "is there any incentive still to make
> islands? Because that's a big part of this." Asked which reading he meant:
> "ok no more farmers actually. the green scoring from towers simply
> measures who has control of the landmass (who has the most meeple) a
> awards them with 5 points. this means you can get 5 points from even a
> tiny island." Green pays every piece of country, the mainland and each
> island, 5 to whoever has the most followers on it, holding anything or
> nothing, ties each in full, not doubled (`scoreLand`, `landHolders`). A
> field is held by nobody: no claim, flight, move or blown landing takes one
> (`freeToTake`, wind.js `landingFeature`).
>
> **Islands, before and after.** Before this pass, 55% of every point was
> already paid on an island (everything there pays double): 74% of yellow,
> 56% of red's neighbourhoods. After it, two players: 52% (green 66% of it
> on islands, yellow 60%); three players: 43%.
>
> **What it did to the points.** Bots, two players, 30 games, 93 a player
> (126 before): **green 38%**, yellow 32%, windmills 13%, **blue 11%**, the
> archipelago 6%, held Abbazias 5%, cities blown open -5%. Three players (16
> games, 51 a player): green 40%, yellow 29%, blue 17%, windmills 13%, red
> 6%, the archipelago 5%, cities blown open -10%. The bots move 11 times a
> game (27 before), nearly all off roads, and walk out of a closed city 0.03
> times a game. They lay an Abbazia face up 6.7 times a game (10.3 before):
> unheld, one pays nothing now, so its back is often the better face, and
> push power climbs more slowly.
>
> Trained again (20 rounds): two challengers taken, and the result beat the
> set before in 73% of 32 unseen games and 78% of 60, by 29 points (ahead 2
> to 5.9, land 0.57, road 1.57, its own windmills 10 to 6.1). With it, two
> players (30 games, 111 a player): yellow 36%, green 31% (75% of it on
> islands), windmills 16%, blue 11%, the archipelago 4%, held Abbazias 4%,
> cities blown open -3%; 54% of all points paid on islands, 11.4 islands
> standing at the end. Three players (16 games, 69 a player): yellow 35%,
> green 27%, windmills 16%, blue 14%, the archipelago 6%, red 5%; 32% on
> islands.
>
> Rules 10, 13, 39, 41, 44, 47, 48, 61 and 82 changed.
>
> **Thirty-fifth pass: an Abbazia on both faces, and why the bot lays roads.**
>
> Timothy, 2026-10-28: "the abbazias tiles should have abbazias on both
> sides" (rule 3). Their backs had been two roads, three flying machines and
> six districts; flying machines are now only on the two district ends.
>
> He asked why the bot does not play the city side of a tile. Measured: of
> a district/road tile, both faces fit 99% of the time, and the bot laid the
> district 16% of the time, by its own pricing about 10 points worse
> (median). It is right: priced as high as a road (the `city` weight raised
> to the road's), it laid districts 40% of the time and scored less, 99 a
> player against 106. An open city pays a point a district and a road a
> point a tile, but a road's follower comes home when it is paid and a
> city's stays, walled in and open to the wind's penalty; a city's bonuses
> wait for it to close, and a closed city takes no one; and the road faces
> carry the zephyrs, windmills and windvanes (a windmill road won 94% of the
> time). Twelve games each, two players, one rule changed:
>
> | change | district laid | blue | a player |
> |---|---|---|---|
> | none | 16% | 9% | 106 |
> | the kinds bonus for open cities too | 26% | 14% | 113 |
> | the bot pricing a district as a road | 40% | 24% | 99 |
> | 2 a garden for open cities too | 41% | 33% | 113 |
> | 2 a district for open cities | 54% | 45% | 115 |
> | every bonus for open cities too | 61% | 52% | 127 |
>
> **Thirty-sixth pass: nobody comes home, the keep, the residential district,
> the Calcolo, and a deck of one structure a tile.**
>
> Timothy, 2026-10-28, a list. "Followers no longer come back in general,
> even from roads" (rule 13; the walk, rule 14, retired with nothing left to
> start it). "Meeple can be blown over walls now, to allow for placement
> into/out of cities and abbazias", and "Meeple that are blown into cities
> can enter them even if there are enemy meeple there" (rules 22, 39; wind.js
> `blowFollower` lost its wall checks). Cities: "an extra 1 point per garden
> district open or closed", "a bonus 5p if they have at least one of every
> district closed", trade "2p extra for each road attached to the city,
> closed", and asked, 1 a district open and 2 closed (rule 51, `cityPoints`,
> `roadsAt`: a road attached is one meeting the city at a gate). The KEEP
> replaces the industrial district, "a tower that grows upwards": four pieces
> each (asked), put on any keep instead of claiming or moving, each doubling
> it, all lost when the wind moves its tile (rules 83, 84). The RESIDENTIAL
> district "allows you to place meeple there on your turn if you own that
> city, even if you already have meeple there" (rule 85, `homeTargets`). The
> CALCOLO, "a square stone that can be moved instead of blowing", one for the
> table, anywhere (asked): nothing is laid, pushed or moved on into its
> square (rules 86, 87, `shut`, `stoneAt`). "Both sides of all the tiles
> should generally have like the same type of structure": 19 district|district
> and 18 road|road tiles, "specials can be on city faces too" (zephyr
> districts `DIzg`, `DIzr`, `DLzk`, `DLzm`), and the cannon removed, asked
> (rule 30 retired).
>
> Bots, two players, 30 games, 116 a player: **green 34%, blue 30%**, yellow
> 23%, windmills 8%, held Abbazias 6%, the archipelago 6%, cities blown open
> -8%. Three players (16 games, 76 a player): green 33%, blue 32%, yellow
> 22%. Districts laid: 31.5 a game. 54% of points paid on islands at two
> players, 48% at three. The bots build 7.4 keep pieces a game and lose 6.5 of
> them to the wind; they move a follower 7.7 times a game, claim into their
> own residential district 0.4 times, and never set the Calcolo down: its bot
> rule (only when every blow costs it) is too cautious, and is a placeholder.
>
> Retrained after it (twenty rounds, six challengers taken): the new weights
> won 55% of 32 unseen games and 62.5% of 60 more, about 60% of the 92, and
> shipped. The bots now look much further ahead (`ahead` 5.9 to 17) and
> price roads lower (1.57 to 0.67). With them, two players (30 games, 110 a
> player): green 36%, blue 35%, yellow 21%, held Abbazias 9%, windmills 7%,
> the archipelago 5%, cities blown open -13%; 59% paid on islands; 7.5 keep
> pieces built a game and 6.2 lost. Three players (16 games, 67 a player):
> green 35%, blue 29%, yellow 24%. Claims run past sixteen a game (33 at two
> players) because a follower still comes home four ways the list did not
> touch: its tile falls (rule 34), the black hole swallows it, the wind
> carries it into open sky, or its player lifts it along a flight (rule 62).
>
> Then Timothy on the Calcolo: "The idea with the stone is that you can use
> it to move meeple on purpose, because it stops landmasses from moving, but
> not meeple. It can also be used to counter other things. If we could
> potentially retrain the AI to know how to use it, that'd be great." The
> rules already did that (rule 87: a push the stone stops blows its
> followers instead); the bot never did, because it only set the stone down
> when every blow cost it something, and a harmless blow was nearly always
> there. It now prices the stone two ways (`bestStone`): the AIM, each lane
> with followers on it tried with the stone past it, which is what a blow
> down it next turn would move; and the GUARD, the next player's likeliest
> blow stopped. Against the same bot never setting it down (60 games each):
> the guard trusted in full won 40%, at 0.3 52%; the aim alone won 67.5%, by
> 8 points. So the guard is off (`calcoloGuard` 0): the blow it foresees is
> foreseen before the next player lays a tile and claims, and is too often
> not the blow they make. Twenty rounds of training after it found nothing
> better (its best won 43.8% of 32 unseen games), so the measured weights
> stand.
>
> What it does to the game, two players, 30 games (104 a player): the stone
> goes down 18 times a game, stopped blows rise from 4 to 11 a game, and
> Abbazias claimed by a blown follower from 1.4 to 2.9. Blue 35%, green 28%,
> yellow 25%, held Abbazias 11%. And ISLANDS FALL: 34% of points paid on
> islands, from 59%, because every stone set down is a blow not made. That
> is for Timothy to weigh, since islands are "a big part of this".


**Question it answers:** is a small board you keep *editing* better than a big
one you keep *growing*?

**The hook.** ~40 tiles, a hand of three, and a board that never settles.
The main verb isn't placing, it's **lifting**.

**Core loop.** Each turn, either play a tile from your hand, or **lift one
already-placed tile and re-place it** anywhere legal, at any rotation. That's
it. The whole game is in what you're allowed to lift.

**The constraints that make it a game and not a fidget:**

- You can't lift an **anchored** tile — one with a citizen on it, one that's
  part of a completed feature, or one with something built on top.
- Lifting must leave the board **connected**. No orphaned islands. You feel
  this constantly; it's the best single rule in the mode.
- One lift per turn.

**Crystallisation.** Closing a feature turns its tiles to permanent land —
they're anchored forever and they score. Everything not yet crystallised is
still cloud.

**Drift.** At the end of each round, any tile touching fewer than two
neighbours evaporates. Cloud dissipates. Build compactly or lose the edges.
This is what stops the board from being a stable puzzle you solve at leisure,
and it's why the deck can be small — the board is constantly recycling.

So the arc is: a churning, rearrangeable cloudscape that you're racing to
convert into solid kingdom before it blows away.

**Engine work.** `Board.remove()` (see below), a connectivity check on
removal, a hand of tiles instead of a single draw, an `anchored` flag, and an
end-of-round drift pass. The removal primitive is the expensive bit and three
other modes want it.

**Risk.** Analysis paralysis — a rearrangeable board with a hand of options is
a big decision space. Mitigations in order of preference: limit lifts to tiles
*you* placed; then a turn timer; then a hand of two.

---

## 3. Sprawl — polyomino tiles

> **Built** — `src/modes/sprawl.js`, with pieces generated by search (`src/pieces.js`) so seams are valid by construction. First version sorted shapes biggest-first before filling, and the search succeeded on a tetromino *every single time* — a mode where every piece is four cells is much duller than the one intended. Choosing uniformly across shapes fixed it: roughly 15% dominoes, 30% trominoes, 55% tetrominoes.

**Question it answers:** does the board get more interesting when the *holes*
matter?

**The hook.** Pieces are 2–4 cells in tetromino shapes. Edge matching still
applies on every external edge, so a big piece has to satisfy several
neighbours at once — and once you've made a single-cell gap, almost nothing
fits in it.

That's the whole reason to build this: **denial becomes the primary strategy.**
In Classic, you never really block anyone. Here, you deliberately leave holes
where an opponent's city wanted to grow.

**The pressure valve.** A small supply of 1×1 filler tiles (say four per
player) that plug any hole regardless of matching. Scarce, so holes are
negotiable rather than permanent — and spending one is a real cost.

**Scoring twist.** Score **enclosed empty space**: seal a hole completely and
it becomes a courtyard/lake worth points to whoever closed it. That rewards
shape play directly instead of hoping it emerges.

**Engine work.** Lighter than it looks. A piece is
`{cells: [{dx, dy, typeId, rot}]}`; legality is "every cell empty, every
external edge matches, at least one contact"; placement lays each cell in
order and the union-find merges internal seams by itself. Rotation rotates the
shape and each cell. The real work is the renderer (multi-cell ghost) and
hit-testing against an origin cell. Call it ~150 lines and no changes to
`board.js` at all.

**Also needed:** a validator in `atlas.html` that shouts when a piece's
internal seams don't match each other. You will get this wrong constantly
while authoring pieces.

**Risk.** Legality dries up fast and you start discarding a lot of pieces.
Fix: allow **breaking a piece** — play one cell of it and discard the rest.
Costly, always available, keeps the game moving.

---

## 4. Descent — roguelike

> **Built** — `src/modes/descent.js`. Four depths, HP, escalating decks, and the boon that adds tiles to the pool is in. Meta-progression writes to `localStorage`, guarded so the headless harness can still run it.

**Question it answers:** does the exploration loop hold up under real pressure
and a real fail state? (Right now Adventure is upside-only — nothing on the
map can hurt you.)

**The hook.** Adventure, but short, dangerous, and losable — and **the
upgrade currency is the tile pool itself.**

**Run structure.** 3–5 stages. Each stage is a small board (25–35 tiles) with
an exit tile shuffled into the back half of the deck. Reach the exit before
the deck runs out or the run ends. Total run: fifteen minutes.

**Danger.** HP, plus encounters resolved against party size and gear —
the README already names encounters as the highest-value missing piece and
this is the mode that needs them most. A threat deck parallel to the tile
deck: bandits on roads, wolves in fields, worse things deep in caves.

**Escalation.** Each stage reweights the tile pool: fewer campsites and
wayshrines, more ruins and cave mouths, and eventually tiles that only exist
in stage 4. **The deck is the difficulty curve** — a board game can't tune
that smoothly mid-session and we can.

**Between stages: pick one of three boons.**

1. A **stat** (max HP, carry, movement)
2. A **relic** that changes a rule — "roads let you move 3", "monasteries
   heal", "discard a tile to redraw", "your first encounter each stage is
   skipped"
3. **New tiles added to your pool** — a wayshrine, a merchant, a second
   village

That third one is the idea worth having: you are literally deckbuilding the
world. What the map *can contain* is the thing you upgrade.

**Meta-progression.** Unlock tile groups permanently across runs — the lab's
existing group toggles become the unlock tree, which is a very neat fit with
what's already there.

**Engine work.** Sequential stages sharing a run state, HP and encounters, a
threat deck, a boon screen, weighted deck construction (`buildDeck` takes
groups; extend it to take weights), `localStorage` for meta-progression.

**Risk.** Balance. Build a headless auto-play harness early — seeded runs,
random-legal play, 500 runs, look at the death-stage histogram. Cheap and it
saves weeks.

---

## 5. The Chronicle — story mode, D&D-ish, ad-lib

> **Built** — `src/modes/chronicle.js`. Names, clocks, oracle and markdown export all in. The prompt had to move to sit directly *above* the three endings — read the situation, then choose — which is a two-line change and makes the whole mode read properly.

**Question it answers:** are the tiles good *prompts*? Is the map worth
reading back afterwards?

**The hook.** The game supplies nouns and structure; humans supply meaning.
The artifact you take away isn't a score, it's a log.

**Two sub-modes, same board:**

**Solo/co-op journalling.** Every placed tile and landmark yields a prompt
built from slot tables — *"You come to a {ruin} in {weather}. It is held by
{faction}, who want {want} and fear {fear}."* You write a line into the
chronicle. Ad-lib style: instead of a blank box, you're offered **three words
per slot and pick one**, so there's authored constraint rather than
blank-page paralysis.

**GM screen.** The map is a shared canvas. The GM gets free placement (already
in the sandbox), named markers, fog they can lift tile by tile, and the
ability to rename any site. Everything else in the lab already supports this;
it's mostly UI.

**What makes it a game rather than a toy:**

- **Oracle dice** — yes/no/and/but, rolled when the table doesn't know
- **Clocks** — 4- or 6-segment threads that tick when certain tiles come up;
  when one fills, something happens and the scene ends
- **Bonds** with NPCs recruited at villages — mechanical weight to who's with
  you

**Names are load-bearing.** A seeded name generator per site (README roadmap
#8) is what turns `(3, -2)` into Ashfen Mill. Without names none of this
lands. With names, the log reads like a travelogue.

**Export the chronicle as markdown.** The output being shareable *is* the
point of the mode.

**Engine work.** Almost none on the board. Prompt tables (data), a chronicle
log with editable entries, name generation, a clocks widget, markdown export.
This is the cheapest mode on the list by engine cost and the most expensive by
content — which makes it a good one to slot in whenever board work is blocked.

**Risk.** There's no win condition, so "is it good" can't be measured by
score. Judge it on: do people keep taking turns, and do they read the log at
the end.

---

## 6. Strata — building on top of tiles

> **Built** — `src/modes/strata.js`. Cost, respect and ceiling are all in, and height-as-multiplier is the version that shipped rather than height-as-replacement. Foundations pay at the end. The art check came first, as planned: a raised tile is drawn lifted with a drop shadow and a `▲n` badge, and you can read a stack at a glance.

**Question it answers:** what does a Z axis buy? Replacement, or elevation?

**The hook.** You may place onto an occupied cell. The top tile is the truth
for edges and matching; what's underneath still matters for scoring.

**The cover rule is the experiment.** Four candidates, and the lab exists to
try all four:

- **a. Improve** — the new tile must carry at least as much of the same
  feature type. You build city over field, never the reverse.
- **b. Cost** — covering costs a resource. Makes it an economy sink.
- **c. Respect** — you can't cover a claimed tile or one in a closed feature.
- **d. Ceiling** — max height 3.

**What buried tiles do.** Foundations still pay: at endgame a buried tile
scores half to whoever laid it. So building over an opponent doesn't erase
them, it *freezes* them — much better feel than pure destruction, and it keeps
the loser of a stack fight in the game.

**The version I'd actually chase: height as elevation.** A pawn on height 2
moves and sees further; water flows downhill; a keep on a stack dominates the
tiles below it. Then a closed feature scores × its average height, and the
mode becomes "build a skyline" rather than "erase your opponent". That's a
genuinely different game from everything else on this list, and it's the one
stacking is uniquely good at.

**Engine work.** `cell.under` as a stack; edges read from the top; connectivity
via rebuild (same primitive as the cloud kingdom). Rendering is the real risk — solve it
with a small vertical offset per level plus a drop shadow and a lit top edge.
Pseudo-isometric, cheap, and it reads instantly.

**Risk.** Board legibility. If you can't tell a height-3 stack from a height-1
at a glance, the mode is dead regardless of the rules. Prototype the *art*
first, before the rules.

---

# My six

## 7. Tideline — the board changes without anyone placing

> **Built as a modifier**, not a mode — `Rising tide`, and it works on any of the eleven. It's implemented as a moving southern bound on the board, which is why nothing else needed a special case: a tile that could only go underwater is unplayable for the same reason a tile off the edge of Duel's 5×5 is, and the draw loop already discarded those.

**Question:** does every mode here just need a clock?

A front advances each round — flood, fire, blight — eating tiles from one edge
inward. Everyone builds ahead of it. Works competitively (last kingdom
standing, or most land banked before it's swallowed) or co-operatively (hold
the line: certain tile configurations dam the water).

Nothing on this list has time pressure except Descent, and the absence shows
in playtests as "pleasant but slack". This is the cheapest fix, it reuses the
removal primitive, and it can be **switched on over any other mode** as a
difficulty setting.

## 8. Market — a drafting layer (best ratio on the list)

> **Built as a modifier** — `Drafting market`, and it works everywhere. Duel's open pool reuses the same row and the same picker with the discard rule switched off; Soffiando did too, until the eighth pass took the hand out and went back to a single drawn tile.

**Question:** how much of the game is the randomness of the draw?

Instead of drawing one tile blind, a face-up row of five with escalating cost.
Take the cheapest for free, pay influence for the ones further along. Refill
from the deck.

~60 lines. Works with every mode already built and every mode on this list.
Converts the deck from luck into an economy, and gives you a place to spend
gold — which the README correctly notes has no sink. **If you only build one
thing off this document, build this.**

## 9. Duel — 24 tiles, a 5×5 board, no randomness

> **Built** — `src/modes/duel.js`.

**Question:** is the act of placing a tile fun with *nothing else* attached?

Both players see the same open pool and draft from it. Bounded board, so every
placement is denial and tempo. No meeples, no pawns, no gold. Five minutes a
game.

This is the diagnostic mode. Every other design on this list assumes the core
placement act carries a game, and none of them can tell you whether it's true,
because they're all wearing so much scaffolding. This one can — and it's also
the best regression testbed you'll have for rule changes.

## 10. Hidden agendas & fog — imperfect information

> **Built as two modifiers** — `Hidden agendas` (ten of them, in `src/modes/agendas.js`) and `Fog of war`. Fog is pure rendering, so it's the one modifier that takes effect without starting a new game.

**Question:** does anything change when players can't read each other's plans?

Two secret objectives per player, drawn at the start, scored at the end: *"a
road of seven or more"*, *"two cities sharing an edge"*, *"a monastery with no
road within two tiles"*. Suddenly every placement is also a tell, and blocking
requires guessing.

Optional fog on top: tiles beyond N of your pawns render as silhouettes. Turns
Expedition into a genuinely different game for near-zero engine cost.

## 11. Tesserae — daily puzzle

> **Built** — `src/modes/tesserae.js`. The seed comes from the UTC date, and the seed box hides itself so you can't accidentally play a different puzzle from everyone else.

**Question:** is there a version of this that someone opens every morning?

Fixed seed, fixed 30-tile deck, solo, a par score, one attempt. Same puzzle
for everyone that day. Seeds already exist, so this is mostly UI and a par
calculation.

Two reasons beyond the obvious: it gives the lab a reason to be revisited
rather than just demoed, and *"this seed must produce this board forever"* is
the best regression test the engine will ever have.

## 12. Two-faced tiles — every tile has a reverse

> **Built as a modifier** — `Two-faced tiles`, ten pairs in the `BACKS` table in `tiles.js`. Press `F` before placing. It came out nearly free once removal existed, exactly as predicted.

**Question:** is a tile a noun, or a state?

Each tile has a back — usually a ruined, wilder, or drowned version of its
front. Flipping a placed tile is an action. A city becomes rubble; a road
becomes a river; a monastery becomes a barrow.

Small engine change (`type.back`, and a flip that goes through the same
rebuild path as removal), large combinatorial payoff, and it composes with
almost everything: Strata's cover rule, the cloud kingdom's drift, Tideline's flood front,
Descent's escalation. Worth prototyping *after* removal exists, because it's
nearly free at that point.

---

# And one more

## 13. World — mountains, forests, lakes and rivers

> **Built** — `src/modes/world.js`, and all four families are tile groups you
> can switch on inside any other mode. Each new feature type cost one line in a
> table plus one drawing function, because they inherit edge matching, merging
> and the completion counter for free. That was the real test of the engine and
> it passed.

**Question it answers:** what is the countryside still missing, and does the
feature system stretch to hold it?

Four families, each picking a different fight with how Carcassonne scores:

**Mountains** pay the *instant* a range grows, scaling with size — a range of
five has paid 2+3+4+5 over its life. There's no completion and no claim, so a
mountain is the one thing on the board you cannot be denied, and joining two
ranges is worth more than extending either. It's the purest placement scoring
in the lab: no meeple economy at all.

**Forests** are cities with the tension taken out — 1 per tile, +1 per log, and
no complete/incomplete distinction whatsoever. A forest pays the same whether
it closes or the game ends around it. That makes them the *safe* claim against
cities' greedy one, and it reproduces the farmer trade-off honestly: a follower
parked on a big forest is locked there all game, and paid in full at the end.

**Lakes** are worth nothing alone; a city beside one is worth +3 per distinct
body of water. That's the cheapest possible way to make a terrain type matter
without giving it a scoring rule of its own, and it turns "where is the water"
into a placement question rather than scenery. Shores and corners only — a tile
that was lake on all four sides would be a hole nothing could ever touch.

**Rivers** are Carcassonne's own mini-expansion, laid before the game proper,
and they pay a city the way a lake does.

**What to watch at the table.** Mountains and forests pull in opposite
directions on purpose — one rewards placing with no follower at all, the other
rewards committing a follower for the whole game. If one of those dominates,
the fix is the number, not the rule.

---

## 14. Starà — the daily square

> **Built 2026-11-18, in four passes, made a city-state on 2026-11-23, dealt
> as a plan cut into pieces on 2026-11-27, taken off its square onto an
> open table the same day, and made a low-poly model with a long form
> (section 16) later that day** — `src/modes/stara.js` (the mode),
> `src/modes/stara-city.js` (the places, the ways, the wall and the one
> scorer), `src/modes/stara-plan.js` (the level maker), `src/city.js` (the
> places' pictures, the aqueduct and the spring), `src/castle.js` (the wall
> round the city), `src/stara-ui.js` (its own screen: the drag, the turn
> buttons, the hold), `drawTable`, `drawCastle`, `drawAqueducts`,
> `drawCityHints`, `drawWays` and `drawWaxSeal` in `src/render.js` (the table,
> the wall and the water, pieces and their pay by way, and the seal),
> `src/sketch.js` (hand-drawn strokes), `assets/table-oak.jpg` and
> `assets/fonts/` (see `assets/CREDITS.md`), and `src/lowpoly.js` (the city
> as a low-poly model, from above or in isometric) with `drawModel` and
> `pickCell` in `src/render.js`. Checked by `checkStara` and `checkLowPoly`
> in the harness and "starà on a phone", "stara5 by touch" and "starà as a
> model" in the smoke test; measured by `tools/stara-sim.mjs`.

Timothy, 2026-11-18: *"new mode, going to be daily, and based around the idea
of fitting tiles into the area of your phone screen. so like let's define a
square area of say 7x7 tiles. you have to get the best score possible within
that shape. so regular carcassone rules but there's this border. build this
and call it "Starà" mode. in addition, when in this mode, made the placement
interface much simpler and more intuitive, with just like the tile itself pop
up and then you place it and stuff, very minimalist. the background should be
real wood"*.

**Question:** is Carcassonne a daily puzzle once the table has an edge?

**Where it stands now (the eighth pass, a look on top of the seventh's
rules)** comes first; how it got there follows, pass by pass, newest first.
Its long form, Contado, is section 16; how the two are meant to relate is
**[`docs/STARA-FORMS.md`](docs/STARA-FORMS.md)**.

### The eighth pass: the city as a model (2026-11-27)

Timothy, later the same day: *"I want to see what this game would look like
if it was kind of pseudo pixel 3D in some way, and also kind of displayed
isometrically, so you can kind of see some elevation change as you build ...
I think it would also engage with the kind of the gameplay style a little
better ... a 3D aesthetic, like I'm saying, like a Nintendo 64, I would say,
is what we'd be targeting, and then have an isometric view and a regular
top-down view like we have now."* And the long form (section 16).

**No rule changed.** It is a way to look, three of them now, switched under
the title beside the sizes: **Ink** (the hand-drawn table, as it was), **Top**
(the model from straight above) and **Iso** (the model in isometric; a touch
on Iso again turns the view a quarter, so what a tower hides can be seen).
The choice is kept in the browser.

**Tilt and turn** (the same day: *"can you add some sliders for me to adjust
how tilted in both directions isometric and top are"*). A **∠ Tilt** tab at
the board's top left, under the bar, opens two sliders for the model view in
use: **Tilt**, how steeply the camera looks down (10° to 90°, 90° straight
down), and **Turn**, the side it looks from (0° to 359°; the isometric view's
quarter turns are counted in it). Each view keeps its own, in the browser,
and **Reset** puts it back (Iso to 30° turned 45°, Top to straight down and
unturned). Top moved off straight down is drawn and tapped through the same
projection as Iso (`viewOf` in lowpoly.js; `angled` in render.js); left
straight down and unturned it is still pixel for pixel the inked table's
camera. The sun stays at the screen's upper left whichever way it is turned.

**Looking about, and where a piece goes** (the same day: *"make it so that
we can freely scroll around the board instead of being locked in one place,
and also make it so that the calculation for where a tile goes is done based
on all four of its orientations, not just the one you currently are on. And
when you put it down, it just automatically snaps to whatever might work the
best for it."*). In every view of the city:

- **The camera is free.** A finger dragged over open table (or off a laid
  piece) moves it, worked back through the view's projection so the table
  stays under the finger; two fingers pinch, a mouse wheel zooms. Moved by
  hand, it stays where it is put; a **⌖ Centre** tab beside Tilt takes it
  back to the whole city, followed again as it grows. A new game or another
  view frames the city afresh. Giardino's garden, fitted edge to edge, is
  still held still.
- **Every turn counts.** The lit squares are every square any of the piece's
  four turns could cover, not only the turn it is held at.
- **It settles the best way** (`Stara.bestAt`). A piece put down by a tap or
  let go of over a square goes the way it fits there, any turn, any of its
  squares on that square, that leaves the city worth most; between two as
  good, the turn it was held at, then the square it was held by. Measured in
  the harness: on 378 lit squares over three modes, every one settled the
  best way, and 78 of them had to turn to do it.

Calls of Claude's: a piece being **dragged** still goes exactly where it is
put (red where it does not fit) and settles only when let go, so it can be
seen moving; and **the turn buttons still turn it a quarter where it sits**,
so a way that scores less now (for a plan) can still be chosen and sealed.
"Best" is the city's worth just after, the same number the score is.

**Nothing on the piece being placed, and one turn button** (the same
evening: *"Take out all of the stuff that's like on the tile while it's being
placed, like all the point labels and like the rotate button being near it.
We only need the rotate button separately. Also, the rotate button is like
very hacky looking at the moment."*). A staged piece now shows only itself,
its outline (red where it does not fit) and, while held, the seal: the pay by
way that the sixth pass drew over it (the coloured rings, the drops of water,
the wall's black bars, the +n on each house and the wax tag of the whole
difference) is gone from the board, and so is the turn button that floated
beside it. The card under the hand still says what the place earns, and the
scores still rise once it is sealed. The one turn button is in the tray,
redrawn as a roundel in the menu's hand (a parchment disc ruled in ink, a
fine inner ring, a centred quarter-turn arrow with a solid head, TURN under
it), and its arrow swings a quarter when it is pressed.

**What makes it read as the N64** (`src/lowpoly.js`, WebGL with no library,
in the spirit of `relief.html`): few polygons with flat faces (a house is a
box and a gabled roof, a tower an octagon and a cone); Gouraud light, one sun
and an ambient term worked out per vertex; small grey textures painted at
start (roof tiles, windows and shutters, flagstones, brick, ashlar, marble
bands, water) coloured by the vertex and smeared by bilinear filtering; fog
over the country a few squares past the city; and the whole drawn at about
250 pixels across the short side of the screen, blown up without smoothing,
every colour cut to 5 bits a channel through a 4 × 4 ordered dither, the look
of the 16-bit framebuffer.

**What it shows.** Plaster houses in ochre, sienna and cream under terracotta,
their windows a storey apart; the plazas in brick with a fountain; the Comune's
palazzo and its tower, the tallest thing in the city; the cathedral's nave in
banded marble, its dome and its campanile; the aqueduct on piers with water
running in its channel; the spring in a ring of stone under its rocks; the
wall with merlons, round towers at the corners, gatehouses with their roads
out, and banners on the high road's gates; the country in a patchwork of
meadow, wheat, vines and ploughland with cypresses, umbrella pines and olives;
and the cards in the tray are the model too, in the same view.

Calls of Claude's, each with why:

- **A house is as tall as it is worth** (one to four storeys: 1, +1 for a
  plaza, +1 watered, +1 for the cathedral), easing up or down as the city
  round it changes. This is the elevation he asked to see as he builds, and
  it is the score made visible: a well-placed house stands tall, and San
  Gimignano's families built their towers for exactly that reason.
- **Isometric is the pixel artist's 2:1** (a pitch of 30°), which is what most
  people mean by isometric in a game.
- **The sun stays at the upper left of the screen** whichever way the view is
  turned, so the faces toward you on the left are lit and the right in shade,
  the convention that makes a block read as a block. Shadows are the N64's:
  flat and dark, each footprint swept away from the sun by its height, never
  doubled where two overlap.
- **Isometric is the default for a new player**, since the look is what was
  asked for; Ink and Top are a touch away.
- **Everything that is not the city stays drawn by the 2D renderer, on top**:
  the staged piece's outline, what it would pay, the seal and the floating
  scores. In the isometric view it is drawn in top-down coordinates under the
  affine map that takes the ground to the screen (an orthographic camera turns
  a plane into a parallelogram, which a canvas transform can do exactly), so
  all of it lies on the ground at full resolution with none of its code
  changed. Labels and drops are carried through the map and drawn upright.
  The lit squares are drawn in the model instead, so a wall in front of one
  hides it.
- **A tap is worked back through the camera, height first** (`pickCell`):
  down the ray from the screen, the first square whose model stands as high
  as the ray is there. So a tap on a roof is that house's, not the square
  behind it that the ground under the roof belongs to. Holding a piece to
  lift it raises it off the table as the hold goes on; a staged piece floats
  over the table, bobbing, and is pressed down onto it as the seal sets.
- **The isometric camera fits the city's own shape**, not a box round it: a
  square's diamond is wide and a phone is narrow. On a 390-pixel phone a
  finished 7 × 7 still stands at about 30 pixels a square, which is the
  honest cost of isometric on a phone; Top keeps the inked table's framing.

**Open**: the hold's wax seal lies flat on the ground in isometric (it reads
as wax on the table, but it is squashed); the top bar and tray are still the
inked table's parchment; and Relief's tile extrusion (`docs/RELIEF.md`) is a
different thing, still tabled.

### The seventh pass: an open table, and the wall you pay for (2026-11-27)

Timothy, a list, later the same day as the sixth pass:

- *"You should be able to pick up and place and drag tiles as you see fit
  instead of having to tap somewhere else once they're already played to move
  them. Like, it should be kind of like really freeform for the most part. And
  then, you know, tapping and holding still seals them, of course. Also,
  because we now have Tetris pieces, I think we should probably have the
  rotate button. There'll also be an additional rotate button somewhere on
  the bottom so that we can rotate while we have it in our ... hands."*
- *"I feel like aqueducts should be like a second layer above all the other
  stuff ... the aqueduct itself ... can go over other tiles ... you should be
  able to have a road go under an aqueduct, for example, and it should be
  clear that you can do that"*
- *"the tap and hold to place should be a bit faster"*
- *"I don't understand what the labels in the all four corners are, like the
  convent and the tannery and stuff. I thought we didn't have quarters
  anymore."*
- *"the mechanics for points should be a little simpler than they are now,
  and we should probably start with less kinds of tiles ... a cathedral, a
  plaza, housing, aqueducts, maybe one or two other things just to start
  because I'm trying to figure out the actual mechanics of the game."*
- *"having the border on the outside is kind of restricting the kind of
  gameplay ... the castle walls ... the bigger the castle walls get, the less
  points you get, generally speaking. And you had to build structures ...
  it's the solitary version of Carcassonne that's in the old Carcassonne
  mobile app that's no longer available ... that was a very proven set of
  mechanics ... the trying to fit everything in the square thing is not
  currently ... very fun, and I don't really know why."*

**Question:** with the border gone, does a wall you pay for make WHERE you lay
a piece the decision again, without the fit becoming the whole puzzle?

**The old app's Solitaire.** TheCodingMonkeys' Carcassonne for iPhone (2010,
withdrawn 2020) had a single-player mode of its own. TouchArcade's review:
*"you start off with 1000 points and each tile added reduces that score. The
objective is to complete set targets which increasingly get harder as you
complete them. You start the game having to build a 2-tile road and 2-tile
structure, and as each is completed their tile number increases by 1. You are
rewarded for keeping your playing field as compact as possible, with
penalties imposed for expanding its borders."* Pocket Gamer: *"building
structures of increasing size while attempting to keep the boundaries of the
board as compact as possible."* The fuller account (a Reddit post) could not
be fetched from here.

Asked three questions, he took the recommendation each time:

- **The wall hugs the city.** No border: the Comune is laid in the middle of
  an open table and everything goes down beside what is built. The town wall
  runs round whatever stands, one STRETCH to every side of a square that faces
  open ground (`wallOf` in stara-city.js), and every stretch costs a point.
  A solid 5×5 has 20; a straggling city far more. (Asked against "a rectangle
  round it", the app's border, and "a square you can break out of".)
- **Houses and what they have.** Only houses score: 1 a square, +1 beside a
  plaza (the Comune is one), +1 watered, +1 beside the cathedral. Plazas, the
  cathedral and the aqueduct score nothing themselves. (Asked against the
  app's growing commissions, and both.)
- **Streets meet, and leave by gates.** A street must meet a street. A street
  that runs out of the city puts a gate in the wall, and the street out on the
  most of the city's four sides, two or more, is its high road: 4 a side.
  (Asked against streets that only meet, and no streets.)

**What a day is now.** The level maker still draws a plan and cuts the deal
from it (the sixth pass), but the plan is a square city on an open table:
the Comune in the middle, the cathedral and the day's plazas (two on the 5×5,
four on the 7×7) on single squares, houses in pieces of one to four
everywhere else, and an aqueduct of four (5×5) or six (7×7) spans from the
day's SPRING, two squares out from one side, over the country and on over the
city toward the middle. A 5×5 day is 24 squares of places and the aqueduct,
about 14 pieces; a 7×7, 48 and the aqueduct, about 27. The plan is a square
because a square is the shortest wall round that many squares; you may build
any shape and pay for the wall it makes.

**The aqueduct is a layer.** Its pieces are laid over the city (houses,
streets, the Comune, anything) and out over open country, never over the
spring or a span already up, touching the city, the spring or another span.
A place may be built under a span already standing. Water rises at the spring
and runs along spans that open onto each other; a square with running water
on it or beside it is watered (a house beside the spring too). The wall takes
no notice of it. Drawn on its own over everything (`spanSprite` in city.js):
a pale channel on piers with a shaded side, its shadow thrown well down and to
the right onto the streets and roofs below, broken into the piers' dark feet,
so a street plainly runs on underneath.

**The wall** (`paintCityWall` in castle.js) is drawn along the city's outline
and redrawn when it changes: a curtain wall just outside every stretch, a
round tower at every outward corner, a gatehouse wherever a street runs out,
and on the high road's gates the bigger town gate with its banners raised.

**The interface** (stara-ui.js):

- **Drag.** A piece is dragged from its card onto the table, or about the
  table once it is there, held by the square your finger took it by. It goes
  wherever it is put, drawn faint and ringed in red where it does not fit;
  let go, it snaps to the nearest way it fits that still covers the square
  under your finger, if there is one, and otherwise stays there, red, until
  moved. Dragged back onto the tray, it goes back into your hand. A tap on
  the table still puts it there, and a tap on it still turns it.
- **Two turn buttons**: a parchment roundel floating beside the staged piece,
  and one in the tray beside the hand, which turns the piece held up whether
  it is in hand or on the table. On the table a piece turns about the square
  it is held by, so it turns in place.
- **The seal sets in about 0.6 s** (it was a second); a lift takes as long.
  Holding a piece that does not fit there starts no seal: it buzzes.
- **The camera follows the city**: the whole of it, the spring and a square
  of open table round it stay in view, never less than the plan's size and
  two; after each piece it eases out to fit, never while you are placing.
- **The cast's tags at the corners are gone**, with the cast: the day's places
  are the same four every day now. So are the wizard's foresight row and the
  keep.
- The card under the hand shows what the place gives, in the colours of the
  ways, and what the wall costs. Staging a piece lights what pays it: the
  plaza beside a house ringed in green, the cathedral in violet, a blue drop
  on each house the water reaches, a black bar along every stretch of wall it
  adds (gold-pinned where it is a gate), the +n of each house whose worth
  changes, and the whole difference on a wax tag. Everyone is taught again
  for their first few turns, since the gestures changed.

Calls of Claude's, each with why:

- **A gate costs 1 more than a stretch of wall (2 in all).** Measured before
  building: with gates free, a street out on all four sides came to every
  city whatever you did (16 points to random play as to careful), and the
  plan let streets out of 13 of its 20 stretches. At 1 more the plan builds
  exactly one gate a side, and a street left running out of the city is a
  cost to plan round: Carcassonne's open road, by another name.
- **Only the city's one best high road pays.** Built first with every street
  paying, greedy play built straggling cities of many short streets and
  scored more from roads (144) than from houses (21).
- **The Comune is a plaza**, the one every day has, from the first turn.
- **"Beside" is the eight squares round it**, as "round it" was; water is
  the square itself or the four beside it, as it was.
- **A hole in the city is walled round too**: every side facing open ground
  is a stretch, wherever it is.
- **The spring is two squares out from one side of the plan**, never at a
  corner, so the aqueduct always has open country to cross.
- **A hold on a square with an aqueduct over it lifts the aqueduct**, the top
  layer, first.
- **The plan stays a square**, the cheapest wall, so the target is still a
  city you can see the shape of.
- **The places' pictures for the convent, barracks, keep, silk works,
  tannery, wizard's tower, university, garden, farm, market and church are
  kept in city.js**, unused, for when places come back.

**What it measures** (`tools/stara-sim.mjs`; random is a random piece at a
random way it fits; greedy, every piece at every way, keeping the best city
now; ahead, greedy over two moves, each of greedy's best eight and the best
move after it from what is left in hand; the plan, laid as dealt):

| | random | greedy | ahead | the plan |
|---|---|---|---|---|
| 5×5, 60 days | −24.5 | 24.1 (60%) | 28.4 (71%) | 40.2 |
| …wall, of it gates | 47.2, 23.8 | 26.2, 10.4 | 25.8, 9.8 | 20, 4 |
| …spans running | 0.3 | 2.1 | 2.7 | 4 |
| …beat the plan | 0 | 0 | 1 | – |
| 7×7, 30 days | −56.9 | 44.6 (59%) | 53.0 (71%) | 75.2 |
| …wall, of it gates | 88.2, 46.0 | 39.7, 15.1 | 36.5, 14.0 | 28, 4 |
| …spans running | 0.2 | 3.2 | 3.8 | 6 |
| …beat the plan | 0 | 0 | 0 | – |

- **The wall is where the skill is.** Every piece goes down every day now
  (there is always room), so houses are always 21 (5×5) or 43 (7×7), and
  what separates players is what they pay for the wall: greedy play builds
  ten gates on a 5×5 where the plan builds four, and loses 13 points to the
  wall it has over the plan's. Random play straggles and goes far below
  nothing.
- **Then the water**: the plan waters 8 houses on the 5×5, greedy 4.6, by
  laying the aqueduct along its course rather than where it pays at once.
- **Plazas and the cathedral** come to careful and quick play nearly alike
  (plaza 13.4 greedy against 12.8 the plan: a straggling city has more houses
  beside a plaza, and pays for it in wall).
- **The high road is 16 for everyone** (see Open).
- **Skill shows more than ever**: the skill gap is 7.5 standard deviations on
  the 5×5 (6.0 in the sixth pass) and 10.2 on the 7×7; trivial turns 11% and
  6%. Looking one move ahead is worth 4 points on the 5×5 and 8 on the 7×7,
  and the plan is still 12 to 22 points past that, so there is room to get
  better at it.
- **Making a plan** takes about a tenth of a second for a 5×5 and 0.4 s for a
  7×7 in Node, the scorer now keyed by number rather than by string (it was
  1 s at first).

**Open, for the next pass** (none built):

- **The high road comes to everyone.** Every player measured reached all four
  sides (random play nearly always too), so its 16 points are the same for
  all. What it still does is set the target at one gate a side rather than
  none. Dropping it, or paying it by fewer gates, is the plain lever.
- **The app's commissions**, a block of houses or a street of a given size,
  growing by one each time one is finished: the other half of the Solitaire,
  not built because he chose houses and what they have.
- **More places**: one or two at a time, now that the base is small. The
  pictures for eleven are already drawn.
- **The 7×7 on a phone** is small once the city and its spring fill the view
  (about 35 px a square on a 390 px phone).

### The sixth pass: the plan, cut into pieces (2026-11-27)

Timothy, a list: *"new change to way to lock in tiles: tap a tile to rotate
it, tap and hold to seal the tile (place it). the animation start when you
start holding, then over about a second or so it sort of seals to the table
like a wax seal"*; *"tiles can be more than one tile big, sort of like
tetris"*; *"you start with the choice of three tiles instead of working up to
that"*; *"tiles can be picked up and placed again by paying a point"*; *"5x5
levels should have 25 tiles, and it's about the order you place them and
where that the skill lies. this means there is a layout of the 5x5 tile grid
of tiles that is theoretically 'perfect' in that it has the highest possible
point count. so when me are making a level, we have to make sure there is a
layout of tiles that is like this so the player has the correct set of tiles
to reach towards this perfection"*; and *"things that score points in
different way should be clearly color coded. like right now it's hard to
tell what scores point for what. it should be be easier somehow to know
that"*.

**Question:** if the deal is exactly the square, cut from a city known to
fit, does the skill move to the order and the where?

**A day is a plan** (`src/modes/stara-plan.js`). The level maker draws a
whole city first and deals it, the way an architect's plan is cut into
jobs: the aqueduct's course from the day's arch toward the middle; the rest
of the square, round the Comune, cut into pieces of one to four squares
(Tetris's seven shapes among them); one place to each piece (the day's cast
first, then the everyday places in their shares, each only on a piece size
it can be: houses and farms one to four squares, gardens, markets, convents,
barracks, silk works and tanneries one or two, the rest one); a street net
grown from the Comune; then a search of about 2,600 small changes on the
5×5 and 3,400 on the 7×7, each kept when the city is worth more (two pieces
swap places, a street is laid or taken up, or a whole street is laid from a
gate to the Comune). What it ends on is **the plan**, and its worth is the
day's target, under the title from the first turn ("No. 10 · the plan 128").
Every piece's streets come from the one net, so the plan always fits edge to
edge: the deal can always fill the square. The pieces are dealt in an order
the plan can be built in holding three. A 5×5 day is 24 squares round the
Comune in 12 to 14 pieces; a 7×7, 48 in about 25. Making one takes about a
tenth of a second for a 5×5 and a third for a 7×7 (in Node; a phone is
slower).

**Pieces.** A piece is one place over its squares: a terrace of houses, a big
farm, a run of aqueduct. It is paid square by square, each square as that
place, for what is round it, never counting the rest of its own piece. Its
squares are drawn joined (`JOIN` in city.js): no lane between a terrace's
houses, no hedge across a farm, one crop over the whole of it. Touch a lit
square (every square some way of laying it would cover is lit) and it goes
down with the square nearest its middle there if it fits that way, else the
nearest square of it that does; touching it again turns it about that
square. Its card in the tray is the whole piece, ringed along its outline
when held up.

**Three in hand from the start**, drawn back up to three after each piece.

**Hold to seal** (`drawWaxSeal` in render.js, the hold in stara-ui.js). The
seal button is gone. Let go early and nothing is laid. Under 0.22 s it was a
tap, and a tap turns the piece. Enter still lays it on a keyboard.

Later the same day: *"There's an annoying thing where tapping and holding
highlights stuff in Safari ... we currently can't put down the seal without
doing that as well"*, and *"make sure that the seal has like a progressive
animation that as you hold it ... so you can tell that like holding does
something"*. So:

- **Safari's long press is refused.** On iOS a finger held still starts a
  text selection (the blue highlight and the loupe) or a callout menu, and
  when it does Safari cancels the pointer, which ended the hold. The stage
  now has no selectable text, no callouts and no grey tap flash
  (`body.stara #stage` in style.css), and the board and the cards refuse a
  touch's default action outright (`touchstart` in stara-ui.js); pointer
  events, which are all Starà listens to, still come.
- **The hold shows its progress from the first instant** (0.07 s in): a
  bright gold line runs clockwise round the outline of the piece being
  sealed, with a glowing head, over a faint line for the whole way round, a
  progress bar in the piece's own shape (`progressOutline`). Under it the
  wax keeps spreading the whole time with its edge still moving, the die's
  shadow closes in from the lower right and darkens, and at the end it
  presses: the wax squashes out, the town gate appears in it, the piece's
  outline flashes gold and a ring goes out from the seal. About a second in
  all. A lift runs the same line in red while its seal cracks. Giardino
  draws all of it too; until now its hold showed nothing.
- **"giardino by touch" and "stara5 by touch"** in the smoke test drive a
  touch phone with real touch events: a tap stages, a tap turns, a finger
  held still seals while it is down, nothing is selected and the pointer is
  never cancelled. Chromium does not make iOS's long-press selection, so
  that part is a guard on the fix, not a test of Safari itself.

**Lift for a point.** Held on a piece already down (never the Comune), its
seal cracks and it goes back into your hand, held up and turned as it lay.
The score is always the city's worth less a point for every lift.

**Nothing is set aside.** Every piece has its square in the plan, so a piece
that fits nowhere now waits in your hand. When none of them fits, the tray
says so: lift a piece, or end the day.

**The ways, coloured** (`WAYS` in stara-city.js). Every point a place earns
is earned one of six ways, each in a heraldic tincture, everywhere it shows:
itself (argent), neighbours (vert; a loss in gules, the one colour for a
loss), variety (purpure), water (azure), the wall (sable) and gates (or).
The card under the hand is chips in those colours. On the board, a staged
piece lights what pays it: the squares round it it likes ringed in green
and dislikes in red, the different places round a plaza dotted in violet,
its sides on the wall barred in black, a blue drop on each square the water
reaches; each place round it whose worth changes gets its +n or −n in the
colour of the way that changed most; and on the piece, under the wax tag
with the whole difference, a chip for each way. The charter lists the day by
way, with a dot of each colour, and a red row for lifts.

**The plan at the end.** "See the architect's plan" lays it on the table in
place of your city; "My city" puts yours back. The charter says how near you
came, or that you built better.

Calls of Claude's, each with why:

- **The plan is the best city the search found, not a proof that none is
  better.** Measured before building: two 5×5 deals had 18,112 and over
  3,400,000 ways to fill the square completely (the second still counting
  after a minute), too many to try on a phone, and far too many to score.
  So the screen calls it *the architect's plan*, a target, and a player who
  beats it is told so. Simple players beat it on 1 day in 60 on the 5×5 and
  on none of 30 on the 7×7 (below).
- **The 7×7 is made the same way**, 48 squares' worth: he named the 5×5, and
  two sizes with two different rules would be two games.
- **A piece is that many squares of its place**, each paid for what is round
  it, so the places' numbers from the fifth pass still mean what they meant.
- **The church's extra tile is gone**: you hold three from the start, which
  is what it was working toward. The church keeps its pay.
- **Nothing is set aside**, and you may end the day when nothing fits: with
  the deal exactly the square, a set-aside piece would be a hole forever.
- **Giardino seals the same way**, because it plays on the same screen, and
  two gestures for one button on one screen is a trap.
- **Only integer arithmetic and the PRNG decide a plan** (no `Math.exp` in
  the search, whose last bits differ between browsers), so every phone makes
  the same city from the same seed.

**What it measures** (`tools/stara-sim.mjs`; random is a random piece at a
random way it fits; greedy, every piece at every way, keeping the best city
now; careful, greedy that never makes a move after which some piece still to
come has nowhere to go, and lifts its way out of a dead end, up to six times;
the plan, laid as dealt):

| | random | greedy | careful | the plan |
|---|---|---|---|---|
| 5×5, 60 days | 43 (34%) | 93 (73%) | 90 (71%) | 128 |
| …square filled | 0 | 2 | 23 | 60 |
| …beat the plan | 0 | 1 | 0 | – |
| 7×7, 30 days | 62 (28%) | 157 (71%) | 158 (71%) | 222 |
| …square filled | 0 | 0 | 0 | 30 |
| …beat the plan | 0 | 0 | 0 | – |

- **The fit is now the hard part.** Random play fills the 5×5 never and
  greedy play 2 days in 60. Careful play, which looks one move ahead for
  dead ends and lifts its way out of them, fills it 23 days in 60, at about
  four lifts a day; on the 7×7 not one of them filled it in 30 days, even
  with six lifts. Streets must still meet streets, and every hole is a
  square's worth of points left on the table, so the order you lay pieces in
  matters, which is what he asked for. If it proves too hard by hand, the
  plain lever is to let a frontage meet a street (the street just ends), so
  only the shapes must fit; not built.
- **Skill shows more than it ever has**: the floor (random as a share of
  greedy) is 47% on the 5×5 (63% in the fifth pass) and the skill gap 6.0
  standard deviations (3.2). Trivial turns stay rare (7%).
- **Where the plan's points come from that quick play misses**: gates (40
  against greedy's 27 on the 5×5: the plan always joins three to five gates),
  water (17 against 9: its aqueduct is laid along the course) and neighbours
  (28 against 18).
- **The search was strengthened twice while measuring.** Big pieces were all
  being cut at the top of the square (the cut tried sizes largest first), and
  connecting a gate needed several streets at once, which single changes
  never find. Fixing both raised the 5×5 plan from 125 to 128 on average and
  the 7×7 from 206 to 222; the day the careful player had beaten the plan by
  11 rose from 86 to 99.

**Open, for the next pass** (none built):

- **A proven plan.** Offline, a long search (or an exact one with good
  bounds for the 5×5) could store each day's best city in a small file the
  game reads, so "the plan" becomes the best there is for the days it lists.
- **Whether streets must meet streets** (above).
- **Big buildings as big pieces**: a cathedral or university over two or four
  squares needs a drawing of its own; today every one-of-a-kind is one square.
- **Making the 7×7 plan off the main thread**, if a phone shows the wait.

### The fifth pass: a walled city-state (2026-11-23)

Timothy: *"drop the quarters idea for now. The framing we're going for is
that these are the walls of an illustrious city-state. You are given the city
walls in the form of a square of 5 by 5 or 7 by 7, and your job is to fill it
in with all of these different things"*: cathedral, housing, plazas, gardens,
markets, barracks, keeps, wizard towers, aqueducts, farms, roads, *"let's
think of some more"*. *"The vision I have is sort of like ... one of those
beautiful Italian city-states from the Middle Ages ... like the city of
Lucca ... There's a whole civilization that exists and is doing things and is
interacting ... Each time you play, I want the city state to feel a little
bit different based on the tiles you get ... Your goal is to kind of make
that city state thrive."*

**Question:** can a full square still be a decision, if every point depends on
what stands next to what?

Asked four questions, he took the recommendation each time:

- **One place per tile.** Every tile is a place in the city, with streets
  across its edges. A street must meet a street and a frontage a frontage
  (Giardino's rule for rills); the wall takes either. Carcassonne's cities,
  fields and cloisters are gone, and so are the quarters, their trades, the
  charter, abbeys and districts.
- **Neighbours, paid as laid.** Each place wants things in the eight squares
  round it, and some want the wall, water or a street out through a gate. The
  score is always what the whole city is worth (`appraise`), recomputed
  after every tile, so a tile pays the difference it makes to itself and to
  everything round it. That difference is drawn on the board while the tile
  is staged, before the seal: a wax tag on the tile with the whole gain, and
  a green or red +n / −n on each neighbour it changes. Islanders and Tiny
  Towns score this way.
- **A cast per day.** Houses, plazas, gardens, farms, markets, churches and
  the aqueduct come every day. The day deals one place of each of four kinds,
  from two each: **faith** (the cathedral, or three convents), **defence**
  (three barracks, or the keep), **industry** (three silk works, or three
  tanneries) and a **wonder** (the wizard's tower, or the university). The
  four are named on the tags at the square's corners. Tiny Towns does this.
- **An aqueduct from the wall.** Each day puts a water arch in the wall
  (never a town gate's square). Aqueduct tiles carry the water across on
  arches, and a square is watered if running water is on it or beside it.

**The places**, each worth what its card says (the card is made from the same
table that scores it, `describe` in stara.js, so it cannot drift):

| place | in the deal | worth |
|---|---|---|
| Piazza del Comune | the first tile, in the middle | 2, +1 each different place round it, +6 when the aqueduct reaches its fountain |
| Houses | 24 | 1, +1 watered, +1 each garden, plaza, the Comune, market, church or cathedral round it, −2 each tannery, −1 each barracks |
| Plaza | 5 | +1 each different place round it, +2 watered (its fountain plays) |
| Garden | 7 | 1, +2 watered, −1 each tannery round it |
| Farm | 6 | +2 each side on the wall |
| Market | 5 | +1 each house round it, +2 each farm, +2 each gate its street reaches |
| Church | 3 | 1, +1 each house round it; laid, you hold one more tile |
| Aqueduct | 10 | +1 for each span the water has run through to reach it (1, 2, 3 ...) |
| Cathedral | 1 (faith) | 4, +1 each house round it, +3 each plaza or the Comune; one more tile in hand |
| Convent | 3 (faith) | +2 each side on the wall, +1 each garden or farm round it; one more tile in hand |
| Barracks | 3 (defence) | +1 each side on the wall, +3 on or beside a town gate |
| Keep | 1 (defence) | 2, +1 each house round it; fits anything, and a street ending at it counts it as a gate |
| Silk works | 3 (industry) | +3 watered, +1 each house round it, +2 each market |
| Tannery | 3 (industry) | +5 watered, +1 each side on the wall |
| Wizard's tower | 1 (wonder) | 8, −1 each place round it but gardens and farms; while it stands you see the next two tiles |
| University | 1 (wonder) | +1 each different place in its row and column |

**High roads.** A street network out through the gates pays by how many it
reaches: 1 gate 2, 2 gates 6, 3 gates 14, 4 gates 24, 5 (the keep) 36.

Calls of Claude's, each with why, named to him when it shipped:

- **The Piazza del Comune is the first tile**, the town hall's square with a
  fountain that plays when the aqueduct reaches it (Siena's Fonte Gaia was fed
  by tunnels from the hills). A goal in the middle you can see from turn one.
- **A tile may be laid against the town wall as well as beside another tile**
  (`builtFromWall`). Built first the Carcassonne way, from the middle out,
  water never ran: the arch is on the wall, and by the time the city reached
  it every square an aqueduct would need going inward was built. Now the city
  grows from its walls and its middle at once, the way walled towns did, the
  arch and the gates are reachable from the first turn, and the squeeze moves
  to the ring between the two.
- **The aqueduct stands on arches** (`ARCH` in tiles.js): its edges take a
  street or a frontage, and a street meeting it runs on under it. Built first
  with streets of its own, five of eight aqueducts had none and fitted almost
  nowhere in a city of streets.
- **The arch pours into a basin at the foot of the wall**, so its own square
  is watered whatever stands there. A span on it opening onto the arch carries
  the water on; anything else built there, a span beside it takes the water
  from the basin. Without that, a tannery on the arch's square (which greedy
  play always chose) ended the aqueduct for the day, a dead end nobody would
  see coming.
- **An aqueduct span pays for how far the water has come** (1, 2, 3 ...), so
  a long one pays more than its length; and **houses want water**, which is
  what aqueducts were built for. At a flat +2 a span, nothing pulled anyone
  to build past the second.
- **A high road pays by gates, not by length.** Every tile has streets now, so
  a network can cover half the square, and a per-tile price would pay for a
  size a full square hands you anyway.
- **The hand: 1, and 1 more for every church of any kind, up to 5.** Past five
  the tray is two rows of small cards and choosing becomes searching.
- **A place is never worth less than 0**: a house between two tanneries is
  worth nothing, not a debt.
- **The wizard's tower shows the next two tiles** (the design analysis's
  "preview", principle 7), as its own power, so luck becomes something to
  plan on the days it is dealt.

**The look** (`src/city.js`): seen from above, lit from the upper left like
the rest of the table. Terracotta roofs with the face toward the lamp lighter
and rows of tiles down each face; streets in flagstones; plazas and the Comune
in Siena's herringbone brick with the streets coming in in stone, so you can
see where they meet; gardens of box-edged beds; vines, orchards or wheat for
farms; stalls under striped awnings in a market; a basilica with its apse and
bell tower; the cathedral as a Latin cross with a ribbed dome and a campanile
in banded marble; cloisters for the convent and the university; a drill yard
and a red flag at the barracks; a mill wheel and racks of dyed silk; the
tannery's honeycomb of dye vats; the wizard's tower round, with a roof of
midnight slates and gold stars; the aqueduct a pale channel on piers with its
long shadow. Watered places show it (a fountain plays, the silk and the vats
take their colours). The water arch is drawn in the wall with its channel
coming in from outside. The quarters' tinted floor, the high street and the
quarters' lines over the tiles are gone. Inked by ink.js, as the rest is.

**The interface** keeps the fourth pass's: the tags at the four corners name
the day's cast instead of the quarters; under the hand is the card of the
place held up (what it is, what it wants, in green and red); while a wizard's
tower stands the next two tiles sit face up beside the pile; and staging a
tile shows what it pays before the seal.

**What it measures** (`tools/stara-sim.mjs`, 100 deals each way; greedy is
every tile in hand at every legal square, keeping the best city now; water
first is greedy that keeps the square at the end of a running span free and
always extends the water when it can):

| | greedy | random | floor | skill gap | trivial turns | square full |
|---|---|---|---|---|---|---|
| 7×7, the fourth pass | 220 | 168 | 77% | 2.40 | 23% | about 6 days in 100 |
| **7×7, the city** | 202 | 122 | **60%** | **4.59** | **5%** | 100 |
| 5×5, the fourth pass | 120 | 99 | 82% | 1.44 | 33% | about half |
| **5×5, the city** | 111 | 70 | **63%** | **3.21** | **7%** | 100 |

- **Every column moved the right way.** The floor (points that arrive
  whatever you do) is down by about a fifth, the gap between careful and
  random play is nearly double, and turns where nothing is decided are rare.
  Every point now depends on arrangement, which is what the design analysis
  said a full square needs.
- **The square always fills**, from about 6 days in 100 on the 7×7. Two edge
  types (street or frontage) fit far more easily than Carcassonne's three, and
  the aqueduct fits anything. So fitting is no longer the puzzle; *where* is.
- **By kind (7×7, greedy / random):** houses 71 / 45, plazas, gardens and
  farms 47 / 32, markets 27 / 15, churches 24 / 13, industry 9 / 5, defence
  7 / 4, wonders 6 / 5, high roads 13 / 4.
- **Water rewards a plan, and greedy play does not make one.** Greedy gets
  water past the arch's own square almost never (1.5 squares). Water first
  runs it 4.7 squares, reaches the Comune's fountain 10 days in 100 on the
  7×7 and 23 on the 5×5, and beats greedy 58 days in 100. A person who sees
  the arch from turn one should do better than either.
- **Little skill shows yet in the Comune, plazas, the keep and the wizard's
  tower** (greedy and random within a point or two). The wizard's worth is
  mostly its sight, which these players cannot use.

**Open, for the next pass** (none built):

- **More places.** Proposed and not built: tower houses that pay for every
  other tower in their row and column (the skyline), an inn by a gate, a
  guild hall paid by the workshops near it, the Palazzo Pubblico as its own
  tile, a hospital, a theatre (Lucca's amphitheatre piazza), a granary.
  The cast makes each one cheap to add: one row in `PLACES`, one drawing.
- **Two gates a side on the 7×7**: measured in the design analysis as the
  best change for that size, not tried with the city.
- **Par for the day**, and **holes costing points**: the square always fills
  now, so the second matters less than it did.

### The fourth pass, and before

**Where it stood after the fourth pass** follows; how it got there follows
that, pass by pass, newest first. One look-only pass sits on top of it:

*"move the seal checkmark more out from the tile itself so that i don't
accidentally press it"*, *"make quarters have like color coded sections on the
wood background so we know what's going on"*, and *"make districts look more
like a bunch of wattle and daub houses bunched up together"*. So: the seal sits
off the staged tile's lower right corner with a gap, never over it (left or
above where it would leave the screen or reach the tray). Each quarter is
washed on the floor in its trade's heraldic tincture (Housing purpure, Trade
or, Church azure, Garrison gules), ruled round in the same colour over the
tiles so it still reads as the square fills, and its corner tag carries the
colour. And Starà draws in a palette of its own, `town` (the chart's inks;
`isInked()` in `theme.js` covers both), in which a district is a press of
timber-framed cottages, cream daub between dark oak posts and braces under
thatch or clay-tile roofs, along narrow lanes, ringed by a woven wattle fence
where it meets the gardens, with no stone walls: a district sits inside the
town wall, which is the only wall a town had round it. No rule changed.

Timothy, the fourth pass: *"once the tile is placed, don't show it in the
bottone anymore"*, *"move the little seal checkmark near where the tile is to
make it easier to place and confirm placement"*, *"when a cloister is placed,
your hand size is now +1 (so two after the first cloister, and so one). you
can choose any tile from your hand to play, you still draw 1"*, and *"i want a
keep tile with walls that end feature on each side, and some effect of some
kind. i also want like different quarters, like housing, trade, military,
etc. don't know what each would do or how that would work but yea maybe the
board is split into four smaller sections and like there's a tile that want
to be in each section, idk"*. Asked two questions, he took the recommendation
each time.

- **The four quarters.** A *quarter* was literally one of the four parts a
  town's two main streets cut it into, gate to gate. So the middle row and
  column of the square are the **high street** (drawn a shade lighter on the
  floor), and its four corners are the town's quarters. Each day deals each
  quarter a trade (seeded, so the same for everyone), and each trade wants one
  thing, paid at the end: **Housing +1 per district tile** in it, **Trade +3 per
  market cross** (a crossroads tile), **Church +3 per abbey**, **Garrison +6 if
  the keep stands in it**. A parchment tag at each corner of the square names
  the trade and shows what it is worth as the town stands. The tile cities are
  **districts** now, so that "quarter" means the four; the charter pays +2 per
  finished district.
- **The keep**, a citadel (`KEEP_TILE` in `tiles.js`): walls on all four sides,
  as an Abbazia's wildcard edges, so it fits against anything and ends every
  road and district it touches. **A road that ends at it counts it as a gate**,
  a fifth, for its highway. One to a deal, dealt within the first third of the
  square's worth of tiles (Claude's call: a keep dealt after the square is
  full is a keep you never see). Drawn as a citadel from above: its own
  curtain wall, round corner turrets, a donjon with a banner.
- **The hand.** You hold 1 tile, and 1 more for every abbey you have laid. The
  hand is filled from the pile at the start of a turn, so you still draw one a
  turn (two, the turn after an abbey), and you play any tile in it: touch a
  card to hold it up, touch it again to turn it. A tile that fits nowhere is
  set aside, from the pile or from the hand. The game deals through the mode
  (`drawNext`), which is the hook Duel's open pool already used.
- **Placing.** A tile put on a square **leaves the tray**; it is on the board
  now, and touching it there turns it. **The seal comes to the board**, centred
  on the staged tile's lower right corner (lower left at the right edge), so
  the decision and the yes are in the same place.

**What the fourth pass measures** (100 games each; the random player picks
from its hand at random, the bot plays whatever is held up; neither aims for
the quarters, so their quarter points are what falls out by chance):

| | mean | range | full | biggest hand (typical) | keep in the garrison | keep on a highway |
|---|---|---|---|---|---|---|
| 5×5 random | 96.3 | 63–135 | 53 | 2–3 | 11 | 77 |
| 5×5 bot | 97.3 | 68–123 | 48 | 2–3 | 10 | 75 |
| 7×7 random | 168.1 | 122–231 | 5 | 4–5 | 9 | 81 |
| 7×7 bot | 177.8 | 139–250 | 6 | 4–5 | 11 | 81 |

The bot's 7 × 7: 51.4 districts, 33.7 roads, 20.9 abbeys, 18.5 highways, 10.1
quarters, 24.8 charter, 18.4 unfinished. The hand fills the square more often
(the 5 × 5 is full half the time now, from four in ten), because a tile that
fits nowhere this turn can wait in hand for one where it does.

**The third pass**, before that:

Timothy, the third pass: *"no meeple. it's a solitary game, so you just claim
stuff simply automatically. so there's no meeple placement stage"*, *"let's
make a 5x5 and 7x7 version"*, *"the middle top left right and bottom castle
wall is a special gate, and if a road is connected to it scores +1 per tile.
this can stack if the road connects two three or all four gates"*, *"cities
need to be rethemed in some way now that the out kingdom border walls are the
city walls ... you tell me what makes sense historically"*, and *"cloisters
need to have a new function now that there a guarantee you'll fill the board
up"*. Asked four questions, he took the recommendation each time:

- **A walled town of quarters.** The square is one town inside one wall, the
  way Carcassonne's own Cité grew from several cores within a single wall, so
  a tile city is a **quarter** of it. Quarters pay as cities (2 a tile and 2 a
  pennant when finished), and at the end the town is granted a **charter: +2
  for every finished quarter**, so many small quarters can beat one big one.
- **Highways.** Roads end at a crossroads, so one road can only ever reach
  two gates. To let three and four stack, roads joined at a crossroads (a
  tile with more than one road on it: the three- and four-way junctions) are
  one **highway**, and at the end every highway pays **+1 per tile for each of
  the four town gates it reaches**. The town gates are the middle of each
  wall; a road out through any other part of the wall still just ends there.
- **Abbeys want quiet.** An abbey pays 1, and for each tile round it: **2 if
  it is all fields, 1 if a road runs through it, 0 if a quarter stands on
  it.** He chose "+1 for each square that is only field"; in the base deck the
  only all-field tile is the abbey itself (4 of 72), so that would almost never
  pay. The grading is Claude's call to keep his order of quiet and make it
  score, named to him. An abbey still finishes (and pays) when every square
  round it is filled, the wall counting as filled; otherwise it pays at the
  end on what is round it then. Historically the point: the Cistercians built
  away from towns.
- **Fields are the town's gardens** and score nothing. With no followers every
  field would otherwise pay: measured, about 40 points a game, most of it out
  of your hands.

**No followers.** Everything you build is yours. A road, a quarter or an abbey
pays when it is finished; whatever is unfinished pays at the end (a road 1 a
tile, a quarter 1 a tile and 1 a pennant, an abbey its quiet). There is no
claim step: the seal is the whole turn.

**Two sizes**, `stara` (7 × 7) and `stara5` (5 × 5), each its own daily deal
(the 7 × 7 keeps the seed it has had since day 1). A switch under the title
goes between them and keeps a game of each, so a tap on the other size never
throws a day away. The town gates sit in the middle square of each side on
either size, and the turrets on the seams one square in from them.

**What the third pass measures** (100 games each; the bot is `src/ai.js`,
which does not know about highways, the charter or quiet, so it barely beats
random play, and these numbers say little about what a player who plans for
the gates can reach):

| | mean | range | squares filled | square full | best highway, gates 0/1/2/3/4 |
|---|---|---|---|---|---|
| 5×5 random | 87.7 | 54–129 | 24.3 of 25 | 39 games | 19/68/12/1/0 |
| 5×5 bot | 89.5 | 61–127 | 24.3 of 25 | 46 games | 15/72/13/0/0 |
| 7×7 random | 148.2 | 105–197 | 46.2 of 49 | 2 games | 20/75/5/0/0 |
| 7×7 bot | 157.8 | 108–209 | 46.5 of 49 | 4 games | 18/78/4/0/0 |

The bot's 7 × 7 is 48.3 quarters, 33.7 roads, 20.3 abbeys, 11.1 highways,
23.6 charter and 20.8 unfinished. Three gates on one highway happened once in
400 games and four never: **stacking the gates is a skill, not something that
happens to you**, which is what it should be. The 5 × 5 fills nearly half the
time; the 7 × 7 still almost never does.

**The earlier passes**, as they were built:

The same day, the second pass: *"push the sqaure to the edge os the left and
right to allow space"*, *"make all the ui and everything medival themes and
cool. when you are using vector lines try to make it look more handrawn using
whatever technique you have access to"*, and *"the perimeter of the square
should be top down castle walls. they also end features for the sake of
scoring and finishing."*

**The rules** are the base game as printed: the 72-tile base deck, seven
followers, farms scored at the end, unfinished features at half, solo, on a
7 x 7 square with the start tile in the middle, **walled round**. The wall is
his rule: a road that runs into it ends there (at a gatehouse, in the
picture), and a city that runs into it is closed by it, so a single city cap
laid against the wall is a finished two-point city. It is `walled` on the
board: as a tile is wired, every road or city edge facing off the square
loses its open slot, the way an Abbazia or a city wall caps one in Soffiando.
Calls of Claude's, each with why:

- **A cloister counts the wall round it as tiles.** He said the walls end
  features "for the sake of scoring and finishing"; a cloister is finished by
  being surrounded, and the wall surrounds. So a cloister on the edge needs
  only its inside neighbours, five of them, and one in a corner three. It is
  `Board.enclosure`, which is `surroundCount` everywhere else.
- **The whole deck, not 48 tiles.** The square has 48 free squares and the
  deck has 71 tiles, so most days the deck outlasts the square. Dealing
  exactly 48 would leave a hole for every tile that fits nowhere; dealing the
  lot, with Carcassonne's own rule that a tile fitting nowhere is set aside,
  gives every hole the rest of the deck to find its tile. The day ends when the
  square is full or the deck is out.
- **The local date**, not UTC (Tesserae's): a daily thing on a phone should
  turn over at your midnight. Day 1 is 2026-11-18, so the screen says *No. 1*.
  The seed is hashed from `stara:YYYY-MM-DD`, so it never shares a deal with
  Tesserae.
- **Pure.** A new `spec.pure` makes the host ignore the workshop's bolted-on
  mechanics, edition, tiles-per-turn and follower switch for this mode. A daily
  puzzle is only the same puzzle for everyone if nobody's settings reach it.
- **The points by kind** (cities, roads, cloisters, farms, unfinished) are
  booked as they are paid, so the end card can say where the score came from.
  The farms are paid by the mode (`finalFarms = false`) so they land in that
  tally once.
- **Today's best** is kept in the browser (`tilemakers-workshop/stara/best/<date>`),
  and Play again deals the same day again. It is a convenience, not a record.

**The table.** A photograph: Poly Haven's "Oak Wood Planks" (CC0), which
covers 1.2 m of table, drawn to scale against a 45 mm tile so its planks are
about three tiles wide, as they would be under a real box. A warm lamp in the
middle falling off to the corners; the floor of the square a shade darker with
its squares ruled across it by hand; and a soft shadow under each tile,
because cardboard on a table casts one. All of the table is baked into one
canvas and blitted, since Starà's camera never moves. The square runs **edge
to edge**: the castle's corner towers touch the sides of the screen.

**The castle**, seen from above: a stone wall-walk with its flagstones, a
parapet of merlons along the outside, a round tower with a conical roof of
tiles at each corner, two square turrets with pyramid roofs along each side
(on the seams between squares, so a road can never meet the wall where one
stands), and a **gatehouse wherever a laid road meets the wall**, with a
portcullis, because that is where the road ends. The lamp is up and to the
left, so every shadow falls down and to the right, and the castle stands over
the tiles, its shadow falling across the squares along the edge. It is its
own layer, re-made only when a road reaches the wall (about 85 ms, once);
every other frame it is one blit.

**Drawn by hand.** Two techniques, both already in the repo or built on it:

- Anything drawn once and kept is drawn clean and then **bent as a picture**
  by `ink.js`: every pixel looked up a small, smoothly varying distance away,
  which makes every line in it waver like a nib's. The tiles get it by being
  drawn in the chart's inks (`spec.inked`), as the cloud kingdom's were; the
  castle gets it after it is painted, a wander and then the tooth of the paper.
- Anything drawn live, every frame, is **drawn as a hand draws it**
  (`sketch.js`, the method rough.js uses): a straight line is a shallow curve,
  its ends land a hair off and run a touch long, and it is gone over twice.
  Seeded from where it is, so it wavers the same way every frame instead of
  crawling. The lit squares, the ring round a tile you are about to lay, the
  ruled floor and the follower rings on the card are drawn this way.
- The page's own shapes (the roundel, the shield, the seal, the banner, the
  charter's rules and deckled edge) go through an SVG **displacement filter**
  (`#staraHand`, `#staraDeckle` in `index.html`): smooth noise pushing the
  outline about. Never the text: a wobbled letter is a misprint, not a hand.

**Medieval.** A blackletter title (UnifrakturMaguntia); words in IM Fell
English, cut from the Fell types of the 1670s; numbers in Cinzel's Roman
capitals, because Fell's old-style figures make a 0 read as an o. The score
on a heraldic shield, gules with a chief or; a red **wax seal** that lays the
tile; a forked banner for "No follower"; parchment tile backs on the pile;
and at the end of the day a **charter** on deckled parchment, ruled twice in
ink, with dotted leaders to the points. The fonts are self-hosted under the
SIL Open Font License, so the game still runs offline. The workshop's panel,
when the menu brings it back, is on parchment too (`spec.antique`).

**The interface.** While a Starà game runs, the workshop's panel, HUD and claim
box step aside. Top: a menu (which brings the panel back), the day, the score.
Middle: the square, fitted to the screen and held still (no pan, no zoom).
Bottom: the draw pile with its count, the tile in your hand, and the seal.

- The tile pops up off the pile. **Touch it to turn it**; it is seen to turn.
- **Touch a lit square** (or drag the tile onto one) and it sits there; touch
  it again, or the card, to turn it through only the ways it fits there. The
  **seal** lays it. Touching anywhere else puts it back in your hand.
- Dragged, the tile shrinks to its size on the board and follows your finger;
  over a square it hands over to the board's ghost, turned to fit if it fits
  that square another way, which is what dropping it there does anyway.
- (Second pass) Laid, the same tile stayed big on the card with a ring on each
  thing you could put a follower on, and a banner for "No follower". Gone in
  the third pass with the followers.
- One line of instructions under the card for your first six tiles ever, and
  then nothing.
- At the end, a card: the score, where it came from, how many squares were
  filled, today's best, Play again and Share.

**What it measures** (100 games each, `src/ai.js` against random play):

| | mean score | range | squares filled | square full |
|---|---|---|---|---|
| random, open border | 45.1 | 21–84 | 46.2 of 49 | 5 games |
| the bot, open border | 59.4 | 29–92 | 46.6 of 49 | 3 games |
| random, walled | 72.2 | 28–116 | 46.4 of 49 | 3 games |
| the bot, walled | 92.1 | 46–151 | 46.5 of 49 | 5 games |

With an open border the bot's 59 was 9.7 cities, 3.0 roads, 6.6 cloisters,
11.5 farms and 28.7 unfinished: half its score was work that could never
close, because anything that ran into the edge was dead. **The walls turned
that round.** Walled, its 92 is 30.3 cities, 6.2 roads, 15.2 cloisters, 24.1
farms (more closed cities to feed them) and 16.3 unfinished. The edge went
from the thing that ruins a feature to the cheapest way to finish one.

What has not changed: **the square is almost never filled**, about two and a
half holes a day that nothing in the deck fits. Fitting the shape is harder
than it looks and still pays nothing in itself, so if "fitting tiles into the
area" is meant to be the point, a bonus for a full square (or for each square
filled) is the obvious lever. Not built; it is Timothy's call.

---

## 15. Giardino — the daily walled garden

> **Built 2026-11-22, one pass** — `src/modes/giardino.js` (the rules, the
> plants and the tiles), `src/garden.js` (the beds, the plants as they grow,
> the rills, the fountain and the garden wall), Starà's screen
> (`src/stara-ui.js`) taught a garden's title, week and seed packet, and
> `drawCompany` in `src/render.js`. Checked by `checkGiardino` in the
> harness and "giardino on a phone" in the smoke test; measured by
> `tools/giardino-sim.mjs`.

Timothy, 2026-11-22: *"so i want, based on stara, to have a mode that's
actually like a little walled garden, and each tile is a plant, and the
mechanics are based off how plants actually need to be planted in a
polyculture farm. things like irrigations, some plants liking other plants,
some not liking others, and potentially something where every tile places
progresses time, so plants grow and change as we go. this new mode will be
called Giardino."*

**Question:** can the tiles be living things, so that what you place is
weighed against *time* (will it ripen?) and *company* (who is it next to when
it does?) rather than against an edge?

**From Starà** it keeps the walled square (7 × 7), the daily deal by local
date (its own seed, `giardino:YYYY-MM-DD`; day 1 is 2026-11-22), solitaire,
the hand, `pure`, the wooden table and the whole interface. A *walled* garden
is not a stretch of the theme: the medieval *hortus conclusus* and the
kitchen garden behind a brick wall are what the word meant for centuries.

**The rules**, each one a thing a real kitchen garden does:

- **The fountain** is the middle square, with a **rill** (a narrow stone
  water channel, as in the Moorish and Persian four-fold gardens) out of each
  side. Every other tile is one plant in a bed, and some beds have a rill
  across them: a stub ending in a basin, straight, a bend, a tee or a cross.
  A rill must meet a rill, soil meets soil, and the wall takes either.
- **Water** runs in every rill joined to the fountain. A plant is
  **watered** if running water is on its square or on one of the four beside
  it: water seeps sideways through soil a little way, and not round corners.
- **Thirst.** Thirsty plants (tomato, corn, squash, cabbage, lettuce) grow
  only in the weeks they are watered; rosemary only in the weeks it is not
  ("wet feet" rot it); the rest are hardy and grow either way.
- **Time.** Every tile laid is a week. At the end of each week every plant
  whose water is right grows a week, and one that has grown the weeks on its
  seed packet ripens and is **picked** there and then. The weeks keep their
  real order: lettuce and basil 4, marigold 5, rosemary 6, beans 7, carrots
  and fennel 8, onions 9, tomatoes and cabbages 10, corn and squash 11, the
  fig 14.
- **Company.** A plant picked pays its yield, **+1 for every friend in the
  eight squares round it and −1 for every foe**, never below 0. Friends and
  foes are pairs, so it works both ways, and each comes from the companion
  charts gardeners use, its reason written beside it in `FRIENDS` and `FOES`:
  the Three Sisters (corn, beans and squash), tomatoes with basil, carrots
  and onions, carrots with onions against the carrot fly, rosemary against
  the cabbage moth, lettuce in the fig's shade, marigolds with every
  vegetable; tomatoes and corn (one caterpillar eats both), tomatoes and
  cabbages, beans and onions, and fennel against every vegetable. Some of
  these are well studied (the Three Sisters, alliums and the carrot fly,
  fennel's allelopathy) and some are lore; the code says which is which.
- **Annuals** are picked once. **Perennials** (rosemary, the fig) are
  picked again every 6 weeks for the rest of the season.
- **The frost.** The season ends when the garden is full or nothing left
  fits. Whatever has not ripened is lost.

**The deck**: 71 plants and the fountain, 72 (the number Soffiando keeps):
tomatoes 6, basil 5, beans 7, corn 6, squash 6, onions 6, carrots 7,
cabbages 5, lettuces 7, rosemary 5, marigolds 6, fennel 4 and one fig tree.
About half carry a rill, thirsty plants more often than not; rosemary,
fennel and the fig never do.

Calls of Claude's, each with why:

- **A hand of two, always.** When to sow is half the game (a tomato sown in
  week 40 never ripens), and a single tile gives you no say in it.
- **The fig, one to a deal, dealt in the first third**, as Starà's keep is:
  a tree sown late never fruits.
- **Friends and foes are counted when a plant is picked**, not when it is
  sown, so you can still improve the company round a plant that is growing.
- **A picked annual stays in its bed, gone to seed** (a gardener leaves some
  to save seed) and still counts as company. Built first the other way, a
  picked bed went bare: by week 30 the garden was straw, and a neighbour that
  vanished the week it ripened was a rule nobody could see coming. Drawn
  faded to straw with pale seed heads.
- **Nothing is set aside.** You draw the first plant in the pile that has
  somewhere to go, and the ones passed over stay on top until they fit.
  Built first with Starà's set-aside, the fountain's four rills turned away
  every plant without a rill in the opening, and the fig was lost one deal in
  five.
- **Watered reaches four squares, not eight**: seeping water does not cut
  corners, and four keeps "is it watered?" something you can see at a glance.

**The look** (`src/garden.js`), seen from above and lit from the upper left
like Starà's table: each bed is tilled earth in a timber edge with gravel
between beds, so the garden reads as a grid of beds and paths; a crop grows
as four plants, one in each corner, so a rill always has room to run between
them; soil is darker where it is watered, a rill blue where water runs and a
dry bed of pebbles where it does not. Each plant is drawn at five stages,
sown (the drill and its seed packet on a stick), a seedling, young, grown
with its fruit coming, and ripe (how the hand shows it), and then gone to
seed. The wall is old brick under a stone coping, square piers with stone
balls at the corners, and ivy. All of it is inked by ink.js, as Starà's are.

**The interface** is Starà's, with a **seed packet** under the hand for the
plant held up: its name, its water, its weeks, its yield, its friends in
green and its foes in red. Staging a plant marks every friend round it with a
green + and every foe with a red −, so the company is seen before it is
sown, and the staged tile shows whether its rill will run and its soil be
watered. The week is under the title. No sizes and no quarter tags.

**What it measures** (100 deals each, `tools/giardino-sim.mjs`; the bot is
`src/ai.js` with Giardino's advice, the greedy player every tile in hand at
every square for the best company and water now; neither plans for the
frost):

| | mean | range | garden full | pickings | lost to the frost | harvest | friends | foes |
|---|---|---|---|---|---|---|---|---|
| random | 114.4 | 74–165 | 52 | 39.2 | 17.3 | 81.8 | 47.0 | −14.5 |
| greedy | 201.4 | 154–250 | 86 | 49.3 | 9.3 | 106.1 | 101.3 | −6.0 |
| bot | 196.5 | 145–249 | 91 | 49.3 | 9.8 | 105.4 | 98.3 | −7.2 |

- **Company is half the score** for anyone who looks at it (98 of 197), and
  the gap between looking and not is 72%. That is the polyculture working.
- **Water and time bite where they should.** The slow thirsty crops ripen
  about two times in three for the bot (tomatoes 65%, corn 67%, squash 69%,
  cabbages 64%) against nine in ten for the quick hardy ones, and a quarter
  of the time at random. About ten plants a day are lost to the frost even
  for the bot, which never plans for it, so timing the last weeks is skill
  still on the table.
- **The garden almost always fills** (91 days in 100 for the bot), unlike
  Starà's town: a rill is a looser shape to match than a road and a city.
  Fitting is not this mode's puzzle; when and next to whom is.

**Open, for the next pass** (none built):

- **Sun and shade.** In a real walled garden the north wall faces south and
  is a sun trap (figs, tomatoes, rosemary against it), and the south wall
  shades the beds behind it (lettuce likes that). The square's four walls
  would each get a character, the way Starà's quarters each have a trade.
- **Succession and rotation.** Sowing again into a bed gone to seed, and
  beans after a heavy feeder (they put back the nitrogen it took) paying
  more: the other half of how a polyculture is planned.
- **Pollinators.** A bee skep, one to a deal like the fig, that makes the
  flowering crops round it yield more.
- **Marigold may be too easy a friend** (every vegetable likes it) and fennel
  too easy a loner (it ripens 94% of the time at 5); both are one number to
  tune if play says so.

---

## 16. Contado — Starà's long form

> **Built 2026-11-27, one pass** — `src/modes/contado.js` (the land, the
> years, the commissions, the deal, keeping a run), the land's two rules in
> `src/modes/stara-city.js` (`cityOf`'s `land`, `wallOf`'s `slope`,
> `waterOf`), and terraces, cut earth and step shadows in `src/lowpoly.js`;
> Starà's screen (`src/stara-ui.js`) taught a year and a commission under the
> title, End the year, and a run's end card. Checked by `checkContado` in the
> harness and "contado on a phone" in the smoke test; measured by
> `tools/contado-sim.mjs`. **[`docs/STARA-FORMS.md`](docs/STARA-FORMS.md)**
> is how it and the daily are meant to relate.

Timothy, 2026-11-27: *"I also want to kind of start creating the idea that
there's a long form version of this mode and a short form, and that we can
kind of want to design them to be related to each other, but also like not
necessarily the same. Like one is the daily mode and one is a longer form
mode that might become like an actual video game."*

**Question:** what does Starà become when the city does not end with the day?

**The name.** The *contado* was the land a city-state ruled outside its
walls. The daily is a city in a day; this is a city and its land over years.
A working title.

**Shared with the daily**, through the one scorer: the pieces and places,
how a city is paid, streets meeting streets, the wall at a point a stretch
and a gate two, the high road, the aqueduct over everything, three in hand,
hold to seal and to lift, the screen and the model.

**Its own rules**, every one a call of Claude's to get a first long form
playable:

- **A run, not a day.** A new land and seed every run. Every move is kept in
  the browser (`tilemakers-workshop/contado/run`: the seed and the moves),
  and a run left unfinished is picked up where it was by playing its moves
  again on the same seed, which deals the same pieces. Once a run is over,
  "A new run" starts another.
- **The land has levels**, 0 to 4 (`makeLand`): a hill three and a half
  squares from the Comune in a direction of the seed's, a knoll about six
  off on another side, ripples between. The spring rises on the hill's
  shoulder two or three squares from the Comune, a level under the hill's
  top where it can be.
- **The slope is a wall.** A stretch of wall facing lower ground costs
  nothing; a gate there still costs its 1. (`wallOf` marks it `slope`.)
- **Water does not climb.** The aqueduct's channel holds the spring's level:
  water never runs into a span over ground higher than the spring. Spans
  stand on taller arches over lower ground.
- **Years.** Each year deals six pieces (one more every third year, up to
  nine): mostly houses, some plazas and aqueduct, and the one cathedral in
  the second year. When they are down (or the year is ended, when nothing
  fits), the year closes.
- **Commissions**, the half of the old Carcassonne app's Solitaire the daily
  never took. Each year the Signoria asks for one thing the shared scorer
  measures: so many squares of houses, houses beside a plaza, houses watered,
  houses in the cathedral's parish, a high road out on so many sides, or a
  city worth so much. The first year asks for houses. Met when the year
  closes, it pays **5** and the next year comes; missed, the run is over.
  A year's deal leans toward its ask (two runs of aqueduct for water, a plaza
  for plazas, enough houses for houses).
- **The targets.** A schedule by the year, first set a little under what a
  greedy city had at each year's end with every commission waved through
  (`GROWTH=1 node tools/contado-sim.mjs`); the parish rises every other year
  to 8, the high road to 4 sides. **Never asked for what the city already
  has**: the four that keep growing ask at least 8 houses, 4 by a plaza, 2
  watered or 10 of worth more than the city has when the year begins, and
  the two that stop are asked only while short. Never the same ask twice
  running. Moving the spring nearer and leaning each year's deal toward its
  ask then made cities grow faster than the schedule (now about 14 squares
  of houses a year, 5 beside a plaza, 4 watered and 2 on the driest land, 17
  of worth), so for most cities the growth rule is what binds, and the
  plaza, slowest to grow, ends most runs.

**The look.** Contado has only the model's views (Top and Iso): the inked
table cannot show a land with levels. Each square of land is a terrace at its
level with cut earth down to a lower neighbour and the shadow of the step
thrown onto it; higher ground is a little lighter, as a map tints its
heights, which is how terraces are told apart from straight above. The city
stands on its terraces, a stretch on a brow is a low parapet rather than a
curtain wall, and the aqueduct's arches grow over the valleys.

**What it measures** (`node tools/contado-sim.mjs`, 30 greedy runs; greedy
never reads the year's ask, so these are floors):

- a run lasts **2 to 15+ years, median 6**;
- what ends it: the plaza ask 16 times, worth 5, water 4, the cathedral's
  parish 2; 3 runs passed year 14;
- no run ends in its first year.

Tuning on the way there, worth keeping: with targets that rose each time a
kind was asked (not with the year), a greedy city outgrew them and one run
reached year 15 and 196 squares; with the spring four to six squares out,
water ended 8 runs in 30 in year 2 (two runs of aqueduct could not reach);
with the parish rising every year, a cathedral laid at the edge became a
trap that ended 13 runs in 30.

**Open, his to decide** (docs/STARA-FORMS.md has them in full): the name;
whether one missed commission should end a run or cost patience; whether a
year should be dealt from a plan, as the daily is; bringing back the fifth
pass's places (city.js still draws them) one every few years; the land in the
daily; and whether the long form is a digital game, as it reads.

---

---

# Mechanics — bolt onto any mode

Cheap, orthogonal, and each changes several modes at once. This is where the
leverage turned out to be: four of the twelve designs above are here rather
than in the mode list, and they're worth more for it — and two rules that
started life as whole modes (the cloud kingdom's lifting, Strata's stacking) turned out to
be better as switches than as places.

| Mechanic | What it does | Built |
|---|---|---|
| **Drafting market** (#8) | Removes draw luck, adds a cost model with no currency | ✔ |
| **Lift placed tiles** | The cloud kingdom's verb, anywhere | ✔ |
| **Build on top** | Strata's rule, anywhere | ✔ |
| **Recall a follower** | Take one back instead of claiming | ✔ |
| **Followers walk on** | The wagon, from Abbey & Mayor | ✔ |
| **Hidden objectives** (#10) | Imperfect information, bluffing | ✔ (ten of them) |
| **Fog** (#10) | Exploration becomes real | ✔ |
| **Two-faced tiles** (#12) | A tile is a state, not a noun | ✔ (ten pairs) |
| **Rising tide** (#7) | A clock, and pressure on every mode at once | ✔ |
| **King & Robber Baron** | End bonuses for the largest city and longest road | ✔ |
| **The River** | Carcassonne's mini-expansion, laid first | ✔ |
| **Inns & Cathedrals** | Doubles a finished road, triples a finished city, voids both if open | ✔ |
| **Big follower** | Counts as two for majorities | ✔ |
| **Abbey tile** | One each, fills an enclosed hole, scores 9 | ✔ |
| **Builder** | Extend what you hold, get another tile | ✔ (simplified) |
| **Trade goods** | Wine / grain / cloth, 10 for each majority | ✔ |
| **Oracle dice** | Uncertainty the table resolves narratively | ✔, inside The Chronicle |
| **Hand of tiles** | Choice instead of fate | ✔, as the `Drafting market` modifier |
| **Asymmetric powers** | Each player breaks one rule | ✔ (six of them) |
| **Turn timer** | Kills analysis paralysis, changes the whole feel | not built |
| **Co-op vs the deck** | The deck plays events against the table | not built |

Plus **tiles per turn**, one to five, which isn't a mechanic so much as a knob
on the turn itself — each tile is a full place-and-act step, so in a walking
mode three means three tiles and three moves.

Three rules are simplified where the UI has nowhere to ask a question: Marches
auto-spends muster chits, the builder uses any of your followers rather than
its own figure, and only the active player is offered a wagon walk. Each is one
dialog away from the real rule.

Asymmetric powers is built — six of them, dealt at the start and **public**,
because hidden agendas already occupy the bluffing space and a hidden power
would only be an agenda you cannot plan around. The interest is in everyone
knowing the Mason wants the cathedral and racing him for it anyway.

Every one of them resolves at one of two places the engine already asks a
question: `Game.award()`, where a closed feature pays its winners, and the
follower supply at setup. That is why it was cheap. The Mason, the Wayfarer and
the Abbot pay more for a feature type; the Hermit is paid in full for what he
never finished; the Recruiter gets two more followers; the Steward takes a tie
outright. A seventh power that needed a third hook would want the dialog work
below built first.

**The two still unbuilt are the turn timer and co-op vs the deck.**

---

# Shared engine work

Three primitives were supposed to unlock most of the list. Two got built and
did exactly that; the third turned out not to be needed yet.

### 1. A mutable board — `Board.remove()` and `Board.rebuild()` ✔

Union-find can't split, so removal can't be incremental. It doesn't need to be:
`cells` is the source of truth and connectivity is **recomputable**.

```js
rebuild() {
  this.parent.clear(); this.data.clear();
  for (const cell of visibleCellsInPlacementOrder) this.link(cell);
}
```

O(n) per removal with n ≈ 100. Free at this scale, and the same call now
supports **lifting** (Soffiando), **covering** (Strata), **flipping** (two-faced)
and **flooding** (rising tide) — one primitive, four features, which is the
best ratio anything in this document achieved.

Two things the design flagged as fiddly, and one it missed:

- `scored` is component-level and components change, so it moved to
  `board.scoredParts`, a set of cell-feature keys. Meeples moved onto their
  cell and are re-attached during replay.
- **The one it missed:** during a replay, a cell's neighbour may not be linked
  yet, because it was placed later. `link()` has to skip those — that
  neighbour makes the same join from its own side when its turn comes. Without
  the guard, `union()` reaches into an empty component and every mode that
  removes a tile crashes on its first removal. The harness caught it in the
  first run.

### 2. Pieces — multi-cell footprints ✔

`Piece = {cells: [{dx, dy, type, rot}]}` plus `canPlacePiece` / `placePiece`
laying the cells in order. `board.js` needed nothing new; the work was in the
renderer and hit-testing, as predicted.

The part the design got wrong: it assumed pieces would be **authored**. They're
**generated** — a shape is picked and filled by search with tiles whose shared
edges agree. That removes the whole class of hand-checking bugs the design was
worried about, and it means the piece pool is effectively infinite.

### 3. Fields as real features ✔

**Built, and built exactly as this section predicted it would be.** `src/tiles.js`
cuts the tile perimeter into eight half-edges numbered clockwise from the
top-left; `halfPartner` is the whole joining rule, since crossing a seam
reverses the clockwise order. A field is an ordinary component from there on, so
the union-find and the `open` counter did not change at all, just as predicted.
`allFields` reads them off the board, `citiesFed` counts only the cities that
actually closed, and `farmPayouts` settles them at the end with majority, the
3-or-4 rate and pigs raising it for their owner alone. The `fields` mechanic is
`on` by default and marked `live`.

The reasoning that got it there, which still holds:

The World tilesets were the evidence for why this was a *format* problem rather
than a missing feature type. Forests, mountains, lakes and rivers each went in as
one line in a table plus one drawing function, inheriting edge matching, merging
and the completion counter untouched. Fields don't fit that mould because they
need **half**-edges, not because they're new — a road running out to a tile's
edge splits the field either side of it without the edge letter changing at all.

**Marches still does area control by banner flood-fill, and that is a choice
rather than a leftover.** The thing that makes the mode good is the *supply*
rule, not the granularity of the territory, so it was never rewritten onto
fields once fields existed.

### And one refactor: a mode registry ✔

Done first, and it paid for itself immediately. `Game` is now a host that runs
the phase machine and calls hooks; each mode is one file in `src/modes/`
exporting a class plus a spec. The dropdown, the hint, the player-count limits,
the panel and the action buttons are all built from that spec — adding the
eighth mode touched exactly one new file and one line of `index.js`.

### And one thing the design didn't ask for: a computer player ✔

Not on the list, and it turned out to be a consequence of primitive #1 rather
than a project of its own. If a board can have a tile taken off it and rebuild
itself exactly, then a bot doesn't need a model of the rules: it plays the move
for real, scores the position the board reports, and takes the move back. One
file, `src/ai.js`, and it plays all twelve modes without knowing that modes
exist.

What it evaluates is the part that generalises — what closed, what the closure
pays, who is standing in it, what an open feature will probably be worth by the
end, and what it is leaving one tile from closing for the next player. What it
can't see is everything a mode scores on its own books, so that knowledge went
back to the modes as two hooks, `botPlaceBonus` and `botMoveValue`. That's the
mode registry earning out again — a whole new consumer of the hooks, and not
one line of `game.js` or the renderer knows it exists.

Two things it turned up immediately, neither of which random play could have:

- **Expedition's caves are free turns.** A bot that mines them properly runs a
  two-player game from 96 turns to 670 and from 26 points to 285, because
  interior turns don't consume the surface deck and every cave tile can carry
  treasure. Both players score similarly, so it isn't unfair — it's unbounded.
  `EXPEDITION_RULES.caveTurnLimit` was declared for exactly this and is read by
  nothing; wiring it up is the fix.
- **The bot ladder is real.** Sharp beats Steady in 88% of decided games and
  Steady beats Careless in 86%, which says the evaluation is doing the work and
  the noise is doing what noise should.

---

# What playing them should tell you

The build order is spent. What's left is the part only you can do, which is
deciding which of these is the game.

A few things the harness noticed that are worth watching for at the table:

- **Duel** finishes in ~22 turns and scores land between 0 and 28. That spread
  is healthy — it means the draft and the bounded board are doing work. If it's
  *not* fun, that's the single most useful negative result in the whole
  document, because everything else assumes it is.
- **Soffiando** scored *low* at first — a mean of 3 across random play, 10 across
  bot games, where Classic runs 28 and 45. That was the thesis working (nothing
  pays until it closes, and the wind keeps things from closing) but it sat close
  to the edge: if a game can end with everyone on 4, the wind is winning too
  often. *Several passes later it ran 131 across random play and 172 across bot
  games*, and the question had inverted twice over. The twelfth pass put the
  followers back in the box — they come home off anything finished — and it
  runs **41 across random play and 91 across bot games** now. The gap between
  the two numbers is the thing worth watching, and taking it from 1.3× to 2.2×
  is the whole point of that rule: the sfera passes pay for everything on the
  board every time one fires, so a lot of a random player's score used to
  arrive whether they meant it or not.
- **Marches** is capped at twelve rounds because uncapped income compounds into
  meaningless numbers. If the campaign feels short, raise the cap before you
  touch the scoring — the round count is the tuning knob, not the points.
- **Descent** loses most random runs by depth two, which is roughly right for a
  roguelike but says nothing about how it plays with actual decisions. The
  boons are where the mode lives; if they feel weak, they're too small, not too
  few.
- **The Chronicle** can't be judged by score. Judge it on whether people keep
  taking turns, and whether the exported log is worth reading back.

**The two I'd still bet on for the full game:** Descent, because roguelike
structure solves the "when does it end and why do I replay it" problem that
every other mode here has — and Strata, because height-as-elevation is the only
idea in this document that isn't already a board game.

---

## 17. Cinta: the daily town

> **Built** 2026-12-23: `src/modes/cinta.js`, checked and measured by
> `tools/cinta.mjs`. A cinta is the ring of walls round an Italian town.

**Question:** with scoring and followers taken away, is fitting a fixed order
of tiles into the smallest length and width enough for every day?

**From Scala** (2026-11-12, unmerged): its *Fill the square* switch was this
game. Scala measured that its ladder of road and city sizes fights the square,
so the ladder is gone and the square is the whole game.

**The rules.** The same tiles in the same order for everyone, all of it shown.
Edges match. The result is length + width of the box round everything laid, +1
for a tile that fitted nowhere. No followers. Undo is free.

**Calls of Claude's:**

- **Length + width, not area.** A single row has no gaps, so area would call it
  perfect.
- **The day is made backwards**: a full rectangle of town is drawn, then taken
  apart in an order that can be laid back. So perfect is known to exist, and
  `tools/cinta.mjs` checks that nothing can beat it.
- **The town's own wall never cuts a city.** That makes a city edge a hint: the
  tile belongs further in. Roads run out through gates.
- **The deck is whatever the town needed**, from the plain tiles and the
  workshop's road and city experiments, with cities three times as likely.
- **Finished cities part two towns of the same size.** The score is coarse, and
  this gives the cities something to do without changing his rule.
- **The week grows**: 4x4 on Monday to 6x6 at the weekend.

**On the engine:** a mode may answer `frame(staged)` (a measured box),
`view()` (what the camera keeps in sight), `city` and `insideWall` (a wall drawn
by castle.js, for a spec marked `ringed`), and put `<canvas data-tile="D">` in
its panel to have that tile drawn there.

**Measured** (100 towns a size; par looks at the tile in hand only): par is 1
over perfect in the middle and 2 at the 90th percentile, and finds a perfect town
on 3 to 7 in 100. About seven tiles in ten have a city on them.

**What to watch:** most days will end on perfect, +1 or +2. If that is flat even
with the cities, count the gaps inside the wall.
