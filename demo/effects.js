// The effects yard: every shared effect of cob3d in one scene, for the effects page, its check in
// Chrome, and the tests. Steel pillars and painted crates on a stone slab, cast in one draw a shape,
// with the sun's shadows under them; gems that turn; lamps that glow past white and bloom; sparks
// from a fountain, halos and shots, all glows; and the film over it all.
import { createCast, createGlows, createParticles, createShadows, turns, GLOW } from '../src/fx.js';

/** A box, w by h by d, round its middle, every face anticlockwise from outside. */
export function box(w, h, d, paint = 1, shade = 1) {
  const x = w / 2, y = h / 2, z = d / 2, c = (i, j, k) => [i ? x : -x, j ? y : -y, k ? z : -z], out = [];
  const quad = (a, b, cc, dd, s = shade) => { out.push([a, b, cc, paint, s], [a, cc, dd, paint, s]); };
  quad(c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1));          // +x
  quad(c(0, 0, 1), c(0, 1, 1), c(0, 1, 0), c(0, 0, 0));          // -x
  quad(c(0, 1, 0), c(0, 1, 1), c(1, 1, 1), c(1, 1, 0));          // +y
  quad(c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1), shade * 0.6); // -y, where little light gets
  quad(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1));          // +z
  quad(c(1, 0, 0), c(0, 0, 0), c(0, 1, 0), c(1, 1, 0));          // -z
  return out;
}

/** A gem: eight faces, `r` from its middle to each point. */
export function gem(r, paint = 5, tall = 1.4) {
  const p = [[r, 0, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r]], top = [0, r * tall, 0], bottom = [0, -r * tall, 0], out = [];
  for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; out.push([a, top, b, paint, 1], [b, bottom, a, paint, 0.8]); }
  return out;
}

export const SHAPE = { SLAB: 1, PILLAR: 2, CRATE: 3, GEM: 4, LAMP: 5 };
export const shapes = () => ({
  [SHAPE.SLAB]: box(44, 0.6, 44, 3), [SHAPE.PILLAR]: box(0.9, 5, 0.9, 6), [SHAPE.CRATE]: box(1.3, 1.3, 1.3, 1),
  [SHAPE.GEM]: gem(0.7, 5), [SHAPE.LAMP]: gem(0.35, 4, 1),
});
const BLOCKS = [
  { name: 'SLAB', shape: SHAPE.SLAB, cap: 1 }, { name: 'PILLARS', shape: SHAPE.PILLAR, cap: 16, caster: true },
  { name: 'CRATES', shape: SHAPE.CRATE, cap: 32, caster: true }, { name: 'GEMS', shape: SHAPE.GEM, cap: 8, caster: true },
  { name: 'LAMPS', shape: SHAPE.LAMP, cap: 8 },
];

/** A number from 0 to 1 that is the same for the same seed: the yard is laid out the same each time. */
const luck = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const TAU = Math.PI * 2;

/** The yard, for `engine` (createEngine's, or createCore's for the reference renderer). `shadows: false` leaves them out.
 *  frame(seconds) fills every table and sets the camera and the lights, and returns the values for engine.frame. */
