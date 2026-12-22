// ---------------------------------------------------------------------------
// Trapunta's pictures. All drawn here, in code: cotton patches with thread
// sewn through them, on a cutting mat, measured by a tape.
//
// The three threads differ in SHAPE as well as colour (a solid ribbon, a pair
// of cords, a ladder stitch), so the game reads without telling red from blue.
// ---------------------------------------------------------------------------

import { hash } from './core.js';

export const INK = {
  mat: '#1d4a45', matLine: 'rgba(214,240,226,.13)', matBold: 'rgba(214,240,226,.26)',
  tape: '#f2c53d', tapeInk: '#2a2412',
  ribbon: '#bf3b34', ribbonLight: '#f0a196',
  cord: '#27457f', ladder: '#b8720c', seam: 'rgba(72,55,35,.42)',
};
const COTTON = ['#f3ead8', '#efe0cf', '#e6e7dc', '#f1e3d9', '#e2e6ea', '#f4ecd0'];

/** The point a thread enters by, for a side, on a patch 1 wide. */
const PORT = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];

function strand(c, thread, path) {
  const line = (w, color, dash = []) => {
    c.lineWidth = w; c.strokeStyle = color; c.setLineDash(dash);
    c.beginPath(); path(c); c.stroke(); c.setLineDash([]);
  };
  c.lineCap = 'butt';
  line(0.25, 'rgba(60,40,20,.16)');
  if (thread === 1) {
    line(0.2, INK.ribbon);
    line(0.018, INK.ribbonLight, [0.05, 0.035]);
  } else if (thread === 2) {
    line(0.21, INK.cord);
    line(0.085, c.cotton);
  } else {
    line(0.2, INK.ladder, [0.032, 0.0305]);
    line(0.055, INK.ladder);
  }
}

/** What a thread is tied off with where it ends inside a patch. */
function knot(c, thread, x, y) {
  const disc = (r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  disc(0.155, 'rgba(60,40,20,.2)');
  if (thread === 1) {
    disc(0.14, INK.ribbon); disc(0.1, INK.ribbonLight); disc(0.085, INK.ribbon);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      c.fillStyle = '#fff3e6'; c.beginPath(); c.arc(x + a * 0.03, y + b * 0.03, 0.016, 0, 7); c.fill();
    }
  } else if (thread === 2) {
    disc(0.14, INK.cord); disc(0.078, c.cotton); disc(0.035, INK.cord);
  } else {
    c.strokeStyle = INK.ladder; c.lineWidth = 0.045; c.lineCap = 'round';
    disc(0.145, c.cotton);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 4, r = 0.125;
      c.beginPath(); c.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
      c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke();
    }
  }
}

