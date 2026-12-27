// The benchmark's scenes. Each one puts weight on one part of a frame, so that
// a difference between the engines can be traced to where it comes from, and each
// is built twice from the same arrays: once for cob3d and once for three.js.
//
// A scene is { id, title, weighs, cob3d(ctx), three(ctx) }. Each builder returns
// { gl, build(), draw(seconds), triangles, draws }: build() compiles everything the
// first frame needs, and draw() draws a frame.
import { quad, sphere, box, textures, asTable, cob3dModel } from './synth.js';

const once = f => { let v; return () => (v ??= f()); };
const noise = once(() => { const t = textures(1024, 3); t.tables = { BASE: asTable(t.BASE), ORM: asTable(t.ORM), BUMP: asTable(t.BUMP), LAMP: asTable(t.LAMP) }; return t; });

const SUN = [{ kind: 'sun', at: [0.35, 0.5, 1], tint: [1, 0.94, 0.86], power: 2.4 }];
const FOUR = [[-1.6, 1, 1.2, [1, 0.6, 0.3]], [1.6, 1, 1.2, [0.4, 0.6, 1]], [-1.6, -1, 1.2, [0.5, 1, 0.5]], [1.6, -1, 1.2, [1, 0.4, 0.8]]]
  .map(([x, y, z, tint]) => ({ kind: 'point', at: [x, y, z], tint, power: 12, reach: 40 }));
const FOV = 40, NEAR = 0.1, FAR = 200;

/** A rectangle that fills the view from `distance` away, with a little to spare. */
function screenful(aspect, distance, repeat, textured) {
  const h = 2 * distance * Math.tan(FOV * Math.PI / 360) * 1.1;
  return { parts: [{ name: 'Wall', geometry: quad(h * aspect, h, repeat), material: 0 }],
    materials: [{ name: 'wall', roughness: 0.55, metalness: 0.1, color: [0.9, 0.85, 0.8], glow: textured ? [1, 1, 1] : [0, 0, 0], textures: textured ? noise() : null }],
    camera: { lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance } };
}

const SYNTH = {
  overhead: () => ({ parts: [{ name: 'Speck', geometry: quad(0.001, 0.001), material: 0 }], materials: [{}], lights: SUN, camera: { lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 50 } }),
  fill: ({ aspect }) => ({ ...screenful(aspect, 4, 1, false), lights: SUN }),
  lights: ({ aspect }) => ({ ...screenful(aspect, 4, 1, false), lights: FOUR }),
  textures: ({ aspect }) => ({ ...screenful(aspect, 4, 1, true), lights: SUN }),
  minified: ({ aspect }) => ({ ...screenful(aspect, 4, 8, true), lights: SUN }),
  vertices: () => ({ parts: [{ name: 'Ball', geometry: sphere(1, 256, 512), material: 0 }], materials: [{ roughness: 0.4, color: [0.8, 0.5, 0.3] }],
    lights: SUN, camera: { lookAt: [0, 0, 0], yaw: 20, pitch: 10, distance: 12 } }),
  draws: () => {
    const parts = [], materials = [];
    for (let i = 0; i < 64; i++) {
      const x = (i % 8) - 3.5, y = Math.floor(i / 8) - 3.5;
      parts.push({ name: `Box ${i}`, geometry: box(0.6), material: i, move: [x, y, 0], turn: [Math.sin(i) * 0.3, Math.cos(i * 1.7) * 0.3, 0, 0.9].map((v, k, a) => v / Math.hypot(...a)) });
      materials.push({ name: `paint ${i}`, color: [0.3 + 0.7 * ((i * 37) % 64) / 64, 0.3 + 0.7 * ((i * 11) % 64) / 64, 0.3 + 0.7 * ((i * 23) % 64) / 64], roughness: 0.2 + 0.7 * ((i * 13) % 64) / 64, metalness: i % 3 === 0 ? 1 : 0 });
    }
    return { parts, materials, lights: SUN, camera: { lookAt: [0, 0, 0], yaw: 0, pitch: 0, distance: 14 } };
  },
};

