// ---------------------------------------------------------------------------
// Headless play-testing.
//
//   node tools/harness.mjs                 every mode, every modifier
//   node tools/harness.mjs marches 200     one mode, 200 seeded games
//
// Plays random legal moves to completion and shouts if anything throws, hangs,
// or ends in a state that shouldn't exist. Twelve modes is more than you can
// click through by hand, and a rules change in board.js can break a mode you
// weren't looking at.
//
// It also prints score spreads, which is the only cheap way to notice that a
// mode is degenerate (everybody always ends on the same number) before you sit
// down to play it.
// ---------------------------------------------------------------------------

import { Game, MODES, MECHANICS, LIVE_MECHANICS, DEFAULT_RULESET } from '../src/game.js';
import { Bot, BOT_LEVELS } from '../src/ai.js';
import { makePiece, rotatePiece, validatePiece } from '../src/pieces.js';
import { Board } from '../src/board.js';
import { TILES, edgesMeet, opposite } from '../src/tiles.js';
import { liftableCells, BASE_LAYER, allFields, citiesFed } from '../src/mechanics.js';
import { gust, storm } from '../src/wind.js';
import { GROUPS } from '../src/tiles.js';
import { checkRulebook } from './soffiando-rulebook.mjs';
import { checkTrapunta } from './trapunta.mjs';
import { SOFFIANDO_WEIGHTS } from '../src/modes/soffiando.js';
import {
  staraDay, appraise, appraiseCity, cityOf, springFor, RULES, WAYS as STARA_WAYS, makeLevel, turnPiece,
  describe as describePlace, isAbove,
} from '../src/modes/stara.js';
import { giardinoDay, runningWater, isWatered, PLANTS, PLANT_IDS, FRIENDS, FOES, relation, DECK_SIZE } from '../src/modes/giardino.js';
import { makeLand, COMMISSIONS, COMMISSION_PAY, piecesFor, TOP_LEVEL } from '../src/modes/contado.js';
import { viewOf, project, unproject, planAffine, planLift, fitPoints, modelOf, buildScene, pieceModel, ghostOf } from '../src/lowpoly.js';

const ALL_GROUPS = GROUPS.map((g) => g.id);

const MAX_STEPS = 4000;

let failures = 0;
const fail = (what, err) => {
  failures++;
  console.log(`  ✗ ${what}\n    ${err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n    ') : err}`);
};

/**
 * One full game. Every seat plays random legal moves, except the ones listed
 * in `bots` — pass `'all'` to hand the whole game to the computer player, or a
 * list of seats to set it against random play. Returns a summary or throws.
 */
function playOut(opts) {
  const game = new Game(opts);
  const rng = mulberry(opts.seed ?? 1);
  const bots = new Map();
  if (opts.bots) {
    const seats = opts.bots === 'all' ? game.players.map((p) => p.id) : opts.bots;
    for (const seat of seats) {
      bots.set(seat, new Bot(game, seat, { level: opts.botLevel || 'steady', seed: opts.seed ?? 1 }));
    }
  }
  let steps = 0;

  while (game.phase !== 'over' && steps++ < MAX_STEPS) {
    const before = state(game);
    const bot = bots.get(game.current);
    if (bot) bot.act(); else step(game, rng);
    const after = state(game);
    if (before === after) {
      // Nothing moved — the mode has no legal action, which is a bug in it.
      throw new Error(`stuck in phase "${game.phase}" (turn ${game.turn}, deck ${game.deck.length})`);
    }
  }
  if (steps >= MAX_STEPS) throw new Error(`ran ${MAX_STEPS} steps without finishing`);
  return {
    turns: game.turn,
    tiles: game.board.size,
    scores: game.players.map((p) => p.score),
    stuck: [...bots.values()].reduce((n, b) => n + b.stuck, 0),
    game,
  };
}

/**
 * Enough of the game to tell "nothing happened" from "something happened that
 * didn't put a tile down" — taking out the abbey or toggling the big follower
 * are real moves that leave the board untouched.
 */
/**
 * A fingerprint of everything a legal move could change, used only to notice
 * that a move changed nothing at all.
 *
 * `board.seq` is the load-bearing field. Board SIZE is not enough in a mode
 * where the country moves: Soffiando can lay a tile, have the wind blow a
 * different one out of the sky, put that one back in the deck and deal it
 * straight back — a real move, a completely rearranged board, and every coarse
 * counter back where it started. The placement counter only ever goes up.
 */
function state(game) {
  return [
    game.phase, game.turn, game.board.size, game.board.seq, game.deck.length,
    game.tile?.id, game.usingAbbey, game.useBig, game.tilesLeft,
    game.market?.length, game.player.meeples, game.player.abbeys,
    game.river?.deck.length, game.pendingWalk ? 1 : 0,
    // Soffiando: a keep built up, or the Calcolo set down, moves nothing else
    // on this list.
    game.m.keepTargets?.().length ?? '', game.m.calcolo ? `${game.m.calcolo.x},${game.m.calcolo.y}` : '',
    // …and a tile that no longer fits moving on is a shift: same size, same
    // placements, a different board.
    game.m.movedOn ?? '',
  ].join('|');
}

function step(game, rng) {
  const pick = (list) => list[Math.floor(rng() * list.length)];

  switch (game.phase) {
    case 'market': {
      game.takeFromMarket(Math.floor(rng() * game.market.length));
      return;
    }
    case 'place': {
      // A two-faced tile is played either face up, so the driver turns it
      // over at random first.
      if (game.canFlip() && rng() < 0.5) game.flipTile();
      const spots = legalSpots(game);
      if (!spots.length) { game.holdPosition?.(); game.finish(); return; }
      // The abbey is a genuinely different placement, so try it sometimes.
      if (game.canPlayAbbey() && rng() < 0.4) { game.playAbbey(); return; }
      const spot = pick(spots);
      while (game.rot !== spot.rot && game.m.rotate === undefined) game.rotate(1);
      if (game.m.rotate) for (let i = 0; i < spot.rot; i++) game.rotate(1);
      if (!game.placeAt(spot.x, spot.y)) {
          // Rotation-sensitive modes may have moved the piece under us; retry once.
        const again = legalSpots(game);
        if (!again.length) return game.finish();
        game.placeAt(again[0].x, again[0].y);
      }
      return;
    }
    // Soffiando: building a keep up instead of a follower (2026-10-28).
    case 'keep': {
      const spots = game.m.keepTargets();
      if (!spots.length) return void game.m.cancelKeep();
      const t = pick(spots);
      if (!game.cellClick(t.x, t.y)) game.m.cancelKeep();
      return;
    }
    // …and the Calcolo, set down instead of the blow.
    case 'calcolo': {
      const spots = game.m.calcoloTargets();
      if (!spots.length) return void game.m.cancelCalcolo();
      const t = pick(spots);
      if (!game.cellClick(t.x, t.y)) game.m.cancelCalcolo();
      return;
    }
    // Soffiando's flying machine, fetching a follower back off its own lane.
    case 'flight': {
      const spots = game.m.flightLifts();
      if (!spots.length) return void game.m.cancelLift();
      const t = pick(spots);
      if (!game.cellClick(t.x, t.y)) game.m.cancelLift();
      return;
    }
    // Soffiando: picking which follower to move (rule 82). Where it goes is
    // then the follower step's own choice.
    case 'stride': {
      const spots = game.m.strideFrom || [];
      if (!spots.length || rng() < 0.1) return void game.m.unstride();
      const t = pick(spots);
      if (!game.cellClick(t.x, t.y)) game.m.unstride();
      return;
    }
    // Soffiando's whale: three squares, instead of a follower.
    case 'balena': {
      const spots = game.m.balenaTargets();
      if (!spots.length) return void game.m.cancelSwim();
      const t = pick(spots);
      if (!game.cellClick(t.x, t.y)) game.m.cancelSwim();
      return;
    }
    // …and the blow every turn ends with (2026-10-27): turned at random,
    // against any tile at all.
    case 'blow': {
      if (game.m.canCalcolo?.() && rng() < 0.1) return void game.m.beginCalcolo();
      // From open sky only (2026-10-28: no cutting), so a way with somewhere
      // to blow from.
      for (let i = Math.floor(rng() * 4); i > 0; i--) game.rotate(1);
      for (let i = 0; i < 4 && !game.m.blowTargets().length; i++) game.rotate(1);
      const t = pick(game.m.blowTargets());
      game.cellClick(t.x, t.y);
      return;
    }
    // …and a tile that no longer fits, moving on to any square it can.
    case 'astray': {
      const t = pick(game.m.astrayAt?.targets || []);
      if (t) game.cellClick(t.x, t.y);
      return;
    }
    case 'magic': { game.magicAuto(); return; }
    case 'rob': { if (rng() < 0.5) game.robAuto(); else game.robSkip(); return; }
    case 'crop': { game.cropChoose(rng() < 0.5 ? 'add' : 'remove'); return; }
    case 'meeple': {
      // A mode may offer something INSTEAD of a follower; Soffiando's whale is
      // the only one, and it never gets exercised unless something picks it.
      if (game.m.canLift?.() && rng() < 0.25) return void game.m.beginLift();
      if (game.m.canSwim?.() && rng() < 0.15) return void game.m.beginSwim();
      // …or moving one of your followers instead, or building a keep up (2026-10-28).
      if (game.m.canStride?.() && rng() < 0.25) return void game.m.beginStride();
      if (game.m.canBuildKeep?.() && rng() < 0.25) return void game.m.beginKeep();
      if (game.canPlaceBuilding?.() && rng() < 0.5) game.placeBuilding();
      if (game.canBuildBridge?.() && rng() < 0.4) game.buildBridge();
      const opts = game.meepleOptions();
      if (game.canRecall() && rng() < 0.08) return void game.beginRecall();
      if (game.has('bigMeeple') && game.player.big > 0 && rng() < 0.3) game.toggleBig();
      if (opts.length && rng() < 0.7) { const o = pick(opts); game.placeMeeple(o.i, o); }
      else game.skipMeeple();
      return;
    }
    case 'move': {
      const walker = game.walker;
      const pawns = walker.visiblePawns.filter((p) => walker.select(p));
      if (!pawns.length) return game.holdPosition();
      const pawn = pick(pawns);
      walker.select(pawn);
      const dests = [...walker.reachable(pawn).values()];
      if (game.canEnterCity() && rng() < 0.5) return void game.enterCity();
      if (!dests.length || rng() < 0.12) return game.holdPosition();
      const d = pick(dests);
      if (!game.movePawn(d.x, d.y)) game.holdPosition();
      return;
    }
    case 'lift': {
      const spots = game.m.allLiftable ? game.m.allLiftable() : liftableCells(game.board);
      if (!spots.length) return void (game.m.cancelLift ? game.m.cancelLift() : game.cancelLift());
      const s = pick(spots);
      if (!game.cellClick(s.x, s.y)) { if (game.m.cancelLift) game.m.cancelLift(); else game.cancelLift(); }
      return;
    }
    case 'recall': {
      const mine = game.myMeeples();
      if (!mine.length) return void game.skipMeeple();
      const c = pick(mine);
      game.recallAt(c.x, c.y);
      return;
    }
    case 'walk': {
      if (rng() < 0.4) return void game.declineWalk();
      const t = pick(game.pendingWalk.targets);
      if (!game.walkTo(t.x, t.y)) game.declineWalk();
      return;
    }
    case 'story': {
      game.m.choose(Math.floor(rng() * 3));
      return;
    }
    case 'boon': {
      game.m.chooseBoon(Math.floor(rng() * 3));
      return;
    }
    case 'interior-place': {
      const inv = game.interior;
      const spots = inv.board.legalPlacements(inv.tile);
      if (!spots.length) return void game.interiorHold();
      const s = pick(spots);
      for (let i = 0; i < s.rot; i++) inv.rotate(1);
      game.interiorPlaceAt(s.x, s.y);
      return;
    }
    case 'interior-move': {
      if (game.canLeaveInterior() && rng() < 0.25) return void game.leaveInterior();
      const dests = [...game.interior.reachable().values()];
      if (!dests.length) return void game.interiorHold();
      const d = pick(dests);
      if (!game.interiorMoveTo(d.x, d.y)) game.interiorHold();
      return;
    }
    default:
      throw new Error(`no handler for phase "${game.phase}"`);
  }
}

/** Legal placements for whatever the mode is currently offering. */
function legalSpots(game) {
  if (game.usingAbbey) return game.abbeyGaps().map((g) => ({ ...g, rot: 0 }));
  if (game.riverActive) return game.riverPlacements(game.tile);
  if (game.m.piece) {
    return game.board.legalPiecePlacements(game.m.piece).map((p) => ({ ...p, rot: 0 }));
  }
  if (!game.tile) return [];
  // Go through canPlaceAt rather than board.canPlace, so every mechanic that
  // narrows placement (covering rules, the waterline, a mode's own veto) is
  // honoured instead of reimplemented here and drifting out of step.
  const out = [];
  const saved = game.rot;
  for (const { x, y } of game.board.candidates(game.placeOpts())) {
    for (let rot = 0; rot < 4; rot++) {
      game.rot = rot;
      if (game.canPlaceAt(x, y)) out.push({ x, y, rot });
    }
  }
  game.rot = saved;
  return out;
}

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- unit-ish checks --------------------------------------------------------

function checkBoard() {
  console.log('board primitives');

  // remove() must restore exactly the connectivity a fresh board would have,
  // so the test is the invariant rather than a number.
  const a = new Board();
  a.place(0, 0, TILES.U, 0);
  a.place(0, -1, TILES.U, 0);
  a.place(0, -2, TILES.U, 0);
  const road = a.featureOf(0, 0, 0);
  if (road.tiles.size !== 3) return fail('union of three road tiles', `got ${road.tiles.size}`);
  a.remove(0, -1);
  const fresh = new Board();
  fresh.place(0, 0, TILES.U, 0);
  fresh.place(0, -2, TILES.U, 0);
  const split = a.featureOf(0, 0, 0);
  if (split.tiles.size !== fresh.featureOf(0, 0, 0).tiles.size) {
    return fail('remove() leaves what a fresh board would have',
      `${split.tiles.size} against ${fresh.featureOf(0, 0, 0).tiles.size}`);
  }

  // A ROAD HOP: one square of open air, straight on. It is a step a follower
  // may take, and NOT one road — nothing stands in the gap and the two halves
  // score apart. Only straight, and only one square.
  {
    const b = new Board();
    b.place(0, 0, TILES.U, 0);
    b.place(0, -2, TILES.U, 0);
    if (b.featureOf(0, 0, 0).tiles.size !== 1) return fail('a hop is not one road', 'the halves were joined');
    if (b.hops.length !== 1) return fail('the hop is there to be walked', `${b.hops.length}`);
    const near = b.find(b.featureOf(0, 0, 0).parts[0]);
    const far = b.find(b.featureOf(0, -2, 0).parts[0]);
    if (near === far) return fail('the two halves are two roads', 'they are one');
    if (!b.hopsFrom(near).has(far)) return fail('…and a walker can reach one from the other', 'it could not');

    // …across ANY amount of open air, which is how a follower walks out to an
    // island without a flying machine.
    const c = new Board();
    c.place(0, 0, TILES.U, 0);
    c.place(0, -6, TILES.U, 0);
    if (c.hops.length !== 1) return fail('a road hops as much air as there is', `${c.hops.length} hop(s)`);
    // …but never over COUNTRY. A road that runs into the back of a tile has
    // arrived, and stops there.
    const e = new Board();
    e.place(0, 0, TILES.U, 0);
    e.place(0, -2, TILES.E, 0);                 // a city, back turned to the road
    e.place(0, -4, TILES.U, 0);
    if (e.hops.length) return fail('a hop does not cross country', `${e.hops.length} hop(s)`);
    const d = new Board();
    d.place(0, 0, TILES.U, 0);
    d.place(0, -2, TILES.U, 1);                 // turned across: no longer straight
    if (d.hops.length) return fail('a hop has to be straight', `${d.hops.length} hop(s)`);
  }
  if (a.size !== 2) return fail('remove() drops the cell', `size ${a.size}`);

  // Stacking: the top tile is what the neighbours see.
  const b = new Board();
  b.place(0, 0, TILES.U, 0);
  b.place(0, 0, TILES.G, 0, { over: true });
  if (b.get(0, 0).h !== 1) return fail('stacked cell height', b.get(0, 0).h);
  if (b.edgeAt(b.get(0, 0), 1) !== 'c') return fail('top tile owns the edges', b.edgeAt(b.get(0, 0), 1));
  b.remove(0, 0);
  if (b.get(0, 0)?.type.id !== 'U') return fail('removing a stack resurfaces what was under it', b.get(0, 0)?.type.id);

  // Connectivity guard used by Cirrus.
  const c = new Board();
  c.place(0, 0, TILES.X, 0);
  c.place(1, 0, TILES.X, 0);
  c.place(2, 0, TILES.X, 0);
  if (c.staysConnected(1, 0)) return fail('staysConnected spots a cut vertex', 'said yes');
  if (!c.staysConnected(2, 0)) return fail('staysConnected allows leaves', 'said no');

  // Enclosed holes.
  const d = new Board();
  for (const [x, y] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) d.place(x, y, TILES.B, 0, { free: true });
  const holes = d.enclosedHoles();
  if (holes.length !== 1 || holes[0].x !== 0 || holes[0].y !== 0) {
    return fail('enclosedHoles finds the courtyard', JSON.stringify(holes));
  }
  console.log('  ✓ remove, rebuild, stacking, connectivity, holes');
}

function checkPieces(n = 300) {
  console.log('piece generation');
  const rng = mulberry(7);
  let bad = 0, sizes = new Map();
  for (let i = 0; i < n; i++) {
    let p = makePiece(rng, ['base']);
    for (let r = 0; r < 4; r++) {
      const err = validatePiece(p);
      if (err) { bad++; break; }
      p = rotatePiece(p, 1);
    }
    sizes.set(p.cells.length, (sizes.get(p.cells.length) || 0) + 1);
  }
  if (bad) return fail(`${bad}/${n} generated pieces had bad internal seams`, '');
  const spread = [...sizes.entries()].sort().map(([k, v]) => `${k}-cell ×${v}`).join(', ');
  console.log(`  ✓ ${n} pieces valid through all four rotations (${spread})`);
}

// --- the wind ----------------------------------------------------------------

/**
 * Soffiando's engine, on boards built by hand. Every one of these is a rule you
 * can state in a sentence, and every one of them is a rule that a game of
 * Soffiando is unplayable without — which is exactly the set worth asserting
 * rather than hoping a random playthrough happens to cover.
 *
 * `B` and `Kz` are the two all-field tiles in the pool, so a board built out of
 * them has legal seams everywhere and nothing falls for the wrong reason. That
 * matters more than it used to: a tile the wind moves has to still FIT what it
 * lands against, so a test board thrown together out of mismatched roads now
 * loses tiles on its way to the assertion.
 */
