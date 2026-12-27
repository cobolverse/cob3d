// The benchmark page: runs each scene in each engine, one at a time, in a frame
// of its own, and shows how they compare. A set of results can be exported as
// JSON, imported again, and held against another set: CI's last run on its
// software GPU, the committed baseline, or a file from another machine.
import { SCENES } from './scenes.js';
import { summarize, ratio } from './stats.js';

const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const ENGINES = [['cob3d', 'cob3d'], ['three', 'three.js']];
const METRICS = { frame: 'frame, waited for', gpu: 'GPU time', throughput: 'frames back to back', cpu: 'JavaScript per frame' };
const sets = [];                        // { label, data }
let stopping = false;

/* ---------------------------------------------------------------- setup */
for (const s of SCENES) {
  const label = document.createElement('label');
  label.innerHTML = `<input type="checkbox" value="${s.id}" checked> ${s.title}`;
  label.title = s.weighs;
  $('scenes').append(label);
}
for (const [k, id] of [['size', 'size'], ['frames', 'frames'], ['runs', 'runs'], ['warm', 'warm'], ['load', 'load']]) if (q.get(k)) { const o = [...$(id).options].find(o => o.value === q.get(k)); if (o) $(id).value = q.get(k); else $(id).append(new Option(q.get(k), q.get(k), true, true)); }
for (const k of ['indexed', 'direct']) if (q.get(k) === '0') $(k).checked = false;
if (q.get('blend') === '1') $('blend').checked = true;
if (q.get('scenes')) for (const box of $('scenes').querySelectorAll('input')) box.checked = q.get('scenes').split(',').includes(box.value);

/* ---------------------------------------------------------------- running */
function one(params) {
  return new Promise(resolve => {
    const frame = $('lane');
    const on = e => { if (e.source !== frame.contentWindow || !e.data?.cob3dBench) return; removeEventListener('message', on); resolve(e.data.cob3dBench); };
    addEventListener('message', on);
    frame.src = `run.html?${new URLSearchParams(params)}`;
  });
}

async function build() {
  try { const r = await fetch('version.json'); if (r.ok) return r.json(); } catch {}
  return null;
}

async function run() {
  const [w, h] = $('size').value.split('x').map(Number), frames = +$('frames').value, runs = +$('runs').value, warm = +$('warm').value, load = +$('load').value;
  const ids = [...$('scenes').querySelectorAll('input:checked')].map(b => b.value);
  if (!ids.length) { say('Pick at least one scene.'); return null; }
  stopping = false; $('go').disabled = true; $('stop').hidden = false;
  const options = { indexed: $('indexed').checked, direct: $('direct').checked, blend: $('blend').checked };
  const data = { suite: 'cob3d-bench', version: 1, when: new Date().toISOString(), build: await build(), settings: { width: w, height: h, frames, runs, warm, load, cob3d: options }, env: { userAgent: navigator.userAgent }, results: [] };
  const off = Object.entries(options).filter(([, v]) => !v).map(([k]) => k);
  const label = `This browser, just now${off.length ? ` (cob3d without ${off.join(', ')})` : ''}`, entry = { label, data };
  const jobs = ids.flatMap(id => ENGINES.map(([engine]) => ({ id, engine })));
  for (let k = 0; k < jobs.length && !stopping; k++) {
    const { id, engine } = jobs[k], title = SCENES.find(s => s.id === id).title;
    say(`${k + 1} of ${jobs.length}: ${title}, in ${engine === 'three' ? 'three.js' : 'cob3d'}…`);
    $('bar').style.width = `${(k / jobs.length) * 100}%`;
    const r = await one({ scene: id, engine, w, h, frames, runs, warm, load, indexed: options.indexed ? 1 : 0, direct: options.direct ? 1 : 0, blend: options.blend ? 1 : 0 });
    $('lane').src = 'about:blank';                    // one engine on the GPU at a time
    await new Promise(res => setTimeout(res, 150));
    data.results.push(r);
    if (r.gpuName && !data.env.gpu) Object.assign(data.env, { gpu: r.gpuName, software: r.software, timer: r.timer });
    if (!sets.includes(entry)) { const old = sets.findIndex(s => s.label === label); if (old >= 0) sets.splice(old, 1); sets.unshift(entry); }
    refreshSets(label); render();
  }
  $('bar').style.width = '100%';
  $('go').disabled = false; $('stop').hidden = true; $('save').disabled = false;
  const failed = data.results.filter(r => r.error);
  const quick = data.results.filter(r => !r.error && (r.gpu?.median ?? r.frame?.median ?? 1) < 0.15).length;
  if (!stopping && !failed.length && quick > data.results.length / 2 && load < 32) { say(`Done, on ${data.env.gpu ?? 'this GPU'}. Most frames took under 0.15 ms, which is near the browser's clock: run it again with a load of 32 frames a sample, at 1920 × 1080 or more, to measure the GPU.`); return data; }
  say(stopping ? 'Stopped.' : failed.length ? `Done, but ${failed.length} run${failed.length > 1 ? 's' : ''} failed: ${failed.map(r => `${r.scene} in ${r.engine}: ${r.error}`).join('; ')}` : `Done: ${data.results.length} runs on ${data.env.gpu ?? 'this GPU'}.`);
  return data;
}

