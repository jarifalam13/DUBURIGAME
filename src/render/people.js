// People around the pool: Microsoft Rocketbox avatars (MIT licence) wearing a
// team jersey, moved by Rocketbox motion-capture clips. The faces belong to the
// library's own characters. The six figures of the team are in figures.js.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { dry } from './hall.js';
import { WATER, GLSL_WATER, GLSL_CAUSTIC } from './water.js';
import moves from '../../assets/people/moves.glb.gz';
import p1 from '../../assets/people/p1.glb.gz'; import p2 from '../../assets/people/p2.glb.gz'; import p3 from '../../assets/people/p3.glb.gz'; import p4 from '../../assets/people/p4.glb.gz';
import p5 from '../../assets/people/p5.glb.gz'; import p6 from '../../assets/people/p6.glb.gz'; import p7 from '../../assets/people/p7.glb.gz'; import p8 from '../../assets/people/p8.glb.gz';
import T from '../../assets/people/textures.js';
import { bytes } from '../files.js';

const FILES = { p1, p2, p3, p4, p5, p6, p7, p8 }; // p8 is the judge
const FEMALE = new Set(['p7']);
const SAME = { diver: 'p2' }; // same body, other clothes: the safety swimmer wears a wetsuit
let lib = null, size = 0;

// ------------------------------------------------------------------ surface
// The gloss maps hold the square root of the avatar's own specular map.
const CLOTH = 'roughnessFactor = mix(.93, .36, smoothstep(.08, .72, texelRoughness.r));';
// Skin is glossier on the lips, nose and forehead; hair shines along its strands; eyes are wet.
const FACE = `float gl = texelRoughness.r, hair = 1. - smoothstep(.018, .075, dot(diffuseColor.rgb, vec3(.3, .6, .1)));
  roughnessFactor = mix(mix(.68, .34, smoothstep(.18, .60, gl)), mix(.90, .60, smoothstep(.10, .38, gl)), hair); roughnessFactor = mix(roughnessFactor, .07, vEye);`;
// a wet eye mirrors the window wall and the lamp rows
const EYES = `reflectedLight.directSpecular *= 1. - .6 * hair;
  if (vEye > .5) { vec3 rW = reflect(-vW, nW); float f = .03 + .97 * pow(1. - clamp(dot(nW, vW), 0., 1.), 5.);
  reflectedLight.directSpecular += f * 2.2 * (uWin * smoothstep(.55, .95, rW.x) * smoothstep(-.1, .1, rW.y) * (.6 + .4 * step(.12, abs(fract(rW.z * 5.) - .5))) + uStrip * 5. * smoothstep(.55, .75, rW.y) * step(.72, abs(sin(rW.x * 9.)))); }`;
// surface detail, stored as two grey halves: x above, y below
const PACKED = `vec2 nu = vec2(vNormalMapUv.x, clamp(vNormalMapUv.y, .0015, .9985) * .5); vec3 mapN; mapN.xy = vec2(texture2D(normalMap, nu).r, texture2D(normalMap, nu + vec2(0., .5)).r) * 2. - 1.;
  mapN.z = sqrt(max(.02, 1. - dot(mapN.xy, mapN.xy))); mapN.xy *= normalScale; normal = normalize(tbn * mapN);`;