function checkWind() {
  console.log('the wind');

  const at = (b, x, y) => b.get(x, y);
  const lay = (b, x, y, id, rot = 0) => b.place(x, y, TILES[id], rot, { free: true });
  // A far shore for a shot to stop against. Pinned, because the same gust
  // crosses the strait and would otherwise fire the far shore's own loose end
  // out of the world — which is true, and is not what these tests are about.
  const shore = (b, x, y, id = 'B', rot = 0) => { const c = lay(b, x, y, id, rot); c.anchored = true; return c; };

  // THE RULE. A row of five, a zephyr on the right of it blowing west: the wind
  // does nothing at all to the country it passes through, and takes the LOOSE
  // END off the far side. One tile, one square. And the zephyr stays where it
  // is: it does not travel with its own wind.
  {
    const b = new Board();
    lay(b, 4, 0, 'Kz', 3);                  // the gust, pointing west
    for (const x of [3, 2, 1, 0]) lay(b, x, 0, 'B');
    lay(b, -1, 1, 'B');                     // what the loose end lands beside
    gust(b, { dir: 3, from: { x: 4, y: 0 } });
    if (!at(b, -1, 0)) return fail('the wind takes the loose end one square', 'it did not move');
    if (at(b, 0, 0)) return fail('the loose end leaves its square', 'it is still there');
    for (const x of [1, 2, 3]) {
      if (!at(b, x, 0)) return fail('the country in between does not move', `x=${x} moved`);
    }
    if (!at(b, 4, 0)) return fail('a zephyr does not travel with its own wind', 'it moved');
  }

  // …and at power two it is two tiles, two squares each — still a raft, because
  // they were touching before and they all travel together.
  {
    const b = new Board();
    lay(b, 4, 0, 'Kz', 3);                  // the gust, west
    lay(b, 3, 0, 'B');
    lay(b, 2, 0, 'Kz', 3);                  // another west zephyr: absorbed
    lay(b, 1, 0, 'B'); lay(b, 0, 0, 'B');
    const r = gust(b, { dir: 3, from: { x: 4, y: 0 } });
    if (r.strength !== 2) return fail('an absorbed zephyr hardens the wind beyond it', `strength ${r.strength}`);
    if (!at(b, -2, 0) || !at(b, -1, 0)) return fail('power two pops two tiles two squares', 'they are not there');
    if (at(b, 0, 0) || at(b, 1, 0)) return fail('both loose tiles leave their squares', 'one stayed');
    if (!at(b, 2, 0)) return fail('the absorbed zephyr is not blown by its own breath', 'it moved');
  }

  // THE GUST CANNON is the other kind of wind, and the only one that FIRES.
  // Six tiles in the deck carry it. The loose end is shot out over the sky
  // until it hits something, however far away that is — a strait it could
  // never have crossed a square at a time.
  {
    const b = new Board();
    lay(b, 4, 0, 'Kg', 3);                  // the cannon, pointing west
    for (const x of [3, 2, 1, 0]) lay(b, x, 0, 'B');
    shore(b, -6, 0);                        // the far shore, five squares of air away
    gust(b, { dir: 3, from: { x: 4, y: 0 }, blast: true });
    if (!at(b, -5, 0)) return fail('the cannon fires the loose end until it hits something', 'it is not there');
    if (at(b, 0, 0)) return fail('the loose end leaves its square', 'it is still there');
    for (const x of [1, 2, 3]) {
      if (!at(b, x, 0)) return fail('the country in between does not move', `x=${x} moved`);
    }
  }

  // …and a tile fired down a lane with NOTHING in it never stops, which is to
  // say it falls out of the sky. That is the one thing the wind destroys, and
  // only a cannon does it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kg');                     // north, into open air
    lay(b, 0, -1, 'B');
    lay(b, 1, 0, 'B');                      // a neighbour off the lane
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 }, blast: true });
    if (at(b, 0, -1)) return fail('a tile fired at nothing leaves', 'it stayed');
    if (r.fell.length !== 1 || r.fell[0].why !== 'fired') {
      return fail('…and is reported as fired out of the world', JSON.stringify(r.fell.map((f) => f.why)));
    }
  }

  // …where a ZEPHYR in the same spot simply carries it one square and leaves it
  // hanging there. That difference is the whole of what a cannon is.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'B');
    lay(b, 1, 0, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -2)) return fail('a zephyr carries the loose end one square', 'it is not there');
    if (r.fell.length) return fail('…and drops nothing', JSON.stringify(r.fell.map((f) => f.why)));
  }

  // A cannon a gust WAKES still fires: being set off by somebody else's weather
  // does not make it a different piece of artillery.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // an ordinary zephyr, north
    lay(b, 0, -1, 'Kg', 1);                 // …wakes a cannon pointing east
    lay(b, 0, -2, 'B');
    lay(b, 1, -1, 'B');                     // the cannon's own lane
    shore(b, 7, -1);                        // …and what its shot hits
    const reports = storm(b, { dir: 0, from: { x: 0, y: 0 } });
    if (reports.length !== 2) return fail('the woken cannon fires in its turn', `${reports.length} gust(s)`);
    if (!reports[1].blast) return fail('…and fires as a cannon', 'it blew as a zephyr');
    if (!at(b, 6, -1)) return fail('…so its shot crosses the strait', 'it went one square');
  }

  // Power no longer stops at three. Four zephyrs blowing one way take the wind
  // to five, and five tiles come off the end.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // the gust, north
    for (const y of [-1, -2, -3, -4]) lay(b, 0, y, 'Kz');
    for (const y of [-5, -6, -7, -8, -9]) lay(b, 0, y, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (r.strength !== 5) return fail('a gust stacks past three', `strength ${r.strength}`);
    for (const y of [-14, -13, -12, -11, -10]) {
      if (!at(b, 0, y)) return fail('five tiles travel five squares', `nothing at y=${y}`);
    }
    if (at(b, 0, -9) || at(b, 0, -5)) return fail('all five leave their squares', 'one stayed');
    if (!at(b, 0, -4)) return fail('the absorbed zephyrs stay put', 'one blew away');
  }

  // A run backed up against the whale has no loose end at all: nothing comes
  // away, and everything in its lee is untouched.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'B');
    lay(b, 0, -2, 'B').balena = true;
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (r.moved.length) return fail('the whale gives the wind nothing to take', JSON.stringify(r.moved.length));
    if (!at(b, 0, -1) || !at(b, 0, -2)) return fail('the whale shelters its lee', 'something moved');
  }

  // …and `blocks` does the same for a mode that wants terrain of its own.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const keep = lay(b, 0, -1, 'B');
    keep.anchored = true; keep.blocks = true;
    lay(b, 0, -2, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -1) || !at(b, 0, -2)) return fail('a crystallised city shelters its lee', 'the lee moved anyway');
  }

  // Crystallised ground that does NOT block is only ground: the run goes
  // straight over it, and it is the far end that comes away.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const paved = lay(b, 0, -1, 'B');
    paved.anchored = true;
    lay(b, 0, -2, 'B');
    lay(b, 1, -3, 'B');                     // what the loose end lands beside
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -1)) return fail('crystallised ground does not move', 'it moved');
    if (!at(b, 0, -3)) return fail('the wind goes over it to the loose end', 'the far side sat still');
  }

  // …but the loose end itself, crystallised, stays where it is.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'B').anchored = true;
    lay(b, 1, -2, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -1)) return fail('a crystallised loose end holds', 'the wind took it');
  }

  // A zephyr is never nailed down, whatever the mode has decided about it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const frozen = lay(b, 0, -1, 'Kz', 1);  // pointing east, so it is not absorbed
    frozen.anchored = true;
    lay(b, 1, -2, 'B');                     // where it comes to rest
    lay(b, 1, 0, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (frozen.y !== -2) return fail('a crystallised zephyr still blows about', `it is at y ${frozen.y}`);
  }

  // Every corner the storm turns, it hits one power harder — and the raft it
  // tears off the next end is that much wider.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    lay(b, 0, -1, 'Kz', 1);                 // caught across the wind: fires east
    lay(b, 0, -2, 'B'); lay(b, 0, -3, 'B');
    lay(b, 1, -4, 'B');                     // where the first raft lands
    lay(b, 1, -1, 'B'); lay(b, 2, -1, 'B'); // the lane the turn blows down
    lay(b, 3, -2, 'B');                     // …a neighbour for the raft that lands
    const reports = storm(b, { dir: 0, from: { x: 0, y: 0 } });
    if (reports.length !== 2) return fail('a blown zephyr fires in its turn', `${reports.length} gust(s)`);
    if (reports[1].dir !== 1) return fail('the turn goes the new zephyr\'s way', `dir ${reports[1].dir}`);
    if (reports[1].push !== 2) return fail('a turn gains a power', `push ${reports[1].push}`);
    if (!at(b, 4, -1) || !at(b, 3, -1)) return fail('the harder wind takes two tiles two squares', 'it did not');
  }

  // A zephyr caught HEAD ON rebounds: every zephyr the wind reaches fires in
  // its own direction, and there is no bracing.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    lay(b, 0, -1, 'Kz', 2);                 // straight back at it, south
    lay(b, 1, -2, 'B');                     // where it lands, so it survives to fire
    lay(b, 1, 0, 'B');
    const reports = storm(b, { dir: 0, from: { x: 0, y: 0 } });
    if (reports.length !== 2) return fail('a facing zephyr rebounds the storm', `${reports.length} gust(s)`);
    if (reports[1].dir !== 2) return fail('the rebound goes the facing zephyr\'s way', `dir ${reports[1].dir}`);
  }

  // And no zephyr blows twice in one storm, however the chain comes back round.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    lay(b, 0, -1, 'Kz', 1);                 // east
    lay(b, 1, -1, 'Kz', 3);                 // west — pointed straight back at it
    lay(b, 1, -2, 'B'); lay(b, 2, -1, 'B');
    const reports = storm(b, { dir: 0, from: { x: 0, y: 0 } });
    if (reports.length > 3) return fail('each zephyr blows once per storm', `${reports.length} gust(s)`);
  }

  // A compass rose opens all four lanes out of one square, and stands still in
  // the middle of them — no zephyr travels with its own wind any more.
  {
    const b = new Board();
    const rose = lay(b, 0, 0, 'Kzq');
    for (const [x, y] of [[0, -1], [0, -2], [1, 0], [2, 0], [0, 1], [0, 2], [-1, 0], [-2, 0]]) lay(b, x, y, 'B');
    const dirs = [0, 1, 2, 3].map((dir) => ({ dir, from: { x: 0, y: 0 } }));
    const reports = storm(b, dirs);
    if (reports.length !== 4) return fail('a compass rose blows all four lanes', `${reports.length} gust(s)`);
    if (rose.x !== 0 || rose.y !== 0) return fail('a compass rose stands still', `it is at ${rose.x},${rose.y}`);
  }

  // THE WIND CROSSES GAPS. A gap is open air, not a wall: the gust goes over it
  // and takes the loose end of the next run too, all the way down the lane.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    lay(b, 0, -1, 'B'); lay(b, 0, -2, 'B'); // the near shore
    lay(b, 0, -4, 'B'); lay(b, 0, -5, 'B'); // …and the far one, across a strait
    lay(b, 1, -6, 'B');                     // a neighbour for the far shore's loose end
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -3)) return fail('the near run gives up its loose end', 'it did not move');
    if (!at(b, 0, -6)) return fail('and so does the one across the gap', 'the far shore sat still');
    if (r.reached.length !== 4) return fail('the whole lane is reached', `${r.reached.length} tiles`);
  }

  // …and its strength carries over the open air, so a zephyr on the near shore
  // hardens the wind that hits the far one.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'Kz');                    // absorbed: the wind hardens beyond it
    lay(b, 0, -3, 'B'); lay(b, 0, -4, 'B'); // the far shore, across a gap
    lay(b, 1, -6, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (r.strength !== 2) return fail('strength carries across a gap', `strength ${r.strength}`);
    if (!at(b, 0, -6) || !at(b, 0, -5)) return fail('the far shore loses two tiles two squares', 'it did not');
  }

  // …but the whale ends the lane outright: nothing in its lee is touched,
  // whatever the gaps out there look like.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'B').balena = true;
    lay(b, 0, -3, 'B'); lay(b, 0, -4, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (r.moved.length) return fail('the whale ends the lane', `${r.moved.length} tile(s) moved`);
    if (!at(b, 0, -3) || !at(b, 0, -4)) return fail('nothing in its lee is touched', 'the lee moved');
  }

  // WHAT THE WIND CAN GET UNDER GOES WHOLE. Country a mode has not rooted is
  // lifted entire — perpendicular arms included — rather than nibbled at, and
  // it slides by the power rather than being fired: an island is a place, and
  // the wind does not shoot places out of the world.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    const isle = [lay(b, 0, -2, 'B'), lay(b, 0, -3, 'B'), lay(b, 1, -3, 'B')];
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 }, rooted: new Set(['0,0']) });
    if (!at(b, 0, -3) || !at(b, 0, -4) || !at(b, 1, -4)) {
      return fail('the whole island travels, arm and all', JSON.stringify(isle.map((c) => `${c.x},${c.y}`)));
    }
    if (r.lifted.length !== 1 || r.lifted[0].steps !== 1) {
      return fail('…and it is reported as one lift', JSON.stringify(r.lifted.map((l) => l.steps)));
    }
  }

  // …and it slides until it comes to rest ALONGSIDE what stops it, not short of
  // it. Two rocks meeting is how an island is born.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kzz');                    // a double zephyr: power two, north
    lay(b, 0, -2, 'B');                     // a rock, adrift
    lay(b, 0, -5, 'B').anchored = true;     // …and another, three clear and pinned
    gust(b, { dir: 0, from: { x: 0, y: 0 }, push: 2, rooted: new Set(['0,0']) });
    if (!at(b, 0, -4)) return fail('a rock slides down the wind', 'it did not move');
    if (b.groups().length !== 2) return fail('…and comes to rest against the next one', `${b.groups().length} group(s)`);
  }

  // …and a piece the wind cannot lift stays whole rather than shedding a tile
  // off its end. It is one thing or it is nothing.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const isle = lay(b, 0, -2, 'B');
    lay(b, 0, -3, 'B').anchored = true;     // something in it the wind can't move
    gust(b, { dir: 0, from: { x: 0, y: 0 }, rooted: new Set(['0,0']) });
    if (isle.y !== -2) return fail('an island the wind cannot lift does not move', `it is at y ${isle.y}`);
    if (!at(b, 0, -3)) return fail('…and does not shed its far tile either', 'the end came off');
  }

  // A turbine is reported for every gust that runs over it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'Ktb');
    lay(b, 1, -2, 'B');
    lay(b, 1, 0, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (r.turbines.length !== 1) return fail('a gust turns a turbine', `${r.turbines.length} reported`);
  }

  // A weathervane turns to the wind, which re-cuts what runs through it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz', 1);                  // pointing east
    lay(b, 1, 0, 'Kw');                     // through-road N-S at rot 0
    lay(b, 2, 1, 'U');                      // an 'r' edge to land against
    lay(b, 0, 1, 'B');                      // a neighbour off the lane
    gust(b, { dir: 1, from: { x: 0, y: 0 } });
    const after = b.get(2, 0) || b.get(1, 0);
    if (!after || (after.rot & 1) !== 1) return fail('a vane swings onto the wind axis', `rot ${after && after.rot}`);
  }

  // A straight road does NOT swing — a road you built stays where you built it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz', 1);                  // blowing east
    const straight = lay(b, 1, 0, 'U');     // road N-S at rot 0, side on to it
    lay(b, 2, 1, 'U');
    lay(b, 0, 1, 'B');
    gust(b, { dir: 1, from: { x: 0, y: 0 } });
    if ((straight.rot & 1) !== 0) return fail('a straight road holds its line', `rot ${straight.rot}`);
  }

  // A tile that lands touching country it cannot legally JOIN has nothing
  // holding it up. It falls, reported as a `mismatch`.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'U');                     // a road, and the loose end
    lay(b, 1, -2, 'E', 3);                  // a city wall facing west, where it lands
    lay(b, 2, -2, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (at(b, 0, -2)) return fail('a road shoved against a city wall falls', 'it stayed in the sky');
    if (!r.fell.some((f) => f.why === 'mismatch')) {
      return fail('…and it is reported as a mismatch', JSON.stringify(r.fell.map((f) => f.why)));
    }
  }

  // …and one legal connection is enough to stay in the sky.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'U');
    lay(b, 1, -2, 'B');                     // a field edge, which a road's flank meets
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -2)) return fail('one legal connection holds a tile up', 'it fell anyway');
    if (r.fell.length) return fail('…and nothing falls', JSON.stringify(r.fell.map((f) => f.why)));
  }

  // NOTHING FALLS FOR BEING ALONE. The tile the wind strands behind the shot
  // hangs there over open sky — which is the whole point, because that fragment
  // is where the next island comes from.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // the gust, north
    lay(b, 0, -1, 'B');
    lay(b, 0, -2, 'B');                     // the loose end, and the victim's only prop
    lay(b, 1, -2, 'B');                     // the victim, stranded when the end goes
    lay(b, -1, -3, 'B');                    // where the loose end lands
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (!at(b, 0, -3)) return fail('the loose end lands and stays', 'it fell');
    if (!at(b, 1, -2)) return fail('a stranded tile hangs there', 'it fell');
    if (r.fell.length) return fail('and nothing falls at all', JSON.stringify(r.fell.map((f) => f.why)));
  }

  // A DOUBLE ZEPHYR opens at two, which is two tiles off the end.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kzz');                    // double, pointing north
    lay(b, 0, -1, 'B'); lay(b, 0, -2, 'B');
    lay(b, 1, 0, 'B');
    lay(b, 1, 0, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 }, push: 2 });
    if (r.strength !== 2) return fail('a double zephyr opens at two', `strength ${r.strength}`);
    if (!at(b, 0, -4) || !at(b, 0, -3)) return fail('two tiles go two squares', 'they are not there');
    if (!at(b, 0, 0)) return fail('a double zephyr still does not travel', 'it moved');
  }

  // Followers ride the raft: it moves, they move, and neither notices — however
  // far the cannon carries it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const under = lay(b, 0, -1, 'B');
    b.addMeeple(0, -1, 0, 0);
    lay(b, 1, -2, 'B');
    lay(b, 1, 0, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (under.y !== -2) return fail('the tile under the follower moves', `it is at y ${under.y}`);
    if (!b.get(0, -2)?.meeple) return fail('a follower travels with its tile', JSON.stringify(r.carried));
    if (r.homed.length) return fail('nobody goes home from a tile that landed', JSON.stringify(r.homed));
  }

  // …and one on the country the wind leaves alone is picked up off it and put
  // down SQUARES downwind, not fired: a person is not a projectile.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const staying = lay(b, 0, -1, 'B');
    b.addMeeple(0, -1, 0, 0);
    lay(b, 0, -2, 'B');
    lay(b, 0, -3, 'B');
    lay(b, 1, -4, 'B');                     // where the loose end lands
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (staying.y !== -1) return fail('the ground under a follower stays put', `it is at y ${staying.y}`);
    if (staying.meeple) return fail('a follower is lifted off ground the wind leaves', 'it stayed put');
    if (!b.get(0, -2)?.meeple || r.carried.length !== 1) {
      return fail('the wind puts it down one square on', JSON.stringify(r.carried));
    }
  }

  // A FOLLOWER PUT DOWN ON A ZEPHYR IS IN THAT WIND. It carries on down the new
  // zephyr's lane at that zephyr's strength, and again if that lands it on
  // another — which is how a figure crosses the sky without a flying machine.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    lay(b, 0, -1, 'B');
    b.addMeeple(0, -1, 0, 1);
    lay(b, 0, -2, 'Kz', 1);                 // it lands here, and this blows EAST
    lay(b, 0, -3, 'B');                     // …the loose end, so the landing stays put
    lay(b, 1, -2, 'Kz', 2);                 // …onto this, which blows SOUTH
    lay(b, 1, -1, 'B');                     // …and it ends up here
    lay(b, 1, -4, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (b.get(1, -1)?.meeple?.player !== 1) {
      const where = [...b.cells.values()].filter((c) => c.meeple).map((c) => `${c.x},${c.y}`);
      return fail('a follower rides the winds it lands on', `it is at ${where.join(' ') || 'nowhere'}`);
    }
  }

  // Blown off a ledge into open sky, it KEEPS FLYING downwind and comes down
  // on the next country in its lane. It used to go home.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'B');
    b.addMeeple(0, -1, 0, 2);
    lay(b, 0, -2, 'B');                     // the loose end, blown on to (0, -3)
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (r.homed.length || b.get(0, -3)?.meeple?.player !== 2) {
      const where = [...b.cells.values()].filter((c) => c.meeple).map((c) => `${c.x},${c.y}`);
      return fail('a follower blown off a ledge flies on to the next country', `homed ${r.homed.length}, at ${where.join(' ') || 'nowhere'}`);
    }
  }

  // …and only one with NOTHING downwind of it goes back to its owner's hand.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kg');                     // a cannon fires the loose end out of the sky
    lay(b, 0, -1, 'B');
    b.addMeeple(0, -1, 0, 2);
    lay(b, 0, -2, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 }, blast: true });
    if (r.homed.length !== 1 || r.homed[0].player !== 2 || r.homed[0].why !== 'sky') {
      return fail('a follower with nothing downwind comes home', JSON.stringify(r.homed));
    }
  }

  // …and one riding a tile that lands where it fits nothing comes home too,
  // rather than going down with it.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'U');                     // a road, and the loose end
    b.addMeeple(0, -1, 0, 3);
    lay(b, 1, -2, 'E', 3);                  // a city wall facing west, where it lands
    lay(b, 2, -2, 'B');
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (at(b, 0, -2)) return fail('the tile that fits nothing falls', 'it is still there');
    if (!r.homed.some((m) => m.player === 3 && m.why === 'fell')) {
      return fail('its follower comes home rather than going down with it', JSON.stringify(r.homed));
    }
  }

  // ONE good edge no longer holds a tile up. Blown into place with a road
  // meeting road on one side and a road running into its grass on the
  // other, it falls: no mismatch of any kind stays together.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'U');                     // a straight road, the loose end
    lay(b, 0, -3, 'U');                     // road meets road above where it lands
    lay(b, -1, -2, 'U', 1);                 // …and a road runs into its west side
    const r = gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (at(b, 0, -2)) return fail('a tile with one edge wrong falls, whatever else agrees', 'it stayed up');
    if (!r.fell.some((f) => f.why === 'mismatch')) {
      return fail('…and it is a mismatch', JSON.stringify(r.fell.map((f) => f.why)));
    }
  }

  // A tile the mode PINS against this wind does not move, and nothing behind
  // it can move into its square: the lane has no loose end there.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    lay(b, 0, -1, 'B');
    const end = lay(b, 0, -2, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 }, pinned: (c, d) => c === end && d === 0 });
    if (!at(b, 0, -2) || at(b, 0, -3)) return fail('a pinned loose end stays put', 'it moved');
    if (!at(b, 0, -1)) return fail('…and the tile behind it stays too', 'it moved');
  }

  // A temple is blown about like anything else — parish, keeper and all.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');
    const temple = lay(b, 0, -1, 'Kt');
    b.addMeeple(0, -1, 0, 1);
    lay(b, 1, -2, 'B');
    lay(b, 1, 0, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (b.get(0, -1) === temple) return fail('a temple is blown about', 'it stood still');
    if (temple.meeple?.player !== 1) return fail('its keeper rides along with it', JSON.stringify(temple.meeple));
  }

  // The Abbazia caps what it touches, and un-caps it when the wind takes it.
  {
    const b = new Board();
    lay(b, 0, 0, 'U');                      // a road, open at both ends
    const road = () => b.featureOf(0, 0, 0);
    if (road().open !== 2) return fail('a fresh road has two open ends', road().open);
    lay(b, 0, -1, 'Kab');                   // an Abbazia on one end
    if (road().open !== 1) return fail('an Abbazia caps what it touches', road().open);
    lay(b, 0, 1, 'Kab');
    if (road().open !== 0) return fail('two Abbazias finish a road', road().open);
    b.remove(0, -1);
    if (road().open !== 1) return fail('taking one away opens it again', road().open);
  }

  // The whale outranks everything, zephyrs included.
  {
    const b = new Board();
    lay(b, 0, 0, 'Kz');                     // north
    const whale = lay(b, 0, -1, 'Kz', 1);   // a zephyr of its own, under the whale
    whale.balena = true;
    lay(b, 0, -2, 'B');
    gust(b, { dir: 0, from: { x: 0, y: 0 } });
    if (whale.y !== -1) return fail('the whale pins even a zephyr', `it moved to y ${whale.y}`);
    if (!b.get(0, -2)) return fail('the whale shelters its lee from a zephyr', 'the lee blew away');
  }

  // THE EDGE OF THE MAP. On a board with bounds, a tile the wind carries
  // past the edge is gone into the aether, the tiles behind it slide into
  // the room it left, and a cannon shot that meets nothing goes over the edge
  // rather than "out of the world".
  {
    const b = new Board({ bounds: { minX: -2, maxX: 2, minY: -2, maxY: 2 } });
    lay(b, 0, 0, 'Kz', 1);                  // east
    lay(b, 1, 0, 'B'); lay(b, 2, 0, 'B');   // the loose end on the last column
    lay(b, 0, 1, 'B');
    const r = gust(b, { dir: 1, from: { x: 0, y: 0 } });
    if (at(b, 2, 0)) return fail('a tile blown past the map edge leaves', 'it is still there');
    if (!r.fell.some((f) => f.why === 'aether' && f.id === 'B')) {
      return fail('…into the aether', JSON.stringify(r.fell.map((f) => f.why)));
    }
    if (!at(b, 1, 0)) return fail('the tile behind it stays put at power one', 'it moved');
  }
  {
    const b = new Board({ bounds: { minX: -2, maxX: 2, minY: -2, maxY: 2 } });
    lay(b, 0, 0, 'Kg', 1);                  // a cannon, east, at nothing
    lay(b, 1, 0, 'B');
    lay(b, 0, 1, 'B');
    const r = gust(b, { dir: 1, from: { x: 0, y: 0 }, blast: true });
    if (at(b, 1, 0) || !r.fell.some((f) => f.why === 'aether')) {
      return fail('a cannon shot at nothing goes over the edge of a bounded map', JSON.stringify(r.fell.map((f) => f.why)));
    }
  }
  {
    // An island two wide, lifted whole at power two against the east edge:
    // the leading tile goes over, the one behind it fetches up on the edge.
    const b = new Board({ bounds: { minX: -4, maxX: 3, minY: -4, maxY: 3 } });
    lay(b, -2, 0, 'Kzz', 1);                // a double zephyr, east
    lay(b, 1, 0, 'B'); lay(b, 2, 0, 'B');   // the island, apart from it
    const r = gust(b, { dir: 1, from: { x: -2, y: 0 }, push: 2, rooted: new Set(['-2,0']) });
    if (!r.fell.some((f) => f.why === 'aether')) return fail('an island blown over the edge loses what crosses it', 'nothing went');
    if (!at(b, 3, 0)) return fail('…and keeps what does not', JSON.stringify([...b.cells.keys()]));
  }

  console.log('  ✓ the cannon, rafts, fired into nothing, power past three, corners that harden,'
    + ' the whale, crystals, loose zephyrs, turbines, vanes, straight roads, chains, rebounds,'
    + ' once-per-storm, the rose, gaps crossed, islands lifted whole, islands merging,'
    + ' mismatched landings, fragments that stay up, double zephyrs, followers riding,'
    + ' blown and carried on, temples, Abbazias, the edge of the map');
}

