// ---------------------------------------------------------------------------
// Cinta: the daily town, inside the shortest wall you can put round it.
//
// Timothy, 2026-12-22: "daily games where you have a set of tiles in a specific
// order and you have to make as compact of a length and width as possible."
// A first try was a game of its own, about a quilt. On 2026-12-23: "just build
// it in that [the workshop] for the most part. And also it still needs to be
// like cities and everything because that's fun."
//
// So this is the workshop's board and the workshop's tiles. A cinta is the ring
// of walls round an Italian town. It goes on from Scala's "Fill the square"
// (branch claude/bold-cori-y5bzqn, 2026-11-12, never merged) and keeps its
// footprint, its frame on the board and its practice deal. Scala's ladder of
// road and city sizes is left out: it was measured to fight the square.
//
// THE RULES. Everyone gets the same tiles in the same order, and all of the
// order is on show. Edges match as they always do. The result is the length
// plus the width of the box round everything laid, low is best, and 1 more for
// a tile that fitted nowhere. No followers. Undo is free.
//
// Calls of Claude's, each with why:
//   - LENGTH PLUS WIDTH, NOT AREA. A single row of tiles has no gaps in it
//     either, so by area it would be perfect.
//   - THE DAY IS MADE BACKWARDS. A whole town is drawn first, a full rectangle,
//     then taken apart in an order that can always be laid back. So a perfect
//     town exists every day, and nobody has to search for one to prove it.
//   - THE TOWN'S OWN WALL NEVER CUTS A CITY: in the town the day is made from,
//     no city runs out of the rectangle. So a city edge facing out is a hint
//     that the tile belongs further in. Roads may run out, through gates.
//   - THE DAY IS NOT THE 72-TILE BOX. It is whatever tiles the town needed, out
//     of the plain ones and the workshop's own road and city experiments.
//   - FINISHED CITIES ONLY PART TWO TOWNS OF THE SAME SIZE. Length plus width
//     is a coarse number, and this gives the cities something to do without
//     touching the rule he asked for.
// ---------------------------------------------------------------------------

import { Mode } from './mode.js';
import { Board } from '../board.js';
import { TILES, TILE_TYPES, SIDE_STEP } from '../tiles.js';

const FIRST_DAY = Date.UTC(2026, 11, 23);
const LINK = 'https://starrysidekick.github.io/Tilemakers-Workshop/?mode=cinta';

/** The week's towns, Sunday first: small on Monday, large by the weekend. */
export const CINTA_WEEK = [[6, 6], [4, 4], [5, 4], [5, 4], [5, 5], [6, 5], [6, 6]];

// --- the day --------------------------------------------------------------------

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Today by the calendar where you are, so the town changes at your midnight. */
export function cintaDay(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { iso, n: Math.round((Date.UTC(y, m, d) - FIRST_DAY) / 86400000) + 1, weekday: now.getDay() };
}

/** Every way round of every tile a town may be drawn from, with its odds. */
const FACES = TILE_TYPES
  .filter((t) => ['base', 'roads', 'cities'].includes(t.group) && t.id !== 'C')
  .flatMap((t) => {
    const cities = t.feats.filter((f) => f.type === 'city').length;
    const plain = TILES[t.id].edges.every((e) => e === 'f');
    // Cities are the fun of it, and a tile that is field all round says
    // nothing about where it goes, so the one is likelier and the other rarer.
    const odds = (cities ? 3 : plain ? 0.35 : 1.3);
    return [0, 1, 2, 3].map((rot) => ({
      id: t.id, rot, odds, edges: [0, 1, 2, 3].map((s) => TILES[t.id].edges[(s - rot + 4) % 4]),
    }));
  });

/** Draw a town w by h and take it apart. The same seed always gives the same day. */
export function foundTown(seed, [w, h]) {
  const rng = mulberry(seed);
  const town = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const north = y ? town[(y - 1) * w + x].edges[2] : null;
    const west = x ? town[y * w + x - 1].edges[1] : null;
    const fits = FACES.filter(({ edges: e }) => (north ? e[0] === north : e[0] !== 'c')
      && (west ? e[3] === west : e[3] !== 'c')
      && (x < w - 1 || e[1] !== 'c') && (y < h - 1 || e[2] !== 'c'));
    let at = rng() * fits.reduce((a, f) => a + f.odds, 0);
    town.push(fits.find((f) => (at -= f.odds) < 0) || fits[fits.length - 1]);
  }

  // Taken apart from near the middle, always a square touching what is out already.
  const sx = Math.floor(w / 2), sy = Math.floor(h / 2);
  const edge = [sy * w + sx], seen = new Set(edge), answer = [];
  while (edge.length) {
    const k = edge.splice(Math.floor(rng() * edge.length), 1)[0];
    const x = k % w, y = Math.floor(k / w);
    answer.push({ x: x - sx, y: y - sy, id: town[k].id, rot: town[k].rot });
    for (const [dx, dy] of SIDE_STEP) {
      const nx = x + dx, ny = y + dy, n = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(n)) continue;
      seen.add(n); edge.push(n);
    }
  }
  return { w, h, answer, order: answer.map((a) => a.id), perfect: w + h };
}

