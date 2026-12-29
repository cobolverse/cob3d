// node site/check.mjs _site
// Opens the built site in Chrome on its software GPU (SwiftShader), as CI has no
// graphics card, and fails on any script error, failed request or failed step.
// It also draws one frame on the GPU and the same frame with the reference
// renderer (the same COBOL, compiled to JavaScript), and holds one to the other.
// ONLY=regexp visits only the pages whose name it matches. SHOTS=dir keeps screenshots, and race.json, the race against three.js. ANGLE=d3d11-warp draws
// through ANGLE's Direct3D 11 backend instead (Windows only), MUST_BE=text fails unless the
// renderer's name has it, and CHROME=path uses that Chrome.
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, extname, normalize } from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url), dir = process.argv[2] || '_site', SHOTS = process.env.SHOTS || 'shots';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.cob': 'text/plain', '.cpy': 'text/plain', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.json': 'application/json' };
let chromium, options = {};
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('playwright-core')); options = { channel: 'chrome' }; }
await mkdir(SHOTS, { recursive: true });
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let body;
  try { body = await readFile(join(dir, normalize(path))); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const angle = process.env.ANGLE || 'swiftshader', slow = angle !== 'swiftshader', soft = angle === 'swiftshader' ? 'software GPU' : `ANGLE ${angle}`;
const browser = await chromium.launch({ ...options, ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--use-gl=angle', `--use-angle=${angle}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const notes = [];
let failed = 0;

// A screenshot, small, into the log too, for anyone who can read the log and not the artifacts.
// A page whose loop can rest does so meanwhile, with the frames it asked for drawn: queued on a slow software GPU,
// they can leave Chrome no turn to take the picture.
async function show(page, name) {
  const rested = await page.evaluate(() => {
    const loop = (window.system ?? window.stockroom)?.loop; if (!loop?.running) return false;
    loop.stop(); window.cob3d.stage.read(); return true;
  });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  const jpeg = process.env.LOG_SHOTS && await page.screenshot({ type: 'jpeg', quality: 55, scale: 'css' });
  if (rested) await page.evaluate(() => (window.system ?? window.stockroom).loop.start());
  if (!jpeg) return;
  console.log(`::group::${name}.jpg`); console.log(`SHOT ${name} ${jpeg.toString('base64')}`); console.log('::endgroup::');
}

async function visit(name, viewport, path, steps) {
  if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) return;
  const page = await browser.newPage({ viewport }), problems = [];
  page.on('pageerror', e => problems.push(`script error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); else if (process.env.VERBOSE) console.log(`  [${name}] ${m.text()}`); });
  page.on('response', r => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  try {
    await page.goto(url + path);
    await steps(page);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    assert.ok(!wide, 'the page scrolls sideways');
    assert.deepEqual(problems, []);
    console.log(`ok ${name}`);
  } catch (e) {
    failed++; console.log(`not ok ${name}: ${e.message}`); for (const p of problems) console.log(`  ${p}`);
    await page.screenshot({ path: join(SHOTS, `${name}-failed.png`) }).catch(() => {});
  }
  await page.close();
}

const loaded = page => page.waitForFunction(() => window.cob3d || window.cob3dError || document.querySelector('#said.bad'), null, { timeout: slow ? 600_000 : 180_000 })
  .then(async () => {
    const bad = await page.evaluate(() => window.cob3dError ?? null); if (bad) throw new Error(bad);
    if (!process.env.MUST_BE) return;
    const renderer = await page.evaluate(() => { const gl = window.cob3d.gl, d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); });
    if (!new RegExp(process.env.MUST_BE, 'i').test(renderer)) throw new Error(`Chrome drew with ${renderer}, not ${process.env.MUST_BE}`);
  });

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  await visit(`cob3d on a ${name}`, viewport, 'index.html', async page => {
    await loaded(page);
    await page.waitForTimeout(2500);
    await show(page, `cob3d-${name}`);
    const look = await page.evaluate(() => {
      window.cob3d.frame();                                       // the canvas is read in the same task as its frame
      const px = window.cob3d.stage.read(), n = px.length / 4;
      let sum = 0, warm = 0;
      for (let i = 0; i < n; i++) { const [r, g, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]; sum += r + g + b; if (r > 0.75 && g > 0.5 && b < r * 0.8) warm++; }
      return { mean: sum / n / 3, warm, said: document.getElementById('said').textContent, meter: document.getElementById('meter').textContent };
    });
    notes.push(`${name}: ${look.said} Meter: ${look.meter}`);
    assert.ok(look.mean > 0.03 && look.mean < 0.7, `the picture's mean brightness is ${look.mean}`);
    assert.ok(look.warm > 20, `only ${look.warm} pixels of lamplight`);
    if (name === 'desktop') {
      await page.click('#toggle');
      await page.click('.tab[data-tab="cobol"]');
      await page.getByRole('button', { name: 'LIGHTING.cpy' }).click();
      assert.match(await page.textContent('#code'), /SHINE-ONE-LIGHT/);
      await page.click('.tab[data-tab="dials"]');
      const dial = page.locator('#dials input').first();
      await dial.fill(await dial.getAttribute('max'));
      await page.waitForTimeout(500);
      await show(page, 'cob3d-desk');
    }
  });
}

await visit('the GPU draws what the reference renderer draws', { width: 800, height: 600 }, 'index.html?still', async page => {
  await loaded(page);
  const got = await page.evaluate(async () => {
    const { createEngine, createCore, loadGLTF, loadSources } = await import('./src/cob3d.js');
    const { draw } = await import('./test/reference.mjs').catch(() => import('./demo/reference.mjs'));
    const { light } = await import('./demo/lantern.js');
    const sources = await loadSources(new URL('./cobol/', location.href)), w = 120, h = 68;
    const model = await loadGLTF('./models/Lantern.glb', { textureSize: 128 });
    const canvas = document.createElement('canvas'), engine = await createEngine(canvas, { sources, size: [w, h], ground: false, direct: false });
    light(engine, model, { drift: 0 }); engine.build(); engine.frame(1.5);
    const gpu = engine.stage.read();
    const core = createCore(sources, { aspect: () => w / h, ground: false }); light(core, model, { drift: 0 });
    const cpu = draw(core, sources, { width: w, height: h, seconds: 1.5 });
    const diffs = []; for (let i = 0; i < w * h; i++) diffs.push(Math.max(...[0, 1, 2].map(c => Math.abs(Math.min(1, gpu[i * 4 + c]) - Math.min(1, cpu[i * 4 + c])))));
    diffs.sort((a, b) => a - b);
    return { mean: diffs.reduce((a, b) => a + b, 0) / diffs.length, p95: diffs[Math.floor(diffs.length * 0.95)], worst: diffs.at(-1) };
  });
  notes.push(`GPU against the reference renderer, the lantern and the sky, 120 by 68: mean difference ${got.mean.toFixed(4)}, 95% within ${got.p95.toFixed(4)}, worst ${got.worst.toFixed(3)}.`);
  assert.ok(got.mean < 0.01 && got.p95 < 0.04, JSON.stringify(got));
});

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  await visit(`the effects on a ${name}`, viewport, 'effects.html', async page => {
    await loaded(page);
    await page.waitForTimeout(slow ? 8000 : 2500);
    await show(page, `effects-${name}`);
    const look = await page.evaluate(() => {
      const more = window.yard.frame(2); window.cob3d.frame(2, more);
      const px = window.cob3d.stage.read(), n = px.length / 4;
      let sum = 0, hot = 0, warm = 0;
      for (let i = 0; i < n; i++) { const [r, g, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]]; sum += r + g + b; if (r > 0.97 && g > 0.9) hot++; if (r > 0.6 && g > 0.3 && b < r * 0.7) warm++; }
      return { mean: sum / n / 3, hot, warm, n, said: document.getElementById('said').textContent, meter: document.getElementById('meter').textContent };
    });
    notes.push(`effects on a ${name}: ${look.said} Meter: ${look.meter}`);
    assert.ok(look.mean > 0.03 && look.mean < 0.7, `the picture's mean brightness is ${look.mean}`);
    assert.ok(look.hot > 10, `only ${look.hot} pixels of glow white`);
    assert.ok(look.warm > look.n * 0.002, `only ${look.warm} pixels of warm light`);
    if (name === 'desktop') {
      await page.click('#toggle');
      await page.click('.tab[data-tab="cobol"]');
      await page.getByRole('button', { name: 'FILM.cpy' }).click();
      assert.match(await page.textContent('#code'), /ADD-THE-WIDE-GLOW/);
      await page.click('.tab[data-tab="dials"]');
      assert.ok(await page.locator('#dials input').count() > 8, 'the dials');
    }
  });
}
for (const page of ['effects.html?film=0', 'effects.html?shadows=0', 'index.html?film']) {
  await visit(`${page} draws`, { width: 960, height: 600 }, page, async p => {
    await loaded(p);
    await p.waitForTimeout(slow ? 6000 : 2000);
    await show(p, page.replace(/\W+/g, '-'));
  });
}

