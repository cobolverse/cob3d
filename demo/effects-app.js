// The effects page: the yard in demo/effects.js, drawn by cob3d with the film over it.
import { createEngine, loadSources, orbit, FX_PROGRAMS, FX_BOOKS } from '../src/cob3d.js';
import { createMeter, describe } from '../src/meter.js';
import { createYard } from './effects.js';

const q = new URLSearchParams(location.search);
const said = document.getElementById('said'), canvas = document.getElementById('view');
const size = q.get('size')?.split('x').map(Number) ?? null;
const say = (text, bad = false) => { said.textContent = text; said.classList.toggle('bad', bad); };

async function start() {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser has no WebGL 2, so there is no GPU here for the COBOL to run on.');
  const t0 = performance.now();
  const sources = await loadSources(new URL('../cobol/', import.meta.url));
  const film = q.get('film') !== '0', shadows = q.get('shadows') !== '0';
  const engine = await createEngine(canvas, { sources, size, ground: false, film, direct: q.get('direct') !== '0' });
  const yard = createYard(engine, sources, { shadows, still: q.has('still') });
  const build = () => { engine.stage.hold(yard.held()); return engine.build(yard.passes()); };
  yard.frame(0);
  const built = build();
  const lines = [...Object.values(sources.programs), ...Object.values(sources.books)].reduce((n, s) => n + s.split('\n').filter(l => l.trim()).length, 0);
  const actors = yard.cast.blocks.reduce((n, b) => n + b.cap, 0);
  say(`${lines.toLocaleString('en')} lines of COBOL, the effects' and the engine's, compiled to ${built.compiled} GPU programs in ${Math.round(performance.now() - t0)} ms: ${actors} actors in ${yard.cast.blocks.length} draws, ${yard.glows.room.toLocaleString('en')} glows in one, ${film ? 'with the film' : 'without the film'}${shadows ? ' and the sun\'s shadows' : ''}.`);
  window.cob3d = engine; window.yard = yard;
  return { engine, sources, yard, build };
}

function run({ engine, yard, build }) {
  const meter = createMeter(engine.gl), box = document.getElementById('meter'), still = q.has('still') ? Number(q.get('still')) || 1.5 : null, t0 = performance.now();
  let shown = 0;
  const tick = now => {
    const t = still ?? (now - t0) / 1000;
    meter.begin();
    const rebuilt = yard.rebuilt, more = yard.frame(t);
    if (yard.rebuilt !== rebuilt) build();
    engine.frame(t, more);
    meter.end(now);
    if (now - shown > 500) {
      shown = now;
      const [frame, gpu, , which] = describe(meter.read(), { triangles: 0 });
      box.innerHTML = `<b>${frame}</b><br>${gpu} · ${yard.glows.count} glows<br><span class="${meter.gpu.software ? 'soft' : ''}">${which}</span>`;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  orbit(canvas, engine);
}

function desk({ engine, sources }) {
  const desk = document.getElementById('desk'), toggle = document.getElementById('toggle');
  toggle.addEventListener('click', () => { desk.hidden = !desk.hidden; toggle.setAttribute('aria-expanded', String(!desk.hidden)); });
  for (const tab of desk.querySelectorAll('.tab')) tab.addEventListener('click', () => {
    for (const t of desk.querySelectorAll('.tab')) t.setAttribute('aria-selected', String(t === tab));
    for (const p of desk.querySelectorAll('.pane')) p.hidden = p.dataset.pane !== tab.dataset.tab;
  });
  const files = document.getElementById('files'), code = document.getElementById('code');
  const all = [...FX_PROGRAMS.map(n => [`${n}.cob`, sources.programs[n]]), ...FX_BOOKS.map(n => [`${n}.cpy`, sources.books[n]])];
  const showFile = (text, button) => { for (const b of files.children) b.setAttribute('aria-pressed', String(b === button)); code.innerHTML = text.split('\n').map(paint).join('\n'); };
  for (const [name, text] of all) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    b.addEventListener('click', () => showFile(text, b));
    files.append(b);
  }
  showFile(all[0][1], files.firstChild);
  const dials = document.getElementById('dials'), seen = new Set();
  for (const d of engine.dials) {
    if (seen.has(d.name) || d.min === undefined || d.max === undefined || d.min === null) continue;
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
  return esc(line).replace(WORDS, '<span class="k">$1</span>').replace(/(?<![\w-])(-?\d+(\.\d+)?)(?![\w-])/g, '<span class="n">$1</span>');
}

start().then(made => { desk(made); run(made); }).catch(e => { console.error(e); say(e.message, true); window.cob3dError = e.message; });
