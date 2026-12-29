// The star system: a sun, six planets, a moon and a convoy, for the system page and its tests.
import { createCast, createGlows, turns, GLOW } from '../src/fx.js';

/** A ball of radius 1 round its middle, every face anticlockwise from outside. */
export function ball(paint, across = 32, down = 18) {
  const p = (i, j) => { const a = i / across * Math.PI * 2, b = j / down * Math.PI; return [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]; }, out = [];
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    const [a, b, c, d] = [p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)];
    if (j < down - 1) out.push([a, b, c, paint, 1]);
    if (j > 0) out.push([a, c, d, paint, 1]);
  }
  return out;
}
/** A flat ring, both its sides. */
export function ring(inner, outer, paint, across = 64) {
  const p = (i, r) => { const a = i / across * Math.PI * 2; return [Math.sin(a) * r, 0, Math.cos(a) * r]; }, out = [];
  for (let i = 0; i < across; i++) {
    const [a, b, c, d] = [p(i, inner), p(i, outer), p(i + 1, outer), p(i + 1, inner)];
    out.push([a, b, c, paint, 1], [a, c, d, paint, 1], [a, c, b, paint, 1], [a, d, c, paint, 1]);
  }
  return out;
}
/** A ship, its nose along +z. */
export function ship(paint = 1) {
  const nose = [0, 0, 1.6], top = [0, 0.42, -0.9], low = [0, -0.2, -0.9], left = [-1, 0, -1.1], right = [1, 0, -1.1];
  return [[nose, right, top], [nose, top, left], [nose, low, right], [nose, left, low], [top, right, low], [top, low, left]].map(t => [...t, paint, 1]);
}

export const SHAPE = { SUN: 1, ROCK: 2, GAS: 3, SEA: 4, ICE: 5, RING: 6, SHIP: 7 };
const shapes = () => ({ [SHAPE.SUN]: ball(10), [SHAPE.ROCK]: ball(11), [SHAPE.GAS]: ball(12), [SHAPE.SEA]: ball(13), [SHAPE.ICE]: ball(14), [SHAPE.RING]: ring(1.45, 2.3, 15), [SHAPE.SHIP]: ship() });

/** Everything that can be picked. `far` is from the sun, `year` and `day` in seconds of the page's clock. */
export const BODIES = [
  { id: 'SOL', name: 'Sol 88', what: 'The sun', kind: 'SUN', size: 3.2, far: 0, year: 1, day: 60, tint: [1, 0.55, 0.18] },
  { id: 'MOVE', name: 'Move', what: 'Rock', kind: 'ROCK', size: 0.55, far: 6.5, year: 50, day: 20, tint: [0.62, 0.45, 0.34], start: 0.6 },
  { id: 'ADD', name: 'Add', what: 'Rock, under thin air', kind: 'ROCK', size: 0.85, far: 10, year: 85, day: 26, tint: [0.85, 0.42, 0.22], start: 2.5 },
  { id: 'PERFORM', name: 'Perform', what: 'Sea and land', kind: 'SEA', size: 1.05, far: 14.5, year: 130, day: 24, tint: [0.2, 0.4, 0.7], start: 5.45 },
  { id: 'REDEFINES', name: 'Redefines', what: 'Moon of Perform', kind: 'ROCK', size: 0.28, far: 2.1, year: 18, day: 18, tint: [0.7, 0.7, 0.72], round: 'PERFORM', start: 1 },
  { id: 'OCCURS', name: 'Occurs', what: 'Gas, with a ring', kind: 'GAS', size: 2.1, far: 22, year: 230, day: 14, tint: [0.9, 0.68, 0.42], start: 0.1, ring: [0.85, 0.72, 0.55] },
  { id: 'COMPUTE', name: 'Compute', what: 'Gas', kind: 'GAS', size: 1.6, far: 30, year: 370, day: 16, tint: [0.35, 0.62, 0.85], start: 3.9 },
  { id: 'GOBACK', name: 'Goback', what: 'Ice', kind: 'ICE', size: 0.8, far: 37, year: 520, day: 40, tint: [0.72, 0.85, 0.95], start: 1.7 },
];
const SHIPS = 9, ROUTE = ['PERFORM', 'OCCURS', 'ADD'];