export const SCENES = [
  { id: 'lantern', title: 'The lantern', weighs: 'everything at once: the race scene, 5,394 triangles, four 1024² textures and three lights' },
  { id: 'overhead', title: 'An empty frame', weighs: 'what a frame costs before any pixel is lit: the CPU side, the clear, and getting the picture to the screen' },
  { id: 'fill', title: 'Every pixel, one light', weighs: 'the lighting maths, on every pixel, with one sun and no textures' },
  { id: 'lights', title: 'Every pixel, four lights', weighs: 'the lighting maths for each light: the same wall, lit by four point lights' },
  { id: 'textures', title: 'Every pixel, four textures', weighs: 'reading textures: four 1024² textures across the screen, near enough that a texel covers about a pixel' },
  { id: 'minified', title: 'Textures, far away', weighs: 'reading textures from afar: the same four, repeated eight times, where mipmaps would read a smaller level' },
  { id: 'vertices', title: 'Many vertices', weighs: 'the vertex program: a sphere of 262,144 triangles, small on the screen' },
  { id: 'draws', title: 'Many draws', weighs: 'one draw for each material: 64 boxes, each with its own material' },
];

const lightsFor = list => list;

/* ---------------------------------------------------------------- cob3d */

let sources;
async function cob3dEngine({ canvas, w, h, options = {} }) {
  const lib = await import('../src/cob3d.js');
  sources ??= await lib.loadSources(new URL('../cobol/', import.meta.url));
  const engine = await lib.createEngine(canvas, { sources, size: [w, h], ground: false, sky: false, indexed: options.indexed !== false, direct: options.direct !== false, blend: !!options.blend });
  return { lib, engine };
}
const counts = engine => ({ triangles: engine.counts.triangles, draws: engine.counts.materials });

async function cob3dLantern(ctx) {
  const { lib, engine } = await cob3dEngine(ctx);
  const [{ light }, model] = await Promise.all([import('../demo/lantern.js'), lib.loadGLTF(new URL('../models/Lantern.glb', import.meta.url), { textureSize: 1024 })]);
  light(engine, model, { drift: 0, aspect: ctx.w / ctx.h });
  return { gl: engine.gl, build: () => engine.build(), draw: s => engine.frame(s), ...counts(engine), engine };
}

async function cob3dSynth(ctx, make) {
  const { engine } = await cob3dEngine(ctx);
  const s = make({ aspect: ctx.w / ctx.h });
  engine.show(cob3dModel(s.parts, s.materials), { lights: lightsFor(s.lights) });
  engine.camera({ ...s.camera, fov: FOV, near: NEAR, far: FAR, drift: 0, now: true });
  return { gl: engine.gl, build: () => engine.build(), draw: t => engine.frame(t), ...counts(engine), engine };
}

/* ---------------------------------------------------------------- three.js */

async function threeRenderer({ canvas, w, h }) {
  const THREE = await import('three');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0, 0, 0);
  scene.add(new THREE.HemisphereLight(new THREE.Color(0.09, 0.12, 0.22), new THREE.Color(0.05, 0.035, 0.03), Math.PI));
  const camera = new THREE.PerspectiveCamera(FOV, w / h, NEAR, FAR);
  return { THREE, renderer, scene, camera };
}

/** cob3d's camera, as three.js has it: yaw and pitch in degrees about the point it looks at. */
function aim(THREE, camera, { lookAt, yaw, pitch, distance }) {
  const d = Math.PI / 180;
  camera.position.set(lookAt[0] + distance * Math.cos(pitch * d) * Math.sin(yaw * d), lookAt[1] + distance * Math.sin(pitch * d), lookAt[2] + distance * Math.cos(pitch * d) * Math.cos(yaw * d));
  camera.lookAt(new THREE.Vector3(...lookAt));
}

/** cob3d's lights, as three.js has them: its falloff is power / (d² + 1), faded at the reach. */
function threeLights(THREE, scene, list, nodeOf = () => null) {
  return list.map(l => {
    const color = new THREE.Color(...l.tint);
    if (l.kind === 'sun') { const s = new THREE.DirectionalLight(color, l.power); s.position.set(...l.at); scene.add(s); return s; }
    const p = new THREE.PointLight(color, l.power, l.reach ?? 100, 2); p.position.set(...l.at); ((l.node && nodeOf(l.node)) || scene).add(p);
    return Object.assign(p, { flicker: l.flicker ?? 0, base: l.power });
  });
}

const threeTextures = new WeakMap();
function texturesFor(THREE, t) {
  if (!threeTextures.has(t)) {
    const make = (bytes, srgb) => {
      const x = new THREE.DataTexture(bytes, t.size, t.size, THREE.RGBAFormat);
      x.wrapS = x.wrapT = THREE.RepeatWrapping; x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter;
      x.generateMipmaps = true; x.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; x.needsUpdate = true;
      return x;
    };
    const orm = make(t.ORM, false);
    threeTextures.set(t, { map: make(t.BASE, true), roughnessMap: orm, metalnessMap: orm, aoMap: orm, normalMap: make(t.BUMP, false), emissiveMap: make(t.LAMP, true) });
  }
  return threeTextures.get(t);
}

