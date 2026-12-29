// Crowds, letters and see-through things: a crowd's tables filled by hand and by COBOL, picked at every pixel, seen
// through in the right order, and words that land where they were written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile } from '../vendor/cobgl/src/cobgl.js';
import { RESERVED } from '../vendor/cobgl/src/reserved.js';
import { createCore, createCast, createCrowd, createLetters, createPrint, createShadows, turns, card } from '../src/cob3d.js';
import { box, gem } from '../demo/effects.js';
import { createStockroom, ITEMS } from '../demo/stockroom.js';
import { draw } from './reference.mjs';
import { sources } from './load.mjs';

const near = (a, b, tol = 1e-4, what = '') => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${what} ${a} is not ${b}`));
const W = 96, H = 54, size = [W, H];
const core = (camera, options) => { const c = createCore(sources, { aspect: () => W / H, ground: false, sky: false, ...options }); c.camera({ drift: 0, now: true, ...camera }); c.setLights([{ kind: 'sun', at: [0, 1, 1], power: 2 }]); return c; };
const luck = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const pixel = (id, linkage, body) => `       IDENTIFICATION DIVISION.
       PROGRAM-ID. ${id}.
       DATA DIVISION.
       LINKAGE SECTION.
       COPY HANDED.
${linkage}       01 COLOR-OUT.
          05 OUT-R                 COMP-1.
          05 OUT-G                 COMP-1.
          05 OUT-B                 COMP-1.
          05 OUT-A                 COMP-1.
       PROCEDURE DIVISION USING TINT SHAPE-FACING COLOR-OUT.
       MAIN-LINE.
${body}
           GOBACK.