// ------------------------------------------------------------------ files
export async function parse(src) {
  const b = await bytes(src), packed = b[0] === 0x1f && b[1] === 0x8b; // some servers unpack .gz on the way
  const buf = packed ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b.slice().buffer;
  return new Promise((ok, no) => new GLTFLoader().parse(buf, '', ok, no));
}
// Pictures are decoded off the main thread and uploaded one by one (see upload),
// so nothing stalls when somebody walks into view.
const jobs = []; let done = 0; const TOTAL = Object.values(T).reduce((n, t) => n + Object.keys(t).length, 0);
/** Share of the pictures that are ready, 0..1. */
export const progress = () => Math.min(1, done / TOTAL);
async function tex(url, { srgb = false, grey = false, repeat = false } = {}) {
  const blob = new Blob([await bytes(url)], { type: 'image/webp' }), opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let img = await createImageBitmap(blob, opt);
  if (size && img.width > size) { const w = size, h = Math.round((img.height * size) / img.width); img.close(); img = await createImageBitmap(blob, { ...opt, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
  const t = new THREE.Texture(img); t.flipY = false; t.premultiplyAlpha = false; t.anisotropy = globalThis.__aniso || 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (grey) t.format = THREE.RedFormat; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.onUpdate = () => { t.onUpdate = null; img.close(); }; t.needsUpdate = true; jobs.push(t); done++; return t;
}
/** A picture that came inside a model file: brought to the size of the level, sent to the card with the others, let go with them. */
export async function adopt(L, t) {
  if (L.pictures.includes(t)) return; L.pictures.push(t); const i = t.image;
  if (size && i.width > size) { t.image = await createImageBitmap(i, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: size, resizeHeight: Math.max(1, Math.round((i.height * size) / i.width)), resizeQuality: 'high' }); i.close?.(); }
  t.needsUpdate = true; jobs.push(t);
}
/** Send the next picture to the graphics card. Returns false when all are there. */
export function upload(renderer, all = false) { do { const t = jobs.shift(); if (!t) return false; renderer.initTexture(t); } while (all); return jobs.length > 0; }

// ------------------------------------------------------------------ shape
// Every triangle becomes four, and the new points are pulled onto the curved
// surface the normals describe (Phong tessellation): round shoulders, hoods and
// cheeks instead of straight edges. Points that share a place share the pull,
// so no gaps open between parts. The parts of one material come out as one mesh.
function refine(meshes, fine) {
  const K = 1e4, weld = new Map(), key = (p, i) => `${Math.round(p.getX(i) * K)},${Math.round(p.getY(i) * K)},${Math.round(p.getZ(i) * K)}`;
  if (fine) for (const { geometry: g } of meshes) for (let i = 0, P = g.attributes.position, N = g.attributes.normal; i < P.count; i++) { const k = key(P, i), w = weld.get(k); if (w) { w[0] += N.getX(i); w[1] += N.getY(i); w[2] += N.getZ(i); } else weld.set(k, [N.getX(i), N.getY(i), N.getZ(i)]); }
  for (const w of weld.values()) { const l = Math.hypot(...w); if (l > 0.3) { w[0] /= l; w[1] /= l; w[2] /= l; } else w[0] = w[1] = w[2] = 0; }
  const by = new Map();
  for (const m of meshes) {
    const g = m.geometry, A = g.attributes, n = A.position.count, ix = g.index.array, T = ix.length / 3, eye = new Set(m.skeleton.bones.map((b, i) => (/^Bip01_[LR]Eye$/.test(b.name) ? i : -1)));
    const pos = [], nor = [], uv = [], si = [], sw = [], ey = [], pull = [];
    for (let i = 0; i < n; i++) {
      pos.push(A.position.getX(i), A.position.getY(i), A.position.getZ(i)); nor.push(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)); uv.push(A.uv.getX(i), 1 - A.uv.getY(i));
      let e = 0; for (let k = 0; k < 4; k++) { const b = A.skinIndex.getComponent(i, k), w = A.skinWeight.getComponent(i, k); si.push(b); sw.push(w); if (w > 0.6 && eye.has(b)) e = 1; } ey.push(e);
      if (fine) { const w = weld.get(key(A.position, i)); pull.push(w[0] * A.normal.getX(i) + w[1] * A.normal.getY(i) + w[2] * A.normal.getZ(i) > 0.55 ? w : [0, 0, 0]); } // not in tight folds such as the corners of the mouth
    }
    let idx = ix;
    if (fine) {
      const mid = new Map(), out = new Uint32Array(T * 12), tmp = new Map();
      const half = (i, j) => {
        if (i > j) [i, j] = [j, i]; const k = i * n + j; let v = mid.get(k); if (v !== undefined) return v;
        v = pos.length / 3; mid.set(k, v);
        const q = [0, 1, 2].map((c) => (pos[i * 3 + c] + pos[j * 3 + c]) / 2), a = pull[i], b = pull[j]; let da = 0, db = 0; for (let c = 0; c < 3; c++) { da += (q[c] - pos[i * 3 + c]) * a[c]; db += (q[c] - pos[j * 3 + c]) * b[c]; }
        for (let c = 0; c < 3; c++) pos.push(q[c] - 0.36 * (da * a[c] + db * b[c]));
        let x = nor[i * 3] + nor[j * 3], y = nor[i * 3 + 1] + nor[j * 3 + 1], z = nor[i * 3 + 2] + nor[j * 3 + 2]; const l = Math.hypot(x, y, z) || 1; nor.push(x / l, y / l, z / l);
        uv.push((uv[i * 2] + uv[j * 2]) / 2, (uv[i * 2 + 1] + uv[j * 2 + 1]) / 2); ey.push(Math.min(ey[i], ey[j]));
        tmp.clear(); for (const o of [i, j]) for (let k2 = 0; k2 < 4; k2++) { const w = sw[o * 4 + k2]; if (w > 0) tmp.set(si[o * 4 + k2], (tmp.get(si[o * 4 + k2]) || 0) + w / 2); }
        const top = [...tmp].sort((p, r) => r[1] - p[1]).slice(0, 4), sum = top.reduce((p, r) => p + r[1], 0) || 1; for (let k2 = 0; k2 < 4; k2++) { si.push(top[k2]?.[0] ?? 0); sw.push((top[k2]?.[1] ?? 0) / sum); }
        return v;
      };
      for (let t = 0; t < T; t++) { const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2], ab = half(a, b), bc = half(b, c), ca = half(c, a); out.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], t * 12); }
      idx = out;
    }
    const o = by.get(m.material) || { pos: [], nor: [], uv: [], si: [], sw: [], ey: [], idx: [] }, at = o.pos.length / 3; by.set(m.material, o);
    for (const [k, list] of Object.entries({ pos, nor, uv, si, sw, ey })) for (const v of list) o[k].push(v);
    for (const i of idx) o.idx.push(i + at);
  }
  return [...by].map(([material, o]) => {
    if (material.alphaTest > 0) { // loose strands: lit like the round head they lie on, not like flat strips of paper
      const P = o.pos, N = o.nor, lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
      for (let i = 0; i < P.length; i += 3) { let l = 0; const d = [0, 1, 2].map((c) => P[i + c] - (lo[c] + hi[c]) / 2); l = Math.hypot(...d) || 1; let x = N[i] * 0.22 + (d[0] / l) * 0.78, y = N[i + 1] * 0.22 + (d[1] / l) * 0.78, z = N[i + 2] * 0.22 + (d[2] / l) * 0.78; l = Math.hypot(x, y, z) || 1; N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l; }
    }
    const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.Float32BufferAttribute(a, k);
    g.setAttribute('position', F(o.pos, 3)); g.setAttribute('normal', F(o.nor, 3)); g.setAttribute('uv', F(o.uv, 2)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(o.si, 4)); g.setAttribute('skinWeight', F(o.sw, 4)); g.setAttribute('aEye', F(o.ey, 1)); g.setIndex(new THREE.Uint32BufferAttribute(o.idx, 1));
    return { material, geometry: g };
  });
}
// swap the parts of a model for the refined ones
function rebuild(g, fine) {
  const old = []; g.traverse((o) => { if (o.isSkinnedMesh) old.push(o); }); const { parent, skeleton, bindMatrix } = old[0], parts = refine(old, fine);
  old.forEach((o) => o.removeFromParent());
  for (const { material, geometry } of parts) { const m = new THREE.SkinnedMesh(geometry, material); m.name = 'body'; m.castShadow = m.receiveShadow = true; parent.add(m); m.bind(skeleton, bindMatrix); }
}

