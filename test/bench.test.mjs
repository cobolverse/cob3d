// The benchmark's statistics and its models, in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, ratio, medianInterval, regressed, quantile } from '../bench/stats.js';
import { quad, sphere, box, textures, asTable, cob3dModel } from '../bench/synth.js';

test('the median and its interval', () => {
  const s = summarize([5, 1, 4, 2, 3]);
  assert.equal(s.median, 3); assert.equal(s.min, 1); assert.equal(s.max, 5); assert.equal(s.n, 5);
  assert.ok(s.ci[0] <= 3 && s.ci[1] >= 3);
  const many = Array.from({ length: 400 }, (_, i) => 10 + (i % 7));
  const [lo, hi] = medianInterval(many);
  assert.ok(lo >= 12 && hi <= 14, `${lo} ${hi}`);
  assert.equal(quantile(Float64Array.of(0, 10), 0.25), 2.5);
});

test('a ratio of two medians, and when it counts as slower', () => {
  const a = Array.from({ length: 200 }, (_, i) => 20 + (i % 5)), b = Array.from({ length: 200 }, (_, i) => 10 + (i % 3));
  const r = ratio(a, b);
  assert.ok(Math.abs(r.value - 22 / 11) < 1e-9);
  assert.ok(r.ci[0] <= r.value && r.ci[1] >= r.value);
  assert.equal(regressed(r, r), false);
  assert.equal(regressed({ value: 3, ci: [2.9, 3.1] }, { value: 2, ci: [1.9, 2.1] }), true);
  assert.equal(regressed({ value: 2.2, ci: [2.1, 2.3] }, { value: 2, ci: [1.9, 2.1] }), false);
});

test('the models: counts, and triangles grouped by material', () => {
  assert.equal(sphere(1, 8, 16).indices.length / 3, 2 * 8 * 16);
  assert.equal(box(1).indices.length / 3, 12);
  assert.equal(quad(2, 1).positions.length, 12);
  const m = cob3dModel([{ name: 'a', geometry: box(1), material: 1 }, { name: 'b', geometry: quad(1, 1), material: 0, move: [1, 0, 0] }], [{}, {}]);
  assert.equal(m.triangleCount, 14); assert.equal(m.vertexCount, 28);
  assert.equal(m.materials[0].triangleCount, 2); assert.equal(m.materials[1].firstTriangle, 2);
  assert.equal(m.positions[3], 0); assert.equal(m.positions[24 * 4 + 3], 1);   // the node each corner belongs to
  assert.ok(m.triangles.slice(0, 6).every(i => i >= 24));                        // the quad's triangles come first
  assert.deepEqual(m.nodes[1].local, { lo: [-0.5, -0.5, 0], hi: [0.5, 0.5, 0] });
});

test('textures are bytes, and cob3d gets them as n/255', () => {
  const t = textures(16);
  for (const k of ['BASE', 'ORM', 'BUMP', 'LAMP']) assert.equal(t[k].length, 16 * 16 * 4);
  const f = asTable(t.BASE);
  assert.equal(f[0], Math.fround(t.BASE[0] / 255));
});

test('a model of a quarter of a million triangles', () => {
  const m = cob3dModel([{ name: 'ball', geometry: sphere(1, 256, 512), material: 0 }], [{}]);
  assert.equal(m.triangleCount, 262144);
  assert.equal(m.vertexCount, 257 * 513);
});

test('a texture has its smaller copies beside it, each the average of four texels', async () => {
  const { mipChain, texelRates } = await import('../src/mips.js');
  const w = 8, h = 4, data = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([((i % w) * 30) / 255, (Math.floor(i / w) * 60) / 255, 1, 1], i * 4);
  const m = mipChain({ w, h, data });
  assert.equal(m.levels, 3); assert.equal(m.wide, 12);
  const at = (x, y) => Array.from(m.data.slice((y * m.wide + x) * 4, (y * m.wide + x) * 4 + 2), v => Math.round(v * 255));
  assert.deepEqual(at(3, 2), [90, 120]);                 // the full size, as it was
  assert.deepEqual(at(8, 0), [15, 30]);                  // half size, from x 8, y 0
  assert.deepEqual(at(9, 1), [75, 150]);
  assert.deepEqual(at(8, 2), [45, 90]);                  // a quarter, below it
  assert.equal(mipChain({ w: 3, h: 2, data: new Float32Array(24) }).levels, 1);
  // A 2-unit square with the texture once across it: half a texture unit for each unit.
  const rates = texelRates([0, 0, 0, 1, 2, 0, 0, 1, 2, 2, 0, 1, 0, 2, 0, 1], [0, 0, 1, 0, 1, 1, 0, 1], [0, 1, 2, 0, 2, 3]);
  for (const r of rates) assert.ok(Math.abs(r - 0.5) < 1e-6);
});
