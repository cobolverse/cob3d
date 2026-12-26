// The benchmark's own models, made from numbers: a quad, a sphere, a box, and
// textures of noise. Each is made once, and handed to both engines from the same
// arrays, so cob3d and three.js draw exactly the same triangles and texels.

/** A flat rectangle in the XY plane, facing +Z, `repeat` times round its textures. */
export function quad(w, h, repeat = 1) {
  const x = w / 2, y = h / 2;
  return {
    positions: [-x, -y, 0, x, -y, 0, x, y, 0, -x, y, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    tangents: [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], uvs: [0, repeat, repeat, repeat, repeat, 0, 0, 0], indices: [0, 1, 2, 0, 2, 3],
  };
}

/** A sphere of `rings` by `segments`: 2 × rings × segments triangles. */
export function sphere(radius, rings, segments) {
  const positions = [], normals = [], tangents = [], uvs = [], indices = [];
  for (let r = 0; r <= rings; r++) {
    const v = r / rings, th = v * Math.PI;
    for (let s = 0; s <= segments; s++) {
      const u = s / segments, ph = u * Math.PI * 2;
      const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), -Math.sin(th) * Math.sin(ph)];
      positions.push(n[0] * radius, n[1] * radius, n[2] * radius); normals.push(...n);
      tangents.push(-Math.sin(ph), 0, -Math.cos(ph), 1); uvs.push(u, v);
    }
  }
  const row = segments + 1;
  for (let r = 0; r < rings; r++) for (let s = 0; s < segments; s++) {
    const a = r * row + s, b = a + row;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { positions, normals, tangents, uvs, indices };
}

/** A box, `size` a side, with its own corners on each face. */
export function box(size) {
  const h = size / 2, out = { positions: [], normals: [], tangents: [], uvs: [], indices: [] };
  const faces = [[[1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 0, 1]], [[0, 1, 0], [1, 0, 0]], [[0, -1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 0]], [[0, 0, -1], [-1, 0, 0]]];
  for (const [n, t] of faces) {
    const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], k = out.positions.length / 3;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      out.positions.push(...[0, 1, 2].map(i => (n[i] + t[i] * su + b[i] * sv) * h));
      out.normals.push(...n); out.tangents.push(...t, 1); out.uvs.push((su + 1) / 2, (1 - sv) / 2);
    }
    out.indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  return out;
}

const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, cell, s) {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell), fx = x / cell - gx, fy = y / cell - gy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(gx, gy, s), b = hash(gx + 1, gy, s), c = hash(gx, gy + 1, s), d = hash(gx + 1, gy + 1, s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const fbm = (x, y, s) => 0.5 * noise(x, y, 64, s) + 0.3 * noise(x, y, 16, s + 1) + 0.2 * noise(x, y, 4, s + 2);

/** Four textures, `size` a side, as RGBA bytes: a base colour, occlusion-roughness-metal,
 *  a normal map and a glow. They are noise, so that no two neighbouring texels are alike. */
export function textures(size, seed = 1) {
  const n = size * size * 4, base = new Uint8Array(n), orm = new Uint8Array(n), bump = new Uint8Array(n), lamp = new Uint8Array(n);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = fbm(x, y, seed + 10);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4, f = fbm(x, y, seed), tile = ((x >> 6) + (y >> 6)) & 1;
    base[i] = 60 + 150 * f + 30 * tile; base[i + 1] = 50 + 120 * fbm(x, y, seed + 3); base[i + 2] = 40 + 100 * f; base[i + 3] = 255;
    orm[i] = 200 + 55 * f; orm[i + 1] = 40 + 200 * fbm(x, y, seed + 5); orm[i + 2] = tile ? 230 : 20; orm[i + 3] = 255;
    const hx = height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size];
    const hy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x];
    const l = Math.hypot(hx * 8, hy * 8, 1);
    bump[i] = 128 + 127 * (-hx * 8 / l); bump[i + 1] = 128 + 127 * (-hy * 8 / l); bump[i + 2] = 128 + 127 / l; bump[i + 3] = 255;
    const g = hash(x >> 5, y >> 5, seed + 7) > 0.92 ? 255 * f : 0;
    lamp[i] = g; lamp[i + 1] = g * 0.6; lamp[i + 2] = g * 0.25; lamp[i + 3] = 255;
  }
  return { size, BASE: base, ORM: orm, BUMP: bump, LAMP: lamp };
}

/** Bytes as cob3d keeps a texture: floats from 0 to 1, as its glTF reader makes them. */
export const asTable = bytes => { const f = new Float32Array(bytes.length); for (let i = 0; i < bytes.length; i++) f[i] = bytes[i] / 255; return f; };

const PLAIN = { BASE: [1, 1, 1, 1], ORM: [1, 1, 1, 1], BUMP: [0.5, 0.5, 1, 1], LAMP: [1, 1, 1, 1] };

/** A model in the form cob3d's glTF reader gives, from parts:
 *  [{ name, parent, move, turn, size, geometry, material }] and materials:
 *  [{ name, color, roughness, metalness, glow, glowStrength, textures }]. Parts are kept in order, and
 *  triangles are grouped by material, as the reader groups them. */
export function cob3dModel(parts, materials) {
  const nodes = parts.map(p => ({ name: p.name, parent: p.parent ?? -1, move: p.move ?? [0, 0, 0], turn: p.turn ?? [0, 0, 0, 1], size: p.size ?? [1, 1, 1], mesh: p.geometry ? 0 : null }));
  const pos = [], nrm = [], tan = [], uv = [], groups = materials.map(() => []);
  let vertexCount = 0;
  parts.forEach((p, ni) => {
    const g = p.geometry;
    if (!g) return;
    const n = g.positions.length / 3, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < n; v++) {
      pos.push(g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2], ni);
      for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], g.positions[v * 3 + c]); hi[c] = Math.max(hi[c], g.positions[v * 3 + c]); }
    }
    for (const v of g.normals) nrm.push(v);
    for (const v of g.tangents) tan.push(v);
    for (const v of g.uvs) uv.push(v);
    nodes[ni].local = { lo, hi };
    for (const i of g.indices) groups[p.material].push(vertexCount + i);
    vertexCount += n;
  });
  const triangles = [], out = [];
  materials.forEach((m, k) => {
    const t = m.textures;
    out.push({
      name: m.name ?? `material ${k}`, firstTriangle: triangles.length / 3, triangleCount: groups[k].length / 3, doubleSided: false,
      factors: { base: [...(m.color ?? [1, 1, 1]), 1], metalness: m.metalness ?? 0, roughness: m.roughness ?? 0.5, emissive: m.glow ?? [0, 0, 0],
        emissiveStrength: m.glowStrength ?? 1, normalScale: 1, occlusionStrength: 1, occlusionInOrm: !!t },
      maps: Object.fromEntries(Object.keys(PLAIN).map(map => [map, t ? { w: t.size, h: t.size, data: t.tables[map], given: true } : { w: 1, h: 1, data: Float32Array.from(PLAIN[map]), given: false }])),
    });
    for (const i of groups[k]) triangles.push(i);
  });
  return { nodes, materials: out, positions: Float32Array.from(pos), normals: Float32Array.from(nrm), tangents: Float32Array.from(tan), uvs: Float32Array.from(uv),
    triangles: Int32Array.from(triangles), vertexCount, triangleCount: triangles.length / 3 };
}
