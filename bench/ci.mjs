// node bench/ci.mjs _site
// Runs the bench in Chrome on its software GPU (SwiftShader), as CI has no graphics
// card. Writes the results to _site/bench/results/ci.json, so the live page can show
// them, puts a table in the build's summary, and holds each scene's ratio of cob3d to
// three.js to bench/baseline.json: a scene whose ratio got more than TOLERANCE worse,
// with intervals that don't overlap, fails the job.
//   SIZE=640x360 FRAMES=20 RUNS=3 WARM=5 TOLERANCE=0.3 SCENES=a,b
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, extname, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ratio, regressed } from './stats.js';
import { SCENES } from './scenes.js';

const require = createRequire(import.meta.url), dir = process.argv[2] || '_site', env = process.env;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.cob': 'text/plain', '.cpy': 'text/plain', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.json': 'application/json' };
let chromium, options = {};
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('playwright-core')); options = { channel: 'chrome' }; }
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  let body;
  try { body = await readFile(join(dir, normalize(path))); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }).end(body);
}).listen(0);
const browser = await chromium.launch({ ...options, ...(env.CHROME ? { executablePath: env.CHROME } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const problems = [];
page.on('pageerror', e => problems.push(`script error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
const params = new URLSearchParams({ auto: '', size: env.SIZE || '640x360', frames: env.FRAMES || '20', runs: env.RUNS || '3', warm: env.WARM || '5', ...(env.SCENES ? { scenes: env.SCENES } : {}) });
const t0 = Date.now();
await page.goto(`http://localhost:${server.address().port}/bench/index.html?${params}`);
await page.waitForFunction(() => window.benchDone, null, { timeout: 40 * 60_000, polling: 1000 });
const data = await page.evaluate(() => window.benchDone);
await browser.close(); server.close();
console.log(`bench took ${Math.round((Date.now() - t0) / 1000)} s`);

await mkdir(join(dir, 'bench', 'results'), { recursive: true });
await writeFile(join(dir, 'bench', 'results', 'ci.json'), JSON.stringify(data));
// The whole set, in the log, for anyone who can read the log and not the artifacts.
console.log(`BENCH ${gzipSync(JSON.stringify(data)).toString('base64')}`);

let baseline = null;
try { baseline = JSON.parse(await readFile(new URL('./baseline.json', import.meta.url), 'utf8')); } catch {}
const tolerance = Number(env.TOLERANCE || 0.3);
const of = (d, id, engine) => d?.results.find(r => r.scene === id && r.engine === engine && !r.error);
const fmt = v => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
const rows = [], bad = [];
for (const s of SCENES) {
  const a = of(data, s.id, 'cob3d'), b = of(data, s.id, 'three');
  if (!a || !b) { const e = data.results.filter(r => r.scene === s.id && r.error); if (e.length) bad.push(`${s.title}: ${e.map(r => `${r.engine}: ${r.error}`).join('; ')}`); continue; }
  const r = ratio(a.samples.frame, b.samples.frame);
  const ba = of(baseline, s.id, 'cob3d'), bb = of(baseline, s.id, 'three'), was = ba && bb ? ratio(ba.samples.frame, bb.samples.frame) : null;
  const worse = regressed(r, was, tolerance);
  if (worse) bad.push(`${s.title}: cob3d ÷ three.js went from ${fmt(was.value)}× to ${fmt(r.value)}×`);
  rows.push(`| ${s.title} | ${fmt(a.frame.median)} ms | ${fmt(b.frame.median)} ms | **${fmt(r.value)}×** (${fmt(r.ci[0])} to ${fmt(r.ci[1])}) | ${was ? `${fmt(was.value)}×` : '–'} | ${fmt(a.cpu.median)} / ${fmt(b.cpu.median)} ms | ${Math.round(a.firstMs)} / ${Math.round(b.firstMs)} ms |${worse ? ' slower |' : ' |'}`);
}
const st = data.settings, table = [`### cob3d bench, on ${data.env.gpu} (a software GPU)`, '', `${st.width}×${st.height}, ${st.runs} runs of ${st.frames} frames after ${st.warm}. Frame times are medians, waited for.`, '',
  '| Scene | cob3d | three.js | cob3d ÷ three.js | Baseline | JavaScript | First frame | |', '|---|---|---|---|---|---|---|---|', ...rows, ''].join('\n');
console.log(table);
if (problems.length) console.log(problems.join('\n'));
if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, table + (bad.length ? `\n**Slower or failed:**\n${bad.map(b => `- ${b}`).join('\n')}\n` : '') + '\n');
if (bad.length) { console.log(`not ok: ${bad.join('\n')}`); process.exit(1); }
console.log(baseline ? 'ok: no scene got slower than the baseline' : 'ok: no baseline yet to hold the results to');
