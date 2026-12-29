// The shared effects: each COBOL program held to what plain JavaScript says it should do, every pass
// they make compiled to GLSL (and checked by Khronos's glslangValidator where it is installed), and the
// effects yard drawn whole by the reference renderer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile } from '../vendor/cobgl/src/cobgl.js';
import { FULL_SCREEN } from '../vendor/cobgl/src/library.js';
import { createCore, linearSky, linearLighting } from '../src/cob3d.js';
import { meshBook, rangeBook, mapsBook, materialBook } from '../src/books.js';
import { createGlows, createParticles, createCast, createShadows, shapeTables, castBook, glowTableBook, pictureBook, platesBook, filmedBook, noShadows, filmPasses,
  turns, card, GLOW, FX_PROGRAMS, FX_BOOKS } from '../src/fx.js';
import { cpu, draw } from './reference.mjs';
import { createYard, shapes, box } from '../demo/effects.js';
import { light } from '../demo/lantern.js';
import { sources, lantern } from './load.mjs';

const has = tool => { try { execFileSync(tool, ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } };
const near = (a, b, tol = 1e-4, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} is not ${b}`);
const books = { ...sources.books, FILMED: filmedBook(true) };
const S = 64;                                         // pictures are declared this big in the CPU tests

/** Run a program over a whole w by h picture, with `values`, a picture by name as { w, h, rgb }. */
function overScreen(source, own, values, w, h) {
  const p = cpu(source, { ...books, ...own }, 'TEST');
  const tables = {};
  for (const r of p.made.linkage) {
    const pic = values[r.name];
    if (!pic?.rgb) continue;
    const [rows, cols] = r.fields[0].dims, a = new Float32Array(rows * cols * 3);
    for (let y = 0; y < pic.h; y++) for (let x = 0; x < pic.w; x++) for (let c = 0; c < 3; c++) a[(y * cols + x) * 3 + c] = pic.rgb[(y * pic.w + x) * 3 + c];
    tables[r.name] = a;
  }
  p.put({ 'SCREEN-W': w, 'SCREEN-H': h, ...values, ...tables });
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { p.L.PIXEL_X = x + 0.5; p.L.PIXEL_Y = y + 0.5; p.RUN(); out.set([p.L.OUT_R, p.L.OUT_G, p.L.OUT_B], (y * w + x) * 3); }
  return out;
}
const flat = (w, h, f) => { const rgb = new Float32Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb.set(f(x, y), (y * w + x) * 3); return { w, h, rgb }; };

test('every line of the effects\' COBOL fits in columns 8 to 72', () => {
  for (const name of [...FX_PROGRAMS, ...FX_BOOKS]) {
    const text = sources.programs[name] ?? sources.books[name];
    text.split('\n').forEach((l, i) => {
      assert.ok(l.length <= 72, `${name} line ${i + 1} is ${l.length} columns`);
      if (l.trim()) assert.ok(/^ {6}[ *]/.test(l), `${name} line ${i + 1} starts in the wrong column`);
    });
  }
  for (const [name, book] of Object.entries({ glows: glowTableBook(2048), cast: castBook(8), plates: platesBook(), shapes: noShadows().SHADOW, sun: createShadows().books().SUNPIC }))
    book.split('\n').forEach((l, i) => assert.ok(l.length <= 72, `${name} book line ${i + 1} is ${l.length} columns`));
});

test('the star system\'s and the stockroom\'s own COBOL fits in columns 8 to 72', () => {
  for (const name of ['STARFIELD', 'PLANET', 'STOCK', 'CARTON']) readFileSync(new URL(`../demo/cob/${name}.cob`, import.meta.url), 'utf8').split('\n').forEach((l, i) => {
    assert.ok(l.length <= 72, `${name} line ${i + 1} is ${l.length} columns`);
    if (l.trim()) assert.ok(/^ {6}[ *]/.test(l), `${name} line ${i + 1} starts in the wrong column`);
  });
});

test('every pass of the effects compiles to GLSL, and to JavaScript, and glslangValidator agrees', async () => {
  const validator = has('glslangValidator'), dir = mkdtempSync(join(tmpdir(), 'glsl-')), seen = new Set();
  const m = await lantern();
  const all = [];
  for (const film of [false, true]) {
    const core = createCore(sources, { film });
    light(core, m, { drift: 0 });
    for (const shadows of [true, false]) {
      const yard = createYard(core, sources, { shadows });
      all.push(...core.list(yard.passes()).map(p => ({ ...p, film })));
    }
  }
  for (const pass of all) {
    const opts = { books: { ...sources.books, FILMED: filmedBook(pass.film), ...pass.books }, memory: true, dials: true };
    const vertex = compile(pass.vertex ?? FULL_SCREEN, { ...opts, file: pass.vertexFile ?? 'FULL' });
    const pixel = compile(pass.pixel, { ...opts, file: pass.file, from: vertex });
    for (const [made, ext] of [[vertex, 'vert'], [pixel, 'frag']]) {
      if (seen.has(made.code)) continue;
      seen.add(made.code);
      const file = join(dir, `${pass.name.replace(/\W/g, '_')}-${seen.size}.${ext}`);
      writeFileSync(file, made.code);
      if (validator) { try { execFileSync('glslangValidator', [file], { stdio: 'pipe' }); } catch (e) { assert.fail(`${pass.name} ${ext}: ${e.stdout}`); } }
    }
    for (const [src, file] of [[pass.vertex, pass.vertexFile], [pass.pixel, pass.file]]) if (src) assert.ok(compile(src, { books: opts.books, target: 'js', file }).code.length > 0, file);
  }
  console.log(`# ${all.length} passes, ${seen.size} shaders${validator ? ', all validated by glslangValidator' : ' (glslangValidator is not installed)'}`);
});

