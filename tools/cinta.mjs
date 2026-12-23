// ---------------------------------------------------------------------------
// Cinta's check and its measurements.
//
//   node tools/cinta.mjs             the check (the harness runs it too)
//   node tools/cinta.mjs --measure   par against perfect, by weekday
// ---------------------------------------------------------------------------

import { Game } from '../src/game.js';
import { TILES } from '../src/tiles.js';
import { CINTA_WEEK, cintaDaily, cintaDay, cintaPar, footprint, foundTown, hash } from '../src/modes/cinta.js';

const at = (i) => new Date(2026, 11, 23 + i, 12);

/** The town the day was made from, laid through the real game. */
function layTown(game, town = game.m.town) {
  for (const a of town.answer.slice(1)) {
    game.rot = a.rot;
    if (game.tile?.id !== a.id || !game.placeAt(a.x, a.y)) return false;
  }
  return true;
}

export function checkCinta(days = 60) {
  const bad = [];
  const want = (ok, say) => { if (!ok && !bad.includes(say)) bad.push(say); };

  want(JSON.stringify(cintaDaily(at(3))) === JSON.stringify(cintaDaily(at(3))), 'one day dealt two towns');
  want(cintaDaily(at(0)).order.join() !== cintaDaily(at(7)).order.join(), 'two weeks share a town');
  want(cintaDay(at(0)).n === 1 && cintaDay(at(9)).n === 10, 'the day numbers are off');

  const g = new Game({ mode: 'cinta' });
  want(new Game({ mode: 'cinta', options: { lift: true, twoFaced: true } }).deck.join() === g.deck.join(), "the workshop's settings changed the day");
  for (let i = 0; i < days; i++) {
    const town = cintaDaily(at(i)), [w, h] = CINTA_WEEK[town.day.weekday];
    g.m.begin(town);
    want(town.order.length === w * h, 'a day has the wrong number of tiles');
    want(layTown(g) && g.phase === 'over', `day ${town.day.n} cannot be laid in its own order`);
    want(g.players[0].score === town.perfect && !g.m.aside.length, `day ${town.day.n} is not perfect in its own order`);
    want(g.m.city.wall.length === 2 * (w + h), 'the wall does not go round');
    want(g.m.city.wall.every((s) => g.board.edgeAt(g.board.get(s.x, s.y), s.s) !== 'c'), "the town's own wall cuts a city");
    want(town.order.some((id) => TILES[id].edges.includes('c')) && g.m.cities > 0, `day ${town.day.n} has no finished city`);

    // Nothing can beat perfect: the least length + width that holds n tiles, a
    // tile set aside costing 1, over every number that might be set aside.
    const least = (n) => { let s = 2; while (Math.floor(s / 2) * Math.ceil(s / 2) < n) s++; return s; };
    for (let k = 0; k < town.order.length; k++) want(least(town.order.length - k) + k >= town.perfect, 'perfect can be beaten');
    want(g.m.par >= town.perfect, 'par is better than perfect');

    // Showing the day's town and coming back changes nothing; undo goes all the way back.
    const mine = g.board;
    g.m.showPlan(); want(g.board !== mine && g.board.size === w * h, "the day's town was not shown"); g.m.showPlan();
    want(g.board === mine, 'your town did not come back');
    while (g.m.undo());
    want(g.phase === 'place' && g.board.size === 1 && g.deck.length === town.order.length - 2 && g.tile.id === town.order[1], 'undo did not go back to the first tile');
    want(layTown(g) && g.players[0].score === town.perfect, 'a town could not be laid again after undo');
  }

  // A tile that fits nowhere is set aside for 1, and undo gives it back. One
  // open side and a city all round it: field meets it nowhere.
  const stuck = { w: 1, h: 4, perfect: 5, order: ['C', 'B', 'R', 'B'], answer: [{ x: 0, y: 0, id: 'C', rot: 0 }] };
  g.m.begin(stuck);
  want(g.m.aside.join() === '1' && g.tile?.id === 'R' && g.players[0].score === 3, 'a tile that fits nowhere was not set aside for 1');
  const s = g.board.legalPlacements(g.tile)[0];
  g.rot = s.rot; g.placeAt(s.x, s.y);
  g.m.undo();
  want(g.m.aside.join() === '1' && g.tile?.id === 'R', 'undo lost a tile set aside before it');
  return bad;
}

function measure() {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  for (const d of [1, 2, 4, 5, 6]) {
    const over = []; let cityTiles = 0, tiles = 0;
    for (let i = 0; i < 100; i++) {
      const t = foundTown(hash(`measure:${d}:${i}`), CINTA_WEEK[d]);
      over.push(cintaPar(t) - t.perfect);
      tiles += t.order.length; cityTiles += t.order.filter((id) => TILES[id].edges.includes('c')).length;
    }
    over.sort((a, b) => a - b);
    console.log(`${names[d]} ${CINTA_WEEK[d].join('x')}: par over perfect by ${over[10]} / ${over[50]} / ${over[90]} (10th, middle, 90th), `
      + `perfect by par on ${over.filter((v) => !v).length} of 100, ${Math.round(100 * cityTiles / tiles)}% of tiles have a city`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--measure')) measure();
  else {
    const bad = checkCinta();
    for (const b of bad) console.log(`  ✗ ${b}`);
    console.log(bad.length ? `\n${bad.length} failure(s)` : 'cinta: 60 days, each one can be made perfect in its own order');
    process.exit(bad.length ? 1 : 0);
  }
}
