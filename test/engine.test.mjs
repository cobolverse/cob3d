import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compile } from '../vendor/cobgl/src/cobgl.js';
import { createCore, sceneProgram } from '../src/cob3d.js';
import { meshBook, rangeBook, mapsBook, materialBook } from '../src/books.js';
import { draw } from './reference.mjs';
import { light, hang } from '../demo/lantern.js';
import { sources, lantern } from './load.mjs';

test('every line of COBOL fits in columns 8 to 72', () => {
  const m = { materials: [] };
  const all = { ...sources.programs, ...sources.books };
  for (const [name, text] of Object.entries(all)) text.split('\n').forEach((l, i) => {
    assert.ok(l.length <= 72, `${name} line ${i + 1} is ${l.length} columns`);
    if (l.trim()) assert.ok(/^ {6}[ *]/.test(l), `${name} line ${i + 1} starts in the wrong column`);
  });
});

test('the glTF reader reads the lantern: four nodes, three meshes, one material with four textures', async () => {
  const m = await lantern();
  assert.deepEqual(m.nodes.map(n => [n.name, n.parent]), [['Lantern', -1], ['LanternPole_Body', 0], ['LanternPole_Chain', 0], ['LanternPole_Lantern', 0]]);
  assert.equal(m.vertexCount, 926 + 756 + 2463);
  assert.equal(m.triangleCount, (2616 + 3744 + 9822) / 3);
  assert.equal(m.materials.length, 1);
  assert.deepEqual(Object.entries(m.materials[0].images).filter(([, v]) => v).map(([k]) => k), ['BASE', 'ORM', 'BUMP', 'LAMP']);
  assert.ok(Math.max(...m.triangles) < m.vertexCount);
});

test('every program compiles, for the GPU and for the CPU', async () => {
  const m = await lantern();
  const books = { ...sources.books, MESH: meshBook(m.vertexCount, m.triangleCount), RANGE: rangeBook(0, true), MATERIAL: materialBook(m.materials[0]), MAPS: mapsBook(m.materials[0]) };
  for (const [v, p] of [['MESH', 'LIT'], ['GROUND', 'COBBLES'], [null, 'SKY']]) {
    const vertex = v && compile(sources.programs[v], { books, file: v, memory: true, dials: true });
    const pixel = compile(sources.programs[p], { books, file: p, memory: true, dials: true, ...(vertex ? { from: vertex } : {}) });
    assert.match(pixel.code, /void main/);
    for (const s of [v, p].filter(Boolean)) assert.ok(compile(sources.programs[s], { books, target: 'js', file: s }).code.length > 0);
  }
});

test('materials with textures of the same sizes compile to the same GPU program, and a missing texture is never read', () => {
  const mat = (given, roughness) => ({ name: 'm', factors: { base: [1, 1, 1, 1], metalness: 0, roughness, emissive: [0, 0, 0], emissiveStrength: 1, normalScale: 1, occlusionStrength: 1, occlusionInOrm: false },
    maps: Object.fromEntries(['BASE', 'ORM', 'BUMP', 'LAMP'].map(k => [k, given ? { w: 64, h: 64, given: true } : { w: 1, h: 1, given: false }])) });
  const lit = material => {
    const books = { ...sources.books, MESH: meshBook(100, 50), RANGE: rangeBook(Math.round(material.factors.roughness * 10), true), MATERIAL: materialBook(material), MAPS: mapsBook(material) };
    const vertex = compile(sources.programs.MESH, { books, file: 'MESH', memory: true, dials: true });
    return [vertex.code, compile(sources.programs.LIT, { books, file: 'LIT', memory: true, dials: true, from: vertex }).code];
  };
  const [a, b, plain] = [lit(mat(true, 0.2)), lit(mat(true, 0.9)), lit(mat(false, 0.5))];
  assert.deepEqual(a, b);                                         // the roughness is a dial, not code
  assert.match(a[0], /if \(1 == 1\)/);                           // the corner comes from the list
  assert.match(a[1], /texelFetch\(tex_MAP_BASE/);
  assert.doesNotMatch(plain[1].replace(/if \(0 == 1\) \{[^}]*\}/g, ''), /do_SAMPLE_(BASE|ORM|LAMP)\(\);/);
});

// The scene graph against plain JavaScript matrices.
const mul = (a, b) => Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; return s; });
function trs([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + w * z) * sx, 2 * (x * z - w * y) * sx, 0,
    2 * (x * y - w * z) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + w * x) * sy, 0,
    2 * (x * z + w * y) * sz, 2 * (y * z - w * x) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
}
const q = (axis, deg) => { const l = Math.hypot(...axis), s = Math.sin(deg * Math.PI / 360); return [...axis.map(v => v / l * s), Math.cos(deg * Math.PI / 360)]; };

