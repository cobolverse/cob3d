// Pointing: PIN and PICK held to plain JavaScript and to what the reference renderer draws, the free
// camera, the controls, and cobgl's overlay drawn over a scene.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCore, createCast, createControls, createOverlay, turns } from '../src/cob3d.js';
import { box, gem } from '../demo/effects.js';
import { draw } from './reference.mjs';
import { sources } from './load.mjs';

const near = (a, b, tol = 1e-4) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${a} is not ${b}`));
const W = 96, H = 54, size = [W, H];
const core = (camera, options) => { const c = createCore(sources, { aspect: () => W / H, ground: false, sky: false, ...options }); c.camera({ drift: 0, now: true, ...camera }); c.setLights([{ kind: 'sun', at: [0, 1, 1], power: 2 }]); return c; };
const luck = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

test('pin() puts a point where the lens does, and says when it is behind or outside', () => {
  const c = core({ lookAt: [1, 2, 3], yaw: 0, pitch: 0, distance: 10, fov: 90 }); c.values(0);
  let p = c.pin([1, 2, 3], size); near([p.x, p.y, p.deep], [W / 2, H / 2, 10]); assert.ok(p.ahead && p.inside);
  p = c.pin([1, 7, 3], size); near([p.x, p.y], [W / 2, H / 4]);                      // half way up at 45 degrees
  p = c.pin([1 + 10 * W / H, 2, 3], size); near([p.x, p.y], [W, H / 2]);
  assert.equal(c.pin([1, 20, 3], size).inside, false);
  p = c.pin([1, 2, 30], size); assert.deepEqual([p.ahead, p.inside], [false, false]);
});

test('pick() finds, at every pixel, the actor the renderer draws there', () => {
  const cast = createCast({ 1: box(2, 1, 3), 2: gem(1) }, [{ name: 'BOXES', shape: 1, cap: 8 }, { name: 'ANY', shape: 0, cap: 1100 }]);
  const c = core({ lookAt: [0, 0, 0], yaw: 25, pitch: 20, distance: 14, fov: 50 });
  // Each actor's red says which it is. The last sits past the first row of a thousand and twenty-four.
  const put = (block, i, options) => cast.put(block, [luck(i) * 14 - 7, luck(i + 20) * 7 - 3.5, luck(i + 40) * 10 - 5], { turn: turns.of(luck(i) * 6, luck(i + 1) * 6, luck(i + 2) * 6), size: 0.5 + luck(i + 3), id: i, ...options });
  for (let i = 1; i <= 8; i++) put('BOXES', i);
  for (let i = 9; i <= 14; i++) put('ANY', i, { shape: i % 2 + 1 });
  for (let i = 0; i < 1050; i++) cast.put('ANY', [0, -500, 0], { shape: 2 });
  put('ANY', 15, { shape: 1 });
  const id = `       IDENTIFICATION DIVISION.
       PROGRAM-ID. WHO.
       DATA DIVISION.
       LINKAGE SECTION.
       COPY HANDED.
       01 COLOR-OUT.
          05 OUT-R                 COMP-1.
          05 OUT-G                 COMP-1.
          05 OUT-B                 COMP-1.
       PROCEDURE DIVISION USING TINT COLOR-OUT.
       SAY-WHO.
           MOVE TINT-OWN TO OUT-R
           MOVE 0 TO OUT-G OUT-B
           GOBACK.
