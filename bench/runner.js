// One engine, one scene, measured. The benchmark page opens this in a frame of
// its own, so each run has a fresh WebGL context and nothing left over from the
// engine before it, and it answers with a message to the page.
//
// For each frame it keeps three numbers:
//   frame       from the start of drawing to the GPU having finished it (a one-pixel read waits for that)
//   cpu         the time the engine's own JavaScript took to hand the frame over
//   gpu         the GPU's own time for the frame, where the browser gives it (EXT_disjoint_timer_query_webgl2)
// and for each run, the throughput: frames drawn back to back with no wait between, as a game draws them.
// With load=N, each sample draws the frame N times and every number is divided by N: a fast GPU finishes one
// frame of these scenes in microseconds, under the browser's clock and the wait for the GPU, and N frames
// a sample lift the GPU's own work above both.
import { build } from './scenes.js';
import { gpuOf } from '../src/meter.js';
import { summarize } from './stats.js';

const q = new URLSearchParams(location.search), num = (k, d) => Number(q.get(k)) || d;
const id = q.get('scene') ?? 'lantern', engine = q.get('engine') ?? 'cob3d';
const w = num('w', 1280), h = num('h', 720), frames = num('frames', 60), runs = num('runs', 5), warm = num('warm', 20), load = Math.max(1, num('load', 1));
const canvas = document.getElementById('view'), said = document.getElementById('said');
const say = t => { said.textContent = t; };
const pause = () => new Promise(r => setTimeout(r, 0));
const round = a => a.map(v => Math.round(v * 1e5) / 1e5);

async function main() {
  const t0 = performance.now();
  const options = { indexed: q.get('indexed') !== '0', direct: q.get('direct') !== '0', blend: q.get('blend') === '1' };
  const s = await build(id, engine, { canvas, w, h, options });
  const setupMs = performance.now() - t0, gl = s.gl, px = new Uint8Array(4);
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  say(`${engine} · ${id}: compiling`);
  await pause();
  const t1 = performance.now();
  s.build(); s.draw(0); finish();
  const firstMs = performance.now() - t1;

  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), queries = [];
  let clock = 0;
  const next = () => (clock += 1 / 60), draw = () => { for (let k = 0; k < load; k++) s.draw(next()); };
  for (let i = 0; i < warm; i++) { draw(); finish(); if (i % 10 === 9) await pause(); }
  const frame = [], cpu = [], gpu = [], throughput = [];
  for (let r = 0; r < runs; r++) {
    say(`${engine} · ${id}: run ${r + 1} of ${runs}`);
    for (let i = 0; i < frames; i++) {
      let query = null;
      if (timer) { query = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, query); }
      const a = performance.now();
      draw();
      const b = performance.now();
      if (query) { gl.endQuery(timer.TIME_ELAPSED_EXT); queries.push({ query }); }
      finish();
      const c = performance.now();
      cpu.push((b - a) / load); frame.push((c - a) / load);
      if (i % 10 === 9) await pause();
    }
    const a = performance.now();
    for (let i = 0; i < frames; i++) draw();
    finish();
    throughput.push((performance.now() - a) / frames / load);
    await pause();
  }
  // The GPU's answers come late; wait a little for the last of them.
  let disjoint = false;
  for (let tries = 0; timer && queries.length && tries < 100; tries++) {
    while (queries.length && gl.getQueryParameter(queries[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const { query } = queries.shift();
      if (gl.getParameter(timer.GPU_DISJOINT_EXT)) disjoint = true; else gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6 / load);
      gl.deleteQuery(query);
    }
    if (queries.length) await new Promise(r => setTimeout(r, 20));
  }
  const who = gpuOf(gl);
  return {
    scene: id, engine, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, frames, runs, warm, load, ...(engine === 'cob3d' ? { options } : {}),
    gpuName: who.name, software: who.software, timer: !!timer, disjoint,
    triangles: s.triangles, draws: s.draws, setupMs, firstMs,
    frame: summarize(frame), cpu: summarize(cpu), gpu: gpu.length ? summarize(gpu) : null, throughput: summarize(throughput),
    samples: { frame: round(frame), cpu: round(cpu), gpu: round(gpu), throughput: round(throughput) },
  };
}

main().then(r => { say(`${engine} · ${id}: ${r.frame.median.toFixed(2)} ms`); window.benchResult = r; parent.postMessage({ cob3dBench: r }, '*'); })
  .catch(e => { console.error(e); say(e.message); window.benchResult = { scene: id, engine, error: e.message }; parent.postMessage({ cob3dBench: window.benchResult }, '*'); });