// ------------------------------------------------------------------ build
// The library's bodies are broad: square shoulders, thick upper arms, a straight waist, short legs.
// Here every bone gets another length (l) and the flesh around it another width (w, across) and
// depth (d). The skin follows by its own weights, so the forms stay smooth.
const BODY = {
  m: { Spine: { l: 0.98, w: 0.925, d: 0.93 }, Spine1: { l: 0.97, w: 0.92, d: 0.94 }, Spine2: { l: 0.98, w: 0.935, d: 0.97 }, Pelvis: { w: 0.95, d: 0.95 }, Neck: { l: 1.06, w: 0.95, d: 0.96 }, Head: { l: 0.985, w: 0.965, d: 0.975 }, Clavicle: { l: 0.91, w: 0.91, d: 0.93 }, UpperArm: { l: 0.985, w: 0.86, d: 0.87 }, Forearm: { l: 0.975, w: 0.93, d: 0.93 }, Hand: { l: 0.97, w: 0.95, d: 0.95 }, Thigh: { l: 1.045, w: 0.94, d: 0.95 }, Calf: { l: 1.05, w: 0.92, d: 0.93 }, Foot: { w: 0.96 } },
  f: { Spine: { l: 0.99, w: 0.90, d: 0.92 }, Spine1: { l: 0.98, w: 0.90, d: 0.93 }, Spine2: { l: 0.99, w: 0.95, d: 0.98 }, Pelvis: { w: 1.0, d: 0.98 }, Neck: { l: 1.06, w: 0.95, d: 0.95 }, Head: { l: 0.98, w: 0.96, d: 0.97 }, Clavicle: { l: 0.94, w: 0.93, d: 0.94 }, UpperArm: { l: 0.99, w: 0.88, d: 0.88 }, Forearm: { l: 0.98, w: 0.92, d: 0.92 }, Hand: { l: 0.97, w: 0.94, d: 0.94 }, Thigh: { l: 1.03, w: 0.97, d: 0.96 }, Calf: { l: 1.04, w: 0.95, d: 0.95 }, Foot: { w: 0.95 } },
};
const NEXT = { Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Head: 'Neck', UpperArm: 'Clavicle', Forearm: 'UpperArm', Hand: 'Forearm', Calf: 'Thigh', Foot: 'Calf' }; // whose length ends where this bone begins
function build(g, kind) {
  const list = []; g.traverse((o) => { if (o.isSkinnedMesh) list.push(o); }); const S = list[0].skeleton, K = BODY[kind], part = (b) => b.name.replace(/^Bip01_(?:[LR]_)?/, ''), at = new Map(S.bones.map((b, i) => [b, i]));
  const old = S.boneInverses.map((m) => m.clone().invert()), now = [], M = [], N = [], T = new THREE.Matrix4(), rise = { stand: 0, sit: 0 };
  const place = (b) => { // parents first
    const i = at.get(b); if (now[i]) return now[i]; const k = K[NEXT[part(b)]]?.l ?? 1, finger = /Finger/.test(b.name), up = at.has(b.parent) ? at.get(b.parent) : -1;
    if (k !== 1) { if (/_L_(Calf|Foot)$/.test(b.name)) { rise.stand += b.position.x * (k - 1); if (/Foot/.test(b.name)) rise.sit += b.position.x * (k - 1); } b.position.multiplyScalar(k); } else if (finger) b.position.multiplyScalar(K.Hand.l); else if (/_[LR]_Clavicle$/.test(b.name)) b.position.z *= K.Clavicle.l; else if (part(b) === 'Thigh') b.position.z *= K.Pelvis.w;
    if (up < 0) return (now[i] = old[i].clone());
    const local = T.copy(old[up]).invert().multiply(old[i]), e = local.elements; if (k !== 1) { e[12] *= k; e[13] *= k; e[14] *= k; } else if (finger) { e[12] *= K.Hand.l; e[13] *= K.Hand.l; e[14] *= K.Hand.l; } else if (/_[LR]_Clavicle$/.test(b.name)) e[14] *= K.Clavicle.l; else if (part(b) === 'Thigh') e[14] *= K.Pelvis.w;
    const L = local.clone(); return (now[i] = place(b.parent).clone().multiply(L));
  };
  S.bones.forEach((b) => place(b));
  S.bones.forEach((b, i) => {
    const p = /Finger/.test(b.name) ? 'Hand' : /Eye|Jaw|Lip|lip|Mouth|Cheek|brow|Nose|Tongue|Masseter|Caninus/.test(b.name) ? 'Head' : part(b), k = K[p] || {}, face = p === 'Head' && part(b) !== 'Head';
    const s = new THREE.Matrix4().makeScale(k.l ?? 1, k.d ?? 1, k.w ?? 1); // along, front to back, across
    if (face) { const h = at.get(S.bones.find((q) => q.name === 'Bip01_Head')); M[i] = now[h].clone().multiply(s).multiply(old[h].clone().invert()); now[i] = M[i].clone().multiply(old[i]); for (const c of [0, 1, 2, 4, 5, 6, 8, 9, 10]) now[i].elements[c] = old[i].elements[c]; const q = now[at.get(b.parent)] || now[h]; b.position.setFromMatrixPosition(T.copy(q).invert().multiply(now[i])); } // the face keeps its bones on the skin
    else M[i] = now[i].clone().multiply(s).multiply(old[i].clone().invert());
    N[i] = new THREE.Matrix3().getNormalMatrix(M[i]);
  });
  const v = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3();
  for (const o of list) {
    const G = o.geometry, P = G.attributes.position, Q = G.attributes.normal, I = G.attributes.skinIndex, W = G.attributes.skinWeight;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); n.fromBufferAttribute(Q, i); a.set(0, 0, 0); b.set(0, 0, 0);
      for (let c = 0; c < 4; c++) { const w = W.getComponent(i, c); if (!w) continue; const j = I.getComponent(i, c); a.addScaledVector(t.copy(v).applyMatrix4(M[j]), w); b.addScaledVector(t.copy(n).applyMatrix3(N[j]).normalize(), w); }
      P.setXYZ(i, a.x, a.y, a.z); b.normalize(); Q.setXYZ(i, b.x, b.y, b.z);
    }
  }
  S.boneInverses = now.map((m) => m.clone().invert()); return rise;
}

