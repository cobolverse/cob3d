// A reference renderer: the same COBOL, compiled to JavaScript, drawing the same
// frame with no GPU. A triangle at a time, clipped at the near plane, with a
// depth buffer, and the pixel program CALLed once for each pixel. It is slow,
// and it is the answer the GPU's picture is held to.
import { compile } from '../vendor/cobgl/src/cobgl.js';

const under = s => s.replace(/-/g, '_');

/** Compile one program for the CPU. `put(values)` fills its LINKAGE by COBOL name; tables are interleaved as the GPU has them. */
export function cpu(source, books, file) {
  const made = compile(source, { target: 'js', books, file }), { L, RUN } = new Function(made.code)();
  const tables = new Map(made.linkage.filter(r => r.fields.some(f => f.dims?.length)).map(r => [r.name, r.fields]));
  const seen = new WeakMap();
  function put(values) {
    for (const [name, given] of Object.entries(values)) {
      const v = given?.data ?? given, mark = given?.data ? `${given.version}` : v;
      if (tables.has(name)) {
        if (seen.get(L) === undefined) seen.set(L, new Map());
        const done = seen.get(L);
        if (done.get(name) === mark) continue;
        const fields = tables.get(name), k = fields.length;
        fields.forEach((f, j) => { const key = under(f.name), n = L[key].length, a = new Float64Array(n); for (let i = 0; i < n && i * k + j < v.length; i++) a[i] = v[i * k + j]; L[key] = a; });
        done.set(name, mark);
      } else if (under(name) in L) L[under(name)] = v;
    }
  }
  return { L, RUN, put, made };
}

/** Draw the core's passes (and `extra`, the page's own) at w by h, with `more` values. Each pass draws to its
 *  picture (`to`, at `scale` of the screen), as the stage does, and a program that reads a picture by name reads
 *  what was drawn there. Returns the screen as RGBA floats, bottom row first, as a GPU reads them; `pictures`
 *  has the rest. */
