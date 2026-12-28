// The demo page: the lantern at dusk, drawn by cob3d.
import { createEngine, loadGLTF, loadSources, orbit, PROGRAMS, BOOKS } from '../src/cob3d.js';
import { createMeter, bench, describe } from '../src/meter.js';
import { light, backOff } from './lantern.js';

const q = new URLSearchParams(location.search);
const said = document.getElementById('said'), canvas = document.getElementById('view');
const size = q.get('size')?.split('x').map(Number) ?? null;
const say = (text, bad = false) => { said.textContent = text; said.classList.toggle('bad', bad); };

async function start() {
  // Ask a canvas of its own: the first getContext on a canvas sets its context for good, and the engine's has no antialiasing.
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser has no WebGL 2, so there is no GPU here for the COBOL to run on.');
  const t0 = performance.now();
  const [sources, model] = await Promise.all([loadSources(new URL('../cobol/', import.meta.url)), loadGLTF(new URL('../models/Lantern.glb', import.meta.url), { textureSize: Number(q.get('tex')) || 1024 })]);
  const engine = await createEngine(canvas, { sources, size, ground: q.get('ground') !== '0', sky: q.get('sky') !== '0', direct: q.get('direct') !== '0', film: q.has('film') });
  const aspect = () => (size ? size[0] / size[1] : canvas.clientWidth / Math.max(1, canvas.clientHeight)) || 16 / 9;
  const box = light(engine, model, { drift: q.has('still') ? 0 : 5, aspect: aspect() });
  addEventListener('resize', () => engine.camera({ distance: backOff(box.radius, 38, aspect()) }));
  const built = engine.build();
  const lines = [...PROGRAMS.map(n => sources.programs[n]), ...BOOKS.map(n => sources.books[n])].reduce((n, s) => n + s.split('\n').filter(l => l.trim()).length, 0);
  say(`${lines.toLocaleString('en')} lines of COBOL compiled to ${built.compiled} GPU programs, and a ${engine.counts.triangles.toLocaleString('en')}-triangle model loaded, in ${Math.round(performance.now() - t0)} ms.`);
  window.cob3d = engine;
  return { engine, sources };
}

function run({ engine }) {
  const meter = createMeter(engine.gl), box = document.getElementById('meter'), still = q.has('still') ? Number(q.get('still')) || 1.5 : null;
  let shown = 0;
  const tick = now => {
    meter.begin(); engine.frame(still ?? undefined); meter.end(now);
    if (now - shown > 500) {
      shown = now;
      const [frame, gpu, tris, which] = describe(meter.read(), engine.counts);
      box.innerHTML = `<b>${frame}</b><br>${gpu} · ${tris}<br><span class="${meter.gpu.software ? 'soft' : ''}">${which}</span>`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  orbit(canvas, engine);
}

// ---- the desk: how it works, the COBOL itself, and its dials
function desk({ engine, sources }) {
  const desk = document.getElementById('desk'), toggle = document.getElementById('toggle');
  toggle.addEventListener('click', () => { desk.hidden = !desk.hidden; toggle.setAttribute('aria-expanded', String(!desk.hidden)); });
  for (const tab of desk.querySelectorAll('.tab')) tab.addEventListener('click', () => {
    for (const t of desk.querySelectorAll('.tab')) t.setAttribute('aria-selected', String(t === tab));
    for (const p of desk.querySelectorAll('.pane')) p.hidden = p.dataset.pane !== tab.dataset.tab;
  });
  const files = document.getElementById('files'), code = document.getElementById('code');
  const all = [...PROGRAMS.map(n => [`${n}.cob`, sources.programs[n]]), ...BOOKS.map(n => [`${n}.cpy`, sources.books[n]])];
  const showFile = (name, text, button) => {
    for (const b of files.children) b.setAttribute('aria-pressed', String(b === button));
    code.innerHTML = text.split('\n').map(paint).join('\n');
  };
  for (const [name, text] of all) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    b.addEventListener('click', () => showFile(name, text, b));
    files.append(b);
  }
  showFile(...all[0], files.firstChild);

  const dials = document.getElementById('dials'), seen = new Set();
  for (const d of engine.dials) {
    if (seen.has(d.name) || d.min === undefined || d.max === undefined) continue;
    seen.add(d.name);
    const label = document.createElement('label'), step = (d.max - d.min) / 200;
    label.innerHTML = `<span title="${d.name} in ${d.file}">${d.name}</span><input type="range" min="${d.min}" max="${d.max}" step="${step}" value="${d.value}"><output>${(+d.value).toFixed(2)}</output>`;
    const [input, out] = [label.querySelector('input'), label.querySelector('output')];
    input.addEventListener('input', () => { engine.stage.turn(d.name, +input.value); out.textContent = (+input.value).toFixed(2); });
    dials.append(label);
  }
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const WORDS = /\b(PERFORM|COMPUTE|MOVE|IF|ELSE|END-IF|END-PERFORM|EVALUATE|WHEN|OTHER|END-EVALUATE|VARYING|FROM|BY|UNTIL|TO|GOBACK|COPY|REPLACING|OCCURS|TIMES|VALUE|THRU|PIC|COMP-1|COMP-2|COMP-5|USING|DIVISION|SECTION|PROGRAM-ID|FUNCTION|INITIALIZE|AND|OR|NOT)\b/g;
function paint(line) {
  if (line[6] === '*') return `<span class="c">${esc(line)}</span>`;
  return esc(line).replace(/"[^"]*"/g, m => `<span class="s">${m}</span>`).replace(WORDS, '<span class="k">$1</span>').replace(/(?<![\w-])(-?\d+(\.\d+)?)(?![\w-])/g, '<span class="n">$1</span>');
}

// ---- ?bench: draw frames back to back for the race page, and say how long they took
async function race({ engine }) {
  say('Racing…');
  const result = await bench(engine.gl, s => engine.frame(s), { frames: Number(q.get('frames')) || 120 });
  Object.assign(result, { engine: 'cob3d', triangles: engine.counts.triangles });
  window.result = result;
  parent.postMessage({ cob3dRace: result }, '*');
  say(`${result.median.toFixed(2)} ms a frame (median of ${result.frames}), on ${result.name}.`);
}

start().then(made => {
  if (q.has('bench')) return race(made);
  desk(made); run(made);
}).catch(e => { console.error(e); say(e.message, true); window.cob3dError = e.message; parent.postMessage({ cob3dRace: { error: e.message, engine: 'cob3d' } }, '*'); });
