// The scene on the demo page: Khronos's Lantern sample model at dusk, with its
// lamp swinging on its chain. The model's own nodes are kept; a hook is added
// at the top of the chain, so that the chain and the lamp swing from it.

export const LIGHTS = [
  { kind: 'point', node: 'LanternPole_Lantern', at: [0, -0.4, 0], tint: [1, 0.62, 0.28], power: 900, reach: 70, flicker: 0.22 },
  { kind: 'sun', at: [-0.5, 0.8, 0.45], tint: [0.55, 0.65, 1], power: 0.5 },
  { kind: 'point', at: [-30, 18, -26], tint: [0.45, 0.55, 1], power: 260, reach: 140 },
];

/** The lantern's nodes, with a hook for the lamp to swing from. */
export function hang(model) {
  const nodes = model.nodes.map(n => ({ ...n }));
  const root = nodes.findIndex(n => n.name === 'Lantern');
  const chain = nodes.find(n => n.name === 'LanternPole_Chain'), lamp = nodes.find(n => n.name === 'LanternPole_Lantern');
  if (root < 0 || !chain || !lamp) return nodes;                     // another model: leave it as it is
  const top = chain.move[1] + (chain.local?.hi[1] ?? 0);
  const hook = { name: 'Hook', parent: root, move: [chain.move[0], top, chain.move[2]], turn: [0, 0, 0, 1], size: [1, 1, 1],
    sway: { axis: [0.35, 0, 1], degrees: 7, seconds: 3.4 } };
  nodes.push(hook);
  const at = nodes.length - 1;
  for (const n of [chain, lamp]) { n.parent = at; n.move = [n.move[0] - hook.move[0], n.move[1] - hook.move[1], n.move[2] - hook.move[2]]; }
  return nodes;
}

/** How far back the camera has to be for the whole of something `radius` across to fit, at this aspect. */
export function backOff(radius, fov, aspect) {
  const half = Math.min(fov / 2, Math.atan(Math.tan(fov * Math.PI / 360) * aspect) * 180 / Math.PI);
  return radius / Math.sin(half * Math.PI / 180) * 1.3;
}

/** Set the scene up on an engine (or a core), and point the camera at it. */
export function light(engine, model, { drift = 5, aspect = 16 / 9 } = {}) {
  const b = engine.show(model, { nodes: hang(model), lights: LIGHTS });
  const fov = 38, distance = backOff(b.radius, fov, aspect);
  engine.camera({ lookAt: [b.centre[0], b.centre[1] * 0.92, b.centre[2]], yaw: 205, pitch: 9, distance, fov, drift, near: distance / 200, far: distance * 12, now: true });
  return b;
}
