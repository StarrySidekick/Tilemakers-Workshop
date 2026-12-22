// ---------------------------------------------------------------------------
// Trapunta: the daily quilt. The rules, with no screen attached.
//
// Timothy, 2026-12-22: "daily games where you have a set of tiles in a specific
// order and you have to make as compact of a length and width as possible."
//
// It goes on from Scala (branch claude/bold-cori-y5bzqn, 2026-11-12, never
// merged), whose "Fill the square" switch was this idea on the Carcassonne
// base set. Kept from it: solo, no followers, one deal a day for everyone, the
// box round everything you laid as the result, and a practice deal. Dropped:
// the ladder of road and city sizes, which fought the box (MODES.md, section
// 17), and the base set itself. The patches here are this game's own.
//
// A PATCH is four edges, north first and clockwise, each one of four threads.
// Two patches may sit side by side when the edges that touch carry the same
// thread. Every combination of threads is allowed, so there is no printed list
// of tiles: the set is whatever the day's cloth needs.
//
// A DAY is made backwards. A full rectangle of patches is woven first, then
// taken apart in an order that can always be laid back. So a perfect cloth is
// known to exist every day, and nobody has to search for one to prove it.
//
// THE RESULT is length + width, low is best, plus 1 for a patch set aside
// because it fitted nowhere. Not area: a single row of patches has no gaps
// either, and it is the least compact shape there is.
// ---------------------------------------------------------------------------

/** The threads an edge can carry. Plain cloth is one of them: it meets only itself. */
export const THREADS = ['plain', 'ribbon', 'cord', 'ladder'];

/** North, east, south, west. */
export const STEP = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const FIRST_DAY = Date.UTC(2026, 11, 22);

/** The week's cloths, Sunday first: small and three threads on Monday, large by the weekend. */
export const WEEK = [
  { w: 6, h: 6, threads: 4 },
  { w: 4, h: 4, threads: 3 },
  { w: 5, h: 4, threads: 3 },
  { w: 5, h: 4, threads: 4 },
  { w: 5, h: 5, threads: 4 },
  { w: 6, h: 5, threads: 4 },
  { w: 6, h: 6, threads: 4 },
];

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

/** Today by the calendar where you are, so the cloth changes at your midnight. */
export function dayOf(now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { iso, n: Math.round((Date.UTC(y, m, d) - FIRST_DAY) / 86400000) + 1, weekday: now.getDay() };
}

/** A patch's edges after `rot` quarter turns clockwise. */
export const turned = (patch, rot) => [0, 1, 2, 3].map((s) => patch[(s - rot + 4) % 4]);

/** Weave a cloth and take it apart. The same seed and size always give the same day. */
export function weave(seed, { w, h, threads }) {
  const rng = mulberry(seed);
  const pick = () => Math.floor(rng() * threads);
  const cloth = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const north = y ? cloth[(y - 1) * w + x][2] : null;
    const west = x ? cloth[y * w + x - 1][1] : null;
    let p;
    // A patch of one thread all round says nothing about where it goes: weave it again.
    let tries = 0;
    do p = [north ?? pick(), pick(), pick(), west ?? pick()];
    while (new Set(p).size === 1 && tries++ < 40);
    cloth.push(p);
  }

  // Take it apart: from a patch near the middle, always one touching what is out already.
  const out = new Set();
  const order = [];
  const sx = Math.floor(w / 2), sy = Math.floor(h / 2);
  let edge = [sy * w + sx];
  while (edge.length) {
    const at = edge.splice(Math.floor(rng() * edge.length), 1)[0];
    out.add(at); order.push(at);
    const x = at % w, y = Math.floor(at / w);
    for (const [dx, dy] of STEP) {
      const nx = x + dx, ny = y + dy, k = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || out.has(k) || edge.includes(k)) continue;
      edge.push(k);
    }
  }

  // Each is dealt at a random turn, all but the first, which is already on the table.
  const patches = [], answer = [];
  order.forEach((k, i) => {
    const deal = i ? Math.floor(rng() * 4) : 0;
    patches.push(turned(cloth[k], deal));
    answer.push({ x: (k % w) - sx, y: Math.floor(k / w) - sy, rot: (4 - deal) % 4 });
  });
  return { w, h, patches, answer, perfect: w + h };
}

