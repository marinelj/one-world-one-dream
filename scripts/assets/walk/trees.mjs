import { NodeIO } from '@gltf-transform/core';import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, quantize, textureCompress, mergeDocuments, unpartition, join, flatten } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';import sharp from 'sharp';import fs from 'fs';
await MeshoptSimplifier.ready;const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const tris = d => d.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
for (const a of process.argv.slice(2)) { const [key, t, out] = a.split(':');
  const w = await io.read(`../treeraw/${key}_wood.glb`), t0 = tris(w); await w.transform(weld());
  for (const e of [.004, .02, .08]) if (tris(w) > +t * 1.15) await w.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, +t / tris(w)), error: e }));
  await w.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 76 }));
  const l = await io.read(`../treeraw/${key}_leaf.glb`); await l.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 80 }));
  mergeDocuments(w, l); const r = w.getRoot(), s = r.listScenes(); s[1].listChildren().forEach(c => s[0].addChild(c)); s[1].dispose();
  await w.transform(dedup(), prune(), unpartition(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8 }));
  await io.write(`../glb/${out}.glb`, w); console.log(out, t0 | 0, tris(w) | 0, (fs.statSync(`../glb/${out}.glb`).size / 1024 | 0) + 'KB'); }