await visit('the GPU draws the effects as the reference renderer does', { width: 800, height: 600 }, 'effects.html?still', async page => {
  await loaded(page);
  const got = await page.evaluate(async () => {
    const { createEngine, createCore, loadSources } = await import('./src/cob3d.js');
    const { draw } = await import('./test/reference.mjs');
    const { createYard } = await import('./demo/effects.js');
    const sources = await loadSources(new URL('./cobol/', location.href)), w = 128, h = 72, S = 128, at = 1.25;
    const canvas = document.createElement('canvas'), engine = await createEngine(canvas, { sources, size: [w, h], ground: false, direct: false, film: { size: S } });
    const yard = createYard(engine, sources, { pictureSize: S, glows: 256, sparks: 120, still: true });
    const more = yard.frame(at, w / h);
    engine.stage.hold(yard.held()); engine.build(yard.passes());
    for (const d of ['GRAIN-AMOUNT']) engine.stage.turn(d, 0);
    engine.frame(at, more);
    const gpu = engine.stage.read();
    const core = createCore(sources, { aspect: () => w / h, ground: false, film: { size: S } });
    const cyard = createYard(core, sources, { pictureSize: S, glows: 256, sparks: 120, still: true });
    const cmore = cyard.frame(at, w / h);
    // The reference renderer has no dials: it draws FINISH with no grain, as the GPU now does.
    const still = { ...sources, programs: { ...sources.programs, FINISH: sources.programs.FINISH.replace(/(GRAIN-AMOUNT +COMP-1 VALUE )[\d.]*\d/, '$10') } };
    const cpu = draw(core, still, { width: w, height: h, seconds: at, extra: cyard.passes().map(p => p), more: { ...cmore, ...cyard.held() } });
    const diffs = []; for (let i = 0; i < w * h; i++) diffs.push(Math.max(...[0, 1, 2].map(c => Math.abs(Math.min(1, gpu[i * 4 + c]) - Math.min(1, cpu[i * 4 + c])))));
    diffs.sort((a, b) => a - b);
    return { mean: diffs.reduce((a, b) => a + b, 0) / diffs.length, p95: diffs[Math.floor(diffs.length * 0.95)], worst: diffs.at(-1) };
  });
  notes.push(`GPU against the reference renderer, the effects yard (film, shadows, glows, cast), 128 by 72: mean difference ${got.mean.toFixed(4)}, 95% within ${got.p95.toFixed(4)}, worst ${got.worst.toFixed(3)}.`);
  assert.ok(got.mean < 0.02 && got.p95 < 0.06, JSON.stringify(got));
});

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  await visit(`the star system on a ${name}`, viewport, 'system.html', async page => {
    await loaded(page);
    await page.waitForFunction(() => window.system.ink.at(1, 1) === null && window.system.system.where.size > 8);
    const wait = slow ? 60_000 : 20_000, selected = id => page.waitForFunction(id => window.system.selected === id, id, { timeout: wait });
    // A press and its release can land in one slow frame, or in two: both are a click.
    const click = async ([x, y]) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); };
    const region = id => page.evaluate(id => { const { ink } = window.system, [w, h] = window.cob3d.size; for (let y = 4; y < h; y += 6) for (let x = 4; x < w; x += 6) if (ink.at(x, y) === id) return [x + 5, y + 5]; return null; }, id);
    // The sun, where the camera's own numbers put it.
    await click(await page.evaluate(() => { const p = window.cob3d.pin([0, 0, 0]); return [p.x, p.y]; }));
    await selected('SOL');
    // A planet on the map, which the overlay drew.
    await click(await region('AT OCCURS')); await selected('OCCURS');
    // The panel is over the scene: a click there is the panel's, and the camera isn't turned by a drag from it.
    const panel = await region('PANEL'), yaw = await page.evaluate(() => { window.cob3d.L.CAMERA_DRIFT = 0; return window.cob3d.L.WANT_YAW; });
    await page.mouse.move(...panel); await page.waitForTimeout(300); await page.mouse.down(); await page.waitForTimeout(300); await page.mouse.move(panel[0] + 60, panel[1] + 5); await page.waitForTimeout(300); await page.mouse.up();
    assert.equal(await page.evaluate(() => window.cob3d.L.WANT_YAW), yaw, 'a drag on the panel turned the camera');
    assert.equal(await page.evaluate(() => window.system.selected), 'OCCURS');
    await page.waitForTimeout(slow ? 8000 : 3000);
    await show(page, `system-${name}`);
    const look = await page.evaluate(() => {
      const s = window.system; s.loop.stop(); s.draw({ seconds: 9, step: 0 });
      const px = window.cob3d.stage.read(), n = px.length / 4; let sum = 0, bright = 0;
      for (let i = 0; i < n; i++) { const v = px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]; sum += v; if (v > 1.5) bright++; }
      s.loop.start();
      return { mean: sum / n / 3, bright, n };
    });
    assert.ok(look.mean > 0.01 && look.mean < 0.7, `the picture's mean brightness is ${look.mean}`);
    assert.ok(look.bright > look.n * 0.002, `only ${look.bright} bright pixels`);
    // Flying: the button, then a key.
    await click(await region('FLY')); await page.waitForFunction(() => window.system.controls.kind === 'fly', null, { timeout: wait });
    const from = await page.evaluate(() => { const L = window.cob3d.L; return [L.EYE_X, L.EYE_Y, L.EYE_Z]; });
    await page.keyboard.down('KeyW');
    await page.waitForFunction(a => { const L = window.cob3d.L; return Math.hypot(L.EYE_X - a[0], L.EYE_Y - a[1], L.EYE_Z - a[2]) > 0.5; }, from, { timeout: wait });
    await page.keyboard.up('KeyW');
    await page.keyboard.press('Escape'); await selected(null);
    notes.push(`the star system on a ${name}: the sun and a planet picked, the panel kept its press, and W flew.`);
  });
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  await visit(`the stockroom on a ${name}`, viewport, 'stockroom.html', async page => {
    await loaded(page);
    const wait = slow ? 120_000 : 40_000, until = (f, a) => page.waitForFunction(f, a, { timeout: wait });
    const click = async ([x, y]) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); };
    const region = id => page.evaluate(id => { const { ink } = window.stockroom, [w, h] = window.cob3d.size; for (let y = 4; y < h; y += 6) for (let x = 4; x < w; x += 6) if (ink.at(x, y) === id) return [x + 5, y + 5]; return null; }, id);
    await until(() => window.stockroom.ink.at(1, 1) === null && window.stockroom.room.total === 12288);
    // A carton in the open, found by asking for every spot; the page is asked for the same one by a click.
    await page.evaluate(() => { window.cob3d.L.CAMERA_DRIFT = 0; }); await page.waitForTimeout(slow ? 3000 : 800);
    await show(page, `stockroom-${name}`);
    const spot = await page.evaluate(() => {
      const { room, ink } = window.stockroom, e = window.cob3d, [w, h] = e.size;
      for (let y = h * 0.45; y < h * 0.9; y += 7) for (let x = w * 0.3; x < w * 0.9; x += 7) {
        if (ink.at(x, y) !== null) continue;
        const rows = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].map(([a, b]) => { const p = e.pick([room.steel, room.cartons], x + a, y + b); return p?.of === room.cartons ? p.row : -1; });
        if (rows[0] >= 0 && rows.every(r => r === rows[0])) return { x, y, row: rows[0] };
      }
      return null;
    });
    assert.ok(spot, 'no carton in the open');
    await click([spot.x, spot.y]);
    await until(row => window.stockroom.chosen === row, spot.row);
    await until(() => window.stockroom.out > 0.98);
    await page.waitForTimeout(slow ? 6000 : 2500);
    await show(page, `stockroom-${name}-glass`);
    // An item, by its button: every other carton turns clear, in one draw sorted by COBOL.
    await click(await region('WANT 4'));
    await until(() => window.stockroom.wanted === 4 && window.stockroom.chosen === null && window.stockroom.clear > 0.9);
    await page.waitForTimeout(slow ? 6000 : 2500);
    await show(page, `stockroom-${name}-found`);
    const look = await page.evaluate(() => {
      const s = window.stockroom, e = window.cob3d, px1 = new Uint8Array(4); s.loop.stop();
      const time = f => { const t = performance.now(); f(); e.gl.readPixels(0, 0, 1, 1, e.gl.RGBA, e.gl.UNSIGNED_BYTE, px1); return performance.now() - t; };
      let c = 50; const ms = Math.min(...[0, 1, 2].map(() => time(() => s.draw({ seconds: c++, step: 0 }))));
      const px = e.stage.read(), n = px.length / 4; let sum = 0; for (let i = 0; i < n; i++) sum += px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2];
      const t = performance.now(); for (let i = 0; i < 20; i++) e.pick(s.room.cartons, 200 + i, 300); const picked = (performance.now() - t) / 20;
      return { mean: sum / n / 3, error: e.gl.getError(), ms, picked, said: document.getElementById('said').textContent };
    });
    notes.push(`the stockroom on a ${name}: ${look.said} ${look.ms.toFixed(0)} ms a frame, ${look.picked.toFixed(2)} ms to ask 12,288 cartons what the pointer is on.`);
    assert.match(look.said, /^Vacuum tubes: [\d,]+ pieces in [\d,]+ cartons\.$/);
    assert.equal(look.error, 0);
    assert.ok(look.mean > 0.02 && look.mean < 0.7, `the picture's mean brightness is ${look.mean}`);
  });
}