export function cintaDaily(now = new Date()) {
  const day = cintaDay(now);
  return { ...foundTown(hash(`cinta:${day.iso}`), CINTA_WEEK[day.weekday]), day };
}

// --- reading a board --------------------------------------------------------------

/** The box round everything on a board, and round one more square if given. */
export function footprint(board, also = null) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const c of also ? [...board.cells.values(), also] : board.cells.values()) {
    x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x);
    y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const citiesOn = (board) => board.allComponents().filter((d) => d.type === 'city' && d.open === 0).length;

/**
 * Par: what somebody gets who looks at the tile in hand and no further. It
 * goes where the box grows least, then where it has most neighbours. Reading
 * the order ahead is how you beat it.
 */
export function cintaPar(day) {
  const board = new Board();
  let aside = 0;
  day.order.forEach((id, i) => {
    if (!i) return void board.place(0, 0, TILES[id], day.answer[0].rot);
    let best = null;
    for (const s of board.legalPlacements(TILES[id])) {
      const b = footprint(board, s);
      const v = -(b.w + b.h) * 100 - Math.abs(b.w - b.h) * 10 + board.degree(s.x, s.y);
      if (!best || v > best.v) best = { v, ...s };
    }
    if (best) board.place(best.x, best.y, TILES[id], best.rot); else aside++;
  });
  const b = footprint(board);
  return b.w + b.h + aside;
}

// --- what the browser keeps ---------------------------------------------------------

/** localStorage that never throws, and is not there at all under Node. */
const store = {
  get(k) { try { return JSON.parse(globalThis.localStorage?.getItem(`tilemakers-workshop/cinta/${k}`) || 'null'); } catch { return null; } },
  set(k, v) { try { globalThis.localStorage?.setItem(`tilemakers-workshop/cinta/${k}`, JSON.stringify(v)); } catch { /* forgotten */ } },
};

/** The first Cinta of a page load picks up where you left off; New game is a new game. */
let mayResume = true;

// --- the mode -------------------------------------------------------------------------

export class Cinta extends Mode {
  constructor(game) {
    super(game);
    this.town = cintaDaily();
    this.par = cintaPar(this.town);
    this.fresh();
  }

  fresh() {
    this.laid = [];            // {i, x, y, rot}: which of the order, and where
    this.aside = [];           // which of the order fitted nowhere
    this.planBoard = null;     // the day's own town, while it is being shown
  }

  // The order from the second tile on, last first, since the host deals from the end.
  deck() { return this.town.order.slice(1).reverse(); }
  seeds() { return [{ x: 0, y: 0, id: this.town.order[0], rot: this.town.answer[0].rot }]; }

  setup() {
    const saved = mayResume ? store.get(`laid/${this.town.day.iso}`) : null;
    mayResume = false;
    if (saved) this.replay(saved);
    this.count();
  }

  /** Lay a saved town again, stopping at anything that does not fit. */
  replay(saved) {
    const g = this.game;
    for (const m of saved) {
      const type = TILES[this.town.order[m.i]];
      if (!type || !g.board.canPlace(m.x, m.y, type, m.rot)) break;
      for (let i = this.next; i < m.i; i++) this.aside.push(i);
      g.board.place(m.x, m.y, type, m.rot, { owner: 0 });
      this.laid.push(m);
    }
    g.deck = this.town.order.slice(this.next).reverse();
  }

  /** Which of the order comes after everything dealt with so far. */
  get next() { return Math.max(0, this.laid.at(-1)?.i ?? 0, this.aside.at(-1) ?? 0) + 1; }
  get box() { return footprint(this.game.board); }
  get name() { return this.town.day ? `Cinta no. ${this.town.day.n}` : 'Practice town'; }

  count() {
    const b = footprint(this.mine);
    this.cities = citiesOn(this.mine);
    this.game.players[0].score = b.w + b.h + this.aside.length;
    if (this.town.day) store.set(`laid/${this.town.day.iso}`, this.laid);
  }

