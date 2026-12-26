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