test('BLUR spreads one bright pixel by a bell, thirteen wide, that adds up to it', () => {
  const w = 21, h = 5, at = [10, 2];
  const pic = flat(w, h, (x, y) => (x === at[0] && y === at[1] ? [13, 0, 0] : [0, 0, 0]));
  const way = pictureBook('GLOW-A', 'FROM', S) + card(['78 WAY-X VALUE 1.', '78 WAY-Y VALUE 0.']);
  const out = overScreen(sources.programs.BLUR, { WAY: way }, { 'GLOW-A': pic }, w, h);
  // Each pixel's taps are weighed by the bell, and the weights of those inside the picture add up to 1.
  const bell = t => Math.exp(-t * t / (2 * 1.7 * 1.7 * 4));
  const sum = x => { let s = 0; for (let t = -6; t <= 6; t++) if (x + t >= 0 && x + t < w) s += bell(t); return s; };
  for (let x = 0; x < w; x++) near(out[(at[1] * w + x) * 3], Math.abs(x - at[0]) <= 6 ? 13 * bell(x - at[0]) / sum(x) : 0, 1e-5, `x ${x}`);
  for (let x = 0; x < w; x++) near(out[(0 * w + x) * 3], 0, 1e-9, 'another row');
});

test('BRIGHT keeps only what is far brighter than white, with a soft knee, at a quarter of the size', () => {
  const w = 16, h = 8, levels = [0.5, 0.5, 1, 1.4, 2, 4, 9, 3];
  const pic = flat(w, h, x => [levels[x >> 1], levels[x >> 1], levels[x >> 1]]);
  const out = overScreen(sources.programs.BRIGHT, { FROM: pictureBook('PLATE', 'FROM', S), SHRINK: card(['78 KEEP-ALL VALUE 0.']) }, { PLATE: pic }, w / 4, h / 4);
  const keep = l => { l += 0.0001; let k = Math.max(0, l - 1.3 + 0.6); k = Math.min(k, 1.2); k = k * k / 2.4; return Math.max(k, l - 1.3) / l; };
  for (let x = 0; x < w / 4; x++) {
    const mean = (levels[x * 2] + levels[x * 2 + 1]) / 2;
    near(out[x * 3], mean * keep(mean), 1e-5, `column ${x}`);
  }
  near(out[0], 0, 1e-9, 'grey stays out');
  const all = overScreen(sources.programs.BRIGHT, { FROM: pictureBook('PLATE', 'FROM', S), SHRINK: card(['78 KEEP-ALL VALUE 1.']) }, { PLATE: pic }, w / 4, h / 4);
  near(all[3 * 3], 6, 1e-5, 'kept all');
});

