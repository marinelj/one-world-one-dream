// People: simplify, 1024/512 px WebP, small integers. node people.mjs <dir> <out> <triangles body> <triangles hair> name ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, dedup, prune, quantize, textureCompress, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp'; import fs from 'fs';
const [, , inn, out, tb, th, ...list] = process.argv; await MeshoptSimplifier.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await Promise.all(list.map(async id => {
  const d = await io.read(`${inn}/${id}.glb`), n = p => p.getIndices().getCount() / 3; await d.transform(weld()); const log = [];
  for (const p of d.getRoot().listMeshes()[0].listPrimitives()) { const a = n(p), hair = p.getMaterial().getName() === 'hair', t = hair ? +th : +tb; if (a > t) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: t / a, error: hair ? .03 : .01, lockBorder: false }); log.push(a + '->' + Math.round(n(p))); }
  await d.transform(dedup(), prune(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12, quantizeColor: 8, quantizeWeight: 8 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /baseColor/, quality: 82 }), textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /normal/, resize: [512, 512], quality: 80 }));
  const o = `${out}/${id}.glb`; await io.write(o, d); console.log(id, log.join(' '), (fs.statSync(o).size / 1024 | 0) + 'KB');
}));
