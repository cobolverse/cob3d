import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, extname, normalize } from 'node:path';
const require = createRequire(import.meta.url), dir = '_site';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json' };
const { chromium } = require('playwright-core');
const server = createServer(async (req, res) => { let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; let b; try { b = await readFile(join(dir, normalize(p))); } catch { res.writeHead(404).end(); return; } res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'text/plain' }).end(b); }).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (let round = 0; round < 2; round++) for (const [name, path, get] of [
  ['demo cob3d', 'index.html?bench=1&still&ground=0&sky=0&size=1280x720&frames=60', 'result'],
  ['demo cob3d, offscreen', 'index.html?bench=1&still&ground=0&sky=0&size=1280x720&frames=60&direct=0', 'result'],
  ['runner cob3d', 'bench/run.html?scene=lantern&engine=cob3d&w=1280&h=720&frames=60&runs=1&warm=20', 'benchResult'],
  ['runner cob3d, offscreen', 'bench/run.html?scene=lantern&engine=cob3d&w=1280&h=720&frames=60&runs=1&warm=20&direct=0', 'benchResult'],
  ['demo three', 'three.html?bench=1&size=1280x720&frames=60', 'result'],
  ['runner three', 'bench/run.html?scene=lantern&engine=three&w=1280&h=720&frames=60&runs=1&warm=20', 'benchResult'],
]) {
  for (const vp of [{ width: 1280, height: 900 }, { width: 480, height: 270 }]) {
    const page = await browser.newPage({ viewport: vp });
    page.on('pageerror', e => console.log('error', e.message));
    await page.goto(url + path);
    await page.waitForFunction(g => window[g], get, { timeout: 300000 });
    const r = await page.evaluate(g => window[g], get);
    console.log(`PROBE ${name} @${vp.width}: ${(r.median ?? r.frame?.median)?.toFixed(2)} ms ${r.gpu?.median ? `gpu ${r.gpu.median.toFixed(2)}` : ''} ${r.width}x${r.height}`);
    await page.close();
  }
}
await browser.close(); server.close();