const say = t => { $('said').textContent = t; };

/* ---------------------------------------------------------------- sets */
function refreshSets(pick) {
  for (const sel of [$('which'), $('against')]) {
    const keep = pick && sel === $('which') ? pick : sel.value;
    sel.replaceChildren(...(sel === $('against') ? [new Option('nothing', '')] : []), ...sets.map(s => new Option(s.label, s.label)));
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
  }
}
const setOf = label => sets.find(s => s.label === label)?.data;

async function bundled() {
  for (const [file, label] of [['results/ci.json', 'CI, latest build (software GPU)'], ['baseline.json', 'Baseline, committed (software GPU)'], ['results/before.json', 'Before the speedups, Dec 26 (software GPU)'], ['results/rtx5080.json', 'RTX 5080, Edge on Windows, Dec 26 (one frame a sample)']]) {
    try { const r = await fetch(file); if (r.ok) sets.push({ label, data: await r.json() }); } catch {}
  }
  refreshSets();
  const before = sets.find(x => x.label.startsWith('Before'));
  if (before && sets.length > 1) $('against').value = before.label;
  render();
}

/* ---------------------------------------------------------------- showing */
const find = (data, id, engine) => data?.results.find(r => r.scene === id && r.engine === engine && !r.error);
const ms = v => v === null || v === undefined || !Number.isFinite(v) ? '–' : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
const times = v => !v ? '–' : `${v.value >= 10 ? v.value.toFixed(1) : v.value.toFixed(2)}×`;
const samplesOf = (r, m) => r?.samples?.[m]?.length ? r.samples[m] : null;
function ratioOf(data, id, m) {
  const a = samplesOf(find(data, id, 'cob3d'), m), b = samplesOf(find(data, id, 'three'), m);
  return a && b ? ratio(a, b) : null;
}
function cell(r, m) {
  const s = r?.[m] ?? (r?.samples?.[m]?.length ? summarize(r.samples[m]) : null);
  if (!s) return '<td>–</td>';
  return `<td>${ms(s.median)} ms<span class="ci">${ms(s.ci[0])} to ${ms(s.ci[1])}</span></td>`;
}

function render() {
  const data = setOf($('which').value), then = setOf($('against').value), m = $('metric').value;
  if (!data) { $('env').textContent = 'No results yet: run the bench, or import a file.'; $('table').innerHTML = ''; $('chart').innerHTML = ''; return; }
  const e = data.env ?? {}, st = data.settings ?? {};
  $('env').innerHTML = `${esc(e.gpu ?? 'unknown GPU')}${e.software ? ' <span class="soft">(a software GPU: no graphics card)</span>' : ''} · ${st.width}×${st.height} · ${st.runs} runs of ${st.frames} frames after ${st.warm}${st.load > 1 ? `, ${st.load} frames a sample` : ''} · GPU timer ${e.timer ? 'given' : 'not given by this browser'}${Object.entries(st.cob3d ?? {}).filter(([, v]) => !v).map(([k]) => ` · cob3d without ${k}`).join('')} · ${esc((data.when ?? '').slice(0, 16).replace('T', ' '))}${data.build?.commit ? ` · cob3d ${esc(data.build.commit.slice(0, 7))}` : ''}`;
  const rows = SCENES.filter(s => find(data, s.id, 'cob3d') || find(data, s.id, 'three'));
  const head = ['Scene', `cob3d`, `three.js`, 'cob3d ÷ three.js', ...(then ? ['Then', 'Change'] : []), 'GPU time', 'JavaScript', 'First frame'];
  $('table').innerHTML = `<thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(s => {
    const a = find(data, s.id, 'cob3d'), b = find(data, s.id, 'three'), r = ratioOf(data, s.id, m), was = then && ratioOf(then, s.id, m);
    const change = r && was ? r.value / was.value - 1 : null;
    const pair = (k) => `<td>${ms(a?.[k]?.median)} / ${ms(b?.[k]?.median)} ms</td>`;
    return `<tr><td>${s.title}<small>${s.weighs}</small></td>${cell(a, m)}${cell(b, m)}<td>${times(r)}${r ? `<span class="ci">${times({ value: r.ci[0] })} to ${times({ value: r.ci[1] })}</span>` : ''}</td>`
      + (then ? `<td>${times(was)}</td><td class="${change === null ? '' : change > 0.02 ? 'worse' : change < -0.02 ? 'better' : ''}">${change === null ? '–' : `${change > 0 ? '+' : ''}${(change * 100).toFixed(0)}%`}</td>` : '')
      + `${pair('gpu')}${pair('cpu')}<td>${ms(a?.firstMs)} / ${ms(b?.firstMs)} ms</td></tr>`;
  }).join('')}</tbody>`;
  chart(rows.map(s => ({ s, r: ratioOf(data, s.id, m), was: then ? ratioOf(then, s.id, m) : null })), m);
}