await visit('the GPU draws the stockroom as the reference renderer does', { width: 800, height: 600 }, 'stockroom.html?still', async page => {
  await loaded(page);
  const got = await page.evaluate(async () => {
    const { createEngine, createCore, createFont, loadSources } = await import('./src/cob3d.js'), { draw } = await import('./test/reference.mjs'), { createStockroom, loadStockroom } = await import('./demo/stockroom.js');
    const sources = await loadSources(new URL('./cobol/', location.href)), own = await loadStockroom(new URL('./demo/cob/', location.href)), w = 128, h = 72, out = {};
    const font = createFont({ family: 'Mono, monospace', weight: 700, em: 40 }), canvas = document.createElement('canvas');
    // A carton out and clear with its goods in it, then an item found among clear ones; then near, to read what is printed.
    for (const [name, look, state] of [['glass', { lookAt: [0, 2, 2], distance: 9, yaw: 25, pitch: 18 }, { chosen: 293, out: 1 }], ['found', { lookAt: [0, 2, 0], distance: 13, yaw: 30, pitch: 22 }, { wanted: 2, clear: 0.9 }], ['label', { lookAt: [0.5, 2.3, 3.4], distance: 2.2, yaw: 10, pitch: 5 }, {}]]) {
      const make = c => { c.camera({ ...look, fov: 42, near: 0.1, far: 300, drift: 0, now: true }); const room = createStockroom(c, sources, own, font, { racks: 2, bays: 16 }); room.light(); return room; };
      const engine = window.gpu ??= await createEngine(canvas, { sources, size: [w, h], ground: false, sky: false, direct: false }), a = make(engine), more = a.frame(0, state);
      engine.build(a.passes()); engine.frame(1, more);
      const gpu = engine.stage.read(), core = createCore(sources, { aspect: () => w / h, ground: false, sky: false }), b = make(core);
      const cpu = draw(core, sources, { width: w, height: h, seconds: 1, extra: b.passes(), more: b.frame(0, state) });
      const diffs = []; let lit = 0; for (let i = 0; i < w * h; i++) { diffs.push(Math.max(...[0, 1, 2].map(c => Math.abs(Math.min(1, gpu[i * 4 + c]) - Math.min(1, cpu[i * 4 + c]))))); if (cpu[i * 4] > 0.05) lit++; }
      diffs.sort((x, y) => x - y);
      out[name] = { mean: diffs.reduce((x, y) => x + y, 0) / diffs.length, p95: diffs[Math.floor(diffs.length * 0.95)], worst: diffs.at(-1), lit: lit / diffs.length };
    }
    return out;
  });
  for (const [name, d] of Object.entries(got)) {
    notes.push(`GPU against the reference renderer, the stockroom (${name}), 128 by 72: mean difference ${d.mean.toFixed(4)}, 95% within ${d.p95.toFixed(4)}, worst ${d.worst.toFixed(3)}.`);
    assert.ok(d.mean < 0.02 && d.p95 < 0.06 && d.lit > 0.2, `${name}: ${JSON.stringify(d)}`);
  }
});