// The legs of one clip under the arms and head of another: walking while reading.
// legs is a loop and goes round n times; the rest starts at second `from`.
function join(legs, rest, from, n) {
  const D = legs.duration, F = 30, N = Math.round(D * n * F), times = Float32Array.from({ length: N + 1 }, (_, i) => (i * D * n) / N), low = /^Bip01(_Pelvis|_Spine|_[LR]_(Thigh|Calf|Foot|Toe0))?\./;
  const take = (c, at, keep) => c.tracks.filter((t) => low.test(t.name) === keep).map((t) => { const f = t.createInterpolant(), v = []; for (const x of times) v.push(...f.evaluate(at(x))); return new t.constructor(t.name, times, v); });
  const c = new THREE.AnimationClip('walkRead', D * n, [...take(legs, (x) => (x === times[N] ? D : x % D), true), ...take(rest, (x) => from + x, false)]); c.cycles = n; return c;
}

const VERT = { pars: 'attribute float aEye; varying float vEye;', main: 'vEye = aEye;' };
/** Load everything once. maxSize 0 = full-size pictures (2048), otherwise the longest side to use. */
export function loadPeople(maxSize = 0) {
  if (lib && maxSize === size) return lib;
  if (lib) { const old = lib; jobs.length = 0; old.then((L) => L.pictures.forEach((t) => t.dispose())).catch(() => {}); } // another picture size: load again
  size = maxSize; done = 0;
  return (lib = (async () => {
    const out = { models: {}, clips: {}, speed: {}, pictures: [] }, pic = async (...a) => { const t = await tex(...a); out.pictures.push(t); return t; };
    const m = await parse(moves);
    for (const c of m.animations) {
      // walking clips travel: keep the stride, move the person instead
      const p = c.tracks.find((t) => t.name === 'Bip01.position'), n = p.times.length, v = p.values;
      if (/walk|stroll/i.test(c.name)) {
        const dz = v[(n - 1) * 3 + 2] - v[2], dx = v[(n - 1) * 3] - v[0];
        for (let i = 0; i < n; i++) { const k = p.times[i] / c.duration; v[i * 3 + 2] -= dz * k; v[i * 3] -= dx * k; }
        out.speed[c.name] = dz / 100 / c.duration;
      }
      out.clips[c.name] = c;
    }
    out.clips.walkRead = join(out.clips.walkJ, out.clips.check, 3.2, 5); out.speed.walkRead = out.speed.walkJ;
    const n1 = () => new THREE.Vector2(1, -1), grey = { grey: true };
    for (const [id, f] of Object.entries(FILES)) {
      const g = (await parse(f)).scene, t = T[id], [body, head, bn, hn, br, hr, op] = await Promise.all([pic(t.body, { srgb: true }), pic(t.head, { srgb: true }), pic(t.bn, grey), pic(t.hn, grey), pic(t.br, grey), pic(t.hr, grey), t.op ? pic(t.op, { srgb: true, repeat: true }) : null]);
      const mats = {
        body: dry(new THREE.MeshStandardMaterial({ map: body, normalMap: bn, normalScale: n1(), roughnessMap: br }), { key: 'cloth', rough: CLOTH, normal: PACKED }),
        head: dry(new THREE.MeshStandardMaterial({ map: head, normalMap: hn, normalScale: n1(), roughnessMap: hr }), { key: 'head', skin: true, rough: FACE, normal: PACKED, vert: VERT, pars: 'varying float vEye;', post: EYES }),
        opacity: op ? dry(new THREE.MeshStandardMaterial({ map: op, alphaTest: 0.4, alphaToCoverage: true, roughness: 0.8, side: THREE.DoubleSide }), { key: 'hair', post: 'reflectedLight.directSpecular *= .12; reflectedLight.indirectSpecular *= .12; reflectedLight.directDiffuse *= .72; reflectedLight.indirectDiffuse *= .72;' }) : null,
      };
      g.traverse((o) => { if (o.isMesh) o.material = mats[o.material.name] || mats.body; });
      const lo = clone(g), kind = FEMALE.has(id) ? 'f' : 'm'; rebuild(lo, false); rebuild(g, true); build(lo, kind);
      out.models[id] = { g, lo, mats, rise: build(g, kind) };
    }
    for (const [id, from] of Object.entries(SAME)) {
      const b = out.models[from], g = clone(b.g), M = b.mats, under = { uniforms: WATER, post: UNDER }, pars = `uniform vec3 uDepthLoss;\n${GLSL_WATER}\n${GLSL_CAUSTIC}`;
      const mats = {
        body: dry(new THREE.MeshPhysicalMaterial({ map: await pic(T[id].body, { srgb: true }), normalMap: M.body.normalMap, normalScale: new THREE.Vector2(0.45, -0.45), roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.25 }), { ...under, key: 'swim', pars, normal: PACKED }),
        // wet skin and hair
        head: dry(new THREE.MeshPhysicalMaterial({ map: M.head.map, normalMap: M.head.normalMap, normalScale: n1(), roughnessMap: M.head.roughnessMap, clearcoat: 0.45, clearcoatRoughness: 0.2 }), { ...under, key: 'swimhead', skin: true, rough: `${FACE} roughnessFactor *= .8;`, normal: PACKED, vert: VERT, pars: `varying float vEye;\n${pars}`, post: `${EYES} ${UNDER}` }),
        opacity: M.opacity,
      };
      g.traverse((o) => { if (o.isMesh) o.material = o.material === M.head ? mats.head : o.material === M.opacity ? mats.opacity : mats.body; });
      out.models[id] = { g, lo: g, mats, rise: b.rise };
    }
    return out;
  })().catch((e) => { lib = null; throw e; }));
}