async function threeSynth(ctx, make) {
  const { THREE, renderer, scene, camera } = await threeRenderer(ctx);
  const s = make({ aspect: ctx.w / ctx.h });
  const materials = s.materials.map(m => new THREE.MeshStandardMaterial({
    color: new THREE.Color(...(m.color ?? [1, 1, 1])), roughness: m.roughness ?? 0.5, metalness: m.metalness ?? 0,
    emissive: new THREE.Color(...(m.glow ?? [0, 0, 0])), emissiveIntensity: m.glowStrength ?? 1,
    ...(m.textures ? texturesFor(THREE, m.textures) : {}),
  }));
  let triangles = 0;
  for (const p of s.parts) {
    const g = new THREE.BufferGeometry(), q = p.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(q.positions, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.normals, 3));
    g.setAttribute('tangent', new THREE.Float32BufferAttribute(q.tangents, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.uvs, 2));
    g.setIndex(q.indices); triangles += q.indices.length / 3;
    const mesh = new THREE.Mesh(g, materials[p.material]);
    mesh.position.set(...(p.move ?? [0, 0, 0])); mesh.quaternion.set(...(p.turn ?? [0, 0, 0, 1])); mesh.scale.set(...(p.size ?? [1, 1, 1]));
    scene.add(mesh);
  }
  threeLights(THREE, scene, s.lights);
  aim(THREE, camera, s.camera);
  return { gl: renderer.getContext(), build: () => renderer.compile(scene, camera), draw: () => renderer.render(scene, camera), triangles, draws: s.parts.length, renderer };
}

async function threeLantern(ctx) {
  const { THREE, renderer, scene, camera } = await threeRenderer(ctx);
  const [{ GLTFLoader }, { LIGHTS, backOff }] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), import('../demo/lantern.js')]);
  const gltf = await new GLTFLoader().loadAsync(new URL('../models/Lantern.glb', import.meta.url).href);
  const root = gltf.scene.getObjectByName('Lantern'), chain = root.getObjectByName('LanternPole_Chain'), lamp = root.getObjectByName('LanternPole_Lantern');
  chain.geometry.computeBoundingBox();
  const hook = new THREE.Group();
  hook.position.set(chain.position.x, chain.position.y + chain.geometry.boundingBox.max.y, chain.position.z);
  root.add(hook);
  for (const n of [chain, lamp]) { n.position.sub(hook.position); hook.add(n); }
  scene.add(gltf.scene);
  const lit = threeLights(THREE, scene, LIGHTS, name => scene.getObjectByName(name));
  scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(gltf.scene), c = b.getCenter(new THREE.Vector3()), radius = b.getSize(new THREE.Vector3()).length() / 2;
  const distance = backOff(radius, 38, ctx.w / ctx.h);
  camera.fov = 38; camera.near = distance / 200; camera.far = distance * 12; camera.updateProjectionMatrix();
  aim(THREE, camera, { lookAt: [c.x, c.y * 0.92, c.z], yaw: 205, pitch: 9, distance });
  const axis = new THREE.Vector3(0.35, 0, 1).normalize(), deg = Math.PI / 180;
  let triangles = 0; gltf.scene.traverse(o => { if (o.isMesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  const draw = t => {
    hook.quaternion.setFromAxisAngle(axis, 7 * deg * (Math.sin(2 * Math.PI * t / 3.4) + 0.18 * Math.sin(5.3 * Math.PI * t / 3.4)));
    for (const l of lit) if (l.flicker) l.intensity = l.base * (1 - l.flicker * (0.5 + 0.3 * Math.sin(t * 13.7 + 1) + 0.2 * Math.sin(t * 31.3 + 2)));
    renderer.render(scene, camera);
  };
  return { gl: renderer.getContext(), build: () => renderer.compile(scene, camera), draw, triangles, draws: 1, renderer };
}

/** Build a scene for one engine. */
export function build(id, engine, ctx) {
  if (!SCENES.some(s => s.id === id)) throw new Error(`There is no scene called ${id}.`);
  if (engine === 'cob3d') return id === 'lantern' ? cob3dLantern(ctx) : cob3dSynth(ctx, SYNTH[id]);
  if (engine === 'three') return id === 'lantern' ? threeLantern(ctx) : threeSynth(ctx, SYNTH[id]);
  throw new Error(`There is no engine called ${engine}.`);
}