test('SCENE puts each node where its parents put it, and turns normals by the inverse, turned', () => {
  const core = createCore(sources);
  const nodes = [
    { name: 'C', parent: 2, move: [0, -2, 1], turn: q([1, 0, 0], 30), size: [1, 1, 1] },
    { name: 'A', parent: -1, move: [1, 2, 3], turn: q([0, 1, 0], 90), size: [2, 2, 2] },
    { name: 'B', parent: 1, move: [4, 0, 0], turn: q([1, 1, 0], 45), size: [1, 3, 0.5] },
  ];
  core.setNodes(nodes);
  core.values(0);
  const A = trs(nodes[1].move, nodes[1].turn, nodes[1].size), B = mul(A, trs(nodes[2].move, nodes[2].turn, nodes[2].size)), C = mul(B, trs(nodes[0].move, nodes[0].turn, nodes[0].size));
  const L = core.L, world = k => Array.from({ length: 16 }, (_, i) => [L.WORLD_X, L.WORLD_Y, L.WORLD_Z, L.WORLD_W][i & 3][k * 4 + (i >> 2)]);
  for (const [name, want] of [['A', A], ['B', B], ['C', C]]) world(core.node(name) - 1).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9, `${name}[${i}]: ${v} not ${want[i]}`));
  // A squashed node: its normal matrix times its matrix's top left, turned, is the identity.
  const k = core.node('B') - 1, m = world(k), n = [0, 1, 2].map(c => [L.NORMALS_X[k * 3 + c], L.NORMALS_Y[k * 3 + c], L.NORMALS_Z[k * 3 + c]]);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0; for (let r = 0; r < 3; r++) s += n[i][r] * m[j * 4 + r];
    assert.ok(Math.abs(s - (i === j ? 1 : 0)) < 1e-9, `N^T M [${i}][${j}] = ${s}`);
  }
});

test('the camera looks at what it looks at, from where it says, and the sway swings', () => {
  const core = createCore(sources, { aspect: () => 16 / 9 });
  core.setNodes([{ name: 'P', parent: -1, sway: { axis: [0, 0, 1], degrees: 10, seconds: 2 } }]);
  core.camera({ lookAt: [3, 4, 5], yaw: 30, pitch: 20, distance: 50, now: true, drift: 0 });
  const v = core.values(0.5), L = core.L;
  const clip = [0, 1, 2, 3].map(r => v.VIEW[r] * 3 + v.VIEW[4 + r] * 4 + v.VIEW[8 + r] * 5 + v.VIEW[12 + r]);
  assert.ok(Math.abs(clip[0] / clip[3]) < 1e-6 && Math.abs(clip[1] / clip[3]) < 1e-6, 'the point looked at is in the middle');
  assert.ok(Math.abs(Math.hypot(L.EYE_X - 3, L.EYE_Y - 4, L.EYE_Z - 5) - 50) < 1e-9);
  assert.ok(Math.abs(L.EYE_Y - 4 - 50 * Math.sin(20 * Math.PI / 180)) < 1e-9);
  // At a quarter of the period, the sway is at its widest (plus the small second wave).
  const angle = Math.atan2(L.WORLD_Y[0], L.WORLD_X[0]) * 180 / Math.PI, want = 10 * (1 + 0.18 * Math.sin(5.3 * Math.PI * 0.5 / 2));
  assert.ok(Math.abs(angle - want) < 1e-6, `${angle} not ${want}`);
});

test('a point light goes where its node goes', async () => {
  const core = createCore(sources), m = await lantern();
  light(core, m);
  const v = core.values(0), L = core.L, k = core.node('LanternPole_Lantern') - 1;
  const at = [0, 1, 2].map(i => [L.WORLD_X, L.WORLD_Y, L.WORLD_Z][i][k * 4 + 3] + [L.WORLD_X, L.WORLD_Y, L.WORLD_Z][i][k * 4 + 1] * -0.4);
  assert.deepEqual([...v['LIGHT-PLACES'].slice(0, 3)].map(x => +x.toFixed(4)), at.map(x => +x.toFixed(4)));
  assert.equal(v['LIGHT-PLACES'][3], 2);
  assert.equal(v['LIGHTS-ON'], 3);
  assert.ok(hang(m).some(n => n.name === 'Hook'));
});

test('the reference renderer draws the lantern lit, from COBOL alone', async () => {
  const core = createCore(sources, { aspect: () => 16 / 9 }), m = await lantern(8);
  light(core, m, { drift: 0 });
  const w = 64, h = 36, c = draw(core, sources, { width: w, height: h, seconds: 1.5 });
  assert.ok(c.every(Number.isFinite));
  const lum = i => c[i * 4] + c[i * 4 + 1] + c[i * 4 + 2], all = Array.from({ length: w * h }, (_, i) => lum(i));
  assert.ok(Math.max(...all) > 1.5 && Math.min(...all) < 0.6, `brightest ${Math.max(...all)}, darkest ${Math.min(...all)}`);
  assert.ok(new Set(all.map(x => x.toFixed(2))).size > 40, 'more than a flat picture');
});
