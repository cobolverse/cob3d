// The lantern in three.js, set up as the cob3d page sets it up: the same model,
// the same hook and sway, the same lights, camera and film. For the race.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createMeter, bench, describe } from '../src/meter.js';
import { LIGHTS, backOff } from './lantern.js';

const q = new URLSearchParams(location.search), canvas = document.getElementById('view'), said = document.getElementById('said');
const size = q.get('size')?.split('x').map(Number) ?? null;
const say = (t, bad) => { said.textContent = t; said.classList.toggle('bad', !!bad); };

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(size ? 1 : Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = q.has('bench') ? new THREE.Color(0, 0, 0) : new THREE.Color().setRGB(0.16, 0.13, 0.17, THREE.SRGBColorSpace);
  const gltf = await new GLTFLoader().loadAsync(new URL('../models/Lantern.glb', import.meta.url).href);
  const root = gltf.scene.getObjectByName('Lantern'), chain = root.getObjectByName('LanternPole_Chain'), lamp = root.getObjectByName('LanternPole_Lantern');
  chain.geometry.computeBoundingBox();
  const hook = new THREE.Group(); hook.name = 'Hook';
  hook.position.set(chain.position.x, chain.position.y + chain.geometry.boundingBox.max.y, chain.position.z);
  root.add(hook);
  for (const n of [chain, lamp]) { n.position.sub(hook.position); hook.add(n); }
  scene.add(gltf.scene);
  if (q.get('ground') !== '0' && !q.has('bench')) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.75 }));
    floor.rotation.x = -Math.PI / 2; scene.add(floor);
  }
  // Lights, as cob3d has them: its falloff is power / (d² + 1), with the same window at the reach.
  const lit = LIGHTS.map(l => {
    const color = new THREE.Color(...l.tint);
    if (l.kind === 'sun') { const s = new THREE.DirectionalLight(color, l.power); s.position.set(...l.at); scene.add(s); return s; }
    const p = new THREE.PointLight(color, l.power, l.reach, 2); p.position.set(...l.at);
    (l.node ? scene.getObjectByName(l.node) : scene).add(p);
    return Object.assign(p, { flicker: l.flicker ?? 0, base: l.power });
  });
  scene.add(new THREE.HemisphereLight(new THREE.Color(0.09, 0.12, 0.22), new THREE.Color(0.05, 0.035, 0.03), Math.PI));
  // The camera, framed as lantern.js frames it.
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene), centre = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2;
  const fov = 38, look = new THREE.Vector3(centre.x, centre.y * 0.92, centre.z);
  let yaw = 205; const pitch = 9, drift = q.has('still') || q.has('bench') ? 0 : 5, deg = Math.PI / 180;
  const away = () => backOff(radius, fov, (size ? size[0] / size[1] : canvas.clientWidth / Math.max(1, canvas.clientHeight)) || 16 / 9);
  let distance = away(); addEventListener('resize', () => { distance = away(); });
  const camera = new THREE.PerspectiveCamera(fov, 1, distance / 200, distance * 12);
  function draw(t, dt = 0) {
    yaw += drift * dt;
    const w = size?.[0] ?? canvas.clientWidth, h = size?.[1] ?? canvas.clientHeight;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    camera.position.set(look.x + distance * Math.cos(pitch * deg) * Math.sin(yaw * deg), look.y + distance * Math.sin(pitch * deg), look.z + distance * Math.cos(pitch * deg) * Math.cos(yaw * deg));
    camera.lookAt(look);
    const a = 7 * deg * (Math.sin(2 * Math.PI * t / 3.4) + 0.18 * Math.sin(5.3 * Math.PI * t / 3.4));
    hook.quaternion.setFromAxisAngle(new THREE.Vector3(0.35, 0, 1).normalize(), a);
    for (const l of lit) if (l.flicker) l.intensity = l.base * (1 - l.flicker * (0.5 + 0.3 * Math.sin(t * 13.7 + 1) + 0.2 * Math.sin(t * 31.3 + 2)));
    renderer.render(scene, camera);
  }
  let triangles = 0; gltf.scene.traverse(o => { if (o.isMesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  say(`three.js r${THREE.REVISION}: ${triangles.toLocaleString('en')} triangles.`);
  return { renderer, draw, triangles };
}

start().then(async ({ renderer, draw, triangles }) => {
  const gl = renderer.getContext();
  if (q.has('bench')) {
    say('Racing…');
    const r = Object.assign(await bench(gl, s => draw(s), { frames: Number(q.get('frames')) || 120 }), { engine: 'three.js', triangles });
    window.result = r; parent.postMessage({ cob3dRace: r }, '*');
    say(`${r.median.toFixed(2)} ms a frame (median of ${r.frames}), on ${r.name}.`);
    return;
  }
  const meter = createMeter(gl), box = document.getElementById('meter');
  let last = null, shown = 0;
  const tick = now => {
    meter.begin(); draw(q.has('still') ? 1.5 : now / 1000, last === null ? 0 : (now - last) / 1000); meter.end(now); last = now;
    if (now - shown > 500) { shown = now; const [f, g, t, w] = describe(meter.read(), { triangles }); box.innerHTML = `<b>${f}</b><br>${g} · ${t}<br><span class="${meter.gpu.software ? 'soft' : ''}">${w}</span>`; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}).catch(e => { console.error(e); say(e.message, true); parent.postMessage({ cob3dRace: { error: e.message, engine: 'three.js' } }, '*'); });