test('FINISH rolls the light off as film does, adds the glow, and darkens the corners', () => {
  const w = 32, h = 18, grey = 0.18, still = sources.programs.FINISH.replace(/GRAIN-AMOUNT( +)COMP-1 VALUE [\d.]*\d/, 'GRAIN-AMOUNT$1COMP-1 VALUE 0');
  const plate = flat(w, h, () => [grey, grey, grey]), glowC = flat(8, 5, () => [0.5, 0, 0]), glowF = flat(2, 2, () => [0, 0, 0]);
  const aces = x => x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), dev = x => Math.min(aces(x), 1) ** 0.4545;
  const run = more => overScreen(still, { PLATES: platesBook(S) }, { PLATE: plate, 'GLOW-C': glowC, 'GLOW-F': glowF, CLOCK: 1, HURT: 0, FLASH: 0, FADE: 1, ...more }, w, h);
  const out = run({}), mid = ((h / 2) * w + w / 2) * 3;
  const far = (16.5 / w * 2 - 1) ** 2 + (9.5 / h * 2 - 1) ** 2, edge = 1 - 0.4 * far * 0.5;
  near(out[mid + 1], dev(grey) * edge, 1e-4, 'green, in the middle');
  near(out[mid], dev(grey + 0.4 * 0.5) * edge, 1e-4, 'red, with the glow');
  assert.ok(out[1] < out[mid + 1] * 0.9, 'the corner is darker');
  const faded = run({ FADE: 0.5 });
  near(faded[mid + 1], out[mid + 1] * 0.5, 1e-4, 'faded by half');
  assert.ok(run({ FLASH: 1 })[mid + 2] > 0.9, 'a flash is white');
});

/** One glow's six corners, run through GLOWS on the CPU. */
function corners(glows, values, rowNo = 0) {
  const v = cpu(sources.programs.GLOWS, { ...books, GLOWTABLE: glows.book }, 'GLOWS');
  v.put({ ...values, ...glows.values() });
  return Array.from({ length: 6 }, (_, k) => { v.L.VERTEX_NO = k; v.L.INSTANCE_NO = rowNo; v.RUN(); return { clip: [v.L.CLIP_X, v.L.CLIP_Y, v.L.CLIP_Z, v.L.CLIP_W], u: v.L.QUAD_U, q: v.L.QUAD_V, long: v.L.MANNER_LONG }; });
}
const IDENTITY = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
const looking = { VIEW: IDENTITY, 'SIDE-X': 1, 'SIDE-Y': 0, 'SIDE-Z': 0, 'OVER-X': 0, 'OVER-Y': 1, 'OVER-Z': 0, 'EYE-X': 0, 'EYE-Y': 0, 'EYE-Z': 10 };

test('GLOWS faces each glow to the eye, stretches a shot along its way, lays a pool flat, and folds an empty row away', () => {
  const glows = createGlows({ room: 4 });
  glows.add(GLOW.SPARK, [1, 2, 3], 0.5, [1, 0, 0], 2);
  glows.add(GLOW.SHOT, [0, 0, 0], 0.1, [1, 1, 1], 1, { way: [0, 2, 0], long: 3 });
  glows.add(GLOW.CLOUD, [0, 0.1, 0], 2, [1, 1, 1], 1, { flat: true });
  let c = corners(glows, looking, 0);
  assert.deepEqual(c.map(k => [k.u, k.q]), [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]);
  c.forEach(k => { near(k.clip[0], 1 + k.u * 0.5); near(k.clip[1], 2 + k.q * 0.5); near(k.clip[2], 3); });
  c = corners(glows, looking, 1);
  c.forEach(k => { near(k.clip[1], k.u * 3, 1e-5, 'along'); near(Math.abs(k.clip[0]), 0.1, 1e-5, 'across'); near(k.long, 30, 1e-4); });
  c = corners(glows, looking, 2);
  c.forEach(k => { near(k.clip[1], 0.1); near(k.clip[0], k.u * 2); near(k.clip[2], k.q * 2); });
  c = corners(glows, looking, 3);
  c.forEach(k => assert.deepEqual(k.clip, [2, 2, 2, 1]));
  glows.clear();
  assert.equal(glows.count, 0);
  assert.equal(corners(glows, looking, 0)[0].clip[0], 2, 'cleared');
  for (let i = 0; i < 6; i++) glows.add(GLOW.SPARK, [0, 0, 0]);
  assert.equal(glows.count, 4, 'no more than its room');
});

