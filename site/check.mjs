// node site/check.mjs _site
// Opens the built site in Chrome on its software GPU (SwiftShader), as CI has no
// graphics card, and fails on any script error, failed request or failed step.
// It also draws one frame on the GPU and the same frame with the reference
// renderer (the same COBOL, compiled to JavaScript), and holds one to the other.
// SHOTS=dir keeps screenshots, and race.json, the race against three.js.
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
const browser = await chromium.launch({ ...options, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const notes = [];
let failed = 0;

// A screenshot, small, into the log too, for anyone who can read the log and not the artifacts.
async function show(page, name) {
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  if (!process.env.LOG_SHOTS) return;
  const jpeg = await page.screenshot({ type: 'jpeg', quality: 55, scale: 'css' });
  console.log(`::group::${name}.jpg`); console.log(`SHOT ${name} ${jpeg.toString('base64')}`); console.log('::endgroup::');
}

async function visit(name, viewport, path, steps) {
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

const loaded = page => page.waitForFunction(() => window.cob3d || window.cob3dError || document.querySelector('#said.bad'), null, { timeout: 180_000 })
  .then(async () => { const bad = await page.evaluate(() => window.cob3dError ?? null); if (bad) throw new Error(bad); });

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
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### cob3d in Chrome (software GPU)\n\n${notes.map(n => `- ${n}`).join('\n')}\n`);
process.exit(failed ? 1 : 0);
