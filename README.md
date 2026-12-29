# cob3d

A small 3D engine written in COBOL. The scene graph, the camera, the lights and every material are COBOL programs:
the scene runs on the CPU, and the materials run on the GPU, compiled as the page loads by
[cobgl](https://github.com/cobolverse/cobgl). It loads a real glTF model and lights it physically.

**See it: [cobolverse.github.io/cob3d](https://cobolverse.github.io/cob3d/)**, and
[race it against three.js](https://cobolverse.github.io/cob3d/compare.html).

![A lamp post at dusk on wet cobblestones, its lantern glowing, drawn by COBOL](docs/lantern.png)

*Drawn by the reference renderer: the same COBOL, run on a CPU. CI holds the GPU's picture to it.*

It isn't a port of three.js. It takes three.js's core ideas and writes them the way COBOL would:

| three.js | cob3d |
|---|---|
| `Object3D` and a scene graph | `01 SCENE` in [`SCENE.cpy`](cobol/SCENE.cpy): a table of nodes, each a move, a turn (a quaternion), a size and a sway. [`SCENE.cob`](cobol/SCENE.cob) walks it, parents first, and writes every node's matrix, a column to an `OCCURS` |
| `PerspectiveCamera`, `OrbitControls`, `FlyControls` | the `CAMERA` group in the same record: it circles a point or stands free, eases toward where the page wants it, and SCENE makes the view and lens matrices |
| `Raycaster`, `Vector3.project` | [`PICK.cob`](cobol/PICK.cob), which asks of every row of the cast whether the line from the eye goes through its triangles, and [`PIN.cob`](cobol/PIN.cob), where a point of the world is on the screen |
| `PointLight`, `DirectionalLight` | the `LIGHT` table: a point light rides on a node, so the flame swings with the lamp, and wavers by two waves that never line up |
| `BufferGeometry` | tables loaded from the glTF file: `TRIANGLES`, `POSITIONS`, `NORMALS-IN`, `TANGENTS` and `UVS`, a thousand and twenty-four to a row. Their sizes are written into a copybook as the model loads, as a COBOL shop would generate one from a data dictionary |
| the vertex shader | [`MESH.cob`](cobol/MESH.cob): called three times for each triangle, it looks up the triangle, then the corner, then the corner's node |
| `MeshStandardMaterial` | [`LIT.cob`](cobol/LIT.cob), a `PROCEDURE DIVISION`: base colour, metal and roughness, a normal map and glow, each read by [`SAMPLE.cpy`](cobol/SAMPLE.cpy), one bilinear paragraph `COPY`d once for each texture, `REPLACING` its names |
| the lighting chunks | [`LIGHTING.cpy`](cobol/LIGHTING.cpy), the paragraphs every material `PERFORM`s: GGX, Smith and Schlick for each light, a sky and ground all round, and ACES film |
| a custom `ShaderMaterial` | [`COBBLES.cob`](cobol/COBBLES.cob): a material with no textures at all. Stones, mortar and puddles are worked out pixel by pixel, and lit by the same paragraphs |

The parts that aren't COBOL are the glue a browser needs: [`src/gltf.js`](src/gltf.js) reads the file and decodes its
textures, and [`src/cob3d.js`](src/cob3d.js) hands the tables to the GPU and SCENE's answers to the stage each frame.

## Use it

```js
import { createEngine, loadGLTF, orbit } from './cob3d/src/cob3d.js';

const engine = await createEngine(canvas);
const box = engine.show(await loadGLTF('model.glb'), {
  lights: [{ kind: 'point', at: [0, 5, 0], tint: [1, 0.7, 0.4], power: 300 }, { kind: 'sun', at: [-1, 2, 1], power: 0.5 }],
});
engine.camera({ lookAt: box.centre, distance: box.radius * 3, now: true });
engine.build();                     // compiles the COBOL for the GPU; a mistake throws with its file and line
orbit(canvas, engine);
requestAnimationFrame(function tick() { engine.frame(); requestAnimationFrame(tick); });
```

| | |
|---|---|
| `show(model, { nodes, lights })` | a model from `loadGLTF`. `nodes` is its node list, changed if you like: [`demo/lantern.js`](demo/lantern.js) adds a hook for the lamp to swing from |
| `node.sway` | `{ axis, degrees, seconds, phase }`: a turn that rises and falls with the clock, worked out in SCENE |
| `camera({ yaw, pitch, distance, lookAt, at, free, fov, drift, ease, now })` | where the camera wants to be. It eases there unless `now`. With `lookAt` it circles that point; with `at` it stands there and looks along `yaw` and `pitch` |
| `build(extra)` | puts the sky, the ground and a pass for each material on the stage. `extra` is more [cobgl passes](https://github.com/cobolverse/cobgl#the-stage), such as your own COBOL material |
| `engine.L` | SCENE's `LINKAGE SECTION`, as cobgl's JavaScript target has it: the whole scene graph, to read or change |
| `engine.dials`, `engine.stage.turn(name, value)` | every `VALUE` with an 88 range, such as `EXPOSURE` or `WETNESS`, and a way to turn it without compiling |
| `loadSources(base)` | the engine's COBOL as text, for `createEngine(canvas, { sources })` and `createCore`. Without it, `createEngine` fetches its own |
| `createCore(sources)` | everything but the GPU, for tests and for the reference renderer |
| `createMeter(gl)`, in `src/meter.js` | the frame meter of the demo pages: the time between frames, and the GPU's own where the browser gives it |
| `createEngine(canvas, { direct, antialias, indexed, blend })` | `direct` (on) draws straight on the canvas, so `engine.stage.read()` has to come in the same task as the frame; `antialias` (off) smooths edges by multisampling; `indexed` (on) draws from the model's list of corners. Off, MESH is called three times a triangle, which SwiftShader runs faster for very dense meshes; `blend` (off) reads a texture seen small from two of its smaller copies and blends them, as three.js does, where off reads the nearest one |

A material of your own is a pixel program that `COPY`s `SHADING`, `LIGHTS` and `AMBIENT`, fills in `SHADE-NORMAL`,
`ALBEDO`, `METALNESS`, `ROUGHNESS`, `OCCLUSION` and `GLOW`, `PERFORM`s `LIGHT-THE-SURFACE` and `COPY`s `LIGHTING`
at the end. `COBBLES.cob` is one.

It reads glTF 2.0 (`.glb`, or `.gltf` with its textures in the file), triangles only, one set of texture
coordinates, and the metal-roughness material with its base colour, metal-roughness, normal and emissive textures. It
doesn't yet do skins, morph targets, animations from the file, a separate occlusion texture, or a model's own
transparency or shadows. (Casts and crowds, below, have both.)

## Effects

What Star Cob 3D, Column 72 and Ferrite each wrote for themselves is here now, so the next page starts where they
ended. [See them all in one yard](https://cobolverse.github.io/cob3d/effects.html), and
[the lantern with the film over it](https://cobolverse.github.io/cob3d/index.html?film).

![Steel pillars and painted crates on a stone slab at dusk, with the sun's shadows, sparks from a fountain, halos round four lamps and shots circling, under a glow](docs/effects.jpg)

| | COBOL | JavaScript |
|---|---|---|
| The film: glow round what is brighter than white, the light rolled off as film does, a lens's fringes, darker corners, grain, and HURT, FLASH and FADE | [`BRIGHT`](cobol/BRIGHT.cob), [`BLUR`](cobol/BLUR.cob), [`FINISH`](cobol/FINISH.cob), whose paragraphs are [`FILM`](cobol/FILM.cpy) | `createEngine(canvas, { film: true })` |
| Glows: sparks, shots, engine fire, rings, halos, lamps, dust and steam, thousands in one draw, each facing the eye, stretched along its way or lying flat | [`GLOWS`](cobol/GLOWS.cob), [`FLARE`](cobol/FLARE.cob), whose twelve kinds are [`FLARES`](cobol/FLARES.cpy) | `createGlows({ room })`, `GLOW` |
| Particles that fly, fall, slow and fade, drawn as glows | | `createParticles({ room, gravity })` |
| The cast: many of each shape in one draw, each a row of a table, turned by a quaternion, sized, tinted, flashed and glowing | [`CRAFT`](cobol/CRAFT.cob), and [`SOLID`](cobol/SOLID.cob), a material for it | `createCast(shapes, blocks)`, `turns` |
| The sun's shadows: the cast drawn again from the sun, and a paragraph any material can `COPY` to be held to it | [`DEPTH`](cobol/DEPTH.cob), [`SHADOW`](cobol/SHADOW.cpy) | `createShadows({ scale, deep })` |

```js
import { createEngine, createCast, createGlows, createParticles, createShadows, turns, GLOW } from './cob3d/src/cob3d.js';

const engine = await createEngine(canvas, { film: true, ground: false });
const cast = createCast({ 1: crate }, [{ name: 'CRATES', shape: 1, cap: 64, caster: true }]);
const glows = createGlows({ room: 2048 }), sparks = createParticles({ room: 512 }), sun = createShadows();
engine.build([...cast.passes(engine.sources, { shadows: sun }), glows.pass(engine.sources)]);
requestAnimationFrame(function tick(ms) {
  const t = ms / 1000;
  cast.clear(); glows.clear();
  cast.put('CRATES', [0, 0.5, 0], { turn: turns.about([0, 1, 0], t), tint: [0.8, 0.2, 0.1] });
  sparks.emit({ at: [0, 1, 0], v: [Math.random() - 0.5, 6, Math.random() - 0.5], life: 1 });
  sparks.step(1 / 60); sparks.draw(glows);
  glows.add(GLOW.RING, [0, 1, 0], 3, [1, 0.6, 0.3], 2, { life: t % 1 });
  if (cast.grow()) engine.build([...cast.passes(engine.sources, { shadows: sun }), glows.pass(engine.sources)]);
  engine.frame(t, { ...cast.values(), ...glows.values(), ...sun.values({ toward: [-0.4, 0.8, 0.3], reach: 20 }) });
  requestAnimationFrame(tick);
});
```

| | |
|---|---|
| `film` | `true`, or `{ size }`: everything is drawn to `PLATE`, far brighter than white if it likes, and the film develops it onto the screen. LIT and COBBLES leave the film to it; SKY's colours are handed to it as what will develop to them. A pass with `after: true` comes after the film. The page sets `HURT`, `FLASH` and `FADE` in `frame`'s values |
| `createGlows({ room })` | `add(kind, at, size, ink, power, { way, long, life, own, flat })`, a row each, until `room`; `clear()`; `values()`; `pass(sources, { pixel })`, with `pixel` a FLARE of the page's own |
| `createParticles({ room, gravity, drag })` | `emit({ at, v, life, size, grow, ink, power, kind, weight, drag })`; `step(dt)`; `draw(glows)`. When it is full, a new one takes the oldest's place |
| `createCast(shapes, blocks, { forms })` | `shapes` is `{ [number]: [[a, b, c, paint, shade], ...] }`, numbers from 1; `blocks` is `[{ name, shape, cap, caster }]`, shape 0 for a block of any shape. `put(block, at, { turn, size, tint, flash, glow, age, own, shape })`; `clear()`; `values()`; `held()`; `passes(sources, { pixel, shadows })`. When a frame put more in a block than it had room for, `grow()` lays them out again and says so: build again |
| `createCast(…, { forms: true })` | then `put` takes `stretch: [x, y, z]`, how far each way of the shape is pulled out, and `clear`, how much can be seen through it, from 0 to 1. See [crowds, letters and glass](#crowds-letters-and-glass) |
| `createShadows({ scale, deep })` | `values({ centre, toward, reach, aspect })`: the sun's box round `centre`, looking down the light from `toward`. The first light is the sun that casts them |
| `turns` | quaternions: `about(axis, radians)`, `of(yaw, pitch, roll)`, `facing(way, up)`, which turns what faced z to face `way`, `then(a, b)`, `apply(q, way)` |

A page that wants more writes its own pixel program and `COPY`s the paragraphs: a FINISH of its own `COPY`s `FILMWS`
and `FILM`, and does more between `TAKE-THE-PLATE` and `DEVELOP`, as Star Cob's slowed time and slipping lines would;
a FLARE of its own `COPY`s `FLARES` and adds kinds to the `EVALUATE`; any material `COPY`s `SHADOW` and `SHADOWWS`, as
SOLID does. A material of the cast's reads `HANDED` as well as `SURFACE`. Tables and pictures whose size the page
decides are written into copybooks as the page starts: `GLOWTABLE`, `CAST`, `SHAPES`, `PLATES`, `SUNPIC`, `FILMED`.

The reference renderer draws all of it: pictures at their scale, instanced draws, light added, depth tested and not
written. [`test/fx.test.mjs`](test/fx.test.mjs) holds each program to plain JavaScript (BLUR's bell, BRIGHT's knee,
ACES, a glow's corners, a turned corner, the sun's box and who is in its way), and CI draws the yard on the GPU and on
the CPU and holds one to the other, in Chrome on SwiftShader and on Windows through Direct3D 11.

## Point, click and draw over it

A game or a map needs words and buttons over its planets, and to know which planet was clicked.
[The star system](https://cobolverse.github.io/cob3d/system.html) has both: cob3d draws the planets and cobgl's overlay
the names, the map and the panel, in the same frame of the same canvas.

```js
import { createEngine, createCast, createInput, createLoop, createOverlay, createFont, createControls } from './cob3d/src/cob3d.js';

const engine = await createEngine(canvas, { film: true, ground: false });
const cast = createCast({ 1: ball }, [{ name: 'PLANETS', shape: 1, cap: 8 }]);
const input = createInput(canvas), controls = createControls(engine, { kind: 'orbit' });
const ink = createOverlay({ fonts: { BODY: createFont({ family: 'sans-serif' }) } });
engine.stage.hold(ink.held());
engine.build([...cast.passes(engine.sources), ink.pass()]);      // the overlay comes last, after the film

createLoop(({ seconds, step }) => {
  const now = input.poll(), over = ink.at(now.x, now.y);          // the overlay has the pointer first
  controls.step(now, step, { over: over !== null });
  cast.clear(); cast.put('PLANETS', at, { id: 'MARS', size: 2 });
  engine.begin(seconds);                                          // SCENE runs: the camera is this frame's
  const hit = over === null && now.clicked ? engine.pick(cast, now.x, now.y) : null;
  const p = engine.pin(at);
  ink.clear(...engine.size);
  if (p.inside) ink.text(hit?.id ?? 'Mars', p.x + 12, p.y, '#fff');
  engine.end({ ...cast.values(), ...ink.values() });              // and everything is drawn
}).start();
```

| | |
|---|---|
| `engine.begin(seconds)`, `engine.end(values)` | the two halves of `frame`. Between them the camera is where it will be drawn from, so names don't trail behind what they name |
| `engine.pin([x, y, z])` | where that is on the canvas, in CSS pixels: `{ x, y, deep, inside }` |
| `engine.pick(cast, x, y, { slack, through })` | what is there, nearest first: the `id` it was `put` with, which cast it is `of`, and where the line met it. `cast` can be a crowd, or a list of casts and crowds. `slack` is how many pixels off still counts, for small things and for fingers. With `through`, what can be seen through isn't there |
| `createControls(engine, { kind })` | `'orbit'`, `'fly'` or `'walk'`; `step(now, dt, { over })` each frame, and `become(kind)` |
| `createInput`, `createLoop`, `createOverlay`, `createFont`, `loadPicture` | cobgl's own: [input, time and an overlay](https://github.com/cobolverse/cobgl#input-time-and-an-overlay) |

`pick` tests triangles on the CPU and knows casts and crowds, not the nodes of a glTF model. It reads no pixels back from
the GPU, so it doesn't make the frame wait. [`test/pointing.test.mjs`](test/pointing.test.mjs) holds both programs to
plain JavaScript and to what the reference renderer drew.

## Crowds, letters and glass

[The stockroom](https://cobolverse.github.io/cob3d/stockroom.html) has 12,288 cartons with a number printed on each.
Click one and it slides off its shelf and turns to glass. Ask for an item, and every carton without it turns clear.

![A carton of glass with nine green blocks of core memory in it, in front of shelves of brown cartons with numbered labels](docs/stockroom.jpg)

A cast is put on the stage anew each frame. **A crowd** stands there: its rows are a table that the page or a COBOL
program fills, and it stays on the graphics card until it changes.

```js
import { createEngine, createCrowd, createFont, createLetters, createPrint, turns } from './cob3d/src/cob3d.js';

const crowd = createCrowd({ 1: carton }, { room: 20000, shape: 1, forms: true });
const stack = crowd.program(source, { file: 'STOCK.cob' });      // COPYs CAST and MOVEs to PLACE-X(R, K) and the rest
stack({ RACKS: 8, BAYS: 128 });                                   // runs it, and the crowd is what it wrote

const letters = createLetters(em => createFont({ family: 'monospace', weight: 700, em }));
const signs = createPrint(letters, { room: 1000 });
signs.write('AISLE 7', [0, 6, 0], { size: 0.5, glow: 0.5, align: 'middle', turn: turns.facing([1, 0, 0]) });

engine.build([...crowd.passes(engine.sources), ...signs.passes(engine.sources)]);
// Later, when something happens to row 300:
crowd.set(300, { clear: 0.8, stretch: [1, 2, 1] });
const hit = engine.pick(crowd, x, y);                             // { row, at, distance, point }
```

| | COBOL | JavaScript |
|---|---|---|
| A crowd: thousands of rows of `CAST`, kept on the GPU until they change | [`CRAFT`](cobol/CRAFT.cob) draws it, as it does the cast | `createCrowd(shapes, { room, shape, forms, caster, name })` |
| What can be seen through, painted from the back to the front, inside before outside | [`ORDER`](cobol/ORDER.cob) sorts it for the eye of each frame, [`SOLID`](cobol/SOLID.cob) is clear where the actor is | `clear` in a cast or a crowd with `forms: true`, which has its own `createOrder(owner)` for the sorting |
| Words that stand in the world, lit as what they stand on, or glowing | [`INSCRIBE`](cobol/INSCRIBE.cob), [`INK`](cobol/INK.cob) | `createLetters(font)`, `createPrint(letters, { room })` |
| Letters printed by a material, such as a number that is the row's own | [`LETTERING`](cobol/LETTERING.cpy), with [`PRINTWS`](cobol/PRINTWS.cpy) | `passes(sources, { pixel, books: letters.books(), values: letters.held() })` |

| | |
|---|---|
| `crowd.places`, `.turns`, `.paints`, `.mores`, `.forms` | the tables, four numbers to a row, in `CAST`'s order. Change them, then `crowd.touch('paints')`, or `touch()` for them all: they go to the GPU before the next frame, and only then |
| `crowd.set(row, { at, size, turn, tint, flash, glow, age, own, shape, stretch, clear })` | one row, and only what is named |
| `crowd.count` | how many rows are drawn and picked |
| `crowd.program(source, { file, books, writes })` | a COBOL program for the CPU that `COPY`s `CAST` and has the tables it changes in its `PROCEDURE DIVISION USING`. Returns a function that takes values by COBOL name, runs it and returns its `LINKAGE SECTION`. An `ACTOR-TOTAL` in it is `crowd.count` |
| `crowd.passes(sources, { pixel, file, books, values, shadows })` | its passes. They carry its tables, so `frame` needs no values for them |
| `print.write(text, at, { size, ink, glow, clear, turn, align, leading })` | a line, or several with `\n`. It reads along x and faces z until `turn` turns it. `print.clear()` takes them all away, and `letters.measure(text, size)` says how wide a line is |

A material that is to be seen through has an `OUT-A` in its `COLOR-OUT`, and finds how clear the actor is in `SF-CLEAR`
of `HANDED`. [`CARTON.cob`](demo/cob/CARTON.cob) is one, and prints its own label. What is clear is sorted by where its
middle is, within one cast or crowd: two that pass through each other, or a clear cast among a clear crowd, can come
out in the wrong order. A shape that is hollowed can show its own insides in the wrong order too. What is clear casts no
shadow.

Changing the code? [`AGENTS.md`](AGENTS.md) says where things are, what to run and what to keep to, for people and for AI agents.

## How do we know it's right?

The same COBOL is compiled twice: for the GPU, and by cobgl's JavaScript target for the CPU.
[`test/reference.mjs`](test/reference.mjs) is a small rasterizer that draws a frame with the CPU programs, a triangle at a
time, with a depth buffer, the vertex program called for every corner and the pixel program for every pixel. CI draws
the lantern both ways in Chrome and holds the GPU's picture to the reference: on the last run, 95% of the pixels were the
same to the last bit, and the mean difference was 0.0003.

[`test/engine.test.mjs`](test/engine.test.mjs) holds SCENE to plain JavaScript matrices: a node where its parents put it,
normals turned by the inverse, turned, the camera looking where it says, and a light riding on its node.

```sh
npm test                       # Node only
sh site/build.sh _site && npm install --no-save playwright-core@1 && node site/check.mjs _site   # Chrome
```

## How fast is it?

[The bench](https://cobolverse.github.io/cob3d/bench/) says where the time goes. Eight scenes each weigh one part of a
frame: the lantern; an empty frame; every pixel lit by one light, then four; four textures near and far; a sphere of
262,144 triangles; and 64 boxes with a material each. Each is built for cob3d and for three.js from the same triangles
and texels, and run one engine at a time in a fresh WebGL context. It keeps the frame time waited for, the GPU's own
time where the browser gives it, frames back to back and the JavaScript in each frame, as medians with 95% intervals,
and exports JSON to hold one machine's results against another's. [The race](https://cobolverse.github.io/cob3d/compare.html)
is the lantern alone, at 1280 by 720.

CI has no graphics card, so its numbers come from SwiftShader, Chrome's software GPU. Each build runs the bench, puts the
table in its summary and on the bench page, and fails if a scene's cob3d ÷ three.js gets clearly worse than
[`bench/baseline.json`](bench/baseline.json), and is worse again when it is measured on a second machine. On December 26, 2026, at 640 by 360 on SwiftShader, before and after the
speedups in this repository and [cobgl#15](https://github.com/cobolverse/cobgl/pull/15):

| Scene | cob3d ÷ three.js, before | after |
|---|---|---|
| The lantern | 3.26× | 0.92× |
| An empty frame | 17.1× | 1.33× |
| Every pixel, one light | 2.93× | 0.87× |
| Every pixel, four lights | 2.35× | 0.77× |
| Every pixel, four textures | 1.04× | 0.76× |
| Textures, far away | 1.01× | 0.78× |
| Many vertices | 3.18× | 1.86× |
| Many draws | 5.45× | 1.39× |

The race, at 1280 by 720, went from 39.1 ms against three.js's 10.6 ms to 8.2 ms against 9.2 ms. What made the
difference: textures that are bytes go to the GPU as bytes; a model is drawn from its list of corners, so a shared corner
is worked out once; materials whose textures are the same size share one GPU program; a texture the model doesn't have
isn't read; MESH and LIGHTING read each row of a table once; the stage changes only the GL state that differs from the
pass before; the frame is drawn straight on the canvas; and the demo no longer asks its canvas for an antialiased
context before the engine does, which had made cob3d draw the race 4× multisampled.

A software GPU is not a graphics card, and the two engines don't slow down by the same amount on one: on SwiftShader,
reading a texture in COBOL costs about what the GPU's own filtering costs, and on a graphics card it costs more. Run the
bench on yours and keep the JSON; the bench page holds it against CI's.

### On a graphics card

[`bench/results/rtx5080.json`](bench/results/rtx5080.json) is a run on an RTX 5080 (Edge on Windows, at 1280 by 720,
of commit 208cb9f, before the mipmaps below), and it is on the bench page as a set to compare with. On a card that fast,
every scene's frame takes 0.2 to 0.5 ms for both engines, and that is mostly the wait for the GPU to hand back a pixel,
not drawing. So the frame time can make cob3d look 2 or 3 times slower when the work differs by microseconds. The GPU's
own timer says what each engine's draw cost:

| Scene | cob3d GPU time | three.js | cob3d ÷ three.js |
|---|---|---|---|
| The lantern | 23.0 µs | 8.6 µs | 2.67× |
| An empty frame | 8.0 µs | 2.6 µs | 3.1× |
| Every pixel, one light | 19.3 µs | 16.4 µs | 1.18× |
| Every pixel, four lights | 30.8 µs | 29.0 µs | 1.06× |
| Every pixel, four textures | 33.4 µs | 24.3 µs | 1.38× |
| Textures, far away | 82.6 µs | 22.6 µs | 3.65× |
| Many vertices | 27.4 µs | 55.5 µs | 0.49× |
| Many draws | 23.3 µs | 16.0 µs | 1.45× |

Lighting costs about the same as three.js's, and the big sphere is quicker. The gap is in textures, and most of all in
textures seen small, which cob3d read at full size. The empty frame's gap is about 5 µs.

So each texture now keeps its smaller copies, a half, a quarter and so on, beside it in its table, and LIT reads the copy
whose texels are nearest a pixel apart (`cobol/MIPS.cpy`). That is the same number of reads, from a small table that
stays in the GPU's cache. With `blend` on, it reads two copies and blends them, as three.js does; on SwiftShader that
doubles the texture time (four textures went to 1.43× three.js), so it is off unless asked for. On SwiftShader the
one-copy reads cost a little arithmetic: four textures, near and far, went from 0.76× to 0.83×. What they save on a
graphics card needs a run on one. To load a fast card, set Load
on the bench to 32 or 128: each sample then draws that many frames and divides.

CI's baseline stays SwiftShader's, because CI has no graphics card, and a baseline only means something against runs
on the same machine.

## Credits

The Lantern model is by Microsoft, [CC0](https://creativecommons.org/publicdomain/zero/1.0/), from the
[Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Lantern).
three.js (r188, in `vendor/three`, for the race only) is MIT licensed, and so are its authors' loaders. The fonts are
IBM Plex and Unbounded, under the SIL Open Font License (in `demo/fonts`).