test('CRAFT turns, sizes and places each corner of each actor, and only its own shape\'s', () => {
  const cast = createCast({ 1: box(2, 2, 2), 2: box(1, 4, 1) }, [{ name: 'BOXES', shape: 1, cap: 3 }, { name: 'ANY', shape: 0, cap: 2 }]);
  const q = turns.about([0, 1, 0], 0.7);
  cast.put('BOXES', [5, 0, 0], { turn: q, size: 2, tint: [0.1, 0.2, 0.3] });
  cast.put('ANY', [0, 3, 0], { shape: 2 });
  const v = cpu(sources.programs.CRAFT, { ...books, SHAPES: cast.passes(sources)[0].books.SHAPES, CAST: cast.book, ...noShadows() }, 'CRAFT');
  const passes = cast.passes(sources);
  v.put({ ...cast.values(), ...cast.held(), VIEW: IDENTITY, ...passes[0].values });
  const shape = shapeTables({ 1: box(2, 2, 2), 2: box(1, 4, 1) });
  for (let k = 0; k < 36; k++) {
    v.L.VERTEX_NO = k; v.L.INSTANCE_NO = 0; v.RUN();
    const p = turns.apply(q, [shape.corners[k * 4], shape.corners[k * 4 + 1], shape.corners[k * 4 + 2]]);
    near(v.L.CLIP_X, 5 + p[0] * 2, 1e-5); near(v.L.CLIP_Y, p[1] * 2, 1e-5); near(v.L.CLIP_Z, p[2] * 2, 1e-5);
    near(v.L.TINT_G, 0.2, 1e-6);
  }
  v.L.INSTANCE_NO = 1; v.L.VERTEX_NO = 0; v.RUN();
  assert.deepEqual([v.L.CLIP_X, v.L.CLIP_W], [2, 1], 'an empty row folds away');
  v.put(passes[1].values);
  v.L.INSTANCE_NO = 0; v.L.VERTEX_NO = 0; v.RUN();
  near(v.L.CLIP_Y, 3 + shape.corners[36 * 4 + 1], 1e-5, 'a block of shape 0 draws each actor\'s own shape');
  v.L.VERTEX_NO = 36; v.RUN();
  assert.equal(v.L.CLIP_X, 2, 'past the end of its own shape, it folds away');
});

test('the cast grows a block that was too small, and says so once', () => {
  const cast = createCast({ 1: box(1, 1, 1) }, [{ name: 'A', shape: 1, cap: 2 }]);
  for (let i = 0; i < 5; i++) cast.put('A', [i, 0, 0]);
  assert.equal(cast.grow(), true);
  assert.ok(cast.blocks[0].cap >= 5);
  cast.clear();
  for (let i = 0; i < 5; i++) assert.equal(cast.put('A', [i, 0, 0]), true);
  assert.equal(cast.grow(), false);
  assert.throws(() => cast.put('B', [0, 0, 0]), /no block called B/);
  assert.throws(() => createCast({ 0: box(1, 1, 1) }, []), /from 1/);
});

test('every face of the yard\'s shapes faces out', () => {
  const t = shapeTables(shapes());
  for (let i = 0; i < t.total; i++) {
    const n = [t.faces[i * 4], t.faces[i * 4 + 1], t.faces[i * 4 + 2]], first = Math.floor(i / 3) * 3;
    const mid = [0, 1, 2].map(c => (t.corners[first * 4 + c] + t.corners[(first + 1) * 4 + c] + t.corners[(first + 2) * 4 + c]) / 3);
    assert.ok(n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] > 0, `face ${Math.floor(i / 3)}`);
  }
});