export function createYard(engine, sources, { shadows: withShadows = true, glows: room = 1024, pictureSize, sparks = 360, still = false } = {}) {
  const cast = createCast(shapes(), BLOCKS.map(b => ({ ...b })));
  const glows = createGlows({ room }), particles = createParticles({ room: sparks, gravity: [0, -9, 0] });
  const shadows = withShadows ? createShadows({ scale: 1, deep: 96, ...(pictureSize ? { size: pictureSize } : {}) }) : null;
  const passes = () => [...cast.passes(sources, { shadows }), glows.pass(sources)];
  let made = 0, lastT = 0, emitted = 0;

  /** The fountain, from the start, at a fixed step: the same sparks for the same seconds. */
  function sparksTo(t) {
    const step = 1 / 60;
    if (t < lastT) { particles.clear(); lastT = 0; emitted = 0; }
    while (lastT + step <= t) {
      lastT += step;
      for (let k = 0; k < 3; k++) {
        const n = emitted++, a = luck(n) * TAU, up = 8 + luck(n + 0.5) * 5, out = 1.5 + luck(n + 0.25) * 2.5;
        particles.emit({ at: [0, 3.2, 0], v: [Math.cos(a) * out, up, Math.sin(a) * out], life: 0.9 + luck(n + 0.75) * 0.9, size: 0.12 + luck(n + 0.1) * 0.12,
          ink: [1, 0.55 + luck(n + 0.3) * 0.35, 0.2], power: 5, drag: 0.4 });
      }
      particles.step(step);
    }
  }

  function frame(t, aspect = aspectOf(engine)) {
    cast.clear(); glows.clear();
    cast.put('SLAB', [0, -0.3, 0], { tint: [0.42, 0.4, 0.38] });
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      cast.put('PILLARS', [Math.cos(a) * 9, 2.5, Math.sin(a) * 9], { turn: turns.about([0, 1, 0], a), tint: [0.6, 0.62, 0.7] });
    }
    for (let i = 0; i < 24; i++) {
      const a = luck(i + 3) * TAU, r = 3.5 + luck(i + 7) * 11, spin = still ? 0 : t * (0.2 + luck(i) * 0.5);
      const stack = i % 5 === 0 ? 1 : 0;
      cast.put('CRATES', [Math.cos(a) * r, 0.65 + stack * 1.3, Math.sin(a) * r], { turn: turns.about([0, 1, 0], a + spin * stack),
        tint: [[0.75, 0.18, 0.12], [0.12, 0.36, 0.7], [0.85, 0.66, 0.18], [0.2, 0.55, 0.3]][i % 4], flash: i === 4 ? Math.max(0, Math.sin(t * 3)) * 0.3 : 0 });
    }
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + t * 0.3;
      cast.put('GEMS', [Math.cos(a) * 5.5, 2.4 + Math.sin(t * 1.3 + i) * 0.4, Math.sin(a) * 5.5], { turn: turns.of(t * 1.1 + i, 0.3, 0), tint: [0.5, 0.8, 0.95] });
    }
    const lamps = [];
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * TAU + TAU / 8, at = [Math.cos(a) * 9, 5.6, Math.sin(a) * 9], ink = i % 2 ? [0.4, 0.75, 1] : [1, 0.62, 0.3];
      cast.put('LAMPS', at, { turn: turns.about([0, 1, 0], t), tint: ink, glow: 0.6 });
      lamps.push({ at, ink });
      glows.add(GLOW.HALO, at, 1.3, ink, 0.6, { own: i / 4, life: t * 0.4 });
      glows.add(GLOW.CLOUD, [at[0], 0.05, at[2]], 3.2, ink, 0.25, { flat: true });
    }
    // Shots round the yard, and a ring that grows from the fountain every two seconds.
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + t * 1.6, r = 12.5, at = [Math.cos(a) * r, 1.6 + (i % 2) * 1.2, Math.sin(a) * r];
      glows.add(GLOW.SHOT, at, 0.12, [0.45, 0.95, 1], 6, { way: [-Math.sin(a), 0, Math.cos(a)], long: 1.4 });
    }
    glows.add(GLOW.RING, [0, 3.2, 0], 4, [1, 0.7, 0.35], 2.2, { life: (t / 2) % 1 });
    glows.add(GLOW.BALL, [0, 3.2, 0], 0.7, [1, 0.6, 0.25], 2.5);
    sparksTo(t);
    particles.draw(glows);
    if (cast.grow()) made++;

    engine.camera({ lookAt: [0, 1.6, 0], distance: 24, yaw: still ? 35 : 35 + t * 6, pitch: 24, fov: 45, drift: 0, near: 0.3, far: 300, now: true });
    const sun = [-0.45, 0.8, 0.35];
    engine.setLights([
      { kind: 'sun', at: sun, tint: [1, 0.86, 0.7], power: 2.6 },
      { kind: 'point', at: lamps[0].at, tint: lamps[0].ink, power: 60, reach: 22 },
      { kind: 'point', at: lamps[1].at, tint: lamps[1].ink, power: 60, reach: 22 },
      { kind: 'point', at: [0, 3.4, 0], tint: [1, 0.6, 0.3], power: 40 + Math.sin(t * 9) * 6, reach: 14 },
    ]);
    return { ...cast.values(), ...glows.values(), ...(shadows ? shadows.values({ centre: [0, 0, 0], toward: sun, reach: 19, aspect }) : {}) };
  }
  return { cast, glows, particles, shadows, passes, frame, held: () => cast.held(), get rebuilt() { return made; } };
}

const aspectOf = engine => { const [w, h] = engine.stage?.size ?? [0, 0]; return w > 0 && h > 0 ? w / h : 16 / 9; };