// below the surface: caustics and the loss of light with depth, like everything else in the pool
const UNDER = `vec2 gcx = dFdx(cauPlane(vDW)), gcy = dFdy(cauPlane(vDW)); if (vDW.y < 0.) { reflectedLight.directDiffuse += material.diffuseColor * vec3(.8, 1., 1.) * caustic(vDW, gcx, gcy, 0.) * max(dot(nW, SUN), 0.) * uK; vec3 loss = exp(vDW.y * uDepthLoss); reflectedLight.directDiffuse *= loss; reflectedLight.indirectDiffuse *= loss * .8; reflectedLight.indirectSpecular *= .35; }`;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _w = new THREE.Quaternion(), _ax = new THREE.Vector3();
// turn a bone in world space
function turn(bone, q) { bone.getWorldQuaternion(_w); bone.parent.getWorldQuaternion(_p); bone.quaternion.copy(_p.invert().multiply(q).multiply(_w)); bone.updateMatrixWorld(true); }
// two-bone reach: upper arm, forearm, hand -> a world point
export function reach(B, side, target, amount = 1, pole = null) { if (amount > 0) bend3(B[`Bip01_${side}_UpperArm`], B[`Bip01_${side}_Forearm`], B[`Bip01_${side}_Hand`], target, amount, pole); }
export function bend3(U, F, H, target, amount = 1, pole = null) {
  _a.setFromMatrixPosition(U.matrixWorld); _b.setFromMatrixPosition(F.matrixWorld); _c.setFromMatrixPosition(H.matrixWorld);
  _t.copy(_c).lerp(target, amount);
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c), d = Math.min(l1 + l2 - 0.004, Math.max(0.08, _a.distanceTo(_t)));
  const now = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - _a.distanceToSquared(_c)) / (2 * l1 * l2), -1, 1)), want = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
  const ba = _a.clone().sub(_b), bc = _c.clone().sub(_b); _ax.crossVectors(ba, bc);
  if (_ax.lengthSq() < 1e-6) _ax.copy(pole || new THREE.Vector3(0, 0, 1)); _ax.normalize();
  turn(F, _q.setFromAxisAngle(_ax, want - now));
  _c.setFromMatrixPosition(H.matrixWorld);
  turn(U, _q.setFromUnitVectors(_c.sub(_a).normalize(), _t.sub(_a).normalize()));
}