`;
// Red says who it is.
const WHO = pixel('WHO', '', '           MOVE TINT-OWN TO OUT-R\n           MOVE 0 TO OUT-G OUT-B\n           MOVE 1 TO OUT-A');
// Its colour as it is, and as much of it as it isn't clear.
const FLAT = pixel('FLAT', '', '           MOVE TINT-R TO OUT-R\n           MOVE TINT-G TO OUT-G\n           MOVE TINT-B TO OUT-B\n           COMPUTE OUT-A = 1 - SF-CLEAR');
const at = (px, x, y) => [...px.slice(((H - 1 - Math.floor(y)) * W + Math.floor(x)) * 4).slice(0, 3)];

/** A font with no canvas: every letter a solid block, `w` wide and `h` tall over the line, in dots of a 40-dot em. */
function blockFont(chars = { A: [20, 28], B: [30, 10], '?': [8, 8], é: [12, 12] }) {
  const glyphs = new Map([[' ', { w: 1, h: 1, near: new Float32Array(1), left: 0, top: 0, advance: 10 }]]);
  for (const [ch, [w, h]] of Object.entries(chars)) {
    const S = 8, gw = w + 2 * S, gh = h + 2 * S, out = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const d = Math.min(x + 0.5 - S, S + w - x - 0.5, y + 0.5 - S, S + h - y - 0.5); out[y * gw + x] = Math.min(1, Math.max(0, 0.5 + d / 16)); }
    glyphs.set(ch, { w: gw, h: gh, near: out, left: 4 - S, top: h + S, advance: w + 8 });
  }
  return { em: 40, glyphs };
}

test('pick() finds, at every pixel, the row of a crowd that is drawn there: stretched, turned, clear, and among a cast', () => {
  const crowd = createCrowd({ 1: box(1, 1, 1), 2: gem(1) }, { room: 1100, forms: true }), cast = createCast({ 1: box(2, 1, 3) }, [{ name: 'BOXES', shape: 1, cap: 4 }]);
  const c = core({ lookAt: [0, 0, 0], yaw: 25, pitch: 20, distance: 14, fov: 50 });
  const spot = i => ({ at: [luck(i) * 14 - 7, luck(i + 20) * 7 - 3.5, luck(i + 40) * 10 - 5], turn: turns.of(luck(i) * 6, luck(i + 1) * 6, luck(i + 2) * 6), size: 0.5 + luck(i + 3) });
  for (let n = 0; n < 1100; n++) crowd.set(n, { at: [0, -500, 0], size: 1, shape: 2 });
  // Rows on both sides of the first thousand and twenty-four, some that can be seen through.
  for (let k = 1; k <= 12; k++) crowd.set(k * 90, { ...spot(k), shape: k % 2 + 1, own: k, stretch: [0.4 + luck(k + 5) * 2, 0.4 + luck(k + 6) * 2, 0.4 + luck(k + 7) * 2], clear: k % 3 ? 0 : 0.4 });
  crowd.set(5, { ...spot(5), size: 0 });
  for (let k = 13; k <= 16; k++) { const s = spot(k); cast.put('BOXES', s.at, { ...s, own: k, id: k }); }
  // Drawn solid, whatever it is, so that the nearest wins.
  const passes = [...crowd.passes(sources, { pixel: WHO }), ...cast.passes(sources, { pixel: WHO })].filter(p => !p.clear).map(p => ({ ...p }));
  const solid = () => { const f = crowd.forms, kept = f.slice(); for (let i = 3; i < f.length; i += 4) f[i] = 0; crowd.touch('forms'); return () => { f.set(kept); crowd.touch('forms'); }; };
  const back = solid();
  const px = draw(c, sources, { width: W, height: H, seconds: 0, extra: passes, more: { ...cast.values(), ...cast.held() } });
  back();
  const who = hit => (hit ? (hit.of === cast ? hit.id : hit.row / 90) : 0);
  let wrong = 0, hits = 0; const seen = new Set();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const drawn = Math.round(px[(y * W + x) * 4]), got = who(c.pick([crowd, cast], x + 0.5, H - y - 0.5, size));
    if (got !== drawn) wrong++;
    if (drawn) { hits++; seen.add(drawn); }
  }
  assert.ok(hits > 500 && seen.size > 10 && [...seen].some(k => k > 12) && [...seen].some(k => k * 90 > 1024 || k === 12), `${hits} pixels of ${[...seen]}`);
  assert.ok(wrong <= 5, `${wrong} of ${W * H} pixels disagree`);
  // Seen past, what is clear isn't there.
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const got = c.pick(crowd, x + 0.5, y + 0.5, size, { through: true }); assert.ok(!got || crowd.forms[got.row * 4 + 3] === 0); }
  // Rows past the count aren't there, and a change without touch() isn't seen until there is one.
  crowd.count = 0; assert.equal(c.pick(crowd, W / 2, H / 2, size, { slack: 100 }), null);
});

test('a near miss gives way to a hit in another crowd, however near the eye it was', () => {
  const [a, b] = ['A', 'B'].map(name => createCrowd({ 1: box(0.2, 0.2, 0.2) }, { room: 4, shape: 1, name })), c = core({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, fov: 90 }); c.values(0);
  a.set(0, { at: [0.3, 0, 5], size: 1 }); b.set(0, { at: [0, 0, 0], size: 1 });
  assert.equal(c.pick([a, b], W / 2, H / 2, size, { slack: 20 }).block, 'B');
  assert.equal(c.pick([a], W / 2, H / 2, size, { slack: 20 }).block, 'A');
  b.places[0] = 3; assert.equal(c.pick(b, W / 2, H / 2, size)?.row, 0); b.touch('places'); assert.equal(c.pick(b, W / 2, H / 2, size), null);
});

test('a COBOL program fills a crowd, and what it leaves alone stays', () => {
  const crowd = createCrowd({ 1: box(1, 1, 1) }, { room: 2000, shape: 1 });
  const run = crowd.program(`       IDENTIFICATION DIVISION.
       PROGRAM-ID. LAYOUT.
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 N                        PIC S9(9) COMP-5.
       01 R                        PIC S9(9) COMP-5.
       01 K                        PIC S9(9) COMP-5.
       LINKAGE SECTION.
       COPY CAST.
       01 ASKED.
          05 ACTOR-TOTAL           PIC S9(9) COMP-5.
          05 HOW-MANY              PIC S9(9) COMP-5.
          05 HEIGHTS OCCURS 4 TIMES COMP-1.
       PROCEDURE DIVISION USING ACTOR-PLACES ACTOR-MORES ASKED.
       PUT-THEM.
           PERFORM VARYING N FROM 0 BY 1 UNTIL N >= HOW-MANY
               COMPUTE R = FUNCTION INTEGER(N / 1024) + 1
               COMPUTE K = FUNCTION MOD(N, 1024) + 1
               MOVE N TO PLACE-X(R, K)
               MOVE HEIGHTS(FUNCTION MOD(N, 4) + 1) TO PLACE-Y(R, K)
               MOVE 1 TO PLACE-SIZE(R, K)
               ADD 1 TO MORE-OWN(R, K)
           END-PERFORM
           MOVE HOW-MANY TO ACTOR-TOTAL
           GOBACK.
