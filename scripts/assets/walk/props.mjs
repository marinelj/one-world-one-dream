// Poly Haven glTF -> small GLB: simplify, 512 px WebP textures, quantized. node props.mjs <in dir> <out dir> id:tris:tex[:nodeRegex:outId] ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, quantize, textureCompress, flatten, join, metalRough } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
const [, , inn, out, ...list] = process.argv; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tris = d => d.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
await Promise.all(list.map(async a => {
  const [id, t, tx, re, oid] = a.split(':'), dir = `${inn}/${id}/`, f = fs.readdirSync(dir).find(x => x.endsWith('.gltf'));
  const d = await io.read(dir + f);
  if (re) { const r = new RegExp(re); d.getRoot().listScenes().forEach(s => s.listChildren().forEach(n => { if (!r.test(n.getName())) n.dispose(); })); await d.transform(prune()); }
  const t0 = tris(d);
  d.getRoot().listMeshes().forEach(m => m.listPrimitives().forEach(p => ['TANGENT', 'TEXCOORD_1', 'TEXCOORD_2', 'COLOR_0'].forEach(s => { if (p.getAttribute(s)) p.setAttribute(s, null); })));
  await d.transform(flatten(), join({ keepNamed: false }), weld());
  if (t0 > +t) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: +t / t0, error: .02, lockBorder: false }));
  if (tris(d) > +t * 1.6) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: +t / tris(d), error: .1, lockBorder: false }));
  await d.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+tx, +tx], quality: 78 }));
  const o = `${out}/${oid || id}.glb`; await io.write(o, d);
  console.log(oid || id, Math.round(t0), '->', Math.round(tris(d)), (fs.statSync(o).size / 1024 | 0) + 'KB', 'mats', d.getRoot().listMaterials().map(m => m.getName() + (m.getAlphaMode() !== 'OPAQUE' ? '(' + m.getAlphaMode() + ')' : '')).join(','));
}));
