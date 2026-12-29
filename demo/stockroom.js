// The stockroom: twelve thousand cartons that a COBOL program put on the shelves, for the stockroom page and its
// tests. The cartons and the racks are crowds, what is in the chosen carton is a cast, and the signs are print.
import { createCast, turns } from '../src/fx.js';
import { createCrowd } from '../src/crowd.js';
import { createLetters, createPrint } from '../src/print.js';
import { box, gem } from './effects.js';

export const RACKS = 8, LEVELS = 6, BAYS = 128, RACK_APART = 4.6, LEVEL_APART = 0.9;
export const ITEMS = [null, 'Punched cards', 'Tape reels', 'Printer ribbons', 'Vacuum tubes', 'Core memory', 'Full stops', 'Spare GO TOs', 'Decimal points'];
const INKS = [null, [0.85, 0.74, 0.5], [0.35, 0.55, 0.8], [0.12, 0.12, 0.14], [0.9, 0.55, 0.25], [0.35, 0.75, 0.5], [0.85, 0.85, 0.85], [0.85, 0.2, 0.15], [0.7, 0.45, 0.85]];

/** A round thing, `r` across from its middle and `h` tall, anticlockwise from outside. */
function drum(r, h, paint, sides = 12) {
  const p = (i, y) => { const a = i / sides * Math.PI * 2; return [Math.sin(a) * r, y, Math.cos(a) * r]; }, out = [], y = h / 2;
  for (let i = 0; i < sides; i++) {
    const [a, b, c, d] = [p(i, -y), p(i + 1, -y), p(i + 1, y), p(i, y)];
    out.push([a, b, c, paint, 1], [a, c, d, paint, 1], [d, c, [0, y, 0], paint, 1], [b, a, [0, -y, 0], paint, 0.6]);
  }
  return out;
}