  /** Your own board, even while the day's town is on the table. */
  get mine() { return this.planBoard ? this.kept : this.game.board; }

  // --- dealing ------------------------------------------------------------------------

  drawNext() {
    const g = this.game;
    while (g.deck.length) {
      const i = this.next, id = g.deck.pop();
      if (g.offer(id)) return;
      this.aside.push(i);
      this.count();
      g.say(`The ${TILES[id].name.toLowerCase()} fits nowhere, so it is set aside: 1 more. Undo to try another way.`);
    }
    g.finish();
  }

  afterPlace(cell) {
    this.laid.push({ i: this.next, x: cell.x, y: cell.y, rot: cell.rot });
    this.count();
    return null;
  }

  onClosed(d) {
    if (d.type !== 'city') return;
    this.game.say(`A city of ${d.tiles.size} is finished.`);
    const spot = this.game.spotOf(d);
    if (spot) this.game.emit('landmark', spot);
  }

  finalFarms = false;

  finish() {
    this.count();
    const g = this.game, b = this.box, score = g.players[0].score;
    this.best = null;
    if (this.town.day) {
      const k = `best/${this.town.day.iso}`, was = store.get(k);
      const better = !was || score < was.score || (score === was.score && this.cities > was.cities);
      if (better) store.set(k, { score, cities: this.cities });
      this.best = better ? { score, cities: this.cities } : was;
    }
    g.say(`The wall goes round: ${b.w} by ${b.h}. ${this.verdict(score)}`);
  }

  verdict(score) {
    const over = score - this.town.perfect;
    if (!over) return 'Perfect. No wall could be shorter.';
    if (score < this.par) return `Under par, ${over} from perfect.`;
    if (score === this.par) return `Par, ${over} from perfect.`;
    return `${score - this.par} over par.`;
  }

  // --- the buttons ----------------------------------------------------------------------

  undo() {
    const g = this.game;
    if (this.planBoard) this.showPlan();
    const last = this.laid.pop();
    if (!last) return false;
    this.aside = this.aside.filter((i) => i < last.i);
    g.board.remove(last.x, last.y);
    g.lastPlaced = null;
    g.deck = this.town.order.slice(last.i + 1).reverse();
    g.offer(this.town.order[last.i]);
    g.rot = last.rot;
    this.count();
    g.say('Taken back up.');
    g.emit('rotate');
    return true;
  }

  /** The same town from the start, or another one. */
  begin(town = this.town) {
    const g = this.game;
    if (town !== this.town) { this.town = town; this.par = cintaPar(town); }
    this.fresh();
    g.board = new Board();
    const [s] = this.seeds();
    g.board.place(0, 0, TILES[s.id], s.rot);
    g.deck = this.deck();
    g.lastPlaced = null;
    g.phase = 'place';
    this.note = '';
    this.count();
    g.say(town.day ? 'The day again, from the first tile.' : 'A practice town. It is not kept.');
    g.startTurn();
    g.emit('view');
    return true;
  }

  practice() {
    const seed = hash(`practice:${Date.now()}:${Math.random()}`);
    return this.begin(foundTown(seed, CINTA_WEEK[4]));
  }

  /** Once it is over: the town the day was made from, and back to yours. */
  showPlan() {
    const g = this.game;
    if (this.planBoard) { g.board = this.kept; this.planBoard = null; this.kept = null; } else {
      this.kept = g.board;
      this.planBoard = new Board();
      for (const a of this.town.answer) this.planBoard.place(a.x, a.y, TILES[a.id], a.rot);
      g.board = this.planBoard;
    }
    g.emit('view');
    return true;
  }

  async share() {
    const g = this.game, b = footprint(this.mine), n = this.aside.length;
    const text = `${this.name}\n${b.w} by ${b.h}${n ? ` and ${n} set aside` : ''}: ${g.players[0].score} (perfect is ${this.town.perfect})\n`
      + `${this.cities} ${this.cities === 1 ? 'city' : 'cities'} finished\n${LINK}`;
    const nav = globalThis.navigator;
    try {
      if (nav?.share && globalThis.matchMedia?.('(pointer: coarse)').matches) await nav.share({ text });
      else { await nav.clipboard.writeText(text); this.note = 'Copied.'; g.say('Copied, ready to paste.'); }
    } catch (e) { if (e?.name !== 'AbortError') { this.note = 'This browser would not share it.'; g.say(this.note); } }
  }