/** The day's cloth. */
export function daily(now = new Date()) {
  const day = dayOf(now);
  return { ...weave(hash(`trapunta:${day.iso}`), WEEK[day.weekday]), day };
}

const keyOf = (x, y) => `${x},${y}`;

/**
 * A cloth being made. `moves` is the whole state: one entry a patch after the
 * first, a place ({x, y, rot}) or null for a patch set aside. Everything else
 * is read from it, which is what makes undo and a saved game one line each.
 */
export class Quilt {
  constructor(puzzle, moves = []) {
    this.puzzle = puzzle;
    this.moves = [];
    this.cells = new Map();
    this.put({ x: 0, y: 0, rot: 0 }, 0);
    for (const m of moves) if (!(m ? this.lay(m.x, m.y, m.rot) : this.setAside())) break;
  }

  put({ x, y, rot }, i) {
    this.cells.set(keyOf(x, y), { x, y, rot, i, edges: turned(this.puzzle.patches[i], rot) });
  }

  get index() { return this.moves.length + 1; }
  get patch() { return this.puzzle.patches[this.index] ?? null; }
  get over() { return !this.patch; }
  get aside() { return this.moves.filter((m) => !m).length; }

  /** How many neighbours a patch would meet here, or 0 if it may not go here. */
  meets(patch, x, y, rot) {
    if (this.cells.has(keyOf(x, y))) return 0;
    let n = 0;
    for (let s = 0; s < 4; s++) {
      const c = this.cells.get(keyOf(x + STEP[s][0], y + STEP[s][1]));
      if (!c) continue;
      if (c.edges[(s + 2) % 4] !== patch[(s - rot + 4) % 4]) return 0;
      n++;
    }
    return n;
  }

  /** Every square the patch in hand can go, each with the turns that fit. */
  places(patch = this.patch) {
    const out = new Map();
    if (!patch) return out;
    for (const c of this.cells.values()) for (const [dx, dy] of STEP) {
      const x = c.x + dx, y = c.y + dy, k = keyOf(x, y);
      if (out.has(k) || this.cells.has(k)) continue;
      const rots = [0, 1, 2, 3].filter((r) => this.meets(patch, x, y, r));
      if (rots.length) out.set(k, { x, y, rots });
    }
    return out;
  }

  lay(x, y, rot) {
    if (!this.patch || !this.meets(this.patch, x, y, rot)) return false;
    this.put({ x, y, rot }, this.index);
    this.moves.push({ x, y, rot });
    return true;
  }

  /** Only a patch that fits nowhere may be set aside. */
  setAside() {
    if (!this.patch || this.places().size) return false;
    this.moves.push(null);
    return true;
  }

  undo() {
    if (!this.moves.length) return false;
    const m = this.moves.pop();
    if (m) this.cells.delete(keyOf(m.x, m.y));
    return true;
  }

  /** The box round everything laid, and round one more square if asked. */
  box(also = null) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of also ? [...this.cells.values(), also] : this.cells.values()) {
      x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x);
      y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
    }
    return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  get score() { const b = this.box(); return b.w + b.h + this.aside; }
}

/**
 * Par: what somebody gets who looks at the patch in hand and no further. It
 * takes the place that grows the box least, then the one with most neighbours.
 * Planning ahead with the row of patches to come is how you beat it.
 */
export function par(puzzle) {
  const q = new Quilt(puzzle);
  while (!q.over) {
    let best = null;
    for (const { x, y, rots } of q.places().values()) for (const rot of rots) {
      const b = q.box({ x, y });
      const v = -(b.w + b.h) * 100 - Math.abs(b.w - b.h) * 10 + q.meets(q.patch, x, y, rot);
      if (!best || v > best.v) best = { v, x, y, rot };
    }
    if (best) q.lay(best.x, best.y, best.rot); else q.setAside();
  }
  return q.score;
}