/** The stockroom, for `engine` (createEngine's or createCore's). `own` is loadStockroom()'s COBOL, and `font` what createLetters takes. */
export function createStockroom(engine, sources, own, font, { racks = RACKS, bays = BAYS } = {}) {
  const letters = createLetters(font), cartons = createCrowd({ 1: box(1, 1, 1) }, { name: 'CARTONS', room: racks * 2 * LEVELS * bays, shape: 1, forms: true });
  const stack = cartons.program(own.STOCK, { file: 'STOCK.cob' });
  const steel = createCrowd({ 1: box(1, 1, 1, 6), 2: box(1, 1, 1, 3), 3: box(1, 1, 1, 1) }, { name: 'STEEL', room: 1024, forms: true });
  const inside = createCast({ 1: box(0.2, 0.03, 0.12, 3), 2: drum(0.075, 0.04, 5), 3: drum(0.05, 0.1, 5), 4: drum(0.035, 0.13, 5), 5: box(0.12, 0.05, 0.12, 2), 6: gem(0.05, 5, 1), 7: gem(0.07, 1, 1), 8: gem(0.045, 5, 1) },
    [{ name: 'GOODS', shape: 0, cap: 32 }]);
  const signs = createPrint(letters, { room: 4096, name: 'SIGNS' });
  const wide = bays, deep = (racks - 1) * RACK_APART, high = LEVELS * LEVEL_APART, name = r => String.fromCharCode(65 + r);
  let n = 0;
  const bar = (shape, at, stretch, tint) => steel.set(n++, { shape, at, size: 1, stretch, tint });

  bar(2, [0, -0.1, 0], [wide + 26, 0.2, deep + 22], [0.16, 0.165, 0.18]);                         // the floor
  for (let r = 0; r < racks; r++) {
    const z = (r - (racks - 1) / 2) * RACK_APART;
    for (let l = 0; l < LEVELS; l++) bar(1, [0, 0.11 + l * LEVEL_APART, z], [wide + 0.3, 0.05, 1.9], [0.9, 0.45, 0.1]);
    for (let b = 0; b <= bays; b += 8) for (const s of [-1, 1]) bar(3, [b - bays / 2 , high / 2 + 0.05, z + s * 0.97], [0.07, high + 0.1, 0.07], [0.08, 0.16, 0.36]);
    // On the edge of each shelf, where it is: the rack, the bay and the level.
    for (let b = 0; b < bays; b += 8) for (const [s, l] of [[1, 1], [-1, 1], [1, 3], [-1, 3]])
      signs.write(`${name(r)}${String(b / 8 + 1).padStart(2, '0')}-${l + 1}`, [b - bays / 2 + 4, 0.115 + l * LEVEL_APART - 0.02, z + s * 0.955], { size: 0.075, ink: [1, 0.95, 0.85], glow: 0.25, align: 'middle', turn: turns.facing([0, 0, s]) });
  }
  // Over each aisle, at both its ends and its middle, a board, printed on both its sides.
  for (let a = 0; a < racks - 1; a++) for (const x of [-bays / 2 - 1.5, 0, bays / 2 + 1.5]) {
    const z = (a + 1 - racks / 2) * RACK_APART, y = high + 1.1;
    bar(3, [x, y, z], [0.08, 0.95, 2.7], [0.02, 0.07, 0.05]);
    for (const s of [-1, 1]) {
      signs.write(`AISLE ${a + 1}`, [x + s * 0.042, y + 0.06, z], { size: 0.5, ink: [0.55, 1, 0.7], glow: 0.55, align: 'middle', turn: turns.facing([s, 0, 0]) });
      signs.write(`${name(a)} and ${name(a + 1)}`, [x + s * 0.042, y - 0.32, z], { size: 0.24, ink: [0.55, 1, 0.7], glow: 0.3, align: 'middle', turn: turns.facing([s, 0, 0]) });
    }
  }
  // And on the floor, before the first rack.
  signs.write('COBOL STORES', [0, 0.004, deep / 2 + 4.6], { size: 2.6, ink: [0.95, 0.72, 0.1], align: 'middle', turn: turns.facing([0, 1, 0]) });

  let last = '', found = { cartons: 0, items: 0 };
  /** What is in row `row`: { row, number, item, name, many, at, place, looks }. */
  function whatIs(row) {
    const i = row * 4, age = cartons.mores[i + 2], item = Math.floor(age + 0.001), per = LEVELS * bays, rack = Math.floor(row / (2 * per)), side = Math.floor(row / per) % 2, level = Math.floor(row % per / bays), bay = row % bays;
    return { row, number: String(row + 1).padStart(5, '0'), item, name: ITEMS[item], many: Math.round((age - item) * 100), at: [...cartons.places.slice(i, i + 3)], stretch: [...cartons.forms.slice(i, i + 3)],
      place: `Rack ${name(rack)}, bay ${Math.floor(bay / 8) + 1}, level ${level + 1}`, looks: side ? -1 : 1 };
  }
  /** Fill the tables for this frame: `chosen` and `hot` are rows, `wanted` an item. `out` is how far the chosen carton has come, 0 to 1. */
  function frame(t, { chosen = null, out = 0, hot = null, wanted = 0, clear = 0.9 } = {}) {
    const asked = [chosen, out.toFixed(4), hot, wanted, clear.toFixed(3)].join();
    if (asked !== last) {
      last = asked;
      const L = stack({ RACKS: racks, LEVELS, BAYS: bays, 'RACK-APART': RACK_APART, 'LEVEL-APART': LEVEL_APART, WANTED: wanted, 'HOW-CLEAR': clear, CHOSEN: chosen === null ? 0 : chosen + 1, 'OUT-BY': out, HOT: hot === null ? 0 : hot + 1 });
      found = { cartons: L.FOUND_CARTONS, items: L.FOUND_ITEMS };
    }
    inside.clear();
    if (chosen !== null && out > 0.02) {
      const it = whatIs(chosen), [w, h, d] = it.stretch;
      for (let k = 0; k < it.many; k++) {
        const c = k % 3 - 1, r = Math.floor(k / 3) % 3 - 1, l = Math.floor(k / 9);
        inside.put('GOODS', [it.at[0] + c * w * 0.29, it.at[1] - h / 2 + 0.09 + l * h * 0.29, it.at[2] + r * d * 0.29], { shape: it.item, tint: INKS[it.item], turn: turns.about([0, 1, 0], t * 0.5 + k), size: 0.6 + 0.4 * out, glow: 0.05 });
      }
    }
    return inside.values();
  }
  const passes = () => [...steel.passes(sources), ...inside.passes(sources), ...cartons.passes(sources, { pixel: own.CARTON, file: 'CARTON.cob', books: letters.books(), values: letters.held() }), ...signs.passes(sources)];
  /** The lights over the aisles, near where the camera looks. For a carton that has come out, `by` of the way, one comes down to it. */
  function light(x = 0, z = 0, it = null, by = 0) {
    const mid = [x, high + 4, z + 5], down = it ? [it.at[0] + 0.9, it.at[1] + 1.1, it.at[2] + it.looks * 3] : mid;
    engine.setLights([{ kind: 'sun', at: [0.35, 1, 0.55], tint: [0.8, 0.88, 1], power: 0.9 },
      ...[-1, 1].map(k => ({ kind: 'point', at: [x + k * 13, high + 4, z + 2], tint: [1, 0.8, 0.55], power: 190, reach: 46 })),
      { kind: 'point', at: mid.map((v, i) => v + (down[i] - v) * by), tint: [1, 0.82, 0.6], power: 190 + (26 - 190) * by, reach: 46 }]);
  }
  return { cartons, steel, inside, signs, letters, frame, passes, light, whatIs, get found() { return found; }, get total() { return cartons.count; }, held: () => ({ ...inside.held(), ...letters.held() }) };
}

/** The demo's own COBOL, as text. */
export async function loadStockroom(base) {
  const names = ['STOCK', 'CARTON'], got = await Promise.all(names.map(async n => { const r = await fetch(new URL(`${n}.cob`, base)); if (!r.ok) throw new Error(`${n}.cob: ${r.status}`); return (await r.text()).replace(/\r\n?/g, '\n'); }));
  return Object.fromEntries(names.map((n, i) => [n, got[i]]));
}