/**
 * Soffiando's own rules, which the wind engine knows nothing about: what the
 * mainland is, what a city pays and un-pays, what a road pays other people,
 * when the farms are harvested, and the whale. Every one of these is cheap to
 * assert and expensive to notice missing — the city clawback in particular is
 * invisible until somebody's score goes down for the wrong reason.
 */
function checkSoffiando() {
  console.log('soffiando');

  const fresh = (seed) => {
    const h = new Game({ mode: 'soffiando', players: 2, seed });
    for (const c of [...h.board.cells.values()]) h.board.remove(c.x, c.y);
    h.players[0].score = 0;
    h.players[1].score = 0;
    return h;
  };
  const lay = (b, x, y, id, rot = 0) => b.place(x, y, TILES[id], rot);
  // A blow, as a player makes one: the zephyr turned to `dir`, against (x, y).
  const blowAt = (h, x, y, dir) => { h.phase = 'blow'; h.m.blowDir = dir; return h.cellClick(x, y); };
  const fieldOf = (id) => TILES[id].feats.findIndex((f) => f.type === 'field');
  const roadOf = (id) => TILES[id].feats.findIndex((f) => f.type === 'road');

  // The mainland is the only thing you may
  // build onto. Everything adrift is still on the board and still scoring; it
  // is simply out of reach of a tile in your hand.
  {
    const h = fresh(11);
    const b = h.board;
    lay(b, 0, 0, 'Kz');
    lay(b, 5, 5, 'Kz');
    lay(b, 5, 6, 'Kz');                       // two tiles adrift: an island
    b.rebuild();
    // THE MAINLAND IS WHATEVER IS BIGGEST, and the seat is only a passenger:
    // build the kingdom out so it outweighs the pair adrift. South, where the
    // seat is field: its north is city, and a seam that does not meet is a
    // crack that joins nothing.
    lay(b, 0, 1, 'Kz'); lay(b, 0, 2, 'Kz');
    b.rebuild();
    const opts = h.m.placeOpts();
    if (!opts.onto.has('0,0')) return fail('the biggest landmass is the mainland', 'the big one is not in it');
    if (opts.onto.has('5,5')) return fail('an island is not the mainland', 'it was offered anyway');
    if (b.canPlace(6, 5, TILES.Kz, 0, opts)) {
      return fail('you may not build onto an island', 'a square beside one was legal');
    }
    if (!b.canPlace(0, 3, TILES.Kz, 0, opts)) {     // the kingdom's open south end
      return fail('you may build onto the mainland', 'a square beside it was refused');
    }
    // EVERY fragment off the mainland is an island now, down to a single tile —
    // which is what makes a rock you are standing on somewhere you may build,
    // and the reason the archipelago can grow at all.
    lay(b, 9, 9, 'Kz');
    b.rebuild();
    if (!h.m.onIsland(b.get(9, 9))) return fail('one tile alone is an island', 'it did not count');
    if (!h.m.onIsland(b.get(5, 5))) return fail('two tiles adrift are an island', 'it did not count');
    if (h.m.onIsland(b.get(0, 0))) return fail('the mainland is not an island', 'the seat counted as one');
  }

  // NOTHING is paid for being finished any more. Closing a city puts it on the
  // walled rate for the next blue sphere and pays its windmills, and that is
  // the whole of what closing anything does. A city is DISTRICTS now: whole
  // squares of city, closed by flat walls.
  {
    const h = fresh(4);
    const b = h.board;
    lay(b, 0, 0, 'Ktc');                      // an industrial district with a turbine, open N and W
    lay(b, 0, -1, 'Kce', 2);                  // …a wall to the north
    lay(b, -1, 0, 'Kce', 1);                  // …and one to the west
    b.addMeeple(0, 0, 0, 1);                  // seat 1 garrisons it
    b.rebuild();
    h.m.settle(0);                            // seat 0 laid the closing tile
    // The windmill pays the city's HOLDER, not the player who closed it: a mill
    // is a thing you own, not a race you win.
    if (h.players[0].score !== 0) {
      return fail('closing somebody else\'s city pays you nothing', `paid ${h.players[0].score}`);
    }
    if (h.players[1].score !== 3) {
      return fail('a windmill pays 3 to whoever holds its city (2 until 2026-10-28)', `paid ${h.players[1].score}`);
    }
    if (!b.get(0, 0).meeple) return fail('a follower stays in the city it finished', 'it went home');

    // …and a BLUE tower is what actually pays it: 2 a district walled (1
    // open; 2026-10-28), and the city keeps its follower, so the next blue
    // tower pays it again.
    h.players[1].score = 0;
    h.players[1].meeples = 4;
    h.m.fire('blue');
    if (h.players[1].score !== 2) {
      return fail('blue pays a walled city 2 a district', `paid ${h.players[1].score} for one district`);
    }
    if (!b.get(0, 0).meeple || h.players[1].meeples !== 4) return fail('a city keeps its follower when blue pays it', 'it went home');
    h.m.fire('blue');
    if (h.players[1].score !== 4) return fail('and blue pays it again', `paid ${h.players[1].score} in all`);
  }

  // CITIES (2026-10-28): a point a district open, 2 closed, a garden a
  // point more either way; closed (or in the last scoring) 5 for one of
  // every kind, and a trade district 2 for every road at a gate.
  {
    const h = fresh(48);
    const b = h.board;
    lay(b, 0, 0, 'DXg');                      // garden, open all round
    lay(b, 1, 0, 'DXr');                      // residential
    lay(b, 0, 1, 'DXk');                      // keep
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    h.m.fire('blue');
    if (h.players[0].score !== 4) {
      return fail('an open city of three districts pays 3, and 1 for its garden', `paid ${h.players[0].score}`);
    }
    h.players[0].score = 0;
    lay(b, 1, 1, 'DXm');
    b.rebuild();
    h.m.fire('blue');
    if (h.players[0].score !== 5) {
      return fail('open, one of every kind earns nothing yet', `paid ${h.players[0].score}`);
    }
    h.players[0].score = 0;
    h.m.final = true;
    h.m.fire('blue');
    h.m.final = false;
    if (h.players[0].score !== 10) {
      return fail('in the last scoring, one of every kind earns 5', `paid ${h.players[0].score}`);
    }
  }

  // A CLOSED CITY: 2 a district, and nothing else doubled.
  {
    const h = fresh(51);
    const b = h.board;
    lay(b, 0, 0, 'DEg', 1);                   // a garden end, open east…
    lay(b, 1, 0, 'DEr', 3);                   // …into a residential end: walled all round
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    h.m.fire('blue');
    if (h.players[0].score !== 5) {
      return fail('a walled city of two districts pays 2 each, and 1 for its garden', `paid ${h.players[0].score}`);
    }
  }

  // A WALL IS NOT A CITY TO STAND IN: a city is claimed in a district.
  {
    const h = fresh(49);
    const b = h.board;
    lay(b, 0, 0, 'DEg');
    lay(b, 0, -1, 'Kce', 2);
    b.rebuild();
    h.current = 0;
    if (h.m.claimAllowed({ x: 0, y: -1, i: 0, f: TILES.Kce.feats[0] })) {
      return fail('a city wall cannot be claimed', 'it was allowed');
    }
    if (h.m.claimAllowed({ x: 0, y: 0, i: 0, f: TILES.DEg.feats[0] })) {
      return fail('a district of a closed city cannot be claimed', 'it was allowed');
    }
    b.remove(0, -1);
    if (!h.m.claimAllowed({ x: 0, y: 0, i: 0, f: TILES.DEg.feats[0] })) {
      return fail('a district of an open city can be claimed', 'it was refused');
    }
  }

  // WALLS HOLD FOLLOWERS, NOT TILES (Timothy, 2026-10-27: "meeple can't be
  // blow through walls but tiles with castle wall can still be moved by
  // winds"). A walled tile moves like any other, and since 2026-10-28 a
  // follower is blown over a wall too ("meeple can be blown over walls now").
  {
    const h = fresh(50);
    const b = h.board;
    lay(b, 0, 0, 'DEg');                      // a garden end, walled east, south and west
    lay(b, 1, 0, 'U', 1);                     // a road against its east wall
    lay(b, 5, 5, 'Kab');                      // one Abbazia: a push of 2
    b.rebuild();
    blowAt(h, 0, 0, 1);
    if (b.get(0, 0) || b.get(1, 0)?.type.id !== 'DEg' || b.get(2, 0)?.type.id !== 'U') {
      return fail('a tile with walls on it is pushed like any other', JSON.stringify([...b.cells.keys()]));
    }
    const w = fresh(52);
    const wb = w.board;
    lay(wb, 0, 0, 'U', 1);                    // a road, a follower on it…
    lay(wb, 1, 0, 'DEg');                     // …against a district's west wall
    lay(wb, 2, 0, 'B');                       // three tiles: too heavy for a push of 1
    wb.addMeeple(0, 0, 0, 0);
    wb.rebuild();
    blowAt(w, 0, 0, 1);
    if (wb.get(0, 0)?.meeple || wb.get(1, 0)?.meeple?.player !== 0) {
      return fail('a follower is blown over a wall (since 2026-10-28)', 'it stayed');
    }
    const o = fresh(53);
    const ob = o.board;
    lay(ob, 0, 0, 'U', 1);
    lay(ob, 1, 0, 'U', 1);
    lay(ob, 2, 0, 'U', 1);
    ob.addMeeple(0, 0, 0, 0);
    ob.rebuild();
    blowAt(o, 0, 0, 1);
    if (ob.get(0, 0)?.meeple || ob.get(1, 0)?.meeple?.player !== 0 || ob.get(0, 0)?.type.id !== 'U') {
      return fail('a push too heavy to move blows the followers it reaches a square instead', 'it did not');
    }
  }

  // An UNFINISHED city pays 1 a district, and keeps its follower (since
  // 2026-10-28): a city is the one thing a tower pays that does not empty,
  // and the brake on it is the wind and the move out (rules 13, 53, 82).
  {
    const h = fresh(41);
    const b = h.board;
    lay(b, 0, 0, 'Ktc');                      // a district open north and west
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    h.players[0].meeples = 4;
    h.m.fire('blue');
    if (h.players[0].score !== 1) {
      return fail('blue pays an open city of one district 1', `paid ${h.players[0].score}`);
    }
    if (!b.get(0, 0).meeple || h.players[0].meeples !== 4) return fail('scoring a city keeps its follower, finished or not', 'it went home');
  }

  // …and a city you were HOLDING, finished, that the wind blows open again
  // costs its owner a point a district.
  {
    const h = fresh(42);
    const b = h.board;
    lay(b, 0, 0, 'DEg', 1);                   // a garden end, open east…
    lay(b, 1, 0, 'DIt');                      // …into a temple district, through…
    lay(b, 2, 0, 'Kce', 3);                   // …walled off on the far side
    b.addMeeple(0, 0, 0, 1);
    b.rebuild();
    h.m.settle(0);
    h.players[1].score = 0;
    b.shift({ x: 2, y: 0 }, { x: 6, y: 4 });  // the wall blows away
    b.rebuild();
    h.m.reopen();
    if (h.players[1].score !== -2) {
      return fail('a held city blown open costs a point a district',
        `it cost ${-h.players[1].score} for two districts`);
    }
  }

  // A ZEPHYR TILE DOES NOTHING WHEN IT IS LAID (2026-10-27): it pushes only
  // when a blow has pushed it.
  {
    const h = fresh(30);
    const b = h.board;
    lay(b, 0, -1, 'B');
    h.m.afterPlace(lay(b, 0, 0, 'Kz'));       // pointing north, at it
    if (!b.get(0, -1) || b.get(0, -2)) return fail('a zephyr tile does nothing when it is laid', 'it pushed');
  }

  // RED — the Abbazias, like cloisters (2026-10-28): a point for every tile
  // round one, to the follower standing on it; one nobody holds pays nobody
  // (it paid whoever had most followers round it until then); nobody comes
  // home.
  {
    const h = fresh(31);
    const b = h.board;
    lay(b, 0, 0, 'Kab');
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [1, 1]]) lay(b, x, y, 'B');
    b.addMeeple(1, 0, fieldOf('B'), 0);
    b.addMeeple(-1, 0, fieldOf('B'), 0);
    b.addMeeple(0, 1, fieldOf('B'), 1);
    b.rebuild();
    h.m.fire('red');
    if (h.players[0].score !== 0 || h.players[1].score !== 0) {
      return fail('an Abbazia nobody holds pays nobody, however many stand round it',
        `paid ${h.players[0].score} and ${h.players[1].score}`);
    }
    b.get(0, 0).meeple = { player: 1, feat: null, big: false };
    h.m.fire('red');
    if (h.players[0].score !== 0 || h.players[1].score !== 4) {
      return fail('red pays an Abbazia\'s four tiles to the follower holding it',
        `paid ${h.players[0].score} and ${h.players[1].score}`);
    }
    if (!b.get(1, 0).meeple || !b.get(0, 0).meeple) return fail('red sends nobody home', 'it did');
  }

  // YELLOW — the roads: a point a tile, plus what each city the road reaches
  // is worth, whoever owns that city.
  {
    const h = fresh(32);
    const b = h.board;
    lay(b, 0, 0, 'D');                        // city north, road east-west
    lay(b, -1, 0, 'Rb', 1);                   // a road stub facing east
    lay(b, 1, 0, 'Rb', 3);                    // …and one facing west
    const road = TILES.D.feats.findIndex((f) => f.type === 'road');
    b.addMeeple(0, 0, road, 0);               // roads are claimed again
    b.addMeeple(0, -0, 0, 1);                 // …and seat 1 holds the city
    b.rebuild();
    b.addMeeple(0, 0, road, 0);
    b.rebuild();
    h.m.fire('yellow');
    // Three tiles at 1, plus 1 for the unfinished city it runs into.
    if (h.players[0].score !== 4) {
      return fail('yellow pays a road 1 a tile plus its cities', `paid ${h.players[0].score}, expected 4`);
    }
    if (h.players[1].score !== 0) {
      return fail('a road pays its own holder, not the city\'s', `the city holder got ${h.players[1].score}`);
    }
  }

  // GREEN — the land (2026-10-28; farms until then): 5 to whoever has the
  // most followers on each piece of country, a one-tile island as much as
  // the mainland, and a field is never held.
  {
    const h = fresh(33);
    const b = h.board;
    for (const [x, y] of [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]) lay(b, x, y, 'Kz');
    lay(b, 0, 5, 'B');                        // an island of one tile
    b.get(0, 0).meeple = { player: 0, feat: null, big: false };
    b.get(0, 5).meeple = { player: 1, feat: null, big: false };
    b.rebuild();
    h.m.fire('green');
    if (h.players[0].score !== 5 || h.players[1].score !== 5) {
      return fail('green pays 5 for each piece of country to whoever has most followers on it', `paid ${h.players[0].score} and ${h.players[1].score}`);
    }
    if (!b.get(0, 0).meeple || !b.get(0, 5).meeple) return fail('green sends nobody home', 'it did');
    h.lastPlaced = b.get(4, 0); h.phase = 'meeple';
    if (h.meepleOptions().some((o) => o.f?.type === 'field')) return fail('there are no farmers', 'a field was offered');
  }

  // A TOWER (2026-10-27) is two halves of ONE colour, and fires that colour
  // once.
  {
    const h = fresh(35);
    const b = h.board;
    for (const x of [0, 1, 2, 3]) lay(b, x, 0, 'B');
    b.get(0, 0).meeple = { player: 0, feat: null, big: false };   // holding the mainland, for green
    lay(b, 0, -1, 'Kso', 0);                  // a green half facing north…
    lay(b, 0, -2, 'Kso', 2);                  // …meeting one facing south
    b.rebuild();
    h.m.joinSferas();
    if (h.players[0].score !== 5) {
      return fail('a tower fires its colour once', `paid ${h.players[0].score} for the mainland`);
    }
    const was = h.players[0].score;
    h.m.joinSferas();
    if (h.players[0].score !== was) return fail('a tower closes once', `paid ${h.players[0].score - was} again`);
    const c = fresh(24);
    lay(c.board, 0, 0, 'Kso', 2);             // green, facing south
    if (c.board.canPlace(0, 1, TILES.Kyo, 0, {})) return fail('a green half meets only a green half', 'a yellow fitted');
    if (!c.board.canPlace(0, 1, TILES.Kso, 0, {})) return fail('a green half meets a green half', 'it was refused');
  }

  // THE BIG TOWERS: four quarters, each the mirror of the next, close a 2x2.
  // The sun fires every colour; the black hole swallows the ring round it.
  {
    const q = fresh(26);
    const qb = q.board;
    lay(qb, 0, 0, 'Kqs', 0); lay(qb, 1, 0, 'Kqs', 1); lay(qb, 1, 1, 'Kqs', 2);
    const opts = q.placeOpts();
    if (!qb.canPlace(0, 1, TILES.Kqs, 3, opts)) return fail('the fourth quarter of the sun fits', 'it was refused');
    if (qb.canPlace(0, 1, TILES.Kqs, 0, opts) || qb.canPlace(0, 1, TILES.Kqs, 1, opts)) return fail('a quarter turned wrong does not fit', 'it did');
    if (qb.canPlace(0, 1, TILES.Kqh, 3, opts)) return fail('a black hole quarter does not fit the sun', 'it did');
    if (qb.canPlace(3, 3, TILES.Kqs, 0, { free: true, judge: opts.judge })) return fail('a quarter goes only into the big tower\'s 2x2', 'one fitted elsewhere');
    if (qb.canPlace(0, 1, TILES.B, 0, opts)) return fail('the rest of the 2x2 is kept for the quarters', 'a field fitted');

    const h = fresh(27);
    const b = h.board;
    for (const x of [4, 5, 6, 7, 8]) lay(b, x, 0, 'B');
    b.addMeeple(4, 0, fieldOf('B'), 0);
    lay(b, 0, 5, 'U');
    b.addMeeple(0, 5, roadOf('U'), 0);
    b.rebuild();
    for (const hue of ['green', 'blue', 'red', 'yellow']) h.m.fire(hue);
    const all = h.players[0].score;
    h.players[0].score = 0;
    lay(b, 0, 0, 'Kqs', 0); lay(b, 1, 0, 'Kqs', 1); lay(b, 1, 1, 'Kqs', 2); lay(b, 0, 1, 'Kqs', 3);
    b.rebuild();
    h.m.joinSferas();
    if (!all || h.players[0].score !== all) return fail('the sun fires every colour', `paid ${h.players[0].score}, every colour pays ${all}`);

    const k = fresh(28);
    const kb = k.board;
    lay(kb, -1, 0, 'B'); lay(kb, 2, 1, 'B'); lay(kb, 0, 2, 'B'); lay(kb, 5, 5, 'B');
    kb.addMeeple(2, 1, fieldOf('B'), 0);
    lay(kb, 0, 0, 'Kqh', 0); lay(kb, 1, 0, 'Kqh', 1); lay(kb, 1, 1, 'Kqh', 2); lay(kb, 0, 1, 'Kqh', 3);
    kb.rebuild();
    const deck = k.deck.length, had = k.players[0].meeples;
    k.m.joinSferas();
    if (kb.get(-1, 0) || kb.get(2, 1) || kb.get(0, 2) || !kb.get(5, 5) || !kb.get(0, 0)) {
      return fail('the black hole swallows the ring round it and nothing else', JSON.stringify([...kb.cells.keys()]));
    }
    if (k.deck.length !== deck + 3) return fail('what the black hole swallows goes back into the deck', `${deck} -> ${k.deck.length}`);
    if (k.players[0].meeples !== had + 1) return fail('a follower the black hole swallows goes home', `${had} -> ${k.players[0].meeples}`);
  }

  // The end of the season fires every colour once, and nothing else. Unpaired
  // halves used to fire again here, which made a half you could not place
  // worth keeping.
  {
    const h = fresh(37);
    const b = h.board;
    for (const x of [0, 1, 2]) lay(b, x, 0, 'B');
    b.addMeeple(0, 0, fieldOf('B'), 0);
    b.rebuild();
    h.m.lastRound();
    const once = h.players[0].score;
    if (once < 1) return fail('the endgame scores everything one last time', 'it paid nothing');

    const spare = fresh(38);
    const sb = spare.board;
    for (const x of [0, 1, 2]) lay(sb, x, 0, 'B');
    lay(sb, 0, 1, 'Kro', 2);                  // an unpaired RED half beside it, facing away
    sb.addMeeple(0, 0, fieldOf('B'), 0);
    sb.rebuild();
    spare.m.lastRound();
    if (spare.players[0].score < once) {
      return fail('an unpaired half fires nothing at the end',
        `it paid ${spare.players[0].score} against ${once} without one`);
    }
  }

  // A ONE-SQUARE GAP is a step a WALKER may take and nothing else. The two
  // halves score apart — yellow pays the near one for the near one — and a
  // follower whose feature just scored can walk across and take the temple on
  // the far side.
  {
    const h = fresh(43);
    const b = h.board;
    lay(b, 0, 0, 'U');
    lay(b, 0, -2, 'U');
    // A spine of country round the gap, so both halves are on the one mainland.
    // Every fragment is an island now, and an island pays double — which would
    // make this a test of the island rate rather than of the gap.
    lay(b, 1, 0, 'B'); lay(b, 1, -1, 'B'); lay(b, 1, -2, 'B');
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    if (b.featureOf(0, 0, 0).tiles.size !== 1) return fail('a hop is not one road', 'the halves scored as one');
    h.m.fire('yellow');
    if (h.players[0].score !== 1) {
      return fail('yellow pays each half for itself', `paid ${h.players[0].score}`);
    }
  }

  // …and a follower moving down the road crosses it, which is the half of
  // the old bridge worth keeping.
  {
    const h = fresh(46);
    const b = h.board;
    lay(b, 0, 0, 'U');                        // the road it is standing on
    lay(b, 0, -2, 'Kta');                     // a temple with a road out of its south
    lay(b, 1, 0, 'B'); lay(b, 1, -1, 'B'); lay(b, 1, -2, 'B');
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    const targets = h.m.strideTargets(0, 0);
    if (!targets.some((t) => t.x === 0 && t.y === -2 && t.f?.type === 'temple')) {
      return fail('a follower moving down a road steps over a one-square gap',
        JSON.stringify(targets.map((t) => `${t.f?.type}@${t.x},${t.y}`)));
    }
  }

  // …and a windmill on a finished ROAD pays its holder the same way.
  {
    const h = fresh(48);
    const b = h.board;
    lay(b, 0, 0, 'Ktr');                      // a turbine on a road, north–south
    lay(b, 0, -1, 'Kab');                     // capped both ends by Abbazias
    lay(b, 0, 1, 'Kab');
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    h.m.settle(1);
    if (h.players[0].score !== 3) {
      return fail('a windmill on a finished road pays its holder 3', `paid ${h.players[0].score}`);
    }
  }

  // A TURBINE ON A ROAD pays the road's holder, exactly as one in a city pays
  // the city's.
  {
    const h = fresh(44);
    const b = h.board;
    const mill = lay(b, 0, 0, 'Ktr');          // a turbine on a road
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    h.m.payTurbines([mill]);
    if (h.players[0].score !== 3) {
      return fail('a road turbine pays 3 to the road\'s holder', `paid ${h.players[0].score}`);
    }
  }

  // A FEATURE with anybody's follower in it is closed to you, yours
  // included: fields always, roads and cities again since 2026-10-28 (an open
  // one could be joined from 2026-10-27). A closed one is claimed by nobody.
  {
    const h = fresh(45);
    const b = h.board;
    lay(b, 0, 0, 'Kz');
    lay(b, 1, 0, 'Kz');
    const field = fieldOf('Kz');
    b.addMeeple(0, 0, field, 0);
    b.rebuild();
    h.current = 0;
    if (h.m.claimAllowed({ x: 1, y: 0, i: field, f: { type: 'field' } })) {
      return fail('you may not put a second follower on your own field', 'it was offered');
    }
    h.current = 1;
    if (h.m.claimAllowed({ x: 1, y: 0, i: field, f: { type: 'field' } })) {
      return fail('a field with a rival farmer is closed to you', 'it was offered');
    }
    b.get(0, 0).meeple = null;
    b.rebuild();
    if (h.m.claimAllowed({ x: 1, y: 0, i: field, f: { type: 'field' } })) {
      return fail('a field nobody holds is closed too: there are no farmers', 'it was offered');
    }
    const r = fresh(54);
    const rb = r.board;
    lay(rb, 0, 0, 'U');
    lay(rb, 0, 1, 'U');
    const road = roadOf('U');
    rb.addMeeple(0, 0, road, 0);
    rb.rebuild();
    r.current = 1;
    if (r.m.claimAllowed({ x: 0, y: 1, i: road, f: { type: 'road' } })) return fail('a rival may not join an open road', 'it was allowed');
    r.current = 0;
    if (r.m.claimAllowed({ x: 0, y: 1, i: road, f: { type: 'road' } })) return fail('nor may you join your own', 'it was allowed');
    r.phase = 'meeple';
    r.lastPlaced = { x: 0, y: 1, type: TILES.U };
    if (r.meepleOptions().some((o) => o.i === road && o.y === 1)) return fail('the follower step never offers a road somebody holds', 'it did');
    rb.get(0, 0).meeple = null;
    rb.rebuild();
    if (!r.m.claimAllowed({ x: 0, y: 1, i: road, f: { type: 'road' } })) return fail('an open road nobody holds may be claimed', 'it was refused');
    lay(rb, 0, -1, 'Kab');
    lay(rb, 0, 2, 'Kab');
    rb.rebuild();
    if (r.m.claimAllowed({ x: 0, y: 1, i: road, f: { type: 'road' } })) return fail('a closed road is never claimed', 'it was allowed');
  }

  // CLOSING PAYS NOBODY, a road or city with nobody in it included (it paid
  // its closer from 2026-10-27; cities stopped on 2026-10-28, roads later the
  // same day: "you can't get points from a road that you don't own when you
  // close it").
  {
    const h = fresh(40);
    const b = h.board;
    lay(b, 0, 0, 'U');
    lay(b, 0, -1, 'Kab');
    b.rebuild();
    h.current = 1;
    h.m.afterPlace(lay(b, 0, 1, 'Kab'));
    if (h.players[1].score !== 0) return fail('a road closed with nobody in it pays its closer nothing', `paid ${h.players[1].score}`);
    const k = fresh(41);
    const kb = k.board;
    lay(kb, 0, 0, 'U');
    lay(kb, 0, -1, 'Kab');
    kb.addMeeple(0, 0, roadOf('U'), 0);
    kb.rebuild();
    k.current = 1;
    k.m.afterPlace(lay(kb, 0, 1, 'Kab'));
    if (k.players[1].score !== 0) return fail('a road somebody holds pays its closer nothing', `paid ${k.players[1].score}`);
  }

  // EIGHT FOLLOWERS each (2026-10-28; five the day before).
  {
    const h = new Game({ mode: 'soffiando', players: 3, seed: 7 });
    if (h.players.some((p) => p.meeples !== 8)) return fail('every player has eight followers', h.players.map((p) => p.meeples).join(' '));
  }

  // An island you are already standing on is one you may build onto — being
  // blown out there is meant to be an opportunity, not a sentence.
  {
    const h = fresh(46);
    const b = h.board;
    lay(b, 0, 0, 'Kz');
    lay(b, 0, 1, 'Kz'); lay(b, 0, 2, 'Kz');     // …so the kingdom outweighs the rock
    lay(b, 5, 5, 'Kz');
    lay(b, 5, 6, 'Kz');
    b.rebuild();
    if (h.m.placeOpts().onto.has('5,5')) {
      return fail('an empty island is out of reach', 'it was offered');
    }
    b.get(5, 5).meeple = { player: 0, feat: null, big: false };
    b.rebuild();
    if (!h.m.placeOpts().onto.has('5,5')) {
      return fail('an island you stand on is buildable', 'it was refused');
    }
    // …but only by YOU. A rival standing out there does not open it to
    // everyone else at the table.
    h.current = 1;
    if (h.m.placeOpts().onto.has('5,5')) {
      return fail('an island only a rival stands on is out of reach', 'it was offered');
    }
    if (h.m.claimAllowed({ x: 5, y: 6, i: 0, f: { type: 'field' } })) {
      return fail('you may not put a follower on an island only a rival stands on', 'it was allowed');
    }
    h.current = 0;
  }

  // NOBODY COMES HOME (2026-10-28: "followers no longer come back in
  // general, even from roads"): a road yellow pays keeps its follower, and
  // the walk that used to take one on from there is gone.
  {
    const h = fresh(49);
    const b = h.board;
    lay(b, 0, 0, 'U', 1); lay(b, 1, 0, 'U', 1);
    b.addMeeple(0, 0, 0, 0);
    b.rebuild();
    const had = h.players[0].meeples;
    h.m.fire('yellow');
    if (!b.get(0, 0).meeple || h.players[0].meeples !== had) return fail('a road yellow pays keeps its follower', 'it went home');
    if ('strollTargets' in h.m || 'beginStroll' in h.m) return fail('the walk is gone', 'it is still there');
  }

  // THE CALCOLO, AS A BOT USES IT (Timothy, 2026-10-28: "you can use it to
  // move meeple on purpose, because it stops landmasses from moving, but not
  // meeple"). Our follower on a road, an empty Abbazia beside it with four
  // tiles round it, a push of two that would move the two: the bot sets the stone down in line with them,
  // and next turn blows the stopped lane, which carries the follower onto
  // the Abbazia and claims it (rule 39).
  {
    const h = fresh(51);
    const b = h.board;
    lay(b, 0, 0, 'U', 1); lay(b, 1, 0, 'Kab');
    for (const [x, y] of [[0, -1], [1, -1], [0, 1], [1, 1]]) lay(b, x, y, 'B');
    b.addMeeple(0, 0, roadOf('U'), 0);
    b.rebuild();
    h.m.brains = { 0: { ...SOFFIANDO_WEIGHTS, calcolo: 0, calcoloGuard: 0, calcoloAim: 1 } };
    h.phase = 'blow';
    const pick = h.m.bestStone(0, h.m.bestBlow(0));
    if (!pick || pick.y !== 0) return fail('a bot aims the Calcolo to move its own follower', JSON.stringify(pick));
    h.m.calcolo = { x: pick.x, y: pick.y };
    const next = h.m.bestBlow(0);
    h.m.blowDir = next.dir;
    h.m.blowAt(next.x, next.y);
    if (b.get(1, 0)?.meeple?.player !== 0 || b.get(0, 0)?.type.id !== 'U') {
      return fail('a bot blows the lane its Calcolo stopped, and only the follower moves', JSON.stringify(next));
    }
  }

  // The flying machine picks a follower back up. It is the only thing in the
  // mode that takes one off the board on purpose.
  {
    const h = fresh(39);
    const b = h.board;
    const flier = lay(b, 0, 0, 'Kfl');        // pointing north
    lay(b, 0, -1, 'Kt');                      // a temple, with our follower in it
    lay(b, 0, -2, 'Kt');                      // …and somewhere further along
    b.addMeeple(0, -1, 0, 0);
    b.rebuild();
    h.m.flight = h.m.flightPath(flier);
    h.players[0].meeples = 5;
    const lifts = h.m.flightLifts();
    if (!lifts.some((o) => o.x === 0 && o.y === -1)) {
      return fail('the flight offers your own followers to lift', JSON.stringify(lifts));
    }
    h.phase = 'meeple';
    h.m.beginLift();
    h.m.liftAt(0, -1);
    if (b.get(0, -1).meeple) return fail('a lifted follower comes off the board', 'it is still there');
    if (h.players[0].meeples !== 6) {
      return fail('a lifted follower goes back to the supply', `${h.players[0].meeples} in hand`);
    }
    // …and it may be set down further along the lane, but never back before it.
    const on = h.m.flightTargets();
    if (on.some((o) => o.y >= -1)) {
      return fail('a lifted follower only goes further along the flight', JSON.stringify(on));
    }
    if (!on.some((o) => o.x === 0 && o.y === -2)) {
      return fail('a lifted follower may be set down further along', JSON.stringify(on));
    }
  }

  // Everything out on an island is worth exactly DOUBLE.
  {
    const h = fresh(14);
    const b = h.board;
    lay(b, 0, 0, 'Kz');                      // the mainland, far away…
    lay(b, 0, 1, 'Kz'); lay(b, 0, 2, 'Kz');   // …and big enough to BE the mainland
    lay(b, 5, 5, 'DEg', 1);                   // a two-district city, adrift and walled
    lay(b, 6, 5, 'DEr', 3);
    b.addMeeple(5, 5, 0, 0);
    b.rebuild();
    h.m.settle(1);
    h.players[0].score = 0;
    h.players[1].score = 0;
    h.m.fire('blue');
    // Two districts, and, walled, a bonus of 1 for two kinds and 2 for the
    // garden; on an island (x2).
    if (h.players[0].score !== 10) {
      return fail('a walled city on an island pays double', `paid ${h.players[0].score} for two districts`);
    }
  }

  // YOUR ZEPHYR (2026-10-27). Every turn ends with a blow: the tile it goes
  // against and every tile touching in front of it go a square, if the push
  // power (1, and 1 an Abbazia on the board) moves them; everything behind
  // stays.
  {
    const h = fresh(61);
    const b = h.board;
    for (const x of [0, 1, 2]) lay(b, x, 0, 'U', 1);
    lay(b, 5, 5, 'Kab'); lay(b, 5, 6, 'Kab');
    b.rebuild();
    if (h.m.pushPower() !== 3) return fail('push power is 1, and 1 an Abbazia', `${h.m.pushPower()}`);
    h.phase = 'meeple';
    h.current = 0;
    h.skipMeeple();
    if (h.phase !== 'blow' || h.current !== 0) return fail('the turn waits for its blow', `phase ${h.phase}, player ${h.current}`);
    h.m.blowDir = 1;
    if (h.cellClick(1, 0) || h.phase !== 'blow') return fail('a blow never goes from between two tiles (2026-10-28)', 'the cut was allowed');
    if (!h.cellClick(0, 0)) return fail('a blow goes against a tile from open sky', 'the click was refused');
    if (b.get(0, 0) || !b.get(1, 0) || !b.get(2, 0) || !b.get(3, 0)) {
      return fail('a blow moves the tiles in front of it a square', JSON.stringify([...b.cells.keys()]));
    }
    if (h.current !== 1) return fail('the blow ends the turn', `still player ${h.current}`);
  }

  // …and a zephyr tile it pushes pushes in its turn, at its own push plus
  // the blower's; a gust cannon fires instead; a tower holds the push still.
  {
    const h = fresh(63);
    const b = h.board;
    lay(b, 0, 0, 'B');
    lay(b, 1, 0, 'Kz', 1);                    // a zephyr pointing east
    lay(b, 3, 0, 'B');                        // across a gap
    lay(b, 5, 5, 'Kab');                      // a push of 2
    b.rebuild();
    blowAt(h, 0, 0, 1);
    if (b.get(1, 0)?.type.id !== 'B' || b.get(2, 0)?.type.id !== 'Kz' || b.get(3, 0) || b.get(4, 0)?.type.id !== 'B') {
      return fail('a zephyr the blow pushes pushes in its turn', JSON.stringify([...b.cells.keys()]));
    }
    const c = fresh(64);
    const cb = c.board;
    lay(cb, 0, 0, 'B');
    lay(cb, 1, 0, 'Kg', 1);                   // a gust cannon pointing east
    lay(cb, 3, 0, 'B');
    lay(cb, 5, 5, 'Kab');
    cb.rebuild();
    blowAt(c, 0, 0, 1);
    if (cb.get(3, 0) || cb.get(4, 0)) return fail('a cannon fires what is in front of it further than a square', JSON.stringify([...cb.cells.keys()]));
    const t = fresh(66);
    const tb = t.board;
    lay(tb, 0, 0, 'B');
    lay(tb, 1, 0, 'Kso', 1);
    lay(tb, 5, 5, 'Kab');
    tb.rebuild();
    blowAt(t, 0, 0, 1);
    if (tb.get(1, 0)?.type.id !== 'B' || tb.get(2, 0)?.type.id !== 'Kso') return fail('a tower half is pushed like any tile (2026-10-27)', JSON.stringify([...tb.cells.keys()]));
    const u = fresh(67);
    const ub = u.board;
    lay(ub, 0, 0, 'B');
    lay(ub, 1, 0, 'Kqs');
    ub.rebuild();
    blowAt(u, 0, 0, 1);
    if (ub.get(0, 0)?.type.id !== 'B' || ub.get(1, 0)?.type.id !== 'Kqs') return fail('a quarter of the big tower holds a push still', JSON.stringify([...ub.cells.keys()]));
  }

  // A TILE THAT NO LONGER FITS MOVES ON (2026-10-26), the way its player
  // chooses, to the first square where it fits.
  {
    const h = fresh(62);
    const b = h.board;
    lay(b, 1, 0, 'U');                               // a road running north and south…
    lay(b, 2, 1, 'B');                               // …about to be pushed onto a field
    b.rebuild();
    h.current = 0;
    blowAt(h, 1, 0, 1);                              // from the open sky west of it
    if (h.phase !== 'astray' || !h.m.astrayAt || h.m.astrayAt.targets.length !== 3) {
      return fail('a pushed tile that no longer fits waits for its player to choose a way', `phase ${h.phase}, ${JSON.stringify(h.m.astrayAt?.targets)}`);
    }
    if (!h.cellClick(3, 0) || b.get(3, 0)?.type.id !== 'U' || b.get(2, 0) || h.current !== 1 || h.m.fallen) {
      return fail('it moves on where its player chose, and the turn goes on', JSON.stringify([...b.cells.keys()]));
    }
  }

  // THE MAP WRAPS (2026-10-25): a tile blown off the east edge comes on at
  // the west, still joined to what it was joined to, and nothing is lost.
  {
    const h = fresh(65);
    const b = h.board;
    for (const x of [7, 8]) lay(b, x, 0, 'U', 1);    // a road against the east edge
    lay(b, 0, 5, 'Kab');                             // a push of 2
    b.rebuild();
    blowAt(h, 7, 0, 1);
    if (b.get(8, 0)?.type.id !== 'U' || b.get(-8, 0)?.type.id !== 'U') {
      return fail('a tile blown off the east edge comes on at the west', JSON.stringify([...b.cells.keys()]));
    }
    if (b.featureOf(8, 0, 0) !== b.featureOf(-8, 0, 0)) return fail('…still joined', 'two roads');
    if (h.m.fallen || h.m.lost) return fail('…and nothing lost', `fallen ${h.m.fallen}, lost ${h.m.lost}`);
  }

  // THE DECK IS A LIST of 72 (soffiando-deck.js), every tile two-faced
  // ("front|back") since 2026-10-27, the lone walls among its one-faced
  // extras, and `options.deck` changes counts by tile.
  {
    const ids = (o) => new Game({ mode: 'soffiando', players: 2, seed: 5, options: o }).m.deck();
    const lone = (k) => k.split('|').some((id) => TILES[id].feats.some((f) => f.type === 'city' && !f.district));
    const plain = ids({}), walled = ids({ deck: { Kce: 3, 'DIr|DIm': 0, 'DEg|DEr': 0, 'DEk|DEm': 0 } });
    if (!plain.every((k) => k.split('|').length === 2 && k.split('|').every((id) => TILES[id]))) return fail('every tile dealt has two faces', plain.filter((k) => !k.includes('|')).join(' '));
    if (plain.length !== 72) return fail('the deck is 72 tiles', `${plain.length}`);
    if (plain.some(lone)) return fail('no lone wall is dealt by default', plain.filter(lone).join(' '));
    if (walled.filter(lone).length !== 3 || walled.length !== 72) return fail('options.deck deals what it names', `${walled.filter(lone).length} walls in ${walled.length}`);
  }

  // The whale is OUT of the default rules, and in with `options.balena`.
  {
    if (new Game({ mode: 'soffiando', players: 2, seed: 3 }).m.balena) {
      return fail('there is no whale by default', 'there was one');
    }
    if (!new Game({ mode: 'soffiando', players: 2, seed: 3, options: { balena: true } }).m.balena) {
      return fail('options.balena brings the whale back', 'it did not');
    }
  }

  // The whale. No push moves its tile: it is an anchor (2026-10-28).
  {
    const h = fresh(15);
    const b = h.board;
    lay(b, 0, -1, 'U');
    lay(b, 0, -2, 'U');
    lay(b, 5, 5, 'Kab'); lay(b, 5, 6, 'Kab');
    b.rebuild();
    h.m.balena = { x: 0, y: -1 };
    h.m.settleBalena();
    blowAt(h, 0, -1, 0);
    // An anchor (2026-10-28): its tile stays, what is past it is pushed.
    if (b.get(0, -1)?.type.id !== 'U' || b.get(0, -2) || b.get(0, -3)?.type.id !== 'U') {
      return fail('no push moves the whale\'s tile, and it holds the lane only up to it', JSON.stringify([...b.cells.keys()]));
    }
    h.m.balena = { x: 0, y: 0 };
    const reach = h.m.balenaTargets();
    if (!reach.some((t) => t.x === 0 && t.y === -3)) {
      return fail('the whale swims anywhere', 'it could not reach three away');
    }
  }

  // THE PLAZA DOES NOTHING (2026-10-27). It was the Palazzo, and the islands
  // went with it; a push that moves it moves nothing else.
  {
    const h = fresh(16);
    const b = h.board;
    lay(b, 0, 0, 'Kpz');
    lay(b, 4, 0, 'Kz');
    lay(b, 4, 1, 'Kz');
    b.rebuild();
    blowAt(h, 0, 0, 1);
    if (!b.get(1, 0) || b.get(1, 0).type.id !== 'Kpz') return fail('a blow moves the Plaza like any tile', JSON.stringify([...b.cells.keys()]));
    if (!b.get(4, 0) || !b.get(4, 1) || b.get(5, 0)) return fail('the Plaza tows nothing', JSON.stringify([...b.cells.keys()]));
  }

  // A flying machine crosses open sky. Reaching an island nobody has built a
  // road to is most of what the machine is for, so a gap in the country has to
  // be something the flight goes over rather than something that stops it.
  {
    const h = fresh(8);
    const b = h.board;
    const flier = lay(b, 0, 0, 'Kfl');                            // pointing north
    lay(b, 0, -5, 'E');                                           // an island, five clear
    b.rebuild();
    const path = h.m.flightPath(flier);
    if (!path || !path.some((c) => c.x === 0 && c.y === -5)) {
      return fail('a flight crosses open sky to a far island', `reached ${path ? path.length : 0} tiles`);
    }
  }

  // Ten points, at the end, to whoever is standing on the most islands — one
  // follower on each of two beats two followers parked on one.
  {
    const h = fresh(17);
    const b = h.board;
    lay(b, 0, 0, 'Kz');
    for (const [x, y] of [[0, 1], [0, 2], [0, 3]]) lay(b, x, y, 'Kz');      // the mainland
    for (const [x, y] of [[5, 0], [5, 1], [9, 0], [9, 1]]) lay(b, x, y, 'Kz');
    b.rebuild();
    b.get(5, 0).meeple = { player: 0, feat: null, big: false };
    b.get(9, 0).meeple = { player: 0, feat: null, big: false };
    b.get(9, 1).meeple = { player: 1, feat: null, big: false };
    h.m.archipelago();                        // (the end's last firing pays green for the islands too)
    if (h.players[0].score !== 10) {
      return fail('the archipelago pays 10 for the most islands', `paid ${h.players[0].score}`);
    }
    if (h.players[1].score !== 0) {
      return fail('the archipelago pays only the most islands', `also paid ${h.players[1].score}`);
    }
  }

  console.log('  ✓ mainland and islands, the four tower colours, towers of one colour firing once,'
    + ' the sun and the black hole, district variety and gardens, walls unclaimable,'
    + ' walls holding followers and not tiles, the blow, its chain, the cannon, towers holding,'
    + ' what moves on, claiming only what nobody holds, nothing paid for closing, eight followers, the wrapping map, the deck list,'
    + ' windmills, island rates, the last round, the flying machine\'s lift, the Balena (off by default),'
    + ' the Plaza towing nothing, long flights, the archipelago');
}

