// ---------------------------------------------------------------------------
// Trapunta's check and its measurements.
//
//   node tools/trapunta.mjs             the check (the harness runs it too)
//   node tools/trapunta.mjs --measure   par against perfect, by weekday
// ---------------------------------------------------------------------------

import { WEEK, Quilt, daily, dayOf, par, turned, weave, hash } from '../src/trapunta/core.js';

const at = (i) => new Date(2026, 11, 22 + i, 12);

export function checkTrapunta(days = 120) {
  const bad = [];
  const want = (ok, say) => { if (!ok && !bad.includes(say)) bad.push(say); };

  want(JSON.stringify(daily(at(3))) === JSON.stringify(daily(at(3))), 'the same day dealt two cloths');
  want(JSON.stringify(daily(at(0)).patches) !== JSON.stringify(daily(at(7)).patches), 'two weeks share a cloth');
  want(dayOf(at(0)).n === 1 && dayOf(at(9)).n === 10, 'the day numbers are off');
  want(turned([0, 1, 2, 3], 1).join() === '3,0,1,2', 'a quarter turn is not clockwise');

  for (let i = 0; i < days; i++) {
    const p = daily(at(i));
    const size = WEEK[p.day.weekday];
    want(p.patches.length === size.w * size.h, 'a day has the wrong number of patches');

    // The maker's own cloth must be playable, in the order dealt, and perfect.
    const q = new Quilt(p, p.answer.slice(1));
    want(q.over && !q.aside && q.score === p.perfect, `day ${p.day.n} cannot be made perfect in its own order`);

    // And nothing may beat it: the least length + width that holds n patches, a
    // patch set aside costing 1, over every number that could be set aside.
    const least = (n) => { let s = 2; while (Math.floor(s / 2) * Math.ceil(s / 2) < n) s++; return s; };
    for (let k = 0; k < p.patches.length; k++) want(least(p.patches.length - k) + k >= p.perfect, 'perfect can be beaten');

    want(par(p) >= p.perfect, 'par is better than perfect');

    // A saved game comes back the same, undo unpicks it, and a bad lay is refused.
    const half = new Quilt(p, q.moves.slice(0, 6));
    want(half.index === 7 && half.cells.size === 7, 'a saved game did not come back');
    want(!half.lay(0, 0, 0) && !half.lay(50, 50, 0), 'a patch was laid where it cannot go');
    want(!half.places().size || !half.setAside(), 'a patch that fits was set aside');
    while (half.undo());
    want(half.cells.size === 1 && half.index === 1, 'undo did not go back to the first patch');
  }
  return bad;
}

function measure() {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const size = WEEK[d];
    const over = [], places = []; let aside = 0;
    for (let i = 0; i < 200; i++) {
      const p = weave(hash(`measure:${d}:${i}`), size);
      over.push(par(p) - p.perfect);
      const q = new Quilt(p);
      for (const m of p.answer.slice(1)) { places.push([...q.places().values()].reduce((a, s) => a + s.rots.length, 0)); q.lay(m.x, m.y, m.rot); }
      aside += q.aside;
    }
    over.sort((a, b) => a - b);
    const mean = places.reduce((a, b) => a + b, 0) / places.length;
    console.log(`${names[d]} ${size.w}x${size.h}, ${size.threads} threads: perfect ${size.w + size.h}, par over it by ${over[20]} / ${over[100]} / ${over[180]} (10th, middle, 90th), `
      + `perfect by par on ${over.filter((v) => !v).length} of 200, ${mean.toFixed(1)} choices a patch`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--measure')) measure();
  else {
    const bad = checkTrapunta(400);
    for (const b of bad) console.log(`  ✗ ${b}`);
    console.log(bad.length ? `\n${bad.length} failure(s)` : 'trapunta: 400 days, each one can be made perfect in its own order');
    process.exit(bad.length ? 1 : 0);
  }
}