/** The system for `engine` (createEngine's or createCore's). frame(seconds) fills the tables, and returns the values for the frame. */
export function createSystem(sources, own) {
  const cast = createCast(shapes(), [...Object.entries(SHAPE).map(([name, shape]) => ({ name, shape, cap: name === 'SHIP' ? SHIPS : name === 'ROCK' ? 4 : 2 }))]);
  const glows = createGlows({ room: 1024 }), where = new Map();
  const around = (b, t) => {
    const a = (b.start ?? 0) + t / b.year * Math.PI * 2, c = b.round ? where.get(b.round).at : [0, 0, 0];
    return [c[0] + Math.sin(a) * b.far, c[1] + (b.round ? Math.sin(a) * 0.3 : 0), c[2] + Math.cos(a) * b.far];
  };
  function frame(t, { selected = null, hot = null } = {}) {
    cast.clear(); glows.clear();
    BODIES.forEach((b, i) => {
      const at = around(b, t);
      where.set(b.id, { ...b, at });
      cast.put(b.kind, at, { size: b.size, tint: b.tint, age: t / b.day * Math.PI * 2, own: i, id: b.id, glow: hot === b.id && b.id !== 'SOL' ? 0.12 : 0 });
      if (b.ring) cast.put('RING', at, { size: b.size, tint: b.ring, turn: turns.about([1, 0, 0.35], 0.42), id: b.id });
    });
    glows.add(GLOW.CLOUD, [0, 0, 0], 9, [1, 0.5, 0.18], 0.9);
    // The convoy goes from planet to planet, each ship a little behind the one before.
    for (let i = 0; i < SHIPS; i++) {
      const leg = t / 24 + 40 + (SHIPS - i) * 0.33, k = Math.floor(leg), u = leg - k;
      const [a, b] = [0, 1].map(d => where.get(ROUTE[(k + d) % ROUTE.length])), up = [0, 1, 0];
      const mid = a.at.map((v, c) => (v + b.at[c]) / 2 + up[c] * 4), s = 0.08 + 0.84 * u;
      const on = v => a.at.map((p, c) => p * (1 - v) ** 2 + mid[c] * 2 * v * (1 - v) + b.at[c] * v * v);
      const at = on(s), next = on(s + 0.01), way = next.map((v, c) => v - at[c]), long = Math.hypot(...way);
      const turn = turns.of(Math.atan2(way[0], way[2]), -Math.asin(way[1] / long)), id = `SHIP ${i + 1}`;
      where.set(id, { id, name: `Batch ${i + 1}`, what: `Freight, ${a.name} to ${b.name}`, kind: 'SHIP', size: 0.2, at, done: u });
      cast.put('SHIP', at, { size: 0.2, tint: [0.8, 0.84, 0.9], turn, id, glow: hot === id || selected === id ? 0.8 : 0.1 });
      const tail = at.map((v, c) => v - way[c] / long * 0.42);
      glows.add(GLOW.SHOT, tail, 0.07, [0.4, 0.8, 1], 4, { way: way.map(v => -v), long: 0.3 + 0.05 * Math.sin(t * 30 + i) });
    }
    return { ...cast.values(), ...glows.values() };
  }
  const passes = () => [{ name: 'STARFIELD', pixel: own.STARFIELD, file: 'STARFIELD.cob' }, ...cast.passes(sources, { pixel: own.PLANET, file: 'PLANET.cob' }), glows.pass(sources)];
  return { cast, glows, frame, passes, where, held: () => cast.held() };
}

/** The demo's own COBOL, as text. */
export async function loadSystem(base) {
  const names = ['STARFIELD', 'PLANET'], got = await Promise.all(names.map(async n => { const r = await fetch(new URL(`${n}.cob`, base)); if (!r.ok) throw new Error(`${n}.cob: ${r.status}`); return (await r.text()).replace(/\r\n?/g, '\n'); }));
  return Object.fromEntries(names.map((n, i) => [n, got[i]]));
}