`, { file: 'LAYOUT.cob' });
  crowd.set(3, { own: 6 });
  run({ 'HOW-MANY': 1500, HEIGHTS: [5, 6, 7, 8] });
  assert.equal(crowd.count, 1500);
  assert.deepEqual([...crowd.places.slice(1401 * 4, 1402 * 4)], [1401, 6, 0, 1]);
  assert.deepEqual([...crowd.mores.slice(12, 16)], [1, 0, 0, 7]);
  crowd.mores[15] = 20; crowd.touch('mores'); run({ 'HOW-MANY': 10 });       // the page's own change is what it goes on from
  assert.equal(crowd.mores[15], 21); assert.equal(crowd.count, 10);
  assert.throws(() => run({ 'HOW-MUCH': 1 }), /LAYOUT.cob has no HOW-MUCH in its LINKAGE SECTION/);
  assert.throws(() => { crowd.count = 5000; }, /room for 2048 rows/);
  assert.throws(() => crowd.touch('forms'), /without \{ forms: true \}/);
  assert.throws(() => createCast({ 1: box(1, 1, 1) }, [{ name: 'A', shape: 1 }]).put('A', [0, 0, 0], { clear: 0.5 }), /forms: true/);
});

test('ORDER puts what is clear in order, the furthest first, and leaves out the rest', () => {
  const crowd = createCrowd({ 1: box(1, 1, 1) }, { room: 3000, shape: 1, forms: true }), eye = [3, 4, 5];
  for (let n = 0; n < 3000; n++) crowd.set(n, { at: [luck(n) * 80, luck(n + 9000) * 80, luck(n + 20000) * 80], size: n % 11 ? 1 : 0, clear: n % 3 ? 0.5 : 0 });
  const last = crowd.passes(sources).find(p => p.clear); last.ready({ 'EYE-X': 3, 'EYE-Y': 4, 'EYE-Z': 5 });
  const n = last.instances(), rows = [...last.values['ACTOR-ORDER'].data.slice(0, n)], far = r => Math.hypot(...eye.map((e, c) => crowd.places[r * 4 + c] - e));
  assert.equal(n, Array.from({ length: 3000 }, (_, i) => i).filter(i => i % 3 && i % 11).length);
  assert.equal(new Set(rows).size, n);
  for (let i = 1; i < n; i++) assert.ok(far(rows[i]) <= far(rows[i - 1]) + 0.005, `${i}`);
  const v = last.values['ACTOR-ORDER'].version; last.ready({ 'EYE-X': 3, 'EYE-Y': 4, 'EYE-Z': 5 }); assert.equal(last.values['ACTOR-ORDER'].version, v);
});

test('what can be seen through is laid over what is behind it, inside before outside, whatever order it was put in', () => {
  const c = core({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 20, fov: 30 }), wall = [0.1, 0.2, 0.9], glass = [[4, [1, 0, 0], 0.5], [0, [0, 1, 0], 0.25], [-4, [0, 0, 1], 0.75]];
  // Behind the wall's front: hidden. Each pane is a box, so it is crossed twice.
  let want = wall; for (const [, ink, clear] of [...glass].reverse()) for (let twice = 0; twice < 2; twice++) want = want.map((v, k) => v * clear + ink[k] * (1 - clear));
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 2, 0]]) {
    const cast = createCast({ 1: box(4, 4, 1), 2: box(4, 4, 1.01) }, [{ name: 'PANES', shape: 1, cap: 4 }, { name: 'OTHERS', shape: 2, cap: 4 }], { forms: true });
    cast.put('PANES', [0, 0, -8], { tint: wall });
    cast.put('PANES', [0, 0, -12], { tint: [1, 1, 1], clear: 0.5 });
    order.forEach((g, i) => cast.put(i ? 'PANES' : 'OTHERS', [0, 0, glass[g][0]], { tint: glass[g][1], clear: glass[g][2], turn: turns.about([0, 0, 1], i) }));
    const px = draw(c, sources, { width: W, height: H, seconds: 0, extra: cast.passes(sources, { pixel: FLAT }), more: { ...cast.values(), ...cast.held() } });
    near(at(px, W / 2, H / 2), want, 1e-4, `in the order ${order}`);
  }
  // SOLID: a clear pane lets the wall through, thins its own colour, and shines more at a slant.
  const look = (clear, yaw) => { const cast = createCast({ 1: box(4, 4, 0.1) }, [{ name: 'A', shape: 1, cap: 2 }], { forms: true }); cast.put('A', [0, 0, 0], { tint: [0, 0, 0], clear, turn: turns.about([0, 1, 0], yaw) });
    return draw(c, sources, { width: W, height: H, seconds: 0, extra: [{ name: 'BEHIND', pixel: `       IDENTIFICATION DIVISION.
       PROGRAM-ID. BEHIND.
       DATA DIVISION.
       LINKAGE SECTION.
       01 COLOR-OUT.
          05 OUT-R                 COMP-1.
          05 OUT-G                 COMP-1.
          05 OUT-B                 COMP-1.
       PROCEDURE DIVISION USING COLOR-OUT.
       MAIN-LINE.
           MOVE 1 TO OUT-R OUT-G OUT-B
           GOBACK.