// Kneel at the edge and lean out over the water. bend 0 = upright on the knees, 1 = right down.
export function kneel(P, bend, { spread = 0.12, sit = 0.12 } = {}) {
  const B = P.B, X = new THREE.Vector3(1, 0, 0).applyQuaternion(P.g.quaternion), Z = new THREE.Vector3(0, 0, 1).applyQuaternion(P.g.quaternion), q = (a, ax = X) => new THREE.Quaternion().setFromAxisAngle(ax, a);
  const hip = new THREE.Vector3(), knee = new THREE.Vector3(), pel = 0.10 + 0.62 * bend, back = -(sit + 0.16 * bend);
  const sp = 0.06 + 0.92 * bend, all = pel + sp * 0.34;
  turn(B.Bip01_Pelvis, q(pel)); turn(B.Bip01_Spine, q(sp * 0.34)); // the legs hang from this bone too
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    turn(B[`Bip01_${s}_Thigh`], q(-all - back).multiply(q(k * spread, Z)));
    const C = B[`Bip01_${s}_Calf`], Ft = B[`Bip01_${s}_Foot`], To = B[`Bip01_${s}_Toe0`], along = (bone, child, dir) => { hip.setFromMatrixPosition(bone.matrixWorld); knee.setFromMatrixPosition(child.matrixWorld).sub(hip).normalize(); turn(bone, new THREE.Quaternion().setFromUnitVectors(knee, dir.normalize())); };
    turn(C, q(Math.PI / 2 + back)); along(C, Ft, Z.clone().multiplyScalar(-1).add(new THREE.Vector3(0, 0.10, 0)).addScaledVector(X, -k * 0.10));
    if (To) { turn(Ft, q(0.9)); along(Ft, To, Z.clone().multiplyScalar(-0.80).add(new THREE.Vector3(0, -0.50, 0))); turn(To, q(-0.35)); }
  }
  hip.setFromMatrixPosition(B.Bip01_L_Calf.matrixWorld);
  P.g.position.y += P.floor + 0.065 - hip.y; P.g.updateMatrixWorld(true);
  const k0 = P.kneelAt; knee.setFromMatrixPosition(B.Bip01_L_Calf.matrixWorld).add(hip.setFromMatrixPosition(B.Bip01_R_Calf.matrixWorld)).multiplyScalar(0.5); P.g.position.x += k0.x - knee.x; P.g.position.z += k0.z - knee.z; P.g.updateMatrixWorld(true);
  for (const [n, f] of [['Bip01_Spine1', 0.36], ['Bip01_Spine2', 0.30]]) if (B[n]) turn(B[n], q(sp * f));
  turn(B.Bip01_Neck, q(-0.45 * bend)); turn(B.Bip01_Head, q(-0.30 * bend));
}

// Point the hand from the wrist to a place and close the fingers around it. grip: 0..1
export function grasp(B, side, target, grip, amount = 1) {
  const H = B[`Bip01_${side}_Hand`], M = B[`Bip01_${side}_Finger2`] || B[`Bip01_${side}_Finger1`]; if (!H || !M || amount <= 0) return;
  _a.setFromMatrixPosition(H.matrixWorld); _b.setFromMatrixPosition(M.matrixWorld).sub(_a).normalize(); _c.copy(target).sub(_a).normalize();
  turn(H, _q.setFromUnitVectors(_b, _c).slerp(new THREE.Quaternion(), 1 - amount));
  for (let f = 1; f < 5; f++) for (const [k, a] of [['', 0.55], ['1', 0.75], ['2', 0.5]]) { const b = B[`Bip01_${side}_Finger${f}${k}`]; if (b) b.rotateZ(-a * grip * amount); }
  H.updateMatrixWorld(true);
}