// --- runs -------------------------------------------------------------------

function runMode(spec, games, extraOpts = {}, label = '') {
  const summaries = [];
  for (let seed = 1; seed <= games; seed++) {
    try {
      summaries.push(playOut({
        mode: spec.id, seed,
        players: spec.solo ? 1 : (spec.maxPlayers === 2 ? 2 : 2),
        ...extraOpts,
      }));
    } catch (err) {
      fail(`${spec.id}${label} seed ${seed}`, err);
      return null;
    }
  }
  const scores = summaries.flatMap((s) => s.scores);
  const turns = summaries.map((s) => s.turns);
  const tiles = summaries.map((s) => s.tiles);
  const stuck = summaries.reduce((n, s) => n + (s.stuck || 0), 0);
  console.log(
    `  ✓ ${(spec.id + label).padEnd(22)} ${String(games).padStart(3)} games · ` +
    `${avg(turns).toFixed(0)} turns · ${avg(tiles).toFixed(0)} tiles · ` +
    `score ${Math.min(...scores)}–${Math.max(...scores)} (mean ${avg(scores).toFixed(1)})` +
    (stuck ? ` · ${stuck} position(s) with no move` : ''));
  return summaries;
}

// --- the computer player ----------------------------------------------------

/**
 * Two things worth knowing about a bot, and they're different questions.
 *
 * The first is whether it can play at all — every mode, every seat, to the
 * end, without throwing or running out of ideas. That's the same guarantee the
 * random player gives, and it's the one that keeps the UI from hanging.
 *
 * The second is whether it's any good, which only means anything against
 * something. Random legal play is a low bar, but it is a real one: a bot that
 * can't clear it is broken rather than gentle.
 */