function paint(c, edges, tone) {
  c.cotton = COTTON[tone];
  c.fillStyle = c.cotton; c.fillRect(0, 0, 1, 1);
  // The weave of the cotton.
  c.fillStyle = 'rgba(90,70,45,.045)';
  for (let i = 0; i < 24; i += 2) { c.fillRect(i / 24, 0, 1 / 48, 1); c.fillRect(0, i / 24, 1, 1 / 48); }
  c.strokeStyle = INK.seam; c.lineWidth = 0.014; c.setLineDash([0.05, 0.036]);
  c.strokeRect(0.045, 0.045, 0.91, 0.91); c.setLineDash([]);

  const center = (x, y) => [x + (0.5 - x) * 0.46, y + (0.5 - y) * 0.46];
  for (const thread of [1, 2, 3]) {
    const sides = [0, 1, 2, 3].filter((s) => edges[s] === thread);
    if (sides.length === 1) {
      const [x, y] = PORT[sides[0]], [kx, ky] = center(x, y);
      strand(c, thread, (p) => { p.moveTo(x, y); p.lineTo(kx, ky); });
      knot(c, thread, kx, ky);
    } else if (sides.length === 2 && (sides[1] - sides[0]) % 2 === 0) {
      strand(c, thread, (p) => { p.moveTo(...PORT[sides[0]]); p.lineTo(...PORT[sides[1]]); });
    } else if (sides.length === 2) {
      // Neighbouring sides: a quarter circle about the corner they share.
      const [a, b] = sides.map((s) => PORT[s]);
      const cx = a[0] === 0.5 ? b[0] : a[0], cy = a[1] === 0.5 ? b[1] : a[1];
      const from = Math.atan2(a[1] - cy, a[0] - cx), to = Math.atan2(b[1] - cy, b[0] - cx);
      const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
      strand(c, thread, (p) => p.arc(cx, cy, 0.5, from, from + turn, turn < 0));
    } else if (sides.length > 2) {
      for (const s of sides) strand(c, thread, (p) => { p.moveTo(...PORT[s]); p.lineTo(0.5, 0.5); });
      knot(c, thread, 0.5, 0.5);
    }
  }
  const g = c.createLinearGradient(0, 0, 1, 1);
  g.addColorStop(0, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(50,30,10,.08)');
  c.fillStyle = g; c.fillRect(0, 0, 1, 1);
}

const kept = new Map();
/** A patch as a picture `px` wide, unturned. Kept, since a frame draws dozens. */
export function patchArt(edges, i, px) {
  px = Math.max(8, Math.round(px));
  const tone = hash(`tone:${i}`) % COTTON.length;
  const key = `${edges.join('')}|${tone}|${px}`;
  let cv = kept.get(key);
  if (!cv) {
    if (kept.size > 400) kept.clear();
    cv = document.createElement('canvas'); cv.width = cv.height = px;
    const c = cv.getContext('2d'); c.scale(px, px); paint(c, edges, tone);
    kept.set(key, cv);
  }
  return cv;
}

/** Draw a patch with its top left at x, y, turned `turn` quarter turns (fractions are mid-turn). */
export function drawPatch(c, edges, i, x, y, size, turn = 0, dpr = 1) {
  c.save();
  c.translate(x + size / 2, y + size / 2); c.rotate(turn * Math.PI / 2);
  c.drawImage(patchArt(edges, i, size * dpr), -size / 2, -size / 2, size, size);
  c.restore();
}

/** The cutting mat: a ruled green sheet, lined up with the patches. */
export function drawMat(c, W, H, ox, oy, s) {
  c.fillStyle = INK.mat; c.fillRect(0, 0, W, H);
  const rule = (step, color, w) => {
    c.strokeStyle = color; c.lineWidth = w; c.beginPath();
    for (let x = ((ox % step) + step) % step; x < W; x += step) { c.moveTo(x, 0); c.lineTo(x, H); }
    for (let y = ((oy % step) + step) % step; y < H; y += step) { c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke();
  };
  if (s > 26) rule(s / 4, INK.matLine, 0.5);
  rule(s, INK.matBold, 1);
}

/** A tape measure along one side of the cloth, `n` patches long. */
export function drawTape(c, x, y, s, n, upright, thick) {
  c.save(); c.translate(x, y);
  if (upright) { c.rotate(Math.PI / 2); c.scale(1, -1); }
  const L = s * n;
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 5; c.shadowOffsetY = 2;
  c.fillStyle = INK.tape; c.fillRect(0, 0, L, thick);
  c.shadowColor = 'transparent';
  c.fillStyle = '#b9bcc0'; c.fillRect(0, 0, 4, thick); c.fillRect(L - 4, 0, 4, thick);
  c.strokeStyle = INK.tapeInk; c.lineWidth = 1; c.beginPath();
  for (let i = 1; i < n * 4; i++) { const h = i % 4 ? thick * 0.22 : thick; c.moveTo(i * s / 4, thick); c.lineTo(i * s / 4, thick - h); }
  c.stroke();
  c.fillStyle = INK.tapeInk; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${Math.round(thick * 0.66)}px ui-rounded, "SF Pro Rounded", "Avenir Next", system-ui, sans-serif`;
  for (let i = 1; i <= n; i++) {
    c.save(); c.translate((i - 0.5) * s, thick * 0.46);
    if (upright) { c.scale(1, -1); c.rotate(-Math.PI / 2); }
    c.fillText(String(i), 0, 0); c.restore();
  }
  c.restore();
}

// The title, in cross stitch: five rows of x's to a letter.
const FONT = {
  T: ['###', ' # ', ' # ', ' # ', ' # '], R: ['## ', '# #', '## ', '# #', '# #'],
  A: [' # ', '# #', '###', '# #', '# #'], P: ['## ', '# #', '## ', '#  ', '#  '],
  U: ['# #', '# #', '# #', '# #', '###'], N: ['#  #', '## #', '# ##', '#  #', '#  #'],
};
export function stitched(word) {
  let x = 0, d = '';
  for (const ch of word) {
    FONT[ch].forEach((row, y) => [...row].forEach((p, i) => {
      if (p === '#') d += `M${x + i + 0.12} ${y + 0.12}l.76 .76m0 -.76l-.76 .76`;
    }));
    x += FONT[ch][0].length + 1;
  }
  return `<svg viewBox="-.2 -.2 ${x - 0.6} 5.4" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width=".3" stroke-linecap="round"/></svg>`;
}