function chart(rows, m) {
  const svg = $('chart'), W = 760, left = 190, right = 70, rowH = 34, top = 26, H = top + rows.length * rowH + 8;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const vals = rows.flatMap(({ r, was }) => [r, was].filter(Boolean).flatMap(x => [x.ci[0], x.ci[1]]));
  let lo = Math.min(0.5, ...vals), hi = Math.max(4, ...vals);
  lo = 2 ** Math.floor(Math.log2(lo)); hi = 2 ** Math.ceil(Math.log2(hi));
  const x = v => left + (Math.log2(v) - Math.log2(lo)) / (Math.log2(hi) - Math.log2(lo)) * (W - left - right);
  let out = '';
  for (let t = lo; t <= hi + 1e-9; t *= 2) out += `<line class="${t === 1 ? 'one' : 'grid'}" x1="${x(t)}" x2="${x(t)}" y1="${top - 8}" y2="${H - 4}"/><text class="dim" x="${x(t)}" y="${top - 12}" text-anchor="middle">${t < 1 ? `1/${1 / t}` : t}×</text>`;
  rows.forEach(({ s, r, was }, i) => {
    const y = top + i * rowH + rowH / 2;
    out += `<text x="${left - 10}" y="${y + 4}" text-anchor="end">${esc(s.title)}</text>`;
    if (!r) { out += `<text class="dim" x="${left + 6}" y="${y + 4}">no ${METRICS[m]} for both</text>`; return; }
    const x0 = x(1), x1 = x(r.value);
    out += `<rect class="${r.value > 1 ? 'slow' : 'fast'}" x="${Math.min(x0, x1)}" y="${y - 9}" width="${Math.max(1, Math.abs(x1 - x0))}" height="18" rx="3"><title>${s.title}: ${times(r)} (${times({ value: r.ci[0] })} to ${times({ value: r.ci[1] })})</title></rect>`;
    out += `<line class="whisker" x1="${x(r.ci[0])}" x2="${x(r.ci[1])}" y1="${y}" y2="${y}"/><line class="whisker" x1="${x(r.ci[0])}" x2="${x(r.ci[0])}" y1="${y - 5}" y2="${y + 5}"/><line class="whisker" x1="${x(r.ci[1])}" x2="${x(r.ci[1])}" y1="${y - 5}" y2="${y + 5}"/>`;
    if (was) out += `<circle class="then" cx="${x(was.value)}" cy="${y}" r="5"><title>Then: ${times(was)}</title></circle>`;
    out += `<text x="${Math.max(x1, x(r.ci[1])) + 8}" y="${y + 4}">${times(r)}</text>`;
  });
  svg.innerHTML = out;
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/* ---------------------------------------------------------------- files */
$('save').addEventListener('click', () => {
  const data = setOf($('which').value); if (!data) return;
  const name = `cob3d-bench-${(data.env?.gpu ?? 'gpu').replace(/[^a-z0-9]+/gi, '-').slice(0, 40).toLowerCase()}-${data.when.slice(0, 10)}.json`;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('load').addEventListener('change', async e => {
  for (const f of e.target.files) {
    try {
      const data = JSON.parse(await f.text());
      if (data.suite !== 'cob3d-bench' || !Array.isArray(data.results)) throw new Error('not a cob3d bench file');
      sets.push({ label: `${f.name}`, data });
      refreshSets(f.name);
    } catch (err) { say(`${f.name}: ${err.message}`); }
  }
  render(); e.target.value = '';
});
$('save').disabled = true;
for (const id of ['metric', 'which', 'against']) $(id).addEventListener('change', () => { $('save').disabled = !setOf($('which').value); render(); });
$('go').addEventListener('click', run);
$('stop').addEventListener('click', () => { stopping = true; say('Stopping after this run…'); });

await bundled();
$('save').disabled = !setOf($('which').value);
if (q.has('auto')) window.benchDone = await run();