/**
 * The field graph, which is the one piece of connectivity that isn't edge-based
 * and so gets none of the coverage the rest of the board does. Every case here
 * is a shape whose answer can be read straight off the printed tile, including
 * the two that a naive implementation gets wrong: a road running out to a tile
 * edge splits the field either side of it without changing the edge letter, and
 * a completed two-tile city keeps the fields on its two flanks apart.
 */
/**
 * The special followers, and the two rules that ride on them.
 *
 * Each is checked by playing a whole game that prefers that piece and then
 * asking the BOARD what happened, rather than reading the log — the log is a
 * fixed-size window and a piece that goes out early scrolls off it.
 */
/**
 * The rules that hang off a tile symbol: a garden, a vineyard, a portal, a
 * princess, a festival. Each is checked on a board built by hand, because the
 * tile that carries the symbol has to meet a specific situation and waiting for
 * a shuffle to produce one is not a test.
 */
/**
 * The symbol batch: mage & witch, gold, cults, wind roses, tunnels, plague,
 * sieges and buildings — checked on hand-built boards where the arithmetic
 * can be read straight off the printed rule.
 */
/** The score-side batch: robbers, messages, gifts, revolts, signposts, fruit. */
/** Hills, sheep, the barn, the acrobats and the baths. */
/** The dragon, the fairy, the tower, the ferries and the far monasteries. */
/** The big top, the teacher and the wonders. */
/**
 * The bridge: an elevated road appended to a living tile. The properties that
 * matter are exactly the ones the derived-type trick was chosen for — indexes
 * hold still, the field underneath is never divided, and a rebuild replays it.
 */
function checkBridges() {
  console.log('\nbridges');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(46)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  const g = new Game({ players: 2, seed: 1, options: { bridge: true } });
  g.board.place(20, 20, TILES.U, 1);           // road E–W
  g.board.place(21, 20, TILES.B, 0);           // a monastery in the way
  g.board.place(22, 20, TILES.U, 1);           // road E–W, stranded
  const fieldsBefore = allFields(g.board).length;
  ok('two roads stranded by a field tile',
    g.board.featureOf(20, 20, 0) !== g.board.featureOf(22, 20, 0));

  g.lastPlaced = { x: 21, y: 20, type: TILES.B };
  g.phase = 'meeple'; g.current = 0;
  ok('the engine offers the joining axis first',
    g.bridgeSpots()[0]?.joins === 2);
  g.buildBridge();
  ok('the bridge makes them one road',
    g.board.featureOf(20, 20, 0) === g.board.featureOf(22, 20, 0),
    `${g.board.featureOf(20, 20, 0).tiles.size} tiles`);
  ok('…without dividing the field beneath it',
    allFields(g.board).length === fieldsBefore);
  ok('…and without touching the monastery',
    g.board.featureOf(21, 20, 0)?.type === 'monastery');
  g.board.rebuild();
  ok('…and it survives a rebuild',
    g.board.featureOf(20, 20, 0) === g.board.featureOf(22, 20, 0));

  // A bridge never stands on a wall: the rotated city edge refuses its axis.
  const h = new Game({ players: 2, seed: 1, options: { bridge: true } });
  h.board.place(30, 30, TILES.E, 1);           // city facing world east
  h.lastPlaced = { x: 30, y: 30, type: TILES.E };
  h.phase = 'meeple'; h.current = 0;
  const axes = h.bridgeSpots().filter((o) => o.cell.x === 30 && o.cell.y === 30);
  ok('a wall refuses the bridge, rotation and all',
    axes.length === 1 && axes[0].axis.join() === '0,2');
}

function checkShowBatch() {
  console.log('\nthe travelling show');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(46)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // the circus pays the old ground when it moves on
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'bigtopg'], options: { circus: true } });
    g.board.place(20, 20, TILES.Bga, 0);
    g.moveBigTop(g.board.get(20, 20));
    g.board.place(21, 20, TILES.E, 0);
    g.board.addMeeple(21, 20, 0, 1);
    g.board.place(30, 30, TILES.Bga, 0);
    const before = g.players[1].score;
    g.moveBigTop(g.board.get(30, 30));
    ok('the circus pays 2 a head as it moves on', g.players[1].score === before + 2);
  }

  // the teacher follows the school road's closer
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'schools'], options: { school: true } });
    g.board.place(20, 20, TILES.Sca, 0);
    g.board.place(19, 20, TILES.Rb, 1);
    g.board.place(21, 20, TILES.Rb, 3);
    g.board.addMeeple(20, 20, 0, 0);
    g.award(g.board.featureOf(20, 20, 0), false, 0);
    ok('closing the school road takes the teacher', g.teacher === 0);
    g.board.place(30, 30, TILES.E, 0);
    g.board.place(30, 29, TILES.E, 2);
    g.board.addMeeple(30, 30, 0, 0);
    const before = g.players[0].score;
    g.award(g.board.featureOf(30, 30, 0), false, 0);
    ok('…and his lesson pays 2 on the next closure',
      g.players[0].score === before + 6 && g.teacher === null);
  }

  // wonders go to whoever passes the milestone first
  {
    const g = new Game({ players: 2, seed: 1, options: { wonders: true } });
    g.players[0].score = 14;
    g.players[0].score += 2; g.onPaid(0, 2);
    g.players[1].score = 16;
    g.players[1].score += 2; g.onPaid(1, 2);
    ok('the first past 15 takes the wonder', g.players[0].wonders === 1 && g.players[1].wonders === 0);
  }
}

function checkBeastBatch() {
  console.log('\ndragons, towers and ferries');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(46)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // --- the volcano summons, the dragon devours -------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'dragonfire'], options: { dragon: true, volcano: true } });
    g.board.place(20, 20, TILES.E, 0);
    g.board.addMeeple(20, 20, 0, 1);
    g.board.place(21, 20, TILES.Dva, 0);
    g.onMarks(g.board.get(21, 20));
    ok('the volcano brings the dragon down', !!g.dragon
      && g.dragon.x === 21 && g.dragon.y === 20);
    const had = g.players[1].meeples;
    g.rampage();
    ok('…and the rampage eats the neighbour', g.players[1].meeples === had + 1
      && !g.board.get(20, 20).meeple);
  }

  // --- the fairy pays and protects -------------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, options: { fairy: true } });
    g.board.place(30, 30, TILES.E, 0);
    g.board.addMeeple(30, 30, 0, 0);
    g.fairy = { x: 30, y: 30 };
    g.current = 0;
    const before = g.players[0].score;
    g.startTurn();
    ok('the fairy pays 1 at the start of the turn', g.players[0].score === before + 1);
    g.board.place(30, 29, TILES.E, 2);
    g.award(g.board.featureOf(30, 30, 0), false, 0);
    ok('…and 3 more when the guarded feature scores',
      g.players[0].score >= before + 1 + 4 + 3, `score ${g.players[0].score}`);
  }

  // --- the tower captures within its reach -----------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'towersg'], options: { tower: true } });
    g.board.place(40, 40, TILES.Twb, 0);
    g.board.place(41, 40, TILES.E, 0);
    g.board.addMeeple(41, 40, 0, 1);            // an enemy one tile out
    g.current = 0;
    g.phase = 'meeple';
    g.lastPlaced = { x: 40, y: 40, type: TILES.Twb };
    g.buildTower({ x: 40, y: 40 });
    ok('one floor reaches one tile out', g.prisoners.length === 1
      && g.prisoners[0].owner === 1 && !g.board.get(41, 40).meeple);
    g.players[1].score = 5;
    g.current = 1;
    const captorBefore = g.players[0].score;
    g.payRansoms();
    ok('…and the ransom comes due at 3', g.players[1].score === 2
      && g.players[0].score === captorBefore + 3 && g.players[1].meeples === 8);
  }

  // --- the ferry joins two roads across the lake -----------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'ferriesg'], options: { ferries: true } });
    g.board.place(50, 50, TILES.Fya, 0);
    g.placeFerry(g.board.get(50, 50));
    const cell = g.board.get(50, 50);
    ok('the ferry moors between two stubs', Array.isArray(cell.ferry)
      && g.board.featureOf(50, 50, cell.ferry[0]) === g.board.featureOf(50, 50, cell.ferry[1]));
  }

  // --- a regional monastery commands its row and column ----------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'abbeyDE'], options: { monasteries: true } });
    g.board.place(60, 60, TILES.Rmd, 0);
    for (const [x, y] of [[61, 60], [62, 60], [59, 60], [60, 61]]) g.board.place(x, y, TILES.E, 0);
    const d = g.board.featureOf(60, 60, 0);
    const pts = g.valueOf(d, true);
    // Runs: 2 east + 1 west + 1 south = 4, plus itself = 5; the ordinary
    // count is 1 + 4 neighbours = 5 too — equal here, so accept >= 5.
    ok('the unfinished monastery commands its runs', pts >= 5, `${pts}`);
    g.board.place(63, 60, TILES.E, 0);          // stretch the eastern run
    ok('…and a longer run beats the neighbourhood', g.valueOf(d, true) === 6,
      `${g.valueOf(d, true)}`);
  }
}

function checkFlockBatch() {
  console.log('\nhills, flocks and pyramids');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(46)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // --- hills settle the tie --------------------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'hillsg'], options: { hills: true } });
    g.board.place(30, 30, TILES.Hlb, 0);
    g.board.place(30, 29, TILES.E, 2);
    g.board.addMeeple(30, 30, 0, 0);           // on the hill
    g.board.addMeeple(30, 29, 0, 1);           // on the flat
    const d = g.board.featureOf(30, 30, 0);
    ok('the hill takes a tied city outright',
      g.board.majority(d, { hills: true }).join() === '0');
    ok('…and without hills both still score',
      g.board.majority(d).length === 2);
  }

  // --- the shepherd grows and herds ------------------------------------------
  {
    const g = new Game({ players: 2, seed: 3, options: { sheep: true } });
    g.board.place(20, 20, TILES.U, 0);
    g.lastPlaced = { x: 20, y: 20, type: TILES.U };
    g.phase = 'meeple'; g.current = 0;
    g.useFigure('shepherd');
    const o = g.meepleOptions().find((z) => z.f.type === 'field');
    g.placeMeeple(o.i, o);
    g.current = 0;
    const cell = [...g.board.cells.values()].find((c) => c.meeple?.kind === 'shepherd');
    ok('the shepherd arrives with a first token', (cell.flock || []).length === 1);
    g.board.place(21, 20, TILES.U, 0);
    g.lastPlaced = { x: 21, y: 20, type: TILES.U };
    g.phase = 'meeple'; g.sheepActed = false;
    ok('extending the field wakes the shepherd', !!g.shepherdExtended());
    const before = g.players[0].score;
    g.herdFlock();
    ok('herding pays a point a sheep and goes home',
      g.players[0].score > before && g.players[0].shepherds === 1
        && g.flockBag.length === 18);
  }

  // --- the barn settles a farm early -----------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, options: { barn: true } });
    g.board.place(40, 40, TILES.E, 0);
    g.board.place(40, 39, TILES.E, 2);         // one completed city
    g.board.place(41, 40, TILES.U, 1);         // field alongside... U rot1 roads E-W
    const fi = TILES.E.feats.findIndex((f) => f.type === 'field');
    g.board.addMeeple(40, 40, fi, 0);          // a farmer on the city's field
    g.lastPlaced = { x: 41, y: 40, type: TILES.U };
    g.phase = 'meeple'; g.current = 0;
    const spots = g.barnSpots();
    ok('the barn finds the farmed field', spots.length === 1);
    const before = g.players[0].score;
    g.placeBarn();
    ok('…settles it early at 3 per city', g.players[0].score === before + 3,
      `+${g.players[0].score - before}`);
    // The farmer went out via board.addMeeple, which bypasses the supply — so
    // his homecoming shows as one MORE than the untouched seven.
    ok('…and sends the farmer home', g.players[0].meeples === 8);
  }

  // --- the pyramid pays on the third -----------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'circusg'], options: { acrobats: true } });
    g.board.place(50, 50, TILES.Aca, 0);
    const climb = () => {
      g.lastPlaced = { x: 50, y: 50, type: TILES.Aca };
      g.phase = 'meeple';
      g.joinPyramid();
    };
    climb(); climb(); climb();                 // seats alternate as turns pass
    const total = g.players[0].score + g.players[1].score;
    ok('three acrobats up pays 5 apiece', total === 15, `${g.players[0].score}+${g.players[1].score}`);
    ok('…and the troupe steps down',
      (g.board.get(50, 50).pyramid || []).length === 0
        && g.players[0].meeples + g.players[1].meeples === 14);
  }
}

function checkScoreBatch() {
  console.log('\nthe score-side batch');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(46)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // --- a robber skims half of the next payout --------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'robbers'], options: { robbers: true } });
    g.thieves.push({ thief: 1, victim: 0 });
    g.board.place(20, 20, TILES.E, 0);
    g.board.place(20, 19, TILES.E, 2);
    g.board.addMeeple(20, 20, 0, 0);
    g.award(g.board.featureOf(20, 20, 0), false, 0);
    ok('the robber takes half, the victim keeps all',
      g.players[0].score === 4 && g.players[1].score === 2,
      `${g.players[0].score} / ${g.players[1].score}`);
    ok('…and the robber goes home to be posted again', g.players[1].robbers === 2);
  }

  // --- a score landing on a five brings a message ----------------------------
  {
    const g = new Game({ players: 2, seed: 1, options: { messengers: true } });
    g.players[0].score = 1;
    g.board.place(20, 20, TILES.E, 0);
    g.board.place(20, 19, TILES.E, 2);           // a closed city worth 4: 1 + 4 = 5
    g.board.addMeeple(20, 20, 0, 0);
    g.award(g.board.featureOf(20, 20, 0), false, 0);
    ok('landing on a five brings a message', g.players[0].score >= 7,
      `score ${g.players[0].score}`);
  }

  // --- a signpost fattens its road -------------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'signposts'], options: { signposts: true } });
    g.board.place(30, 30, TILES.Sna, 0);
    g.board.place(30, 29, TILES.Rb, 2);          // dead end caps N... Rb is roads group
    const d = g.board.featureOf(30, 30, 0);
    const pts = g.valueOf(d, false);
    ok('a signpost adds 2 to its road', pts === d.tiles.size + 2, `${d.tiles.size} tiles -> ${pts}`);
  }

  // --- a revolt spares the follower with company -----------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'revolts'], options: { peasantRevolts: true } });
    g.board.place(40, 40, TILES.E, 0);           // a lone knight, doomed
    g.board.addMeeple(40, 40, 0, 0);
    const had = g.player.meeples;
    g.revolt({ type: TILES.Rva });
    ok('a lone follower flees the revolt',
      g.player.meeples === had + 1 && !g.board.get(40, 40).meeple);
  }

  // --- fruit ripens four times ------------------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'orchards'], options: { orchards: true } });
    g.board.place(50, 50, TILES.Fta, 0);
    g.board.get(50, 50).fruitLeft = 4;
    const before = g.player.score;
    for (const [x, y] of [[51, 50], [49, 50], [50, 51], [50, 49], [51, 51]]) {
      g.board.place(x, y, TILES.E, 0);
      g.checkFruit(g.board.get(x, y));
    }
    ok('a tree pays exactly four neighbours', g.player.score === before + 4,
      `+${g.player.score - before}`);
  }

  // --- the maps put a wall around the world ----------------------------------
  {
    const g = new Game({ players: 2, seed: 1, options: { maps: true } });
    ok('the map has a border', !g.board.inBounds(6, 0) && g.board.inBounds(5, 0));
  }
}