`;
  // OWN carries the number for the pixel program to draw.
  const mores = cast.values()['ACTOR-MORES'];
  for (let n = 0; n < cast.room; n++) mores[n * 4 + 3] = cast.who(n)?.id ?? 0;
  const passes = cast.passes(sources, { pixel: id }).map(p => ({ ...p, count: p.name === 'ANY' ? 36 : p.count }));
  const px = draw(c, sources, { width: W, height: H, seconds: 0, extra: passes, more: { ...cast.values(), ...cast.held() } });
  let wrong = 0, hits = 0; const seen = new Set();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const drawn = Math.round(px[(y * W + x) * 4]), got = c.pick(cast, x + 0.5, H - y - 0.5, size);
    if ((got?.id ?? 0) !== drawn) wrong++;
    if (drawn) { hits++; seen.add(drawn); }
    if (got && x % 9 === 0) { const p = c.pin(got.point, size); near([p.x, p.y], [x + 0.5, H - y - 0.5], 1e-3); }
  }
  assert.ok(hits > 500 && seen.size > 10 && seen.has(15), `${hits} pixels of ${seen.size} actors`);
  assert.ok(wrong <= 3, `${wrong} of ${W * H} pixels disagree`);                       // an edge can fall either side of a pixel's middle
});

test('pick() with slack takes the nearest within reach, and only when nothing is right there', () => {
  const cast = createCast({ 1: box(0.2, 0.2, 0.2) }, [{ name: 'A', shape: 1, cap: 4 }]), c = core({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, fov: 90 });
  cast.put('A', [0, 0, 0], { id: 'left' }); cast.put('A', [2, 0, 0], { id: 'right' }); c.values(0);
  const at = c.pin([2, 0, 0], size);
  assert.equal(c.pick(cast, at.x + 3, at.y, size), null);
  assert.equal(c.pick(cast, at.x + 3, at.y, size, { slack: 4 }).id, 'right');
  assert.equal(c.pick(cast, at.x + 3, at.y, size, { slack: 1 }), null);
  assert.equal(c.pick(cast, W / 2, H / 2, size, { slack: 20 }).id, 'left');
  cast.clear(); assert.equal(c.pick(cast, W / 2, H / 2, size, { slack: 20 }), null);
});

test('a free camera stands where it is put, and starts where the circling one was', () => {
  const c = core({ at: [5, 6, 7], yaw: 0, pitch: 0 }); c.values(0);
  near([c.L.EYE_X, c.L.EYE_Y, c.L.EYE_Z], [5, 6, 7]);
  let p = c.pin([5, 6, 0], size); near([p.x, p.y, p.deep], [W / 2, H / 2, 7]);        // yaw 0 looks down -z
  const o = core({ lookAt: [1, 1, 1], yaw: 40, pitch: 30, distance: 9 }); o.values(0);
  const before = [o.L.EYE_X, o.L.EYE_Y, o.L.EYE_Z, ...o.L.VIEW_X, ...o.L.VIEW_W];
  o.camera({ free: true }); o.values(1);
  near([o.L.EYE_X, o.L.EYE_Y, o.L.EYE_Z, ...o.L.VIEW_X, ...o.L.VIEW_W], before);
  o.camera({ lookAt: [1, 1, 1] }); o.values(2); near([o.L.EYE_X, o.L.EYE_Y, o.L.EYE_Z], before);
});

const still = { dx: 0, dy: 0, wheel: 0, pinch: 1, fingers: 0, pressed: false, down: false };
const now = (o = {}, keys = []) => ({ ...still, key: k => keys.includes(k), axis: (a, b) => ([b].flat().some(k => keys.includes(k)) ? 1 : 0) - ([a].flat().some(k => keys.includes(k)) ? 1 : 0), ...o });

test('the controls circle, fly and walk, and leave the camera be when the press was for a panel', () => {
  const c = core({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 10 }), L = c.L; L.CAMERA_DRIFT = 4; c.values(0);
  const k = createControls(c, { near: 5, far: 20, speed: 2 });
  k.step(now({ pressed: true, down: true, dx: 10, dy: 10, fingers: 1 }), 0.1); near([L.WANT_YAW, L.WANT_PITCH, L.CAMERA_HELD], [-3, 3, 1]);
  k.step(now({ wheel: 1e5 }), 0.1); assert.equal(L.WANT_DISTANCE, 20);
  k.step(now({ wheel: 100 }), 0.1, { over: true }); assert.equal(L.WANT_DISTANCE, 20);
  k.step(now(), 3); assert.equal(L.CAMERA_HELD, 1); k.step(now(), 1.5); assert.equal(L.CAMERA_HELD, 0);
  k.step(now({ pressed: true, down: true, fingers: 1 }), 0.1, { over: true }); k.step(now({ down: true, dx: 50, fingers: 1 }), 0.1); near([L.WANT_YAW], [-3]);
  k.step(now({ pressed: true, dx: 10, fingers: 1 }), 0.1); near([L.WANT_YAW], [-6]);

  c.camera({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, now: true }); c.values(1); k.become('fly');
  k.step(now({}, ['KeyW']), 0.5); near([L.WANT_AT_X, L.WANT_AT_Y, L.WANT_AT_Z], [0, 0, 9]);
  k.step(now({}, ['KeyD']), 0.5); near([L.WANT_AT_X, L.WANT_AT_Z], [1, 9]);           // the right of someone looking down -z is +x
  k.step(now({}, ['KeyW', 'KeyD', 'ShiftLeft']), 0.5); near([L.WANT_AT_X, L.WANT_AT_Z], [1 + 4 * Math.SQRT1_2, 9 - 4 * Math.SQRT1_2]);
  k.become('walk'); L.WANT_PITCH = 60; k.step(now({}, ['KeyS']), 0.5); near([L.WANT_AT_Y, L.WANT_AT_Z], [1.7, 10 - 4 * Math.SQRT1_2]);
  k.become('orbit', { lookAt: [0, 0, 0], distance: 6 }); assert.deepEqual([L.CAMERA_KIND, L.WANT_DISTANCE], [0, 6]);
  assert.throws(() => k.become('swim'), /no camera called swim/);
});

test('the overlay goes over the scene and the film, and a label lands on the thing it names', () => {
  for (const film of [false, { size: 128 }]) {
    const cast = createCast({ 1: box(1, 1, 1) }, [{ name: 'A', shape: 1, cap: 1 }]), c = core({ lookAt: [0, 0, 0], yaw: 30, pitch: 10, distance: 12 }, { film }), ink = createOverlay({ room: 1 });
    cast.put('A', [2, 1, 0]); c.values(0);
    const p = c.pin([2, 1, 0], size); ink.clear(W, H).box(p.x - 3, p.y - 3, 6, 6, '#00ff00').box(5, 5, 10, 6, [1, 0, 0, 1]);
    const passes = [ink.pass(), ...cast.passes(sources)];                              // named first, and still drawn last
    assert.equal(c.list(passes).at(-1).name, 'OVERLAY');
    const px = draw(c, sources, { width: W, height: H, seconds: 0, extra: passes, more: { ...cast.values(), ...cast.held(), ...ink.values(), ...ink.held() } });
    const at = (x, y) => [...px.slice(((H - 1 - Math.floor(y)) * W + Math.floor(x)) * 4).slice(0, 3)];
    near(at(p.x, p.y), [0, 1, 0]); near(at(8, 8), [1, 0, 0]); assert.ok(at(30, 45)[1] < 0.5);
  }
});

test('a camera that was held drifts again when it is let be, unless the page has turned its drift off meanwhile', () => {
  for (const [drift, moved] of [[4, 1], [0, 0]]) {                       // a frame is a quarter of a second at most
    const c = core({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, drift: 4 }), L = c.L, k = createControls(c);
    c.values(0);
    k.step(now({ pressed: true, down: true, fingers: 1 }), 0.1); c.values(1); near([L.WANT_YAW], [0]);
    c.camera({ drift });
    k.step(now(), 5); c.values(1); const from = L.WANT_YAW; c.values(2); near([L.WANT_YAW - from], [moved]);
  }
});
