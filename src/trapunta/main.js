// ---------------------------------------------------------------------------
// Trapunta on the screen: trapunta.html's script. The rules are core.js and
// the pictures draw.js; this is taps, the tray and the end card.
// ---------------------------------------------------------------------------

import { VERSION } from '../version.js';
import { Quilt, WEEK, daily, dayOf, hash, par, turned, weave } from './core.js';
import { INK, drawMat, drawPatch, drawTape, stitched } from './draw.js';

const $ = (id) => document.getElementById(id);
const LINK = 'https://starrysidekick.github.io/Tilemakers-Workshop/trapunta.html';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(`trapunta/${k}`)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`trapunta/${k}`, JSON.stringify(v)); } catch { /* private window: play on */ } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let puzzle, quilt, parScore;
let staged = null;         // { x, y, rot }: a patch pinned to the cloth, not sewn yet
let hand = 0;              // the turn of the patch in the tray
let spin = 0;              // what is left of a turn being animated, in quarters
let showMaker = false;     // the end: the maker's cloth instead of yours
let view = null, raf = 0;

// --- starting -------------------------------------------------------------------

function open(p) {
  puzzle = p; parScore = par(p); showMaker = false;
  quilt = new Quilt(p, (p.day && store.get(`moves/${p.day.iso}`)) || []);
  view = null;
  fresh();
}
const practice = () => {
  const seed = hash(`practice:${Date.now()}:${Math.random()}`);
  open(weave(seed, WEEK[4]));
};

/** After every change to the cloth. */
function fresh() {
  staged = null; hand = 0; spin = 0;
  if (puzzle.day) store.set(`moves/${puzzle.day.iso}`, quilt.moves);
  if (quilt.over) finish();
  render();
}

// --- playing --------------------------------------------------------------------

function tapSquare(x, y) {
  if (quilt.over) return;
  const spot = quilt.places().get(`${x},${y}`);
  if (!spot) { staged = null; return render(); }
  if (staged && staged.x === x && staged.y === y) return turn();
  // Keep the turn in hand if it fits there; otherwise the first turn that does.
  const rot = spot.rots.includes(hand) ? hand : spot.rots[0];
  hand = rot; spin = 0; staged = { x, y, rot };
  render();
}

function turn() {
  if (quilt.over) return;
  const from = hand;
  if (staged) {
    // Pinned down, go to the next turn that fits, so a tap never unpins it.
    const { rots } = quilt.places().get(`${staged.x},${staged.y}`);
    hand = rots[(rots.indexOf(hand) + 1) % rots.length];
    staged.rot = hand;
    if (hand === from) say('It only fits this way round here.');
  } else hand = (hand + 1) % 4;
  spin = calm ? 0 : -((hand - from + 4) % 4);
  render();
}

function sew() {
  if (!staged || !quilt.lay(staged.x, staged.y, staged.rot)) return;
  fresh();
}

function undo() {
  if (staged) { staged = null; return render(); }
  if (quilt.undo()) { showMaker = false; fresh(); }
}

function finish() {
  if (!puzzle.day) return;
  const k = `best/${puzzle.day.iso}`, was = store.get(k);
  if (was == null || quilt.score < was) store.set(k, quilt.score);
}

/** Days in a row with a finished cloth, up to today, or to yesterday if today is not done. */
function streak() {
  let n = 0; const d = new Date();
  if (store.get(`best/${dayOf(d).iso}`) == null) d.setDate(d.getDate() - 1);
  while (store.get(`best/${dayOf(d).iso}`) != null) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

let hush = 0;
function say(text) {
  $('say').textContent = text; $('say').classList.add('on');
  clearTimeout(hush); hush = setTimeout(() => $('say').classList.remove('on'), 2600);
}

const verdict = (score) => (score === puzzle.perfect ? 'Perfect. No cloth could be smaller.'
  : score < parScore ? `Under par, ${score - puzzle.perfect} from perfect.`
  : score === parScore ? `Par, ${score - puzzle.perfect} from perfect.`
  : `${score - parScore} over par.`);

const name = () => (puzzle.day ? `No. ${puzzle.day.n}` : 'Practice');

async function share() {
  const b = quilt.box(), a = quilt.aside;
  const text = `Trapunta ${name()}\n${b.w} × ${b.h}${a ? ` + ${a} aside` : ''} = ${quilt.score} (perfect is ${puzzle.perfect})\n${LINK}`;
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); say('Copied.'); }
  } catch (e) { if (e.name !== 'AbortError') say('Could not share from this browser.'); }
}

