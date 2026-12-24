// Avatars and motion clips of the people around the pool.
//
// Source: Microsoft Rocketbox (MIT licence), https://github.com/microsoft/Microsoft-Rocketbox
//   npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
//   node tools/make_people.mjs <Microsoft-Rocketbox>/Assets assets/people
//
// p1..p8.glb.gz: skinned mesh, quantised. moves.glb.gz: one skeleton, all clips at 30 frames/s.
import fs from 'fs'; import zlib from 'zlib'; import * as THREE from 'three';
globalThis.window = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }), createElement: () => ({}) };
globalThis.FileReader = class { readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend(); }); } readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(r).toString('base64'); this.onloadend(); }); } };
console.warn = () => {};
const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js'), { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js'), { mergeVertices } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
const { NodeIO } = await import('@gltf-transform/core'), { ALL_EXTENSIONS } = await import('@gltf-transform/extensions'), F = await import('@gltf-transform/functions'), { MeshoptEncoder } = await import('meshoptimizer');
await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const [,, SRC, DST, only = ''] = process.argv, R = SRC.replace(/\/$/, '') + '/', OUT = DST.replace(/\/$/, '') + '/';
const load = (p) => { const b = fs.readFileSync(p); return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); };
const exp = (o, opt) => new Promise((r, j) => new GLTFExporter().parse(o, r, j, { binary: true, ...opt }));
const write = async (name, doc) => { const out = await io.writeBinary(doc), z = zlib.gzipSync(out, { level: 9 }); fs.writeFileSync(`${OUT}${name}.glb.gz`, z); console.log(name, `${z.length >> 10} KB`); };

const AV = { p1: 'Adults/Male_Adult_09', p2: 'Adults/Male_Adult_01', p3: 'Adults/Male_Adult_10', p4: 'Adults/Male_Adult_17', p5: 'Adults/Male_Adult_02', p6: 'Professions/Business_Male_06', p7: 'Adults/Female_Adult_12', p8: 'Adults/Male_Adult_14' };
if (only !== 'moves') for (const [id, d] of Object.entries(AV)) {
  const g = load(`${R}Avatars/${d}/Export/${d.split('/')[1]}.fbx`); g.animations = [];
  const root = new THREE.Group(); root.name = id;
  g.traverse((o) => { if (!o.isMesh) return; o.geometry = mergeVertices(o.geometry, 1e-4); const m = [o.material].flat();
    // the colour only keeps the three materials apart: equal ones would be merged
    o.material = m.map((x) => { const k = /opac/.test(x.name) ? 'opacity' : /head/.test(x.name) ? 'head' : 'body'; return new THREE.MeshStandardMaterial({ name: k, color: { opacity: 0xff0000, head: 0x00ff00, body: 0x0000ff }[k] }); }); if (o.material.length === 1) o.material = o.material[0]; o.name = 'body'; });
  root.add(...[...g.children]);
  const doc = await io.readBinary(new Uint8Array(await exp(root, {})));
  await doc.transform(F.dedup(), F.prune({ keepAttributes: true }), F.reorder({ encoder: MeshoptEncoder }), F.quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizationVolume: 'scene' }));
  await write(id, doc);
}

const CL = { walkA: 'xy/m_walk_neutral_01', walkB: 'xy/m_walk_neutral_02', stroll: 'xy/m_walk_stroll_01', walkF: 'xy/f_walk_neutral_01', idleA: 'static/m_idle_neutral_01', idleB: 'static/m_idle_neutral_03', look: 'static/m_idle_look_around_01', breathe: 'static/m_idle_breathe_01', lookF: 'static/f_idle_look_around_01', clap: 'static/m_claphands_01', clapF: 'static/f_claphands_01', cheer: 'static/m_cheer_01', cheerB: 'static/m_cheer_04', cheerC: 'static/m_cheer_05', cheerF: 'static/f_cheer_01', note: 'static/m_documents_note', check: 'static/m_documents_check', walkJ: 'xy/m_walk_neutral_03', photo: 'static/m_take_picture', talk: 'static/m_gestic_talk_neutral_01', nod: 'static/m_gestic_listen_accept_01', nodB: 'static/m_gestic_listen_accept_02', nodC: 'static/m_gestic_listen_accept_04', showL: 'static/m_gestic_presentation_left_01', showR: 'static/m_gestic_presentation_right_01', phone: 'static/m_cell_phone_talk_01', wave: 'static/m_wave_01', sit: 'static/m_sit_chair_idle_neutral_01', sitF: 'static/f_sit_chair_idle_neutral_01', sitLook: 'static/m_sit_chair_idle_look_around' };
if (only !== 'people') {
  const src = (f) => load(`${R}Animations/all_animations_max_motextr_${f}.max.fbx`), sk = new THREE.Group(); sk.name = 'rig'; const hip = src(CL.idleA).getObjectByName('Bip01'); sk.add(hip);
  const SKIP = /Eye|Jaw|Lip|lip|Mouth|Tongue|Masseter|Caninus|Cheek|brow|Nose|Footsteps/, clips = [], RATE = 30, FULL = 17, CUT = 14, MIX = 1.0;
  for (const [n, f] of Object.entries(CL)) {
    const a = src(f).animations[0], D = a.duration, cut = D > FULL, T = cut ? CUT : D, N = Math.round(T * RATE) + 1, times = Float32Array.from({ length: N }, (_, i) => (i * T) / (N - 1));
    const tr = a.tracks.filter((t) => !SKIP.test(t.name) && (t.name.endsWith('.quaternion') || t.name === 'Bip01.position') && hip.getObjectByName(t.name.split('.')[0]) || /^Bip01\.(position|quaternion)$/.test(t.name)).map((t) => {
      const q = t.name.endsWith('quaternion'), at = (q ? new THREE.QuaternionKeyframeTrack(t.name, t.times, t.values) : new THREE.VectorKeyframeTrack(t.name, t.times, t.values)).createInterpolant(), v = [];
      for (const x of times) {
        const p = [...at.evaluate(x)];
        if (cut && x < MIX) { // a shortened clip: its first second grows out of what comes after its end, so the loop has no jump
          const e = at.evaluate(x + T), w = x / MIX, k = w * w * (3 - 2 * w);
          if (q) v.push(...new THREE.Quaternion().fromArray(e).slerp(new THREE.Quaternion().fromArray(p), k).toArray()); else v.push(...p.map((y, i) => e[i] + (y - e[i]) * k));
        } else v.push(...p);
      }
      return q ? new THREE.QuaternionKeyframeTrack(t.name, times, v) : new THREE.VectorKeyframeTrack(t.name, times, v);
    });
    clips.push(new THREE.AnimationClip(n, T, tr)); console.log(n, D.toFixed(2), '->', T.toFixed(2), 's,', N, 'frames');
  }
  const doc = await io.readBinary(new Uint8Array(await exp(sk, { animations: clips })));
  await doc.transform(F.resample({ tolerance: 1e-4 }), F.dedup());
  for (const s of doc.getRoot().listAnimations().flatMap((a) => a.listSamplers())) { const o = s.getOutput(); if (o.getType() === 'VEC4' && o.getArray() instanceof Float32Array) o.setArray(Int16Array.from(o.getArray(), (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767))).setNormalized(true); }
  await write('moves', doc);
}