test('particles fly, fall, fade and are drawn as glows, and a full pool gives up its oldest', () => {
  const p = createParticles({ room: 3, gravity: [0, -10, 0] }), glows = createGlows({ room: 8 });
  p.emit({ at: [0, 0, 0], v: [1, 10, 0], life: 2, size: 0.5, grow: 1, power: 4 });
  for (let i = 0; i < 10; i++) p.step(0.1);
  p.draw(glows);
  const g = glows.values();
  near(g['GLOW-PLACES'][0], 1, 1e-5, 'x');
  assert.ok(Math.abs(g['GLOW-PLACES'][1] - 5) < 0.6, `y ${g['GLOW-PLACES'][1]}`);
  near(g['GLOW-PLACES'][3], 0.75, 1e-5, 'half its life, half as big again');
  near(g['GLOW-INKS'][3], 2, 1e-5, 'half as bright');
  for (let i = 0; i < 5; i++) p.emit({ at: [i, 0, 0], life: 9 });
  assert.equal(p.count, 3);
  for (let i = 0; i < 100; i++) p.step(0.1);
  assert.equal(p.count, 0, 'all gone');
});

test('the sun\'s view puts its box round the centre, and DEPTH and SHADOW agree on what is in the way', () => {
  const sh = createShadows({ size: S, deep: 96 }), v = sh.values({ centre: [2, 0, 1], toward: [0, 1, 0], reach: 10, aspect: 1 });
  const m = v['SUN-VIEW'], at = p => [0, 1, 2, 3].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  near(at([2, 0, 1])[0], 0, 1e-6); near(at([2, 0, 1])[1], 0, 1e-6);
  near(Math.abs(at([12, 0, 1])[0]), 1, 1e-6, 'reach across');
  assert.ok(at([2, 40, 1])[2] < at([2, 0, 1])[2], 'nearer the sun is nearer in its picture');
  // DEPTH writes how near the sun a spot is; SHADOW, at a spot below it, finds it in the way.
  const depth = cpu(sources.programs.DEPTH, books, 'DEPTH');
  depth.put(v);
  Object.assign(depth.L, { SPOT_X: 2, SPOT_Y: 3, SPOT_Z: 1 }); depth.RUN();
  const coarse = depth.L.OUT_R, fine = depth.L.OUT_G;
  near((coarse * 255 + fine) / 255, 3 / 96 + 0.5, 1e-6, 'how near');
  const probe = cpu(card(['IDENTIFICATION DIVISION.', 'PROGRAM-ID. PROBE.', 'DATA DIVISION.', 'WORKING-STORAGE SECTION.', '01 SHADOW-BIAS COMP-1 VALUE 0.0016.',
    'LOCAL-STORAGE SECTION.', 'COPY SHADOWWS.', 'LINKAGE SECTION.', 'COPY SURFACE.', 'COPY SUNLIGHT.', 'COPY SUNPIC.', '01 FRAME.', '   05 SCREEN-W COMP-1.', '   05 SCREEN-H COMP-1.',
    '01 COLOR-OUT.', '   05 OUT-R COMP-1.', '   05 OUT-G COMP-1.', '   05 OUT-B COMP-1.', 'PROCEDURE DIVISION USING SPOT COLOR-OUT.', 'MAIN-LINE.', '    PERFORM FIND-THE-SHADOW', '    MOVE SUN-LIT TO OUT-R',
    '    GOBACK.', 'COPY SHADOW.']), { ...books, ...sh.books() }, 'PROBE');
  const W = 16, sun = new Float32Array(S * S * 3);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) sun.set([coarse, fine, 0], (y * S + x) * 3);
  probe.put({ ...v, SUN: sun, 'SCREEN-W': W, 'SCREEN-H': W, 'SUN-SCALE': 1 });
  const lit = (y, on = 1) => { probe.put({ 'SHADOWS-ON': on }); Object.assign(probe.L, { SPOT_X: 2, SPOT_Y: y, SPOT_Z: 1 }); probe.RUN(); return probe.L.OUT_R; };
  near(lit(0), 0, 1e-6, 'under it, in the shadow');
  near(lit(5), 1, 1e-6, 'above it, in the sun');
  near(lit(0, 0), 1, 1e-6, 'shadows off');
});

