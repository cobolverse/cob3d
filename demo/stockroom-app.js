// The stockroom page: click a carton and it comes off its shelf and turns to glass, or ask for an item and look
// through every carton that doesn't have it. cobgl's overlay draws the panel and the buttons on the same canvas.
import { createEngine, loadSources, createInput, createLoop, createOverlay, createFont, createControls } from '../src/cob3d.js';
import { createStockroom, loadStockroom, ITEMS } from './stockroom.js';

const canvas = document.getElementById('view'), said = document.getElementById('said'), q = new URLSearchParams(location.search);
const heading = document.querySelector('.top'), bottom = document.querySelector('.bottom');
const INK = '#f4efe6', DIM = '#b9b2a6', LAMP = '#ffb35c', GLASS = '#0b0a0cd8', LINE = '#ffffff30';
const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

async function start() {
  if (!document.createElement('canvas').getContext('webgl2')) throw new Error('This browser has no WebGL 2, so there is no GPU here for the COBOL to run on.');
  const [sources, own] = await Promise.all([loadSources(new URL('../cobol/', import.meta.url)), loadStockroom(new URL('./cob/', import.meta.url)),
    document.fonts.load('700 16px Unbounded'), document.fonts.load('600 16px Mono'), document.fonts.load('400 16px Plex')]);
  const engine = await createEngine(canvas, { sources, ground: false, sky: false, film: true });
  const room = createStockroom(engine, sources, own, em => createFont({ family: 'Mono, ui-monospace, monospace', weight: 700, em }));
  const input = createInput(canvas), ink = createOverlay({ room: 1024, fonts: { BODY: createFont({ family: 'Plex, sans-serif' }), TITLE: createFont({ family: 'Unbounded, sans-serif', weight: 700 }) } });
  engine.stage.hold(ink.held());
  room.frame(0); room.light();
  engine.build([...room.passes(), ink.pass()]);
  const HOME = { lookAt: [0, 1.5, 4], yaw: 32, pitch: 21, distance: 34 };
  engine.camera({ ...HOME, fov: 42, near: 0.1, far: 300, drift: 0.8, ease: 3, now: true });
  const controls = createControls(engine, { near: 1.6, far: 90 });
  const state = { chosen: null, out: 0, hot: null, wanted: 0, clear: 0, look: HOME.lookAt, lag: [0, 0, 0], engine, room, ink, controls, input };

  function say() {
    const it = state.chosen === null ? null : room.whatIs(state.chosen);
    said.textContent = it ? `Carton ${it.number}: ${it.name}, ${it.many}.` : state.wanted ? `${ITEMS[state.wanted]}: ${many(room.found.items, 'piece')} in ${many(room.found.cartons, 'carton')}.` : `${many(room.total, 'place')} on the shelves. Click a carton.`;
  }
  function choose(row) {
    const [w, h] = engine.size, narrow = Math.max(1, h / w * 0.8), it = row === null ? null : room.whatIs(row), L = engine.L;
    state.chosen = row; state.out = 0;
    const to = it ? [it.at[0], it.at[1], it.at[2] + it.looks * 0.9] : HOME.lookAt;
    state.lag = state.look.map((v, i) => v - to[i]); state.to = to;
    const yaw = it ? (it.looks > 0 ? 24 : 204) : HOME.yaw;                          // from its own aisle
    engine.camera({ lookAt: state.look, yaw: L.WANT_YAW + ((yaw - L.WANT_YAW) % 360 + 540) % 360 - 180, pitch: it ? 14 : HOME.pitch, distance: it ? 2.5 : HOME.distance * narrow });
    controls.become('orbit');
  }
  function want(item) { state.wanted = state.wanted === item ? 0 : item; state.clear = 0; if (state.wanted && state.chosen !== null) choose(null); }
  Object.assign(state, { choose, want });

  function draw({ seconds, step }) {
    const t = seconds, now = input.poll(), [w, h] = engine.size, L = engine.L, over = now.inside || now.clicked ? ink.at(now.x, now.y) : null;
    for (let i = 1; i <= 8; i++) if (now.hit(`Digit${i}`)) want(i);
    if (now.hit('Escape')) { if (state.chosen !== null) choose(null); else if (state.wanted) want(state.wanted); }
    controls.step(now, step, { over: over !== null });
    state.out += ((state.chosen === null ? 0 : 1) - state.out) * (1 - Math.exp(-3.5 * step)); if (state.out > 0.999) state.out = 1;
    state.clear += (0.93 - state.clear) * (1 - Math.exp(-4 * step)); if (state.clear > 0.929) state.clear = 0.93;
    const to = state.to ?? HOME.lookAt, k = 1 - Math.exp(-3.2 * step);
    state.lag = state.lag.map(v => (Math.abs(v) < 1e-4 ? 0 : v * (1 - k))); state.look = to.map((v, i) => v + state.lag[i]);
    [L.LOOK_X, L.LOOK_Y, L.LOOK_Z] = state.look;
    // An aisle is too narrow to stand further back in, so a tall screen sees wider there.
    L.CAMERA_FOV = 42 + (h > w ? 26 : 0) * state.out;
    const more = room.frame(t, state);
    room.light(state.look[0], state.look[2], state.chosen === null ? null : room.whatIs(state.chosen), state.out);
    engine.begin(t);
    // The crowd is asked, all twelve thousand of it. While an item is wanted, the others aren't in the way.
    const on = over === null && (now.inside || now.clicked) && !now.dragging ? engine.pick([room.steel, room.cartons], now.x, now.y, { slack: now.kind === 'touch' ? 14 : 0, through: state.wanted > 0 }) : null;
    state.hot = on?.of === room.cartons ? on.row : null;
    if (now.clicked) {
      if (over?.startsWith('WANT ')) want(Number(over.slice(5)));
      else if (over === 'CLOSE') choose(null);
      else if (over === null && state.hot !== null) choose(state.hot);
    }
    canvas.style.cursor = over !== null && over !== 'PANEL' || state.hot !== null ? 'pointer' : '';
    say(); paint(w, h);
    engine.end({ ...more, ...ink.values() });
  }

  function paint(w, h) {
    const small = w < 700, edge = small ? 16 : 28, foot = h - bottom.offsetHeight - 12;
    ink.clear(w, h);
    // A button for each item, in one row, or in two columns on a phone.
    const bw = small ? (w - 2 * edge - 8) / 2 : 168, bh = small ? 36 : 38;
    ITEMS.forEach((name, i) => {
      if (!i) return;
      const x = small ? edge + (i - 1) % 2 * (bw + 8) : edge, y = small ? foot - (4 - (i - 1 >> 1)) * (bh + 7) : foot - (9 - i) * (bh + 7), on = state.wanted === i;
      ink.box(x, y, bw, bh, on ? LAMP : GLASS, { round: bh / 2 }).box(x, y, bw, bh, on ? LAMP : LINE, { round: bh / 2, line: 1 }).text(name, x + bw / 2, y + bh / 2, on ? '#1a0f02' : INK, { size: 15, align: 'center', base: 'middle' }).region(`WANT ${i}`, x, y, bw, bh);
    });
    if (state.chosen !== null) panel(room.whatIs(state.chosen), small ? w - 2 * edge : 310, small ? edge : w - 310 - edge, small ? heading.offsetHeight : 28);
  }
  function panel(it, pw, x, y) {
    const rows = [['What', it.name], ['How many', String(it.many)], ['Where', it.place]], ph = 74 + rows.length * 26;
    ink.box(x, y, pw, ph, GLASS, { round: 12 }).box(x, y, pw, ph, LINE, { round: 12, line: 1 }).region('PANEL', x, y, pw, ph).text(`Carton ${it.number}`, x + 18, y + 40, INK, { size: 20, font: 'TITLE' });
    const c = [x + pw - 26, y + 26];
    ink.line(c[0] - 6, c[1] - 6, c[0] + 6, c[1] + 6, DIM, 2, { round: true }).line(c[0] - 6, c[1] + 6, c[0] + 6, c[1] - 6, DIM, 2, { round: true }).region('CLOSE', c[0] - 20, c[1] - 20, 40, 40);
    rows.forEach(([a, b], i) => ink.text(a, x + 18, y + 74 + i * 26, DIM, { size: 15 }).text(b, x + pw - 18, y + 74 + i * 26, INK, { size: 15, align: 'right' }));
  }

  state.draw = draw;
  if (q.get('still') !== null) draw({ seconds: Number(q.get('still')) || 0, step: 0 });
  else { state.loop = createLoop(draw); state.loop.start(); }
  window.stockroom = state; window.cob3d = engine;
}
start().catch(e => { console.error(e); said.textContent = e.message; said.classList.add('bad'); window.cob3dError = e.message; });
