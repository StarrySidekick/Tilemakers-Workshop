// ---------------------------------------------------------------------------
// The mode registry.
//
// Adding a mode is: write src/modes/<name>.js exporting a class that extends
// Mode plus a `.spec`, then add it to the list below. Nothing else in the
// codebase needs to know it exists — `game.js` runs the phase machine off the
// hooks, `main.js` builds the dropdown and panel from the specs, and the
// renderer asks the mode what to draw.
//
// Ordered roughly as: the classics, then the placement experiments, then the
// long-form ones. Cinta, the daily town (2026-12-23), comes straight after Classic. Starà, the daily square, sits second (its two sizes) so it is easy to find,
// then Contado, its long form (2026-11-27), and Giardino, the daily garden built on it.
// ---------------------------------------------------------------------------

import { Classic } from './classic.js';
import { Expedition } from './expedition.js';
import { Adventure } from './adventure.js';
import { Duel } from './duel.js';
import { Soffiando } from './soffiando.js';
import { Sprawl } from './sprawl.js';
import { Strata } from './strata.js';
import { Marches } from './marches.js';
import { Descent } from './descent.js';
import { Chronicle } from './chronicle.js';
import { Tesserae } from './tesserae.js';
import { World } from './world.js';
import { Stara, Stara5 } from './stara.js';
import { Giardino } from './giardino.js';
import { Contado } from './contado.js';
import { Cinta } from './cinta.js';

export const MODES = [
  Classic, Cinta, Stara, Stara5, Contado, Giardino, World, Duel, Sprawl, Strata, Soffiando,
  Marches, Expedition, Adventure, Descent, Chronicle, Tesserae,
].map((M) => M.spec);

export const MODE_BY_ID = Object.fromEntries(MODES.map((s) => [s.id, s]));