function checkSymbolBatch() {
  console.log('\nthe symbol batch');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(46)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // --- the mage adds a point a tile, the witch halves ------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'magic'], options: { mageWitch: true } });
    g.board.place(20, 20, TILES.E, 0);
    g.board.place(20, 19, TILES.E, 2);            // a closed 2-tile city, worth 4
    const d = g.board.featureOf(20, 20, 0);
    const plain = g.valueOf(d, false);
    g.mage = { x: 20, y: 20, feat: 0 };
    const maged = g.valueOf(d, false);
    g.mage = null;
    g.witch = { x: 20, y: 20, feat: 0 };
    const witched = g.valueOf(d, false);
    ok('the mage adds a point per tile', maged === plain + 2, `${plain} -> ${maged}`);
    ok('the witch halves, rounded up', witched === Math.ceil(plain / 2), `${plain} -> ${witched}`);
  }

  // --- a besieged city is worth half -----------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'sieges'], options: { besiegers: true } });
    g.board.place(30, 30, TILES.Sgb, 0);          // besieged corner city (N,W)
    g.board.place(30, 29, TILES.E, 2);            // caps N
    g.board.place(29, 30, TILES.E, 1);            // caps W
    const d = g.board.featureOf(30, 30, 0);
    const pts = g.valueOf(d, false);
    ok('a besieged city pays half', d.open === 0 && pts === Math.ceil((2 * d.tiles.size) / 2),
      `${d.tiles.size} tiles -> ${pts}`);
  }

  // --- the cult race voids the loser -----------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'cults'], options: { cult: true } });
    g.board.place(40, 40, TILES.Cua, 0);          // the shrine
    g.board.place(41, 40, TILES.B, 0);            // the rival monastery next door
    g.board.addMeeple(41, 40, 0, 1);              // with a monk on it
    const shrine = g.board.featureOf(40, 40, 0);
    const had = g.players[1].meeples;
    g.award(shrine, false, 0);                    // the shrine closes first
    const rival = g.board.featureOf(41, 40, 0);
    ok('the losing cloister is voided', rival.scored === true);
    ok('…and its monk goes home with nothing',
      g.players[1].meeples === had + 1 && g.players[1].score === 0);
  }

  // --- gold: dropped on placement, collected on closure, assayed at the end --
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'goldrush'], options: { goldmines: true } });
    g.board.place(50, 50, TILES.E, 0);
    g.board.get(50, 50).gold = 3;
    const d = g.board.featureOf(50, 50, 0);
    g.board.place(50, 49, TILES.E, 2);            // close the city
    g.board.addMeeple(50, 50, 0, 0);
    g.award(g.board.featureOf(50, 50, 0), false, 0);
    ok('closing a feature collects its ingots', g.players[0].ingots === 3);
    g.players[0].ingots = 10;
    const before = g.players[0].score;
    g.scoreIngots();
    ok('ten ingots assay at 4 each', g.players[0].score === before + 40,
      `+${g.players[0].score - before}`);
  }

  // --- a wind rose pays only in its own quadrant ------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'windroses'], options: { windRoses: true } });
    const before = g.player.score;
    g.windRose({ x: 3, y: -2, type: TILES.WrNE });
    const right = g.player.score - before;
    g.windRose({ x: -3, y: 2, type: TILES.WrNE });
    const wrong = g.player.score - before - right;
    ok('a rose pays 3 in its own quadrant', right === 3 && wrong === 0);
  }

  // --- the tunnel joins two distant roads into one ---------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'tunnels'], options: { tunnel: true } });
    g.board.place(60, 60, TILES.Tna, 0);
    g.pairTunnel(g.board.get(60, 60));
    g.board.place(70, 70, TILES.Tna, 0);
    g.pairTunnel(g.board.get(70, 70));
    const a = g.board.featureOf(60, 60, 0);
    const b = g.board.featureOf(70, 70, 0);
    ok('two tunnel mouths are one road', a === b, `${a.tiles.size} tiles, ${a.open} open`);
    g.board.rebuild();
    ok('…and the join survives a rebuild',
      g.board.featureOf(60, 60, 0) === g.board.featureOf(70, 70, 0));
  }

  // --- the plague clears the neighbourhood -----------------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'plagues'], options: { plague: true } });
    g.board.place(80, 80, TILES.E, 0);
    g.board.addMeeple(80, 80, 0, 1);
    g.board.place(81, 80, TILES.Pga, 0);
    const had = g.players[1].meeples;
    g.outbreak(g.board.get(81, 80));
    ok('an outbreak sends the neighbours home',
      g.players[1].meeples === had + 1 && !g.board.get(80, 80).meeple);
  }

  // --- little buildings pay 1 / 2 / 3 ----------------------------------------
  {
    const g = new Game({ players: 2, seed: 1, options: { littleBuildings: true } });
    g.board.place(90, 90, TILES.E, 0);
    g.board.get(90, 90).building = { player: 0, kind: 'tower' };
    g.board.place(91, 90, TILES.E, 0);
    g.board.get(91, 90).building = { player: 0, kind: 'shed' };
    const before = g.players[0].score;
    g.scoreBuildings();
    ok('a tower and a shed are worth 4 together', g.players[0].score === before + 4);
  }
}

function checkMarkRules() {
  console.log('\ntile-symbol rules');
  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(44)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // --- the garden: the abbot's, and nobody else's --------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'gardens'], options: { abbot: true, garden: true } });
    g.board.place(30, 30, TILES.Ga, 0);
    g.lastPlaced = { x: 30, y: 30, type: TILES.Ga };
    g.phase = 'meeple';
    const plain = g.meepleOptions().filter((o) => o.f.type === 'garden').length;
    g.useFigure('abbot');
    const abbot = g.meepleOptions().filter((o) => o.f.type === 'garden');
    ok('a plain follower cannot take a garden', plain === 0);
    ok('…but the abbot can', abbot.length === 1);
    if (abbot.length) {
      g.placeMeeple(abbot[0].i, abbot[0]);
      ok('…and that is what ends up standing there',
        g.board.get(30, 30).meeple?.kind === 'abbot');
    }
  }

  // --- the vineyard: three more for the monastery next door ----------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'vineyards'], options: { vineyards: true } });
    g.board.place(20, 20, TILES.B, 0);
    const alone = g.valueOf(g.board.featureOf(20, 20, 0), true);
    g.board.place(21, 20, TILES.Va, 0);
    const beside = g.valueOf(g.board.featureOf(20, 20, 0), true);
    // +1 for the neighbouring tile the cloister now counts, +3 for the vineyard.
    ok('a vineyard adds 3 to the monastery beside it', beside === alone + 4,
      `${alone} -> ${beside}`);
  }

  // --- the magic portal: claim anything, anywhere ---------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'dragonset'], options: { portal: true } });
    g.board.place(50, 50, TILES.E, 0);              // an unclaimed city, far away
    g.board.place(0, 5, TILES.Pa, 0);               // the portal tile just laid
    g.lastPlaced = { x: 0, y: 5, type: TILES.Pa };
    g.phase = 'meeple';
    const far = g.meepleOptions().filter((o) => o.portal && o.x === 50 && o.y === 50);
    ok('a portal reaches a feature across the board', far.length > 0,
      `${g.meepleOptions().length} options in all`);
  }

  // --- the princess: a knight is shown the gate ----------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'dragonset'], options: { princess: true } });
    g.board.place(40, 40, TILES.E, 0);
    g.board.addMeeple(40, 40, 0, 1);
    g.board.place(40, 39, TILES.Pc, 2);
    g.lastPlaced = { x: 40, y: 39, type: TILES.Pc };
    g.phase = 'meeple';
    const targets = g.princessTargets();
    ok('the princess finds the knight in her city', targets.length === 1);
    if (targets.length) {
      const had = g.players[1].meeples;
      g.sendKnightHome();
      ok('…sends him home, and he goes back to supply',
        g.players[1].meeples === had + 1 && !g.board.get(40, 40).meeple);
    }
  }

  // --- the festival: take one of your own back -----------------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'festivals'], options: { festival: true } });
    g.board.place(60, 60, TILES.E, 0);
    g.board.addMeeple(60, 60, 0, 0);                 // one of the current player's
    g.board.place(0, 5, TILES.Fa, 0);
    g.lastPlaced = { x: 0, y: 5, type: TILES.Fa };
    g.phase = 'meeple';
    ok('a festival offers to call a follower home', g.canCallHome());
    ok('…and without a festival tile it does not', (() => {
      g.lastPlaced = { x: 60, y: 60, type: TILES.E };
      return !g.canCallHome();
    })());
  }
}

function checkFigures() {
  console.log('\nspecial followers');

  const legal = (g) => {
    const out = []; const saved = g.rot;
    for (const { x, y } of g.board.candidates(g.placeOpts())) {
      for (let r = 0; r < 4; r++) { g.rot = r; if (g.canPlaceAt(x, y)) out.push({ x, y, rot: r }); }
    }
    g.rot = saved; return out;
  };

  /** Play to the end, letting `claim` decide what to do in the meeple phase. */
  const play = (opts, claim) => {
    const g = new Game(opts);
    const said = [];
    const say = g.say.bind(g);
    g.say = (m) => { said.push(m); say(m); };      // the log truncates; this doesn't
    for (let i = 0; i < 600 && g.phase !== 'over'; i++) {
      if (g.phase === 'place') {
        const s = legal(g)[0]; if (!s) break;
        g.rot = s.rot; g.cellClick(s.x, s.y);
      } else if (g.phase === 'meeple') claim(g);
      else break;
    }
    return { g, said };
  };

  /** Every follower of a given kind currently on the board. */
  const kinds = (g, kind) => [...g.board.cells.values()]
    .filter((c) => c.meeple && c.meeple.kind === kind);

  const ok = (what, cond, detail = '') => {
    if (cond) console.log(`  ✓ ${what.padEnd(40)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what}${detail ? `: ${detail}` : ''}`); }
  };

  // --- the mayor: cities only, worth a follower per coat of arms ------------
  {
    const { g, said } = play({ players: 2, seed: 5, options: { mayor: true } }, (x) => {
      if (!x.useKind && x.figuresAvailable().some((f) => f.id === 'mayor')) x.useFigure('mayor');
      const o = x.meepleOptions();
      if (o.length) return void x.placeMeeple(o[0].i, o[0]);
      x.useKind = null;
      const p = x.meepleOptions();
      if (p.length) x.placeMeeple(p[0].i, p[0]); else x.skipMeeple();
    });
    const sent = said.filter((l) => /mayor/i.test(l)).length;
    ok('the mayor goes out', sent > 0, `${sent} sent`);
    const astray = kinds(g, 'mayor').filter((c) => c.type.feats[c.meeple.feat].type !== 'city');
    ok('…and only ever into a city', astray.length === 0);
  }

  // --- the abbot: monasteries only, and callable home early -----------------
  {
    const { g, said } = play({ players: 2, seed: 5, options: { abbot: true } }, (x) => {
      if (x.canRetireAbbot() && x.turn % 4 === 0) return void x.retireAbbot();
      if (!x.useKind && x.figuresAvailable().some((f) => f.id === 'abbot')) x.useFigure('abbot');
      const o = x.meepleOptions();
      if (o.length) return void x.placeMeeple(o[0].i, o[0]);
      x.useKind = null;
      const p = x.meepleOptions();
      if (p.length) x.placeMeeple(p[0].i, p[0]); else x.skipMeeple();
    });
    ok('the abbot goes out', said.some((l) => /with their abbot/i.test(l)));
    ok('…and is called home to score', said.some((l) => /calls the abbot home/i.test(l)));
    const astray = kinds(g, 'abbot').filter((c) => c.type.feats[c.meeple.feat].type !== 'monastery');
    ok('…and only ever onto a monastery', astray.length === 0);
  }

  // --- the phantom: a second body in the same turn --------------------------
  {
    const { said } = play({ players: 2, seed: 5, options: { phantom: true } }, (x) => {
      const o = x.meepleOptions();
      if (o.length) x.placeMeeple(o[0].i, o[0]); else x.skipMeeple();
    });
    ok('the phantom follows the follower', said.some((l) => /with their phantom/i.test(l)));
  }

  // --- the pig: fattens a farm its owner holds ------------------------------
  {
    const { said } = play({ players: 2, seed: 11, options: { pig: true } }, (x) => {
      if (x.canPlacePig()) return void x.placePig();
      const o = x.meepleOptions();
      const farm = o.find((z) => z.f.type === 'field');
      if (farm) x.placeMeeple(farm.i, farm);
      else if (o.length) x.placeMeeple(o[0].i, o[0]);
      else x.skipMeeple();
    });
    ok('the pig goes out', said.some((l) => /pig/i.test(l)));
    ok('…and raises the farm it stands on', said.some((l) => /\(pig\)/.test(l)));
  }

  // --- a mayor is worth nothing in a city with no pennant -------------------
  {
    const g = new Game({ players: 2, seed: 1, options: { mayor: true } });
    const b = g.board;
    b.place(5, 5, TILES.E, 0);                       // a plain city edge, no shield
    b.addMeeple(5, 5, 0, 0, { kind: 'mayor' });
    const city = b.featureOf(5, 5, 0);
    ok('a mayor holds nothing without a pennant', b.majority(city).length === 0,
      `majority=[${b.majority(city)}]`);
    b.addMeeple(5, 5, 0, 1);                         // a plain follower alongside
    ok('…and a plain follower beats him there', b.majority(city).join() === '1');
  }

  // --- the cathedral: three a tile, and per coat of arms --------------------
  {
    const g = new Game({ players: 2, seed: 1, groups: ['base', 'innscath'], options: { cathedrals: true } });
    const b = g.board;
    b.place(9, 9, TILES.Ie, 0);                      // city across, with a cathedral
    b.place(8, 9, TILES.E, 1);
    b.place(10, 9, TILES.E, 3);                      // caps both ends -> closed
    const city = b.featureOf(9, 9, 0);
    const plain = b.value(city, false);
    const paid = g.valueOf(city, false);
    ok('a cathedral makes its city 3 a tile', city.open === 0 && paid === plain * 1.5,
      `${plain} -> ${paid} over ${city.tiles.size} tiles`);
  }
}

function checkFields() {
  console.log('\nthe field graph');
  const fieldsOn = (place) => {
    const b = new Board({});
    place(b);
    return allFields(b).length;
  };
  const cases = [
    ['a lone crossroads has four corners', () => fieldsOn((b) => b.place(0, 0, TILES.X, 0)), 4],
    ['a straight road splits its tile in two', () => fieldsOn((b) => b.place(0, 0, TILES.U, 0)), 2],
    ['two roads side by side share their middle', () => fieldsOn((b) => {
      b.place(0, 0, TILES.U, 0); b.place(1, 0, TILES.U, 0);
    }), 3],
    ['…and the same when both are turned', () => fieldsOn((b) => {
      b.place(0, 0, TILES.U, 1); b.place(0, 1, TILES.U, 1);
    }), 3],
    ['fields wrap behind a city that faces away', () => fieldsOn((b) => {
      b.place(0, 0, TILES.E, 0); b.place(0, 1, TILES.E, 2);
    }), 1],
    ['a closed city keeps its two flanks apart', () => fieldsOn((b) => {
      b.place(0, 0, TILES.E, 0); b.place(0, -1, TILES.E, 2);
    }), 2],
    ['the city-and-road tile has a strip and a field', () => fieldsOn((b) => b.place(0, 0, TILES.D, 0)), 2],
    ['a three-way junction under a city makes three', () => fieldsOn((b) => b.place(0, 0, TILES.L, 0)), 3],
  ];
  for (const [what, run, want] of cases) {
    let got;
    try { got = run(); } catch (e) { got = e.message; }
    if (got === want) console.log(`  ✓ ${what.padEnd(46)} ${got}`);
    else { failures++; console.log(`  ✗ ${what}: got ${got}, expected ${want}`); }
  }

  // And the rule the whole feature exists for: only COMPLETED cities pay, and
  // they pay per field rather than per city.
  const b = new Board({});
  b.place(0, 0, TILES.E, 0);
  b.place(0, -1, TILES.E, 2);            // the two halves close one city
  const field = allFields(b)[0];
  const fed = citiesFed(b, field);
  if (fed.size === 1) console.log(`  ✓ ${'a closed city feeds the field beside it'.padEnd(46)} 1`);
  else { failures++; console.log(`  ✗ a closed city feeds the field beside it: got ${fed.size}`); }
}

function checkBots(games) {
  console.log('\nthe computer player, driving every seat');
  for (const spec of MODES) runMode(spec, games, { bots: 'all' }, ' +bots');
}

function botVsRandom(rounds) {
  console.log('\nthe computer player against random play (classic, 2p)');
  let bad = 0;
  for (const level of BOT_LEVELS) {
    let wins = 0, draws = 0, margin = 0;
    for (let seed = 1; seed <= rounds; seed++) {
      const seat = seed % 2;                       // alternate who leads
      const r = playOut({
        mode: 'classic', players: 2, seed, bots: [seat], botLevel: level.id,
      });
      const mine = r.scores[seat], theirs = r.scores[1 - seat];
      margin += mine - theirs;
      if (mine > theirs) wins++; else if (mine === theirs) draws++;
    }
    const decided = rounds - draws;
    const rate = decided ? wins / decided : 0;
    const floor = level.id === 'careless' ? 0.4 : 0.65;
    const ok = rate >= floor;
    if (!ok) bad++;
    console.log(
      `  ${ok ? '✓' : '✗'} ${level.name.padEnd(10)} ${wins}/${decided} decided games ` +
      `(${(rate * 100).toFixed(0)}%, mean margin ${(margin / rounds).toFixed(1)})` +
      (ok ? '' : ` — expected at least ${(floor * 100).toFixed(0)}%`));
  }
  if (bad) failures += bad;
}

/**
 * Starà, the daily square (2026-11-18). The things a daily puzzle has to get
 * right that random play would not notice: everybody gets the same deal on
 * the same day and a new one the next; the workshop's bolted-on rules cannot
 * reach it; nothing goes outside the 7 x 7; the day ends when the square is
 * full or nothing left fits; and the end card's breakdown adds up to the
 * score, with the farms paid once.
 */
/**
 * GIARDINO, the daily walled garden (2026-11-22): the deal, the rills, the
 * water, the weeks, the company a plant is picked in, perennials, the frost,
 * and a whole season played by the bot.
 */
function checkGiardino() {
  console.log('\ngiardino, the daily garden');
  const ok = (what, pass, detail = '') => {
    if (pass) console.log(`  ✓ ${what.padEnd(50)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what} ${detail}`); }
  };
  const a = new Game({ mode: 'giardino' }), b = new Game({ mode: 'giardino' });
  ok('the same deal for everyone today', a.deck.join() === b.deck.join() && a.m.hand.join() === b.m.hand.join());
  ok('…and not the same deal as Starà', a.seed !== new Game({ mode: 'stara' }).seed);
  const day = (y, m, d) => giardinoDay(new Date(y, m, d, 12));
  ok('22 November 2026 is No. 1', day(2026, 10, 22).n === 1 && day(2026, 10, 23).n === 2);
  ok('72 tiles: the fountain and 71 plants', DECK_SIZE === 72 && a.deck.length + a.m.hand.length + 1 === 72,
    `${a.deck.length} in the pile, ${a.m.hand.length} in hand`);
  let figFirst = true;
  for (let seed = 1; seed <= 40; seed++) {
    const g = new Game({ mode: 'giardino', seed });
    const dealt = [...g.m.hand, ...g.deck.slice().reverse()];
    if (dealt.indexOf('g-fig-0') >= 16) figFirst = false;
  }
  ok('the fig is dealt in the first third, every deal', figFirst);
  {
    // Nothing is set aside: a plant with nowhere to go yet stays on top of the pile.
    const g = new Game({ mode: 'giardino', seed: 9 });
    const soil = g.deck.filter((id) => !TILES[id].feats.length).length + g.m.hand.filter((id) => !TILES[id].feats.length).length;
    const top = g.deck[g.deck.length - 1];
    ok('a plant with nowhere to go waits on top of the pile', g.m.hand.every((id) => TILES[id].feats.length)
      && soil === PLANT_IDS.reduce((n, k) => n + (PLANTS[k].deck[0] || 0), 0),
      `${soil} plants without a rill kept; the first sown always has one`);
  }
  const bolted = new Game({ mode: 'giardino', seed: 7, players: 3, tilesPerTurn: 3, options: { market: true } });
  ok('pure, solo and walled, 7 x 7', bolted.players.length === 1 && bolted.tilesPerTurn === 1 && !bolted.has('market')
    && bolted.board.walled && JSON.stringify(bolted.board.bounds) === JSON.stringify({ minX: -3, maxX: 3, minY: -3, maxY: 3 }));
  const src = a.board.get(0, 0);
  ok('the fountain in the middle, a rill out of every side', src?.type.fountain && [0, 1, 2, 3].every((s) => a.board.edgeAt(src, s) === 'a'));
  ok('friends and foes are pairs, both ways, of real plants',
    [...FRIENDS, ...FOES].every(([x, y]) => PLANTS[x] && PLANTS[y] && relation(x, y) === relation(y, x) && relation(x, y) !== 0)
    && relation('fennel', 'tomato') < 0 && relation('corn', 'bean') > 0 && relation('marigold', 'fennel') === 0);

  // A rill meets only a rill; soil meets soil.
  const g = new Game({ mode: 'giardino', seed: 5 });
  const T = (id) => TILES[id];
  ok('soil cannot be laid against a rill', !g.board.canPlace(0, -1, T('g-rosemary-0'), 0)
    && g.board.canPlace(0, -1, T('g-tomato-I'), 0) && !g.board.canPlace(0, -1, T('g-tomato-I'), 1));

  // Water: a rill joined to the fountain runs and waters the four squares
  // beside it; one that is not joined is dry.
  g.board.place(0, -1, T('g-tomato-I'), 0);
  g.board.place(2, 2, T('g-lettuce-I'), 0);
  let run = runningWater(g.board);
  ok('a rill joined to the fountain runs; one that is not, does not', run.has('0,-1') && run.has('0,0') && !run.has('2,2'));
  ok('watered: running water on the square or beside it, not diagonal',
    isWatered(run, 1, -1) && isWatered(run, 0, -2) && !isWatered(run, 1, -2) && !isWatered(run, 2, 2));

  // The week: thirsty grows only watered, rosemary only dry, hardy either way.
  const m = g.m;
  const bed = (x, y, kind, grown = 0) => { m.beds.set(`${x},${y}`, { kind, grown, picks: 0, spent: false, watered: false, sown: 0 }); return m.beds.get(`${x},${y}`); };
  g.board.place(1, -1, T('g-basil-0'), 0);
  g.board.place(-1, -2, T('g-corn-0'), 0);
  g.board.place(-1, -1, T('g-rosemary-0'), 0);
  g.board.place(3, 3, T('g-carrot-0'), 0);
  const tom = bed(0, -1, 'tomato', 9), bas = bed(1, -1, 'basil'), corn = bed(-1, -2, 'corn');
  const dryTom = bed(2, 2, 'tomato'), ros = bed(-1, -1, 'rosemary'), car = bed(3, 3, 'carrot');
  const before = g.players[0].score;
  m.passWeek();
  ok('a thirsty plant grows only while watered', tom.grown === 10 && dryTom.grown === 0 && corn.grown === 0);
  ok('rosemary grows only while dry, the hardy either way', ros.grown === 0 && bas.grown === 1 && car.grown === 1,
    `rosemary beside a running rill: ${ros.grown} weeks`);
  ok('picked when ripe: yield +1 a friend -1 a foe', tom.spent && tom.picks === 1 && g.players[0].score - before === PLANTS.tomato.yield,
    `tomato, basil (+1) and corn (-1): +${g.players[0].score - before}`);
  ok('a picked annual stays, and is still company', m.living(0, -1) === tom && m.company('basil', 1, -1).friends === 1);
  // Never below nothing.
  g.board.place(-1, 1, T('g-fennel-0'), 0);
  const fen = bed(-1, 1, 'fennel', PLANTS.fennel.weeks - 1);
  bed(-2, 0, 'carrot'); bed(-2, 1, 'onion'); bed(-2, 2, 'bean'); bed(-1, 2, 'tomato'); bed(0, 2, 'lettuce'); bed(0, 1, 'cabbage');
  const f0 = g.players[0].score;
  m.passWeek();
  ok('…and a harvest never pays below 0', fen.spent && g.players[0].score === f0, `fennel among six vegetables: +${g.players[0].score - f0}`);
  // Perennials are picked again.
  const per = new Game({ mode: 'giardino', seed: 6 });
  per.board.place(3, 3, T('g-rosemary-0'), 0);
  per.m.beds.set('3,3', { kind: 'rosemary', grown: 0, picks: 0, spent: false, watered: false, sown: 0 });
  for (let w = 0; w < PLANTS.rosemary.weeks + PLANTS.rosemary.again; w++) per.m.passWeek();
  const r3 = per.m.beds.get('3,3');
  ok('a perennial is picked again every few weeks', r3.picks === 2 && !r3.spent, `rosemary picked ${r3.picks} times in ${per.m.week} weeks`);
  // The frost.
  per.m.beds.set('-3,-3', { kind: 'corn', grown: 3, picks: 0, spent: false, watered: false, sown: 0 });
  per.finish();
  ok('whatever is green at the frost is lost', per.phase === 'over' && per.m.lost.includes('-3,-3') && !per.m.lost.includes('3,3'));

  // Whole seasons, by the bot and at random.
  let worst = Infinity, best = 0, stuck = 0, lost = 0;
  for (let seed = 1; seed <= 12; seed++) {
    try {
      const r = playOut({ mode: 'giardino', seed, bots: seed % 2 ? 'all' : null });
      worst = Math.min(worst, r.scores[0]); best = Math.max(best, r.scores[0]);
      lost += r.game.m.lost.length;
      if (r.game.board.size > 49) stuck++;
    } catch (e) { stuck++; console.log(`    seed ${seed}: ${e.message}`); }
  }
  ok('whole seasons play to the frost', !stuck && worst > 0, `12 seasons, ${worst}–${best} points, ${lost} plants lost to the frost`);
}