`, file: 'BEHIND' }, ...cast.passes(sources)], more: { ...cast.values(), ...cast.held() } }); };
  const straight = at(look(0.9, 0), W / 2, H / 2)[0], slant = at(look(0.9, 1.35), W / 2, H / 2)[0], solid = at(look(0, 0), W / 2, H / 2)[0];
  assert.ok(solid < 0.6 && straight > 0.7 && slant < straight - 0.05, `${[solid, straight, slant]}`);
});

test('words stand where they were written, face where they were turned, and hide behind what is nearer', () => {
  const letters = createLetters(blockFont()), print = createPrint(letters, { room: 8 }), c = core({ lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 10, fov: 40 });
  const shoot = extra => draw(c, sources, { width: W, height: H, seconds: 0, extra: [...extra, ...print.passes(sources)] });
  // A is 20 dots wide and 28 tall in an em of 40, and starts 4 dots along.
  print.write('A', [0, 0, 0], { size: 4, ink: [1, 0, 0], glow: 1 });
  let px = shoot([]);
  const on = (x, y) => { const p = c.pin([x, y, 0], size); return at(px, p.x, p.y)[0] > 0.3; };
  for (const [x, y, ink] of [[1.4, 1.4, 1], [0.6, 0.3, 1], [2.2, 2.6, 1], [0.1, 1.4, 0], [2.8, 1.4, 0], [1.4, 3.2, 0], [1.4, -0.4, 0]]) assert.equal(on(x, y), !!ink, `at ${x}, ${y}`);
  // Two lines, in the middle: 28 + 10 + 38 dots wide.
  print.clear(); print.write('A B\nA', [0, 0, 0], { size: 2, ink: [1, 0, 0], glow: 1, align: 'middle' }); px = shoot([]);
  assert.equal(print.count, 3); near([letters.measure('A B', 2)], [76 / 20]);
  for (const [x, y, ink] of [[-1.2, 0.7, 1], [1.05, 0.25, 1], [1.05, 0.9, 0], [0, 0.7, 0], [0, -1.8, 1], [-1.2, -1.8, 0]]) assert.equal(on(x, y), !!ink, `at ${x}, ${y}`);
  // From behind there is nothing to read, and a box in front hides it, while a box just behind doesn't.
  print.clear(); print.write('A', [-1.4, -1.4, 0], { size: 4, ink: [1, 0, 0], glow: 1 });
  const slab = z => { const crowd = createCrowd({ 1: box(6, 6, 1) }, { room: 1, shape: 1 }); crowd.set(0, { at: [0, 0, z], size: 1, tint: [0, 0, 1] }); return crowd.passes(sources, { pixel: FLAT }); };
  px = shoot(slab(-0.5)); assert.ok(at(px, W / 2, H / 2)[0] > 0.3, 'on the face of a slab');
  px = shoot(slab(0.6)); assert.equal(at(px, W / 2, H / 2)[0], 0, 'behind the face of a slab');
  print.clear(); print.write('A', [1.4, -1.4, 0], { size: 4, ink: [1, 0, 0], glow: 1, turn: turns.facing([0, 0, -1]) }); px = shoot([]); assert.equal(at(px, W / 2, H / 2)[0], 0, 'from behind');
  assert.equal(letters.cell('A'), 65); assert.equal(letters.cell('é'), 128); assert.equal(letters.cell('☃'), 63);
  assert.equal(print.write('A'.repeat(2000), [0, 0, 0]), false);
  // Clear letters let what is behind through.
  print.clear(); print.write('A', [-1.4, -1.4, 0], { size: 4, ink: [0, 0, 0], clear: 0.75 });
  px = shoot(slab(-0.5)); near([at(px, W / 2, H / 2)[2]], [0.77], 0.02);        // even black ink shines a little
});

test('turns.facing() turns z to where a wall looks, and keeps up up', () => {
  for (const way of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [1, 2, -3], [-2, -1, -0.1]]) {
    const q = turns.facing(way), l = Math.hypot(...way), y = turns.apply(q, [0, 1, 0]), x = turns.apply(q, [1, 0, 0]);
    near([Math.hypot(...q)], [1]); near(turns.apply(q, [0, 0, 1]), way.map(v => v / l)); assert.ok(y[1] > -1e-9); if (way[0] || way[2]) near([x[1]], [0]);
  }
});

test('every pass of a crowd and of print compiles to GLSL, with and without forms, shadows and the film', () => {
  let validator = true; try { execFileSync('glslangValidator', ['--version'], { stdio: 'ignore' }); } catch { validator = false; }
  const dir = mkdtempSync(join(tmpdir(), 'glsl-')), print = createPrint(createLetters(blockFont())), seen = new Set();
  for (const film of [false, true]) for (const forms of [false, true]) for (const shadows of [null, createShadows()]) {
    const c = core({}, { film }), crowd = createCrowd({ 1: box(1, 1, 1) }, { room: 30000, shape: 1, forms, caster: true });
    const list = c.list([...crowd.passes(sources, { shadows }), ...print.passes(sources, { shadows })]).filter(p => /CROWD|PRINT/.test(p.name));
    assert.equal(list.length, 2 + (forms ? 1 : 0) + (shadows ? 1 : 0));
    for (const p of list) {
      const opts = { books: { ...sources.books, ...c.books, ...p.books }, memory: true, dials: true }, vertex = compile(p.vertex, { ...opts, file: p.vertexFile }), made = compile(p.pixel, { ...opts, file: p.file, from: vertex });
      for (const [m, ext] of [[vertex, 'vert'], [made, 'frag']]) {
        if (seen.has(m.code)) continue; seen.add(m.code);
        const file = join(dir, `${seen.size}.${ext}`); writeFileSync(file, m.code);
        if (validator) try { execFileSync('glslangValidator', [file], { stdio: 'pipe' }); } catch (e) { assert.fail(`${p.name} ${ext}: ${e.stdout}`); }
      }
    }
    for (const book of [...Object.values(crowd.books()), ...Object.values(print.passes(sources)[0].books)]) for (const l of book.split('\n')) assert.ok(l.length <= 72, l);
  }
  // What is clear goes after what is solid or printed, and before light that is added.
  const crowd = createCrowd({ 1: box(1, 1, 1) }, { room: 1, shape: 1, forms: true }), glow = { name: 'GLOW', pixel: '', blend: 'add' };
  assert.deepEqual(core({}).list([...crowd.passes(sources), ...print.passes(sources), glow]).map(p => p.name), ['CROWD', 'PRINT', 'CROWD CLEAR', 'GLOW']);
});

test('the stockroom: STOCK stacks the shelves, finds an item, and takes the chosen carton out, and all of it draws', () => {
  const own = Object.fromEntries(['STOCK', 'CARTON'].map(n => [n, readFileSync(new URL(`../demo/cob/${n}.cob`, import.meta.url), 'utf8')])), digits = Object.fromEntries([...'0123456789'].map((c, i) => [c, [18, 20 + i % 4 * 4]]));
  const c = core({ lookAt: [0, 2, 0], yaw: 20, pitch: 15, distance: 14, fov: 42 }, { film: { size: 128 } }), room = createStockroom(c, sources, own, blockFont({ ...digits, '?': [10, 10] }), { racks: 2, bays: 16 });
  room.light(); room.frame(0); assert.equal(room.total, 2 * 2 * 6 * 16);
  const there = Array.from({ length: room.total }, (_, r) => r).filter(r => room.cartons.places[r * 4 + 3] > 0), all = there.map(room.whatIs);
  assert.ok(there.length > room.total * 0.9 && there.length < room.total); assert.equal(new Set(all.map(i => i.item)).size, 8); assert.ok(all.every(i => i.many >= 1 && i.many <= 27 && ITEMS[i.item]));
  room.frame(0, { wanted: 3, clear: 0.9 });
  assert.deepEqual(room.found, { cartons: all.filter(i => i.item === 3).length, items: all.filter(i => i.item === 3).reduce((n, i) => n + i.many, 0) });
  for (const r of there) assert.equal(room.cartons.forms[r * 4 + 3] > 0, room.whatIs(r).item !== 3);
  const pick = all.find(i => i.looks > 0 && i.many > 5), more = room.frame(0, { chosen: pick.row, out: 1 });
  near([room.whatIs(pick.row).at[2]], [pick.at[2] + 0.95]);
  const px = draw(c, sources, { width: W, height: H, seconds: 0, extra: room.passes(), more: { ...more } });
  let lit = 0; for (let i = 0; i < W * H; i++) if (px[i * 4] > 0.1) lit++;
  assert.ok(lit > W * H * 0.3 && px.every(Number.isFinite), `${lit} pixels lit`);
});

test('no copybook has a name that COBOL keeps for itself, so GnuCOBOL can COPY it', () => {
  const crowd = createCrowd({ 1: box(1, 1, 1) }, { room: 1, forms: true }), print = createPrint(createLetters(blockFont()));
  const names = [...Object.keys(sources.books), ...Object.keys(crowd.books()), ...Object.keys(print.passes(sources)[0].books)];
  assert.ok(names.includes('LETTERING')); assert.deepEqual(names.filter(n => RESERVED.has(n)), []);
});