// a stadium-shaped path: two straights joined by half circles
export function loopPath(a, b, y, { r = 0.5, t = 0, k = 1 } = {}) { const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz); return { ax: a[0], az: a[1], ux: dx / len, uz: dz / len, len, r, y, k, total: 2 * len + 2 * Math.PI * r, s: t * (2 * len + 2 * Math.PI * r) }; }
function loopAt(R, s, out) {
  const h = Math.PI * R.r; let l, w; // along, across
  if (s < R.len) { l = s; w = -R.r; } else if (s < R.len + h) { const q = (s - R.len) / R.r; l = R.len + Math.sin(q) * R.r; w = -Math.cos(q) * R.r; } else if (s < 2 * R.len + h) { l = 2 * R.len + h - s; w = R.r; } else { const q = (s - 2 * R.len - h) / R.r; l = -Math.sin(q) * R.r; w = Math.cos(q) * R.r; }
  return out.set(R.ax + R.ux * l - R.uz * w, R.y, R.az + R.uz * l + R.ux * w);
}

export class Person {
  constructor(L, id, { at = [0, 0, 0], yaw = 0, clip = 'idleA', size = 1, offset = Math.random() * 6, far = false } = {}) {
    this.L = L; this.id = id; this.female = FEMALE.has(id);
    this.g = new THREE.Group(); this.g.position.set(...at); this.g.rotation.y = yaw;
    const m = clone(far ? L.models[id].lo : L.models[id].g); m.scale.setScalar(0.01 * size * 0.985); this.g.add(m); this.m = m; this.rise = L.models[id].rise;
    m.traverse((o) => { if (o.isSkinnedMesh) { if (this.skeleton) o.skeleton = this.skeleton; else this.skeleton = o.skeleton; } }); // the copies each got their own
    this.B = {}; m.traverse((o) => { if (o.isBone) this.B[o.name] = o; });
    this.mix = new THREE.AnimationMixer(m); this.now = null; this.look = null; this.lookK = 0; this.talk = 0; this.smile = 0;
    this.up = 0; this.nod = 0; this.upright = {}; for (const n of ['Neck', 'Head']) this.upright[n] = this.B[`Bip01_${n}`].quaternion.clone(); // up: head raised, whatever the clip does with it; nod: chin down, in radians
    this.play(clip, 0, offset);
    // a fixed sphere around the whole person, so people outside a view are not drawn
    this.g.updateMatrixWorld(true); m.traverse((o) => { if (o.isSkinnedMesh) { const c = new THREE.Vector3(0, 0.85, 0).applyMatrix4(this.g.matrixWorld), inv = o.matrixWorld.clone().invert(); o.boundingSphere = new THREE.Sphere(c.applyMatrix4(inv), 1.35 / o.matrixWorld.getMaxScaleOnAxis()); } });
  }
  dispose() { this.mix.stopAllAction(); this.mix.uncacheRoot(this.mix.getRoot()); this.skeleton.dispose(); } // the shapes and pictures are shared
  play(name, fade = 0.4, offset = 0, { once = false, speed = 1 } = {}) {
    const c = this.L.clips[name]; if (!c) return this;
    const a = this.mix.clipAction(c); a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = once; a.time = offset % c.duration; a.timeScale = speed; a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (this.now && this.now !== a) { if (fade) a.crossFadeFrom(this.now, fade, false); else this.now.stop(); }
    this.now = a; this.name = name; this.m.position.y = this.m.scale.y * (/^sit/.test(name) ? this.rise.sit : this.rise.stand); // longer legs: the hips are higher
    return this;
  }
  // Blinking, small eye movements, speech and a smile, on the avatar's own face bones.
  // The motion clips leave those bones alone, so they are set from rest every frame.
  face(dt) {
    const F = (this.F ??= (() => { const f = { t: Math.random() * 9, blink: 1 + Math.random() * 4, sac: 0, ex: 0, ey: 0, rest: {} }; for (const n in this.B) if (/Eye|Jaw|Lip|lip|Mouth|Cheek|brow/.test(n)) f.rest[n] = { p: this.B[n].position.clone(), q: this.B[n].quaternion.clone() }; return f; })());
    F.t += dt; F.blink -= dt; if (F.blink < -0.17) F.blink = 1.6 + Math.random() * 4.2; F.sac -= dt; if (F.sac < 0) { F.sac = 0.5 + Math.random() * 1.8; F.ex = (Math.random() - 0.5) * 0.16; F.ey = (Math.random() - 0.5) * 0.08; }
    const bl = F.blink < 0 ? Math.sin(Math.min(1, -F.blink / 0.17) * Math.PI) : 0, t = F.t;
    const talk = this.talk ? Math.max(0, Math.sin(t * 17.3) * 0.5 + Math.sin(t * 11.1 + 1) * 0.35 + 0.30) * (0.35 + 0.65 * Math.max(0, Math.sin(t * 2.3) + 0.6)) * this.talk : 0, wide = Math.sin(t * 7.7) * this.talk, sm = this.smile || 0;
    const B = this.B, R = F.rest, mv = (n, x, y, z) => { const b = B[`Bip01_${n}`], r = R[`Bip01_${n}`]; if (b && r) b.position.set(r.p.x + x, r.p.y + y, r.p.z + z); }, rt = (n, z, x = 0) => { const b = B[`Bip01_${n}`], r = R[`Bip01_${n}`]; if (b && r) { b.quaternion.copy(r.q); if (z) b.rotateZ(z); if (x) b.rotateX(x); } };
    rt('MJaw', 0.15 * talk + 0.015 * sm);
    for (const [k, d] of [['L', 1], ['R', -1]]) {
      mv(`${k}EyeBlinkTop`, -0.80 * bl - 0.10 * sm - (this.id === 'p4' ? 0.17 : 0.03), 0.10 * bl, 0); mv(`${k}EyeBlinkBottom`, 0.16 * bl + 0.10 * sm, 0, 0); rt(`${k}Eye`, F.ey, F.ex);
      mv(`${k}MouthCorner`, 0.24 * sm - 0.10 * talk, -0.10 * sm, d * (0.20 * sm + 0.12 * wide)); mv(`${k}Cheek`, 0.22 * sm, 0.12 * sm, d * 0.06 * sm); mv(`${k}OuterEyebrow`, 0.10 * sm + 0.12 * wide , 0, 0); mv(`${k}InnerEyebrow`, 0.14 * Math.max(0, wide), 0, 0);
    }
    for (const n of ['MJaw', 'LEye', 'REye', 'LEyeBlinkTop', 'REyeBlinkTop']) B[`Bip01_${n}`]?.updateMatrixWorld(true);
  }
  update(dt) {
    // The mixer only writes a bone when its value changes, so what kneeling,
    // reaching and looking added in the last frame has to come off first.
    const L = (this.list ??= Object.values(this.B)), P = (this.pure ??= new Float32Array(L.length * 4));
    if (this.clean) L.forEach((b, i) => b.quaternion.fromArray(P, i * 4));
    this.mix.update(dt);
    L.forEach((b, i) => b.quaternion.toArray(P, i * 4)); this.clean = true;
    if (this.route && /walk|stroll/.test(this.name)) { // round and round a long, narrow loop: no turning on the spot
      const R = this.route, v = (this.L.speed[this.name] || 1.1) * (R.k || 1); R.s = (R.s + v * dt) % R.total;
      loopAt(R, R.s, this.g.position); loopAt(R, (R.s + 0.05) % R.total, _t); this.g.position.y = R.y; this.g.rotation.y = Math.atan2(_t.x - this.g.position.x, _t.z - this.g.position.z);
    }
    this.g.updateMatrixWorld(true);
    if (/^(idle|breathe|nod|look|walk[ABF]|stroll)/.test(this.name) && !this.pose) { // shoulders at ease, arms by the body and not away from it
      _ax.set(0, 0, 1).applyQuaternion(this.g.quaternion); const z = _c.copy(_ax);
      for (const [s, k] of [['L', -1], ['R', 1]]) { turn(this.B[`Bip01_${s}_Clavicle`], _q.setFromAxisAngle(z, k * 0.050)); turn(this.B[`Bip01_${s}_UpperArm`], _q.setFromAxisAngle(z, k * 0.012)); }
    }
    if (this.pose) this.pose();
    if (this.up > 0) for (const n of ['Neck', 'Head']) { const b = this.B[`Bip01_${n}`]; b.quaternion.slerp(this.upright[n], this.up); b.updateMatrixWorld(true); }
    if (this.look) { // eyes on the vehicle: neck and head share the turn
      for (const [n, k] of [['Bip01_Neck', 0.35], ['Bip01_Head', 0.55]]) {
        const b = this.B[n]; _a.setFromMatrixPosition(this.B.Bip01_Head.matrixWorld); _b.copy(this.look).sub(_a).normalize(); _c.set(0, 0, 1).applyQuaternion(this.g.quaternion);
        let yaw = Math.atan2(_b.x, _b.z) - Math.atan2(_c.x, _c.z); yaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -1.0, 1.0); const pitch = THREE.MathUtils.clamp(-Math.asin(_b.y), -0.3, 0.75);
        _q.setFromAxisAngle(_ax.set(0, 1, 0), yaw * k * this.lookK); turn(b, _q);
        _q.setFromAxisAngle(_ax.set(1, 0, 0).applyQuaternion(this.g.quaternion).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw * k), pitch * k * this.lookK + this.nod * 0.5); turn(b, _q);
      }
    }
    this.face(dt);
  }
}