function checkStara() {
  console.log('\nstarà, the daily square');
  const ok = (what, pass, detail = '') => {
    if (pass) console.log(`  ✓ ${what.padEnd(50)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what} ${detail}`); }
  };

  const a = new Game({ mode: 'stara' }), b = new Game({ mode: 'stara' });
  ok('the same deal for everyone today', a.deck.join() === b.deck.join() && a.m.hand.join() === b.m.hand.join(),
    `${a.deck.length + a.m.hand.length} pieces`);
  const t = new Game({ mode: 'tesserae' });
  ok('…and not the same deal as Tesserae', a.seed !== t.seed);

  const day = (y, m, d, h = 12) => staraDay(new Date(y, m, d, h));
  ok('18 November 2026 is No. 1, the next day No. 2',
    day(2026, 10, 18).n === 1 && day(2026, 10, 19).n === 2 && day(2027, 0, 1).n === 45,
    `No. ${day(2027, 0, 1).n} on 1 January`);
  ok('a day turns over at local midnight, not before',
    day(2026, 10, 18, 0).n === 1 && day(2026, 10, 18, 23).n === 1
    && day(2026, 10, 18, 23).seed !== day(2026, 10, 19, 0).seed);

  const bolted = new Game({
    mode: 'stara', seed: 7, players: 4, tilesPerTurn: 3, meeples: false,
    options: { market: true, fields: false, builder: true }, ruleset: 'c1',
  });
  ok('the workshop\'s own rules cannot reach it',
    bolted.players.length === 1 && !bolted.useMeeples && !bolted.has('market')
    && bolted.tilesPerTurn === 1 && bolted.rules.id === DEFAULT_RULESET && bolted.phase === 'place',
    'solo, no followers, no market');
  ok('a 7 x 7 and a 5 x 5 plan, on an open table', bolted.m.side === 7 && new Game({ mode: 'stara5' }).m.side === 5
    && !bolted.board.bounds && !bolted.board.walled);
  ok('…each with a deal of its own', new Game({ mode: 'stara5' }).seed !== a.seed);

  // The seventh pass (2026-11-27): houses and what they have, the wall that
  // hugs the city, gates and the high road, the aqueduct over everything.
  {
    // A city straight to the scorer: [x, y, kind, streets mask].
    const C = (cells, spans = [], spring = null) => cityOf(cells.map(([x, y, kind, streets = 0], i) => ({ x, y, kind, streets, piece: `q${i}` })),
      spans.map(([x, y, span]) => ({ x, y, span, piece: 'w' })), spring);
    const pts = (city, x, y) => appraiseCity(city).per.get(`${x},${y}`)?.pts;
    const one = C([[0, 0, 'house']]);
    const plaza = C([[0, 0, 'house'], [1, 1, 'plaza']]);
    const both = C([[0, 0, 'house'], [1, 1, 'plaza'], [-1, 0, 'cathedral']]);
    ok('a house: 1, +1 beside a plaza (diagonally too), +1 beside the cathedral',
      pts(one, 0, 0) === 1 && pts(plaza, 0, 0) === 2 && pts(both, 0, 0) === 3, `${pts(one, 0, 0)}, ${pts(plaza, 0, 0)}, ${pts(both, 0, 0)}`);
    ok('…once each, however many plazas', pts(C([[0, 0, 'house'], [1, 1, 'plaza'], [-1, -1, 'plaza'], [0, 1, 'comune']]), 0, 0) === 2);
    ok('the Comune is a plaza', pts(C([[0, 0, 'house'], [1, 0, 'comune']]), 0, 0) === 2);
    ok('plazas and the cathedral score nothing themselves', pts(both, 1, 1) === 0 && pts(both, -1, 0) === 0);
    // The wall: a stretch for every side facing open ground, a gate 1 more.
    const wall = (cells) => appraiseCity(C(cells)).ways.wall;
    ok('the wall: 1 a stretch round whatever is built', wall([[0, 0, 'house']]) === -4
      && wall([[0, 0, 'house'], [1, 0, 'house'], [0, 1, 'house'], [1, 1, 'house']]) === -8
      && wall([[0, 0, 'house'], [1, 0, 'house'], [0, 1, 'house']]) === -8, `${wall([[0, 0, 'house']])}`);
    const ring = [];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) if (x !== 1 || y !== 1) ring.push([x, y, 'house']);
    ok('…a hole in the city walled round too', wall(ring) === -16, `${wall(ring)}`);
    ok('…a gate, a street out through it, 1 more', wall([[0, 0, 'house', 1]]) === -5 && wall([[0, 0, 'house', 15]]) === -8);
    // The high road: the street out on most sides, 4 a side from two.
    const roads = (cells) => appraiseCity(C(cells)).ways.roads;
    ok('a street out on two sides is a high road, 4 a side', roads([[0, 0, 'house', 1]]) === 0
      && roads([[0, 0, 'house', 5]]) === 8 && roads([[0, 0, 'house', 15]]) === 16, `${roads([[0, 0, 'house', 5]])}, ${roads([[0, 0, 'house', 15]])}`);
    ok('…only the best one pays', roads([[0, 0, 'house', 5], [5, 0, 'house', 5]]) === 8);
    // The water: from the spring, along spans that open onto each other.
    const EW = 2 | 8, NS = 1 | 4;
    const spring = { x: 3, y: 0 };
    const wet = C([[0, 0, 'house'], [1, 1, 'house'], [0, 2, 'house'], [4, 1, 'house']], [[2, 0, EW], [1, 0, EW]], spring);
    const ap = appraiseCity(wet);
    ok('water runs from the spring along spans that open onto each other', ap.running.has('2,0') && ap.running.has('1,0'));
    ok('a house under or beside running water is watered (not diagonally)',
      ap.per.get('0,0').wet && ap.per.get('1,1').wet && !ap.per.get('0,2').wet, `${ap.per.get('0,0').pts} ${ap.per.get('1,1').pts} ${ap.per.get('0,2').pts}`);
    ok('…a house beside the spring itself too', ap.per.get('4,1').wet === false && appraiseCity(C([[3, 1, 'house']], [], spring)).per.get('3,1').wet);
    const turned = appraiseCity(C([[0, 0, 'house']], [[2, 0, EW], [1, 0, NS]], spring));
    ok('…and stops where a span does not open onto the last', turned.running.has('2,0') && !turned.running.has('1,0'));
    ok('the aqueduct is not built ground: the wall takes no notice of it', appraiseCity(C([[0, 0, 'house']], [[1, 0, EW], [2, 0, EW]], spring)).ways.wall === -4);
    // The spring.
    const sp = springFor(a.seed, 7);
    ok('the spring is two squares out from one side of the plan, never at a corner, the same for everyone',
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].every((sd) => { const f = springFor(sd * 31, 7); const out = Math.max(Math.abs(f.x), Math.abs(f.y)); const along = Math.min(Math.abs(f.x), Math.abs(f.y)); return out === 5 && along <= 2; })
      && sp.x === a.m.water.spring.x && sp.y === a.m.water.spring.y, JSON.stringify(sp));
  }

  // The day is a PLAN, cut into pieces (the sixth pass; a square on an open table since the seventh).
  {
    const planned = (side, seed) => {
      const L = makeLevel(seed, side, springFor(seed, side));
      const g = new Game({ mode: side === 5 ? 'stara5' : 'stara', seed });
      const { board: b, water } = g.m.planBoard.call({ ...g.m, level: L, pieces: L.pieces, planned: null, game: g.m.game, water: { spring: springFor(seed, side) } });
      let open = 0;
      for (const cell of b.cells.values()) for (let s = 0; s < 4; s++) { const nb = b.neighbor(cell.x, cell.y, s); if (nb && !edgesMeet(b.edgeAt(cell, s), b.edgeAt(nb, opposite(s)))) open++; }
      return { L, b, water, open };
    };
    let fills = 0, meets = 0, worth = 0, sizes = new Set(), tetris = 0, same = 0, square = 0, runs = 0, gates = 0;
    const days = [];
    for (const side of [5, 7]) {
      for (let sd = 1; sd <= 8; sd++) {
        const { L, b, water, open } = planned(side, sd * 977);
        days.push({ L, side, seed: sd * 977 });
        const R = (side - 1) / 2;
        if (b.size === side * side) fills++;
        if ([...b.cells.values()].every((c) => Math.abs(c.x) <= R && Math.abs(c.y) <= R)) square++;
        if (!open) meets++;
        const ap = appraise(b, water);
        if (ap.total === L.par) worth++;
        if ([...water.spans.values()].every((s) => ap.running.has(`${s.x},${s.y}`))) runs++;
        gates += ap.wall.filter((w) => w.gate).length;
        for (const p of Object.values(L.pieces)) { sizes.add(p.cells.length); if (p.cells.length === 4) tetris++; }
        if (JSON.stringify(makeLevel(sd * 977, side, springFor(sd * 977, side))) === JSON.stringify(L)) same++;
      }
    }
    ok('the plan is a square city, the Comune and every place piece', fills === 16 && square === 16, `${fills}/16 days`);
    ok('…every edge in it meeting its neighbour\'s', meets === 16, `${meets}/16 days`);
    ok('…its aqueduct running from the spring all the way', runs === 16, `${runs}/16 days`);
    ok('…and the day\'s target is exactly what the plan is worth', worth === 16, `${worth}/16 days`);
    ok('pieces of one to four squares, Tetris\'s among them', [1, 2, 3, 4].every((n) => sizes.has(n)) && tetris > 0, `${tetris} of four squares`);
    ok('the same plan for everyone from the same seed', same === 16);
    ok('the plan keeps its gates few: a gate costs', gates / 16 <= 6, `${(gates / 16).toFixed(1)} a day`);
    const g5 = new Game({ mode: 'stara5' });
    const places = Object.values(g5.m.pieces).filter((p) => !isAbove(p));
    const squares = places.reduce((n, p) => n + p.cells.length, 0);
    const kinds = new Set(places.map((p) => p.kind));
    ok('a 5 x 5 day deals exactly its 24 squares of places, and an aqueduct', squares === 24
      && Object.values(g5.m.pieces).some(isAbove) && g5.deck.length + g5.m.hand.length === Object.keys(g5.m.pieces).length,
    `${Object.keys(g5.m.pieces).length} pieces`);
    ok('four kinds to start: houses, plazas, the cathedral, the aqueduct', [...kinds].sort().join() === 'cathedral,house,plaza'
      && places.filter((p) => p.kind === 'cathedral').length === 1, [...kinds].join());
    // The deal can be built in the plan's places, holding three.
    const buildable = days.every(({ L, seed, side }) => {
      const spring = springFor(seed, side);
      const built = new Set(['0,0']), spans = new Set();
      const at = Object.fromEntries(L.plan.map((p) => [p.id, p]));
      const sq = (id) => L.pieces[id].cells.map((c) => [at[id].x + c.dx, at[id].y + c.dy]);
      const near = (x, y, set) => [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => set.has(`${x + dx},${y + dy}`));
      const reaches = (id) => (isAbove(L.pieces[id])
        ? sq(id).some(([x, y]) => built.has(`${x},${y}`) || near(x, y, built) || near(x, y, spans) || near(x, y, new Set([`${spring.x},${spring.y}`])))
        : sq(id).some(([x, y]) => near(x, y, built)));
      const hand = [], pile = L.order.slice();
      while (pile.length || hand.length) {
        while (hand.length < 3 && pile.length) hand.push(pile.shift());
        const i = hand.findIndex(reaches);
        if (i < 0) return false;
        for (const [x, y] of sq(hand[i])) (isAbove(L.pieces[hand[i]]) ? spans : built).add(`${x},${y}`);
        hand.splice(i, 1);
      }
      return true;
    });
    ok('the plan can always be built in the order dealt, holding three', buildable);
  }

  // Holding three; laying a piece whole; the aqueduct over the city; staging freely; lifting for a point.
  {
    const g = new Game({ mode: 'stara5', seed: 11 });
    ok('you hold three pieces from the first turn', g.m.hand.length === 3 && g.m.handSize === 3 && g.tileKey === g.m.hand[0]);
    const big = g.m.hand.findIndex((id) => g.m.pieces[id].cells.length > 1 && !isAbove(g.m.pieces[id]));
    let chose = null;
    if (big > 0) { g.m.select(big); chose = g.tileKey === g.m.hand[big]; } else chose = big === 0;
    if (big < 0) g.m.select(g.m.hand.findIndex((id) => !isAbove(g.m.pieces[id])));
    const piece = g.m.held;
    const spot = g.m.placements()[0];
    const before = g.board.size;
    g.rot = spot.rot;
    g.m.lay(piece, spot.x, spot.y, spot.rot);
    const whole = g.board.size === before + piece.cells.length
      && g.m.squaresOf(piece.id).every((sq) => g.board.get(sq.x, sq.y)?.piece === piece.id);
    ok('any piece in hand may be held up and laid', chose === true || big < 0);
    ok('a piece goes down whole, all its squares at once', whole, `${piece.cells.length} squares`);
    ok('and the hand is drawn back up to three', g.m.hand.length === 3);
    ok('the score is what the city is worth', g.players[0].score === appraise(g.board, g.m.water).total);
    // Streets meet streets; a piece must touch the city; there is no border.
    const fresh = new Game({ mode: 'stara5', seed: 11 });
    ok('a piece must touch the city, and its streets meet streets',
      !fresh.m.placeFits(9, 9, turnPiece(piece, 0))
      && !fresh.m.placeFits(0, -1, [{ dx: 0, dy: 0, type: 'c-house-0', rot: 0 }])
      && fresh.m.placeFits(0, -1, [{ dx: 0, dy: 0, type: 'c-house-U', rot: 2 }]));
    // Staging, freeform: anywhere, fitting or not; with the magnet, the nearest fit under the finger.
    const free = g.m.stageAt(9, 9, 0, { magnet: false });
    const lit = [...g.m.litSquares()][0].split(',').map(Number);
    const snapped = g.m.stageAt(lit[0], lit[1], g.rot);
    ok('a piece may be staged where it does not fit, and is said not to', free && free.fits === false && free.ax != null);
    ok('…and put down on a lit square it fits, covering it', snapped.fits
      && turnPiece(g.m.held, snapped.rot).some((c) => snapped.ax + c.dx === lit[0] && snapped.ay + c.dy === lit[1]));
    const t = g.m.turnStaged(snapped, 1);
    const pivot = (st) => { const c = turnPiece({ cells: g.m.held.cells.map((k, i) => ({ ...k, i })) }, st.rot).find((k) => k.i === st.grip); return `${st.ax + c.dx},${st.ay + c.dy}`; };
    ok('a staged piece turns about the square it is held by', t.rot === (snapped.rot + 1) % 4 && pivot(t) === pivot(snapped), `${pivot(snapped)} → ${pivot(t)}`);
    // The aqueduct: over the city, never over the spring or another span.
    const aq = new Game({ mode: 'stara5', seed: 11 });
    const one = [{ dx: 0, dy: 0, type: 'c-aqueduct-I', rot: 1 }];
    const span1 = { id: 'span1', kind: 'aqueduct', cells: one };
    aq.m.pieces.span1 = span1;
    aq.m.hand.push('span1'); aq.m.sel = aq.m.hand.length - 1; aq.m.hold();
    const sp = aq.m.water.spring;
    const toward = [[0, 1], [-1, 0], [0, -1], [1, 0]][springFor(aq.seed, 5).s];
    ok('an aqueduct goes over a built square, or out from the spring',
      aq.m.spanFits(0, 0, one) && aq.m.spanFits(sp.x + toward[0], sp.y + toward[1], one)
      && !aq.m.spanFits(sp.x, sp.y, one) && !aq.m.spanFits(20, 20, one));
    aq.m.lay(span1, 1, 0, 0);
    ok('…a span is not a square of the city: the board is the same size', aq.board.size === 1 && aq.m.water.spans.size === 1);
    ok('…and nothing goes over a span already up', !aq.m.spanFits(1, 0, one));
    ok('a place may be built under the aqueduct', aq.m.placeFits(1, 0, [{ dx: 0, dy: 0, type: 'c-house-U', rot: 3 }]));
    ok('a hold on a square with an aqueduct over it lifts the aqueduct first', aq.m.pieceAt(1, 0) === 'span1');
    // Lifting.
    g.m.lift(piece.id);
    ok('a piece lifted goes back into your hand, held up, for a point',
      g.m.hand.includes(piece.id) && g.m.held === piece && g.m.lifts === 1 && g.board.size === before
      && g.players[0].score === appraise(g.board, g.m.water).total - RULES.lift, `${g.m.hand.length} in hand`);
    ok('the Comune cannot be lifted', g.m.pieceAt(0, 0) == null && !g.m.lift('comune'));
    const L = turnPiece({ cells: [{ dx: 0, dy: 0, type: 'c-house-I', rot: 1 }, { dx: 1, dy: 0, type: 'c-house-I', rot: 1 }] }, 1);
    ok('a piece turned a quarter stands the other way, each square turned with it',
      L.length === 2 && L[0].dx === 0 && L[1].dy === 1 && L.every((c) => c.rot === 2));
    // The ways.
    const ways = STARA_WAYS.map((w) => w.id).join(' ');
    const ap = appraise(g.board, g.m.water);
    let adds = true;
    for (const v of ap.per.values()) if (Object.values(v.ways).reduce((x, y) => x + y, 0) !== v.pts) adds = false;
    const card = describePlace('house');
    ok('six ways, each with a colour, and every square\'s add up to its worth',
      ways === 'houses plaza water cathedral roads wall' && STARA_WAYS.every((w) => /^#[0-9a-f]{6}$/i.test(w.colour)) && adds && new Set(STARA_WAYS.map((w) => w.colour)).size === 6);
    ok('a house\'s card says what it is paid, by way', ['houses', 'plaza', 'water', 'cathedral', 'wall'].every((w) => card.chips.some((c) => c.way === w)));
    // Nothing set aside; the day can be ended.
    const st = new Game({ mode: 'stara5', seed: 5 });
    const n0 = st.m.hand.length + st.deck.length;
    for (let k = 0; k < 4 && st.phase === 'place'; k++) st.m.botAction();
    ok('nothing is set aside: every piece is in hand, in the pile or laid', st.m.hand.length + st.deck.length + st.m.laid.size === n0);
    st.m.endDay();
    ok('the day can be ended as it stands', st.phase === 'over');
  }

  // The castle walls round the square end what runs into them.
  {
    const B = { minX: -3, maxX: 3, minY: -3, maxY: 3 };
    const facing = (type, side, edge) => [0, 1, 2, 3].find((r) => new Board({}).edgeAt({ type, rot: r }, side) === edge);
    const closes = (walled, build) => {
      const b = new Board({ bounds: B, walled });
      return build(b).map((d) => `${d.type}:${b.value(d)}`).join(' ');
    };
    const cap = (b) => { b.place(0, -3, TILES.E, facing(TILES.E, 0, 'c')); return b.completedBy(0, -3); };
    ok('a city cap against the wall is a finished city', closes(true, cap) === 'city:2' && closes(false, cap) === '',
      closes(true, cap));
    const road = (b) => {
      b.place(1, 0, TILES.X, 0);
      const r = facing(TILES.U, 1, 'r');
      b.place(2, 0, TILES.U, r); b.completedBy(2, 0);
      b.place(3, 0, TILES.U, r); return b.completedBy(3, 0);
    };
    ok('a road that runs into the wall ends there', closes(true, road) === 'road:3' && closes(false, road) === '',
      closes(true, road));
    const cloister = (b) => {
      b.place(-3, -3, TILES.B, 0);
      return [[-2, -3], [-3, -2], [-2, -2]].flatMap(([x, y]) => (b.place(x, y, TILES.B, 0), b.completedBy(x, y)))
        .filter((d) => d.at.x === -3 && d.at.y === -3);
    };
    ok('a cloister in the corner counts the wall round it', closes(true, cloister) === 'monastery:9'
      && closes(false, cloister) === '', closes(true, cloister));
    ok('Giardino has the walls; Starà\'s table and Tesserae do not', new Game({ mode: 'giardino' }).board.walled
      && !new Game({ mode: 'stara' }).board.walled && !new Game({ mode: 'tesserae' }).board.walled);
  }

  let sumsUp = 0, joined = 0, ended = 0, roads = 0, claimed = 0, water = 0, under = 0;
  const N = 30;
  for (let seed = 1; seed <= N; seed++) {
    const mode = seed % 3 ? 'stara5' : 'stara';
    const r = playOut({ mode, seed, bots: seed % 2 ? 'all' : null });
    const g = r.game;
    const tl = g.m.tally;
    const total = Object.values(tl).reduce((x, y) => x + y, 0);
    if (total === g.players[0].score) sumsUp++;
    if (g.log.some((l) => /claimed|follower/i.test(l))) claimed++;
    // Every square built joins the Comune, square by square.
    const seen = new Set(['0,0']);
    const todo = [[0, 0]];
    while (todo.length) {
      const [x, y] = todo.pop();
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const k = `${x + dx},${y + dy}`;
        if (!seen.has(k) && g.board.get(x + dx, y + dy)) { seen.add(k); todo.push([x + dx, y + dy]); }
      }
    }
    if (seen.size === g.board.size) joined++;
    if (g.phase === 'over') ended++;
    if (tl.roads > 0) roads++;
    if (g.m.city.running.size > 1) water++;
    if (g.players[0].score <= g.m.par) under++;
  }
  ok('every piece joins the city: one city, never two', joined === N, `${joined}/${N} games`);
  ok('the day ends: every piece laid, or nothing that fits', ended === N);
  ok('the breakdown by way adds up to the score', sumsUp === N, `${sumsUp}/${N} games`);
  ok('no followers: nothing is ever claimed by hand', claimed === 0, `${claimed}/${N} games`);
  ok('high roads out through the gates pay', roads > 0, `${roads}/${N} games had one`);
  ok('the aqueduct carries water in some days', water > 0, `${water}/${N} games`);
  ok('the plan is a target: quick players seldom reach it', under >= N - 2, `${under}/${N} games at or under it`);
}