export function draw(core, sources, { width = 160, height = 90, seconds = 1, extra = [], more = {}, pictures = new Map() } = {}) {
  const values = { ...core.values(seconds), ...core.tables, ...more };
  const picture = (name, scale = 1) => {
    if (!pictures.has(name)) {
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      const color = new Float32Array(w * h * 4);
      for (let i = 3; i < color.length; i += 4) color[i] = 1;
      pictures.set(name, { w, h, color, depth: new Float32Array(w * h).fill(Infinity), version: 0 });
    }
    return pictures.get(name);
  };
  // A picture, laid out as a program's table of it is: rows and columns as it declares them.
  const packed = new Map();
  function pictureTables(prog) {
    const out = {};
    for (const r of prog.made.linkage) {
      const pic = pictures.get(r.name), dims = r.fields[0]?.dims;
      if (!pic || dims?.length !== 2) continue;
      const key = `${r.name} ${dims} ${r.fields.length} ${pic.version}`;
      if (!packed.has(key)) {
        const [rows, cols] = dims, k = r.fields.length, a = new Float32Array(rows * cols * k);
        for (let y = 0; y < Math.min(rows, pic.h); y++) for (let x = 0; x < Math.min(cols, pic.w); x++) for (let j = 0; j < k; j++) a[(y * cols + x) * k + j] = pic.color[(y * pic.w + x) * 4 + j];
        packed.set(key, a);
      }
      out[r.name] = packed.get(key);
    }
    return out;
  }
  const list = core.list(extra), times = n => (typeof n === 'function' ? n() : n);
  for (const pass of list) pass.ready?.(values);
  for (const pass of list) {
    const target = picture((pass.to ?? 'SCREEN').toUpperCase(), pass.scale ?? 1), { w, h, color, depth } = target;
    const books = { ...sources.books, ...core.books, ...pass.books };
    const own = { ...values, ...pass.values, 'SCREEN-W': w, 'SCREEN-H': h };
    const pixel = cpu(pass.pixel, books, pass.file);
    pixel.put({ ...own, ...pictureTables(pixel) });
    const put = (i, out) => {
      if (pass.blend === 'add') { color[i * 4] += out[0]; color[i * 4 + 1] += out[1]; color[i * 4 + 2] += out[2]; }
      else if (pass.blend === 'over') for (let c = 0; c < 3; c++) color[i * 4 + c] += (out[c] - color[i * 4 + c]) * out[3];
      else { color[i * 4] = out[0]; color[i * 4 + 1] = out[1]; color[i * 4 + 2] = out[2]; }
    };
    const shade = () => [pixel.L.OUT_R, pixel.L.OUT_G, pixel.L.OUT_B, pixel.L.OUT_A ?? 1];
    if (!pass.vertex) {                                            // a pass over the whole picture
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { pixel.L.PIXEL_X = x + 0.5; pixel.L.PIXEL_Y = y + 0.5; pixel.RUN(); put(y * w + x, shade()); }
      target.version++;
      continue;
    }
    const vertex = cpu(pass.vertex, books, pass.vertexFile);
    vertex.put({ ...own, ...pictureTables(vertex) });
    const outs = vertex.made.linkage.filter(r => r.name !== 'VERTEX' && r.fields.every(f => !f.dims?.length) && pixel.made.linkage.some(p => p.name === r.name)).flatMap(r => r.fields.map(f => under(f.name)));
    const clip = ['CLIP_X', 'CLIP_Y', 'CLIP_Z', 'CLIP_W'];
    // With a list of corners, as the GPU draws it, VERTEX-NO is each number in the list.
    const corner = k => { vertex.L.VERTEX_NO = pass.indices ? pass.indices[(pass.first ?? 0) + k] : k; vertex.RUN(); return { c: clip.map(k => vertex.L[k]), v: outs.map(k => vertex.L[k]) }; };
    for (let n = 0; n < (times(pass.instances) ?? 1); n++) {
      vertex.L.INSTANCE_NO = n;
      for (let t = 0; t + 2 < times(pass.count); t += 3) {
        let poly = [corner(t), corner(t + 1), corner(t + 2)];
        poly = nearClip(poly);
        if (poly.length < 3) continue;
        const scr = poly.map(p => ({ x: (p.c[0] / p.c[3] * 0.5 + 0.5) * w, y: (p.c[1] / p.c[3] * 0.5 + 0.5) * h, z: p.c[2] / p.c[3], iw: 1 / p.c[3], v: p.v }));
        for (let k = 1; k + 1 < scr.length; k++) raster(scr[0], scr[k], scr[k + 1]);
      }
    }
    target.version++;
    function raster(a, b, c) {
      const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
      if (!(Math.abs(area) > 1e-9) || (pass.cull === 'back' && area < 0) || (pass.cull === 'front' && area > 0)) return;
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))), x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
      const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))), y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const wa = ((b.x - px) * (c.y - py) - (c.x - px) * (b.y - py)) / area, wb = ((c.x - px) * (a.y - py) - (a.x - px) * (c.y - py)) / area, wc = 1 - wa - wb;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const z = wa * a.z + wb * b.z + wc * c.z, i = y * w + x;
        if (z < -1 || z > 1) continue;
        if (pass.depth && z > depth[i]) continue;
        const iw = wa * a.iw + wb * b.iw + wc * c.iw;
        outs.forEach((k, j) => { pixel.L[k] = (wa * a.v[j] * a.iw + wb * b.v[j] * b.iw + wc * c.v[j] * c.iw) / iw; });
        pixel.L.PIXEL_X = px; pixel.L.PIXEL_Y = py; pixel.RUN();
        if (pass.depth && pass.depth !== 'test') depth[i] = z;
        put(i, shade());
      }
    }
  }
  return picture('SCREEN').color;
}

// Cut a polygon where it crosses the near plane, z = -w.
function nearClip(poly) {
  const d = p => p.c[2] + p.c[3], out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = d(a), db = d(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db), mix = (p, q) => p.map((v, k) => v + (q[k] - v) * t); out.push({ c: mix(a.c, b.c), v: mix(a.v, b.v) }); }
  }
  return out;
}