  actions() {
    const over = this.game.phase === 'over';
    const out = [];
    if (this.laid.length) out.push({ label: 'Undo', key: 'Z', fn: () => this.undo() });
    if (over && this.town.day) out.push({ label: 'Share', fn: () => this.share() });
    if (over && this.game.players[0].score > this.town.perfect) out.push({ label: this.planBoard ? 'Show my town' : 'Show a perfect town', fn: () => this.showPlan() });
    if (this.laid.length) out.push({ label: 'Start over', fn: () => this.begin() });
    if (over || !this.town.day) out.push({ label: this.town.day ? 'Practice town' : 'Another practice town', fn: () => this.practice() });
    if (!this.town.day) out.push({ label: "Back to today's", fn: () => this.begin(cintaDaily()) });
    return out;
  }

  // --- the board ----------------------------------------------------------------------------

  /** The box, measured, with a tile staged counted in. Once it is over the wall stands there instead. */
  frame(staged = null) {
    return this.game.phase === 'over' ? null : footprint(this.game.board, staged);
  }

  /** The finished town's wall, all round its box, with a gate where a road runs out (castle.js draws it). */
  get city() {
    if (this.game.phase !== 'over') return null;
    const b = this.box, board = this.game.board, wall = [];
    const side = (x, y, s) => {
      const c = board.get(x, y);
      wall.push({ x, y, s, gate: !!c && board.edgeAt(c, s) === 'r' });
    };
    for (let x = b.x; x < b.x + b.w; x++) { side(x, b.y, 0); side(x, b.y + b.h - 1, 2); }
    for (let y = b.y; y < b.y + b.h; y++) { side(b.x + b.w - 1, y, 1); side(b.x, y, 3); }
    return { wall, roads: [] };
  }

  /** Everything inside the wall counts as built, the gaps too. */
  insideWall(x, y) {
    const b = this.box;
    return x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h;
  }

  /** What the camera should keep in sight: the town, and room to build round it. */
  view() {
    const b = this.box, pad = this.game.phase === 'over' ? 0.75 : 1.1;
    return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
  }

  // --- the panel ------------------------------------------------------------------------------

  signature() { return `${this.town.order.join('')}${this.aside.length}${this.planBoard ? 'P' : ''}${this.note || ''}`; }

  status() {
    const b = this.box;
    return `${b.w} by ${b.h} · perfect is ${this.town.perfect}`;
  }

  lead() {
    if (this.game.phase === 'over') return `<b>${this.verdict(this.game.players[0].score)}</b>`;
    if (this.aside.length && this.aside.at(-1) > (this.laid.at(-1)?.i ?? 0)) return 'The last tile fitted nowhere: 1 more. Undo to try another way.';
    return '';
  }

  panel() {
    const g = this.game, b = footprint(this.mine), n = this.aside.length;
    const sum = `${b.w} + ${b.h}${n ? ` + ${n} set aside` : ''}`;
    const best = this.best && g.phase === 'over' ? `<span>Best today <b>${this.best.score}</b></span>` : '';
    const rest = this.town.order.slice(this.town.order.length - g.deck.length);
    const row = rest.length ? `<div class="cintaNext"><span class="dim">Next, in order</span>
      <div class="cintaRow">${rest.map((id) => `<canvas data-tile="${id}" width="102" height="102" title="${TILES[id].name}"></canvas>`).join('')}</div></div>` : '';
    return `<div class="cintaSum"><b class="pscore">${g.players[0].score}</b><span>${sum}</span>
        <span class="dim">perfect ${this.town.perfect} · par ${this.par}</span></div>
      <div class="advTop"><span>${this.name}</span><span>Cities finished <b>${this.cities}</b></span>${best}</div>${row}`;
  }
}

Cinta.spec = {
  id: 'cinta',
  name: 'Cinta (daily)',
  Mode: Cinta,
  groups: ['base', 'roads', 'cities'],
  solo: true,
  ringed: true,              // a wall goes up round the town at the end
  pure: true,
  market: false,
  seedFor: () => hash(`cinta:${cintaDay().iso}`),
  playerName: () => 'You',
  opening: "Today's town. Build it inside the shortest wall you can.",
  hint: 'The same tiles in the same order for everyone, every day. Edges match as usual. Your result is the length plus the width of the '
    + 'box round everything you laid, so lower is better, and 1 more for a tile that fits nowhere. A perfect town, with no gaps, exists every day, and in it '
    + 'no city is cut off by the wall. Par is what you get by thinking only about the tile in your hand: the row of tiles to come is how you '
    + 'beat it. Finished cities part two towns of the same size. Undo as often as you like. Small on Monday, largest at the weekend.',
};