test('with the film, every pass draws to PLATE and the film comes last; the lantern and the sky still look as they did', async () => {
  const m = await lantern();
  const plain = createCore(sources, { aspect: () => 16 / 9 }), filmed = createCore(sources, { aspect: () => 16 / 9, film: { size: S } });
  for (const c of [plain, filmed]) light(c, m, { drift: 0 });
  const names = filmed.list([{ name: 'MINE' }, { name: 'HUD', after: true }]).map(p => [p.name, p.to ?? 'SCREEN']);
  assert.deepEqual(names.slice(-9).map(n => n[0]), ['MINE', 'BRIGHT', 'ACROSS', 'DOWN', 'SHRINK', 'WIDE ACROSS', 'WIDE DOWN', 'FINISH', 'HUD']);
  assert.ok(names.slice(0, -8).every(([, to]) => to === 'PLATE'), JSON.stringify(names));
  assert.deepEqual(names.slice(-2).map(n => n[1]), ['SCREEN', 'SCREEN']);
  assert.match(linearLighting(sources.books.LIGHTING), /^ {11}CONTINUE\.$/m);
  assert.throws(() => linearLighting('nothing'), /DEVELOP-THE-FILM/);
  assert.throws(() => linearSky('nothing'), /SKY/);
  // A checkout on Windows ends its lines with CR LF.
  const crlf = t => t.replace(/\n/g, '\r\n');
  assert.match(linearLighting(crlf(sources.books.LIGHTING)), /^ {11}CONTINUE\.$/m);
  assert.equal(linearSky(crlf(sources.programs.SKY)), linearSky(sources.programs.SKY));
  // The sky, put before the film, comes out of FINISH as it was painted.
  const w = 48, h = 27, a = draw(plain, sources, { width: w, height: h, seconds: 1.5 });
  const b = draw(filmed, sources, { width: w, height: h, seconds: 1.5, more: { 'GRAIN-AMOUNT': 0 } });
  let sky = 0, n = 0, warm = 0;
  for (let y = Math.floor(h * 0.85); y < h; y++) for (let x = Math.floor(w * 0.4); x < Math.floor(w * 0.6); x++) { const i = (y * w + x) * 4; sky += Math.abs(a[i + 2] - b[i + 2]); n++; }
  for (let i = 0; i < w * h; i++) if (b[i * 4] > 0.75 && b[i * 4 + 1] > 0.5) warm++;
  assert.ok(sky / n < 0.04, `the sky moved by ${sky / n}`);
  assert.ok(warm > 3, `only ${warm} pixels of lamplight`);
});

test('the reference renderer draws the effects yard: lit, shadowed, glowing and filmed', () => {
  const w = 64, h = 36, frame = (shadows, film = { size: S }) => {
    const core = createCore(sources, { aspect: () => w / h, film, sky: true, ground: false });
    const yard = createYard(core, sources, { shadows, pictureSize: S, glows: 256, sparks: 120, still: true });
    const more = yard.frame(1.25, w / h);
    const pictures = new Map();
    return { color: draw(core, sources, { width: w, height: h, seconds: 1.25, extra: yard.passes(), more: { ...more, ...yard.held() }, pictures }), pictures };
  };
  const lit = frame(true), bare = frame(false);
  const mean = c => { let s = 0; for (let i = 0; i < w * h; i++) s += c[i * 4] + c[i * 4 + 1] + c[i * 4 + 2]; return s / w / h / 3; };
  const plate = lit.pictures.get('PLATE').color;
  let hot = 0; for (let i = 0; i < w * h; i++) if (plate[i * 4] > 1.5) hot++;
  assert.ok(hot > 2, `only ${hot} pixels far brighter than white, for the glow`);
  const glow = lit.pictures.get('GLOW-C').color; let spread = 0; for (let i = 0; i < glow.length / 4; i++) if (glow[i * 4] > 0.002) spread++;
  assert.ok(spread > glow.length / 8, `the glow spread to only ${spread} of ${glow.length / 4} pixels`);
  const sun = lit.pictures.get('SUN').color; let cast = 0; for (let i = 0; i < sun.length / 4; i++) if (sun[i * 4] > 0) cast++;
  assert.ok(cast > 20, `only ${cast} pixels of the sun's picture have something in the way`);
  assert.ok(mean(lit.color) > 0.05 && mean(lit.color) < 0.8, `mean ${mean(lit.color)}`);
  assert.ok(mean(lit.color) < mean(bare.color), `shadows darken the picture: ${mean(lit.color)} against ${mean(bare.color)}`);
  const raw = frame(true, false).color;
  assert.ok(Math.abs(mean(raw) - mean(lit.color)) < 0.25, 'without the film, much the same light');
});
