// The COBOL and the model, read from disk, for tests that run in Node.
import fs from 'node:fs';
import { PROGRAMS, BOOKS, FX_PROGRAMS, FX_BOOKS } from '../src/cob3d.js';
import { parseGLTF } from '../src/gltf.js';

const here = f => new URL(f, import.meta.url);
export const sources = {
  programs: Object.fromEntries([...PROGRAMS, ...FX_PROGRAMS].map(n => [n, fs.readFileSync(here(`../cobol/${n}.cob`), 'utf8')])),
  books: Object.fromEntries([...BOOKS, ...FX_BOOKS].map(n => [n, fs.readFileSync(here(`../cobol/${n}.cpy`), 'utf8')])),
};
/** The lantern, with a plain texture of the size a browser would decode it to. */
export async function lantern(size = 64) {
  const m = await parseGLTF(new Uint8Array(fs.readFileSync(here('../models/Lantern.glb'))));
  for (const mat of m.materials) {
    mat.maps = {};
    for (const [map, img] of Object.entries(mat.images)) mat.maps[map] = img ? { w: size, h: size, data: new Float32Array(size * size * 4).fill(0.5), given: true } : { w: 1, h: 1, data: Float32Array.of(1, 1, 1, 1), given: false };
  }
  return m;
}