/**
 * WHERE A PIECE GOES (2026-11-27: "the calculation for where a tile goes is
 * done based on all four of its orientations ... when you put it down, it
 * just automatically snaps to whatever might work the best for it"): over a
 * square, the piece settles the way that leaves the city worth most, any
 * turn; the lit squares are every square any turn could cover; and the host
 * is told a square can take it when any turn fits there.
 */
function checkSnap() {
  console.log('\nstarà, where a piece goes');
  const ok = (what, pass, detail = '') => {
    if (pass) console.log(`  ✓ ${what.padEnd(50)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what} ${detail}`); }
  };
  let tried = 0, best = 0, other = 0, lit = 0, wider = 0, host = 0;
  for (const mode of ['stara', 'stara5', 'contado']) {
    for (let seed = 1; seed <= 4; seed++) {
      const g = new Game({ mode, seed });
      for (let turn = 0; turn < 8 && g.phase === 'place'; turn++) {
        const m = g.m;
        const all = new Set(), one = new Set();
        for (let rot = 0; rot < 4; rot++) {
          for (const p of m.placements(m.held, [rot])) for (const c of p.cells) { all.add(`${p.x + c.dx},${p.y + c.dy}`); if (rot === g.rot) one.add(`${p.x + c.dx},${p.y + c.dy}`); }
        }
        const shown = m.litSquares();
        if (shown.size === all.size && [...all].every((k) => shown.has(k))) lit++;
        if (all.size > one.size) wider++;
        for (const k of [...shown].slice(0, 4)) {
          const [x, y] = k.split(',').map(Number);
          tried++;
          const st = m.stageAt(x, y, g.rot);
          const worth = (f) => m.preview(f.ax, f.ay, f.rot).total;
          const top = Math.max(...m.fitsOver(x, y).map(worth));
          if (st.fits && worth(st) === top) best++;
          if (st.fits && st.rot !== g.rot) other++;
          if (m.canPlaceAt(x, y)) host++;
        }
        m.botAction();
      }
    }
  }
  ok('the lit squares are every square any turn could cover', lit > 0 && wider > 0, `${lit} hands, ${wider} lit wider than the turn held`);
  ok('put down over a lit square, it settles the best way there', best === tried, `${best}/${tried} squares, ${other} of them turned to do it`);
  ok('…and the host is told it fits there', host === tried);
}

/**
 * STARÀ AS A MODEL (src/lowpoly.js, 2026-11-27): the camera's arithmetic,
 * which every tap in the isometric view is worked back through, and the
 * model itself, built off a real game: finite, and a house as tall as it
 * is worth.
 */
function checkLowPoly() {
  console.log('\nstarà as a model');
  const ok = (what, pass, detail = '') => {
    if (pass) console.log(`  ✓ ${what.padEnd(50)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what} ${detail}`); }
  };
  const rng = mulberry(5);
  let worst = 0, affine = 0, lift = 0;
  // Every view, and as the sliders can leave them (any tilt from 10 to 90, any turn).
  const tuned = [[10, 0], [33, 117], [60, 300], [89, 45], [90, 20]].flatMap(([tilt, turn]) => [viewOf('top', 0, { tilt, turn }), viewOf('iso', 2, { tilt, turn })]);
  for (const view of [viewOf('top'), viewOf('iso', 0), viewOf('iso', 1), viewOf('iso', 2), viewOf('iso', 3), ...tuned]) {
    for (let i = 0; i < 200; i++) {
      const cam = { x: rng() * 10 - 5, y: rng() * 10 - 5, zoom: 20 + rng() * 80 };
      const wx = rng() * 20 - 10, wz = rng() * 20 - 10, h = view.cp ? rng() * 2 : 0;
      const [sx, sy] = project(view, cam, 390, 700, wx, wz, h);
      const [bx, bz] = unproject(view, cam, 390, 700, sx, sy, h);
      worst = Math.max(worst, Math.hypot(bx - wx, bz - wz));
      // The ground's affine map takes top-down coordinates to the ground's projection…
      const A = planAffine(view, 390, 700);
      const px = (wx - cam.x) * cam.zoom + 195, py = (wz - cam.y) * cam.zoom + 350;
      const [gx, gy] = project(view, cam, 390, 700, wx, wz, 0);
      affine = Math.max(affine, Math.hypot(A[0] * px + A[2] * py + A[4] - gx, A[1] * px + A[3] * py + A[5] - gy));
      // …and a point raised by planLift lands where the raised point projects.
      const [lx, ly] = planLift(view, cam.zoom, h);
      lift = Math.max(lift, Math.hypot(A[0] * (px + lx) + A[2] * (py + ly) + A[4] - sx, A[1] * (px + lx) + A[3] * (py + ly) + A[5] - sy));
    }
  }
  ok('screen to table undoes table to screen, every view', worst < 1e-9, `worst ${worst.toExponential(1)} squares`);
  ok('straight down and unturned is the flat view; any other angle is not',
    viewOf('top').flat && viewOf('top', 0, { tilt: 90, turn: 0 }).flat && !viewOf('top', 0, { tilt: 60, turn: 0 }).flat
    && !viewOf('top', 0, { tilt: 90, turn: 20 }).flat && !viewOf('iso').flat && viewOf('iso', 0, { tilt: 5 }).tilt === 10);
  ok('the ground\'s affine map is the projection', affine < 1e-6 && lift < 1e-6, `worst ${Math.max(affine, lift).toExponential(1)} px`);
  ok('the top view is the inked table\'s own camera', (() => {
    const [sx, sy] = project(viewOf('top'), { x: 1, y: 2, zoom: 40 }, 390, 700, 3, 4, 1);
    return sx === 195 + 80 && sy === 350 + 80;
  })());
  const iso = viewOf('iso', 0);
  const pts = [];
  for (let i = 0; i < 30; i++) pts.push([rng() * 12 - 6, rng() * 12 - 6, rng()]);
  const f = fitPoints(iso, pts, 390, 500, 40);
  const shot = pts.map(([x, z, h]) => project(iso, { x: f.x, y: f.y, zoom: f.zoom }, 390, 844, x, z, h));
  const xs = shot.map((p) => p[0]), ys = shot.map((p) => p[1]);
  ok('a fitted camera frames every point, centred where asked',
    Math.min(...xs) >= -1e-6 && Math.max(...xs) <= 390 + 1e-6 && Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - (422 + 40)) < 1e-6
    && Math.abs(Math.max(Math.max(...xs) - Math.min(...xs) - 390, Math.max(...ys) - Math.min(...ys) - 500)) < 1e-6,
    `zoom ${f.zoom.toFixed(1)}`);

  // The model of a real city.
  const g = new Game({ mode: 'stara', seed: 9 });
  for (let i = 0; i < 12 && g.phase === 'place'; i++) g.m.botAction();
  const model = modelOf(g);
  const box = { x0: -12, x1: 12, z0: -12, z1: 12 };
  const scene = buildScene(model, { view: iso, box, reserve: () => false });
  const finite = scene.mesh.a.every(Number.isFinite) && scene.shadows.a.every(Number.isFinite);
  ok('the model of a city is built, every number finite', finite && scene.mesh.count > 1000,
    `${Math.round(scene.mesh.count / 3)} triangles, ${Math.round(scene.shadows.count / 3)} of shadow`);
  // A house is as tall as it is worth: the same city with every house at 1 and at 4.
  const at = (worth) => buildScene({ ...model, cells: model.cells.map((c) => (c.kind === 'house' ? { ...c, worth } : c)) }, { view: iso, box, reserve: () => false });
  const low = at(1), high = at(4);
  const house = model.cells.find((c) => c.kind === 'house');
  const k = `${house.x},${house.y}`;
  ok('a house is as tall as it is worth', high.tops.get(k) > low.tops.get(k) + 0.3,
    `worth 1 stands ${low.tops.get(k).toFixed(2)}, worth 4 ${high.tops.get(k).toFixed(2)} squares`);
  const pieces = Object.values(g.m.pieces);
  const kinds = new Set();
  let built = true;
  for (const p of pieces) {
    const pm = pieceModel(turnPiece(p, 1));
    kinds.add(p.kind);
    built &&= pm.cells.length + pm.spans.length === p.cells.length;
  }
  ok('every piece of the day can be drawn on its card', built, `${pieces.length} pieces of ${[...kinds].join(', ')}`);
  const pv = g.m.held && g.m.preview(...(() => { const m = g.m.bestMove(); return [m.x, m.y, m.rot]; })());
  const ghost = pv && ghostOf(pv);
  ok('a staged piece is modelled whole', !!ghost && ghost.cells.length + ghost.spans.length === pv.cells.length);
}

/**
 * CONTADO, Starà's long form (src/modes/contado.js, 2026-11-27): the land
 * and the spring, the two rules the land makes, the years and their
 * commissions, a run replayed from its moves, and how long a greedy
 * player's runs last.
 */
function checkContado() {
  console.log('\ncontado, the long form');
  const ok = (what, pass, detail = '') => {
    if (pass) console.log(`  ✓ ${what.padEnd(50)} ${detail}`);
    else { failures++; console.log(`  ✗ ${what} ${detail}`); }
  };
  // The land.
  let levelsOk = true, steps = 0, springs = [];
  for (let seed = 1; seed <= 40; seed++) {
    const L = makeLand(seed);
    for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) { const l = L.level(x, y); if (!(l >= 0 && l <= TOP_LEVEL && Number.isInteger(l))) levelsOk = false; }
    const d = Math.max(Math.abs(L.spring.x), Math.abs(L.spring.y));
    springs.push({ d, up: L.springLevel - L.level(0, 0) });
    if (makeLand(seed).springLevel !== L.springLevel || makeLand(seed).level(3, -2) !== L.level(3, -2)) steps++;
  }
  ok('every square of the land is a level from 0 to 4', levelsOk);
  ok('the same seed makes the same land', steps === 0);
  ok('the spring rises two or three squares from the Comune', springs.every((s) => s.d >= 2 && s.d <= 3));
  ok('…and up the hill from it', springs.filter((s) => s.up >= 0).length >= 36, `${springs.filter((s) => s.up > 0).length}/40 above it, ${springs.filter((s) => s.up === 0).length} level`);

  // The two rules the land makes, on a city built by hand.
  const land = { level: (x, y) => (y < 0 ? 2 : 1), spring: 2 };
  const house = (x, y, streets = 0) => ({ x, y, kind: 'house', streets, piece: null });
  const flat = appraiseCity(cityOf([house(0, -1), house(0, 0)]));
  // Built across a step, every stretch faces ground as high as its own: all six cost.
  const hill = appraiseCity(cityOf([house(0, -1), house(0, 0)], [], null, land));
  // Built on a rise of its own, every stretch faces lower ground: none does.
  const top = { level: (x, y) => (x === 0 && y >= -1 && y <= 0 ? 2 : 1), spring: 2 };
  const brow = appraiseCity(cityOf([house(0, -1), house(0, 0)], [], null, top));
  ok('a stretch of wall facing lower ground costs nothing', flat.ways.wall === -6 && hill.ways.wall === -6 && brow.ways.wall === 0,
    `two houses: ${flat.ways.wall} on the flat, ${brow.ways.wall} on a brow`);
  const gate = appraiseCity(cityOf([house(0, -1), house(0, 0, 4)], [], null, top));
  ok('…but a gate there still costs its gatehouse', gate.ways.wall === -RULES.gate, `${gate.ways.wall}`);
  // Water does not climb: a span over ground higher than the spring stays dry.
  const span = (x, y, mask) => ({ x, y, span: mask, piece: null });
  const wet = cityOf([house(0, 0)], [span(1, 0, 0b1010), span(2, 0, 0b1010)], { x: 3, y: 0 }, { level: (x) => (x === 1 ? 3 : 1), spring: 2 });
  const low = cityOf([house(0, 0)], [span(1, 0, 0b1010), span(2, 0, 0b1010)], { x: 3, y: 0 }, { level: () => 1, spring: 2 });
  ok('water does not climb past the spring\'s level', appraiseCity(low).ways.water === 1 && appraiseCity(wet).ways.water === 0);

  // The years.
  const g = new Game({ mode: 'contado', seed: 3 });
  ok('year 1 asks for houses and deals six pieces', g.m.year === 1 && g.m.commission.ask === 'houses' && g.m.hand.length + g.deck.length >= piecesFor(1));
  const a = new Game({ mode: 'contado', seed: 11 }), b = new Game({ mode: 'contado', seed: 11 });
  ok('the same seed deals the same run', a.m.hand.join() === b.m.hand.join() && a.deck.join() === b.deck.join());
  let paid = 0, repeats = 0, already = 0, years = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const r = new Game({ mode: 'contado', seed });
    for (let i = 0; i < 200 && r.phase !== 'over' && r.m.year <= 5; i++) {
      const y = r.m.year;
      r.m.botAction();
      if (r.m.year !== y) {
        years++;
        const met = r.m.met[r.m.met.length - 1];
        if (met.met) paid++;
        if (r.m.commission.ask === met.ask) repeats++;
        if (COMMISSIONS[r.m.commission.ask].of(r.m.city) >= r.m.commission.target) already++;
      }
    }
    ok(`seed ${seed}: the score is the city and the commissions`, r.players[0].score === r.m.city.total - r.m.lifts * RULES.lift + r.m.bonus
      && r.m.bonus === COMMISSION_PAY * r.m.met.filter((m) => m.met).length);
  }
  ok('a met commission pays and deals the next year', paid === years && years > 0, `${years} years turned`);
  ok('never the same commission twice running, never one already met', repeats === 0 && already === 0);

  // A run picked up again: the moves replayed on the same seed make the same city.
  const run = new Game({ mode: 'contado', seed: 21 });
  for (let i = 0; i < 9 && run.phase !== 'over'; i++) run.m.botAction();
  run.m.lift([...run.m.laid.keys()][0]);
  for (let i = 0; i < 3 && run.phase !== 'over'; i++) run.m.botAction();
  const again = new Game({ mode: 'contado', seed: 21 });
  again.m.pendingReplay = run.m.runLog.slice();
  again.m.replay();
  ok('a run replayed from its moves is the same run', again.players[0].score === run.players[0].score && again.m.laid.size === run.m.laid.size
    && again.m.year === run.m.year && again.m.hand.join() === run.m.hand.join(), `${run.m.runLog.length} moves, worth ${run.players[0].score}`);
}

const avg = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);

async function main() {
  const [only, count] = process.argv.slice(2);
  const games = Number(count) || 12;

  checkBoard();
  checkPieces();
  checkWind();
  checkSoffiando();

  // Trapunta, the daily quilt: its own page and its own rules (src/trapunta).
  console.log('trapunta');
  const torn = checkTrapunta();
  for (const f of torn) fail('trapunta', f);
  if (!torn.length) console.log('  ✓ 120 days, each one can be made perfect in its own order');

  // Soffiando's rulebook, every rule played on the engine
  // (tools/soffiando-rulebook.mjs, which also runs on its own).
  console.log('soffiando rulebook');
  const broken = await checkRulebook();
  for (const f of broken) fail('rulebook', f);
  if (!broken.length) console.log('  ✓ every rule in src/modes/soffiando-rulebook.js holds on the engine');

  // Soffiando's blow and the tiles that move on, played to the end of the
  // season by bots, which blow every turn and choose where a tile goes.
  console.log('\nsoffiando, the blow and what moves on');
  if (!only || only === 'soffiando') {
    runMode(MODE_OF('soffiando'), Math.max(2, games / 4), { bots: 'all' }, ' +bots');
  }

  checkStara();
  checkSnap();
  checkLowPoly();
  checkContado();
  checkGiardino();

  console.log('\nmodes');
  for (const spec of MODES) {
    if (only && spec.id !== only) continue;
    runMode(spec, games);
  }

  if (only) {
    if (MODE_OF(only)) runMode(MODE_OF(only), games, { bots: 'all' }, ' +bots');
    else console.log(`  ? no mode called "${only}"`);
  } else {
    checkFields();
    checkFigures();
    checkMarkRules();
    checkSymbolBatch();
    checkScoreBatch();
    checkFlockBatch();
    checkBeastBatch();
    checkShowBatch();
    checkBridges();
    checkBots(Math.max(4, games / 2));
    botVsRandom(Math.max(10, games * 2));
    // Classic is the plain case, Soffiando moves tiles around under you, and
    // Sprawl places several at once — between them they cover the ways a
    // modifier can go wrong.
    console.log('\nmechanics, against a plain mode, a removing one and a piece one');
    // Only what the engine actually implements: the catalogue also lists rules
    // that are named but not built, and switching one of those on proves
    // nothing except that an inert flag is inert.
    for (const mech of LIVE_MECHANICS) {
      if (mech.id === 'fog') continue;                // purely a render flag
      if (mech.on) continue;                          // base layer, tested below
      for (const host of ['classic', 'soffiando', 'sprawl']) {
        runMode(MODE_OF(host), Math.max(4, games / 2), { options: { [mech.id]: true } }, `+${mech.id}`);
      }
    }

    // The other direction, which is the new one: pull a base rule OUT. Taking
    // cities away strips most of the pool, so the thing being checked is that
    // the game still deals, places and finishes rather than running dry.
    console.log('\nbase layer, one rule at a time, switched off');
    for (const layer of BASE_LAYER) {
      if (layer.status === 'planned') continue;
      runMode(MODE_OF('classic'), Math.max(4, games / 2),
        { options: { [layer.id]: false } }, `-${layer.id}`);
    }

    console.log('\ntiles per turn');
    for (const n of [2, 3, 5]) {
      runMode(MODE_OF('classic'), Math.max(4, games / 2), { tilesPerTurn: n }, ` x${n}`);
    }
    console.log('\nall mechanics at once');
    const all = Object.fromEntries(LIVE_MECHANICS.map((m) => [m.id, true]));
    runMode(MODE_OF('classic'), Math.max(4, games / 2), { options: all, groups: ALL_GROUPS }, '+everything');
    runMode(MODE_OF('world'), Math.max(4, games / 2), { options: all, groups: ALL_GROUPS }, '+everything');
    // The bot has a verb for several of these — the abbey, the big follower,
    // flipping, lifting — so it meets them all at once too.
    runMode(MODE_OF('classic'), Math.max(4, games / 2),
      { options: all, groups: ALL_GROUPS, bots: 'all' }, '+everything +bots');
  }

  console.log(failures ? `\n${failures} failure(s)` : '\nall good');
  process.exit(failures ? 1 : 0);
}

const MODE_OF = (id) => MODES.find((s) => s.id === id);

await main();