// --- drawing --------------------------------------------------------------------

function fit(cv) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
  const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { c, W: r.width, H: r.height, dpr };
}

function render() {
  cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
  const over = quilt.over, b = quilt.box(staged), before = quilt.box();
  $('count').textContent = `${name()} · ${Math.min(quilt.index, puzzle.patches.length)} of ${puzzle.patches.length}`;
  $('size').textContent = `${b.w} × ${b.h}`;
  $('sum').textContent = `${b.w + b.h + quilt.aside}`;
  $('grow').hidden = !staged || b.w + b.h === before.w + before.h;
  $('grow').textContent = `+${b.w + b.h - before.w - before.h}`;
  $('goal').textContent = `perfect ${puzzle.perfect} · par ${parScore}${quilt.aside ? ` · ${quilt.aside} aside` : ''}`;

  const stuck = !over && !quilt.places().size;
  $('play').hidden = over; $('done').hidden = !over;
  $('sew').hidden = stuck; $('aside').hidden = !stuck;
  $('sew').disabled = !staged;
  $('undo').disabled = !staged && !quilt.moves.length;
  $('turn').disabled = stuck;
  $('hint').textContent = stuck ? 'This one fits nowhere. Set it aside for +1, or undo.'
    : staged ? 'Tap it again to turn it. Sew to keep it.'
    : quilt.moves.length ? '' : 'Threads must match where patches touch. Tap a lit square.';
  if (over) {
    const best = puzzle.day && store.get(`best/${puzzle.day.iso}`);
    $('endScore').textContent = quilt.score;
    const box = quilt.box();
    $('endSum').textContent = `${box.w} + ${box.h}${quilt.aside ? ` + ${quilt.aside} aside` : ''}`;
    $('endSay').textContent = verdict(quilt.score);
    $('endMore').textContent = puzzle.day ? `Best today ${best} · ${streak()} day${streak() === 1 ? '' : 's'} in a row` : 'Practice cloths are not kept.';
    $('maker').textContent = showMaker ? 'Show my cloth' : 'Show a perfect cloth';
    $('maker').hidden = quilt.score === puzzle.perfect;
  }
}

function frame() {
  const { c, W, H, dpr } = fit($('cloth'));
  const shown = showMaker && quilt.over ? new Quilt(puzzle, puzzle.answer.slice(1)) : quilt;
  const b = shown.box(staged), tape = 20;

  // Room for a square more on every side while playing, and for the tapes.
  const pad = quilt.over ? 0.25 : 1.15;
  const s = Math.min((W - tape * 1.4) / (b.w + pad * 2), (H - tape * 1.4) / (b.h + pad * 2), 92);
  const goal = { s, ox: W / 2 + tape / 2 - (b.x0 + b.w / 2) * s, oy: H / 2 + tape / 2 - (b.y0 + b.h / 2) * s };
  if (!view || calm) view = { ...goal };
  let moving = false;
  for (const k of ['s', 'ox', 'oy']) {
    view[k] += (goal[k] - view[k]) * 0.22;
    if (Math.abs(goal[k] - view[k]) > 0.3) moving = true; else view[k] = goal[k];
  }
  if (spin) { spin *= 0.72; if (Math.abs(spin) < 0.02) spin = 0; else moving = true; }

  const X = (x) => view.ox + x * view.s, Y = (y) => view.oy + y * view.s, S = view.s;
  drawMat(c, W, H, view.ox, view.oy, S);

  if (!quilt.over) for (const p of quilt.places().values()) {
    const now = p.rots.includes(hand), g = S * 0.1;
    c.fillStyle = now ? 'rgba(242,197,61,.34)' : 'rgba(242,197,61,.08)';
    c.strokeStyle = now ? INK.tape : 'rgba(242,197,61,.5)'; c.lineWidth = 1.5;
    c.setLineDash(now ? [] : [4, 4]);
    c.beginPath(); c.roundRect(X(p.x) + g, Y(p.y) + g, S - g * 2, S - g * 2, S * 0.1); c.fill(); c.stroke(); c.setLineDash([]);
  }

  c.save(); c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 10; c.shadowOffsetY = 3; c.fillStyle = '#e9dfca';
  c.beginPath(); for (const p of shown.cells.values()) c.rect(X(p.x), Y(p.y), S, S); c.fill(); c.restore();
  for (const p of shown.cells.values()) drawPatch(c, puzzle.patches[p.i], p.i, X(p.x), Y(p.y), S + 0.4, p.rot, dpr);

  if (staged) {
    c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 16; c.shadowOffsetY = 6;
    c.fillStyle = '#e9dfca'; c.fillRect(X(staged.x), Y(staged.y), S, S); c.restore();
    drawPatch(c, quilt.patch, quilt.index, X(staged.x), Y(staged.y), S, hand + spin, dpr);
    c.strokeStyle = INK.tape; c.lineWidth = 3; c.strokeRect(X(staged.x), Y(staged.y), S, S);
  }

  // The box round it all, basted on in long white stitches, and its two tapes.
  c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 2; c.setLineDash([9, 6]);
  c.strokeRect(X(b.x0) - 3, Y(b.y0) - 3, b.w * S + 6, b.h * S + 6); c.setLineDash([]);
  // Along the edges of the mat, so they never cover a square you could sew.
  drawTape(c, X(b.x0), 0, S, b.w, false, tape);
  drawTape(c, 0, Y(b.y0), S, b.h, true, tape);

  tray();
  if (moving) raf = requestAnimationFrame(frame);
}

