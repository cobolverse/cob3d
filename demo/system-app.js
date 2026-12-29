// The system page: cob3d draws the planets, and cobgl's overlay the labels, the panel, the map and the
// buttons, on one canvas, from one poll of the input and one step of the clock.
import { createEngine, loadSources, createInput, createLoop, createOverlay, createFont, createControls } from '../src/cob3d.js';
import { createSystem, loadSystem, BODIES } from './system.js';

const canvas = document.getElementById('view'), said = document.getElementById('said'), q = new URLSearchParams(location.search);
const heading = document.querySelector('.top'), bottom = document.querySelector('.bottom');
const INK = '#f4efe6', DIM = '#b9b2a6', LAMP = '#ffb35c', GLASS = '#0b0a0cd0', LINE = '#ffffff30';

async function start() {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser has no WebGL 2, so there is no GPU here for the COBOL to run on.');
  const [sources, own] = await Promise.all([loadSources(new URL('../cobol/', import.meta.url)), loadSystem(new URL('./cob/', import.meta.url)),
    document.fonts.load('700 16px Unbounded'), document.fonts.load('400 16px Plex')]);
  const engine = await createEngine(canvas, { sources, ground: false, sky: false, film: true });
  const system = createSystem(sources, own), input = createInput(canvas, { grab: ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] });
  const ink = createOverlay({ room: 2048, fonts: { BODY: createFont({ family: 'Plex, sans-serif' }), TITLE: createFont({ family: 'Unbounded, sans-serif', weight: 700 }) } });
  engine.stage.hold({ ...system.held(), ...ink.held() });
  system.frame(0);
  engine.build([...system.passes(), ink.pass()]);
  engine.camera({ lookAt: [0, 0, 0], yaw: 28, pitch: 24, distance: 46, fov: 42, near: 0.1, far: 400, drift: 1.2, ease: 3, now: true });
  const controls = createControls(engine, { near: 1.2, far: 90, speed: 7 });
  const state = { selected: null, hot: null, look: [0, 0, 0], engine, system, ink, controls, input };

  function select(id) {
    state.selected = id;
    const it = id && system.where.get(id);
    said.textContent = it ? `${it.name}: ${it.what}.` : 'Nothing is selected.';
    const [w, h] = engine.size, narrow = Math.max(1, h / w * 0.8);           // a tall screen has to stand further back
    controls.become('orbit', { lookAt: state.look, distance: (it ? it.size * (it.kind === 'SHIP' ? 14 : 6.5) : 46) * narrow });
    // Come round to the side the sun is on, the short way.
    if (it?.far) {
      const L = engine.L, yaw = Math.atan2(-it.at[0], -it.at[2]) * 180 / Math.PI + 50;
      engine.camera({ yaw: L.WANT_YAW + ((yaw - L.WANT_YAW) % 360 + 540) % 360 - 180, pitch: 16 });
    }
  }
  state.select = select;

  function draw({ seconds, step }) {
    const t = seconds + 3, now = input.poll(), [w, h] = engine.size, L = engine.L;
    // What the pointer is on: the overlay as it was last drawn, then the scene behind it.
    const over = now.inside || now.clicked ? ink.at(now.x, now.y) : null;
    BODIES.forEach((b, i) => { if (now.hit(`Digit${i + 1}`)) select(b.id); });
    if (now.hit('Escape')) select(null);
    if (now.hit('KeyF')) controls.become('fly');
    controls.step(now, step, { over: over !== null });
    const more = system.frame(t, state), it = state.selected && system.where.get(state.selected);
    // The camera circles what is selected, and glides from one thing to the next.
    if (controls.kind === 'orbit') {
      const to = it ? it.at : [0, 0, 0], k = step ? 1 - Math.exp(-4 * step) : 0;
      state.lag ??= [0, 0, 0];
      if (state.after !== state.selected) { state.lag = state.look.map((v, i) => v - to[i]); state.after = state.selected; }
      state.lag = state.lag.map(v => v * (1 - k)); state.look = to.map((v, i) => v + state.lag[i]);
      [L.LOOK_X, L.LOOK_Y, L.LOOK_Z] = state.look;
    } else { state.look = [L.LOOK_X, L.LOOK_Y, L.LOOK_Z]; state.after = NaN; }

    engine.begin(t);
    const on = over === null && (now.inside || now.clicked) && !now.dragging ? engine.pick(system.cast, now.x, now.y, { slack: now.kind === 'touch' ? 22 : 8 })?.id ?? null : null;
    state.hot = on ?? (over?.startsWith('AT ') ? over.slice(3) : null);
    if (now.clicked) {
      if (over?.startsWith('AT ')) select(over.slice(3));
      else if (over === 'ORBIT') select(state.selected);
      else if (over === 'FLY') controls.become('fly');
      else if (over === 'CLOSE') select(null);
      else if (over === null && on) select(on);
    }
    canvas.style.cursor = over !== null && over !== 'PANEL' || on ? 'pointer' : '';
    paint(w, h);
    engine.end({ ...more, ...ink.values() });
  }

  function paint(w, h) {
    const small = w < 700, edge = small ? 16 : 28, foot = h - bottom.offsetHeight - 12, head = heading.offsetHeight, r = small ? 60 : 92;
    const it = state.selected && system.where.get(state.selected), rank = b => (b.id === state.selected ? 0 : b.id === state.hot ? 1 : 2);
    ink.clear(w, h);
    // Names keep off the words, the map, the panel and each other. What is chosen goes first.
    const taken = [[w - 4, 0, Infinity, h], [0, 0, heading.offsetWidth, head], [0, foot, w, h], [edge, foot - 2 * r, edge + 2 * r, foot]];
    if (it) taken.push(small ? [edge, head, w - edge, head + 160] : [w - 300 - edge, 0, w, 240]);
    [...system.where.values()].filter(b => b.kind !== 'SHIP' || rank(b) < 2).sort((a, b) => rank(a) - rank(b)).forEach(b => label(b, h, taken));
    map(r, edge, foot);
    buttons(w - edge - 204, foot - 40);
    if (it) panel(it, small ? w - 2 * edge : 300, small ? edge : w - 300 - edge, small ? head : 28, small);
  }

  // A name beside its planet, on a line that goes with it.
  function label(it, h, taken) {
    const p = engine.pin(it.at);
    if (!p.inside) return;
    const r = it.size / p.deep / Math.tan(engine.L.CAMERA_FOV * Math.PI / 360) * h / 2, big = it.id === state.selected || it.id === state.hot;
    if (it.round && r < 4 && !big) return;                                 // a moon's name only from near
    const ring = Math.max(10, r + 6), k = Math.SQRT1_2, [x, y] = [p.x + ring * k, p.y - ring * k];
    if (big) for (const a of [0, 1, 2, 3]) {
      ink.push().move(p.x, p.y).turn(a * Math.PI / 2);
      const e = ring + 2, s = Math.min(12, e * 0.5); ink.path([[e - s, -e], [e, -e], [e, -e + s]], LAMP, 1.5).pop();
    }
    const wide = ink.measure(it.name, { size: 15 }), box = [x + 12, y - 25, x + 33 + wide, y - 3];
    if (r > h * 0.3 || taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return;
    taken.push(box);
    ink.push().fade(big ? 1 : 0.9).box(x + 24, y - 25, wide + 10, 22, '#0b0a0c90', { round: 6 }).line(x, y, x + 14, y - 14, big ? LAMP : DIM, 1).line(x + 14, y - 14, x + 24, y - 14, big ? LAMP : DIM, 1)
      .text(it.name, x + 29, y - 14, big ? LAMP : INK, { size: 15, base: 'middle' }).pop();
  }

  // The map, from above: the orbits, who is where, and which way the camera looks.
  function map(r, x, y) {
    const cx = x + r, cy = y - r, k = (r - 9) / Math.sqrt(37), place = ([mx, , mz]) => { const d = Math.hypot(mx, mz), s = d ? k * Math.sqrt(Math.min(d, 42)) / d : 0; return [cx + mx * s, cy + mz * s]; };
    ink.circle(cx, cy, r, GLASS).circle(cx, cy, r, LINE, { line: 1 }).region('PANEL', x, y - 2 * r, 2 * r, 2 * r);
    for (const b of BODIES) if (b.far && !b.round) ink.circle(cx, cy, k * Math.sqrt(b.far), '#ffffff1c', { line: 1 });
    const L = engine.L, eye = place([L.EYE_X, 0, L.EYE_Z]), a = Math.atan2(L.LOOK_Z - L.EYE_Z, L.LOOK_X - L.EYE_X);
    ink.push().move(...eye).turn(a).polygon([[7, 0], [-5, 5], [-2, 0], [-5, -5]], INK).pop();
    for (const it of system.where.values()) {
      if (it.round) continue;
      const [mx, my] = place(it.at), s = it.kind === 'SHIP';
      ink.circle(mx, my, s ? 1.2 : it.id === state.selected ? 5 : 3.5, it.id === state.selected || it.id === state.hot ? LAMP : s ? '#7fd0ff' : [...it.tint.map(v => v ** 0.5), 1]);
      if (!s) ink.region(`AT ${it.id}`, mx - 9, my - 9, 18, 18);
    }
  }

  function buttons(x, y) {
    for (const [id, words] of [['ORBIT', 'Circle'], ['FLY', 'Fly']]) {
      const on = controls.kind === id.toLowerCase();
      ink.box(x, y, 98, 40, on ? LAMP : GLASS, { round: 20 }).box(x, y, 98, 40, on ? LAMP : LINE, { round: 20, line: 1 })
        .text(words, x + 49, y + 20, on ? '#1a0f02' : INK, { size: 16, align: 'center', base: 'middle' }).region(id, x, y, 98, 40);
      x += 106;
    }
  }

  function panel(it, pw, x, y, two) {
    const L = engine.L;
    const rows = it.kind === 'SHIP' ? [['On its way', `${Math.round(it.done * 100)}%`]] : it.far ? [[it.round ? 'From its planet' : 'From the sun', it.far.toFixed(1)], ['Year', `${it.year} s`], ['Day', `${it.day} s`]] : [['Planets', '6'], ['Moons', '1']];
    rows.push(['From you', Math.hypot(L.EYE_X - it.at[0], L.EYE_Y - it.at[1], L.EYE_Z - it.at[2]).toFixed(1)]);
    const gap = 18, wide = two ? (pw - 36 - gap) / 2 : pw - 36, ph = 92 + Math.ceil(rows.length / (two ? 2 : 1)) * 25;
    ink.box(x, y, pw, ph, GLASS, { round: 12 }).box(x, y, pw, ph, LINE, { round: 12, line: 1 }).region('PANEL', x, y, pw, ph)
      .text(it.name, x + 18, y + 40, INK, { size: 22, font: 'TITLE' }).text(it.what, x + 18, y + 62, DIM, { size: 15 });
    const c = [x + pw - 26, y + 26];
    ink.line(c[0] - 6, c[1] - 6, c[0] + 6, c[1] + 6, DIM, 2, { round: true }).line(c[0] - 6, c[1] + 6, c[0] + 6, c[1] - 6, DIM, 2, { round: true }).region('CLOSE', c[0] - 20, c[1] - 20, 40, 40);
    rows.forEach(([name, value], i) => {
      const left = x + 18 + (two ? i % 2 * (wide + gap) : 0), line = y + 94 + (two ? i >> 1 : i) * 25;
      ink.text(name, left, line, DIM, { size: 15 }).text(value, left + wide, line, INK, { size: 15, align: 'right' });
    });
  }

  const still = q.get('still');
  state.draw = draw;
  if (still !== null) draw({ seconds: Number(still) || 0, step: 0 });
  else { state.loop = createLoop(draw); state.loop.start(); }
  said.textContent = 'Click a planet, a ship, or the map.';
  window.system = state; window.cob3d = engine;
}
start().catch(e => { console.error(e); said.textContent = e.message; said.classList.add('bad'); window.cob3dError = e.message; });