await visit('three.js draws the same scene', { width: 1280, height: 800 }, 'three.html', async page => {
  await page.waitForFunction(() => /three\.js r\d+/.test(document.getElementById('said').textContent) || document.querySelector('#said.bad'), null, { timeout: 120_000 });
  await page.waitForTimeout(2500);
  await show(page, 'three-desktop');
});

await visit('the race', { width: 1280, height: 900 }, `compare.html?auto&frames=${process.env.FRAMES || 60}`, async page => {
  await page.waitForFunction(() => window.race?.a && window.race?.b, null, { timeout: 600_000 });
  const race = await page.evaluate(() => window.race);
  await writeFile(join(SHOTS, 'race.json'), JSON.stringify(race, null, 2));
  await page.screenshot({ path: join(SHOTS, 'race.png'), fullPage: true });
  assert.ok(!race.a.error && !race.b.error, JSON.stringify(race));
  notes.push(`Race, 1280 by 720, on ${race.a.name}: cob3d ${race.a.median.toFixed(2)} ms a frame (best ${race.a.best.toFixed(2)}), three.js ${race.b.median.toFixed(2)} ms (best ${race.b.best.toFixed(2)}).`);
});

await browser.close(); server.close();
for (const n of notes) console.log(`# ${n}`);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### cob3d in Chrome (${soft})\n\n${notes.map(n => `- ${n}`).join('\n')}\n`);
process.exit(failed ? 1 : 0);