function tray() {
  if (quilt.over) return;
  const t = fit($('inHand')); t.c.clearRect(0, 0, t.W, t.H);
  const m = t.W * 0.15;
  t.c.globalAlpha = staged ? 0.35 : 1;
  drawPatch(t.c, quilt.patch, quilt.index, m, m, t.W - m * 2, hand + spin, t.dpr);
  t.c.globalAlpha = 1;

  const rest = puzzle.patches.length - quilt.index - 1, size = 44, gap = 8;
  $('row').style.width = `${Math.max(1, rest) * (size + gap)}px`;
  const n = fit($('row')); n.c.clearRect(0, 0, n.W, n.H);
  for (let i = 0; i < rest; i++) {
    const k = quilt.index + 1 + i;
    drawPatch(n.c, puzzle.patches[k], k, i * (size + gap), 2, size, 0, n.dpr);
  }
}

// --- wiring ---------------------------------------------------------------------

$('title').innerHTML = stitched('TRAPUNTA');
$('stamp').textContent = `v${VERSION.version} · build ${VERSION.build}`;
$('cloth').addEventListener('click', (e) => {
  const r = $('cloth').getBoundingClientRect();
  tapSquare(Math.floor((e.clientX - r.left - view.ox) / view.s), Math.floor((e.clientY - r.top - view.oy) / view.s));
});
$('inHand').onclick = turn; $('turn').onclick = turn; $('sew').onclick = sew; $('undo').onclick = undo;
$('aside').onclick = () => { if (quilt.setAside()) fresh(); };
$('undoEnd').onclick = undo; $('share').onclick = share;
$('maker').onclick = () => { showMaker = !showMaker; view = null; render(); };
const again = () => { quilt = new Quilt(puzzle); showMaker = false; view = null; $('help').close(); fresh(); };
$('again').onclick = again; $('restart').onclick = again;
const help = () => { $('today').hidden = !!puzzle.day; $('restart').hidden = !quilt.moves.length; $('help').showModal(); };
$('menu').onclick = help;
$('close').onclick = () => $('help').close();
$('practice').onclick = () => { $('help').close(); practice(); };
$('today').onclick = () => { $('help').close(); open(daily()); };
addEventListener('keydown', (e) => {
  if ($('help').open || e.metaKey || e.ctrlKey) return;
  const act = { r: turn, enter: sew, z: undo }[e.key.toLowerCase()];
  if (act && !(e.key === 'Enter' && e.target.tagName === 'BUTTON')) { e.preventDefault(); act(); }
});
addEventListener('resize', () => { view = null; render(); });
// Left open overnight, the new day's cloth is there when you come back.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && puzzle.day && puzzle.day.iso !== dayOf().iso) open(daily());
});

open(daily());
if (!store.get('seen')) { store.set('seen', 1); help(); }

// An old copy from the browser's cache says so, as the workshop's badge does.
fetch(`./version.json?${Date.now()}`, { cache: 'no-store' }).then((r) => r.json()).then((v) => {
  if (v.build > VERSION.build) { $('stamp').textContent += ` · build ${v.build} is out, tap to load`; $('stamp').onclick = () => location.reload(); }
}).catch(() => { /* offline: the stamp stands as it is */ });

window.TRAPUNTA = { get quilt() { return quilt; }, get puzzle() { return puzzle; }, get view() { return view; }, get staged() { return staged; }, open, practice };
