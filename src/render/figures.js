// The six game figures of the team (assets/people/fig1..6.glb.gz): each one has its own body,
// clothes, 54 bones, face shapes and a few clips of its own.
// Standing, walking, talking and kneeling come from the motion-capture clips: a hidden library
// person moves and the figure's bones follow it. Fingers, and clips such as holding the
// controller, are the figure's own. The two are mixed bone by bone, so they can fade into each other.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Person, parse, bend3, adopt } from './people.js';
import { dry } from './hall.js';
import f1 from '../../assets/people/fig1.glb.gz'; import f2 from '../../assets/people/fig2.glb.gz'; import f3 from '../../assets/people/fig3.glb.gz';
import f4 from '../../assets/people/fig4.glb.gz'; import f5 from '../../assets/people/fig5.glb.gz'; import f6 from '../../assets/people/fig6.glb.gz';

const SRC = { f1, f2, f3, f4, f5, f6 };
const MAP = { Hips: 'Pelvis', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head' };
for (const [a, b] of [['Left', 'L'], ['Right', 'R']]) Object.assign(MAP, { [`${a}Shoulder`]: `${b}_Clavicle`, [`${a}Arm`]: `${b}_UpperArm`, [`${a}ForeArm`]: `${b}_Forearm`, [`${a}Hand`]: `${b}_Hand`, [`${a}UpLeg`]: `${b}_Thigh`, [`${a}Leg`]: `${b}_Calf`, [`${a}Foot`]: `${b}_Foot`, [`${a}ToeBase`]: `${b}_Toe0` });
const TO = { Arm: ['ForeArm', 'Forearm'], ForeArm: ['Hand', 'Hand'], UpLeg: ['Leg', 'Calf'], Leg: ['Foot', 'Foot'] };
const plain = (n) => n.replace(/^mixamorig:?/, '');

// ------------------------------------------------------------------ surface
// a wet eye mirrors the window wall and the lamp rows
const EYE = `{ vec3 rW = reflect(-vW, nW); float f = .03 + .97 * pow(1. - clamp(dot(nW, vW), 0., 1.), 5.);
  reflectedLight.directSpecular += f * 1.8 * (uWin * smoothstep(.55, .95, rW.x) * smoothstep(-.1, .1, rW.y) * (.6 + .4 * step(.12, abs(fract(rW.z * 5.) - .5))) + uStrip * 5. * smoothstep(.55, .75, rW.y) * step(.72, abs(sin(rW.x * 9.)))); }`;
const HAIR = 'reflectedLight.directSpecular *= .42; reflectedLight.indirectSpecular *= .42;';
// fine hairs keep their thickness from further away
const LOCKS = `{ vec2 px = vMapUv * vec2(textureSize(map, 0)), dx = dFdx(px), dy = dFdy(px); diffuseColor.a = min(1., diffuseColor.a * (1. + .35 * max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy)))))); }`;
// brows, beard, painted hair and the inside of the mouth do not shine like skin
const DULL = 'float dull = 1. - smoothstep(.010, .055, dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))); roughnessFactor = mix(roughnessFactor, .95, dull);', NOSHINE = 'reflectedLight.directSpecular *= 1. - .88 * dull; reflectedLight.indirectSpecular *= 1. - .88 * dull;';
function surface(s) {
  const o = { name: s.name, map: s.map, normalMap: s.normalMap, normalScale: s.normalScale?.clone(), roughness: s.roughness, metalness: s.metalness, color: s.color, side: THREE.DoubleSide, shadowSide: THREE.FrontSide }, is = (r) => r.test(s.name);
  if (!o.normalMap) { delete o.normalMap; delete o.normalScale; }
  if (is(/Hair|Beard/)) return dry(new THREE.MeshStandardMaterial({ ...o, color: new THREE.Color(1.5, 1.45, 1.4), roughness: 0.58, alphaTest: 0.4, alphaToCoverage: true }), { key: 'fighair', post: HAIR, color: LOCKS });
  if (is(/Lens/)) return dry(new THREE.MeshStandardMaterial({ ...o, transparent: true, opacity: s.opacity, depthWrite: false, side: THREE.FrontSide }), { key: 'figlens' });
  if (is(/Eyes/)) return dry(new THREE.MeshStandardMaterial({ ...o, side: THREE.FrontSide }), { key: 'figeye', post: EYE });
  if (is(/Skin/)) return dry(new THREE.MeshStandardMaterial({ ...o, roughness: 0.56 }), { key: 'figskin', skin: true, rough: DULL, post: NOSHINE });
  if (is(/Shirt|Tee/)) o.color = new THREE.Color(0.80, 0.80, 0.80); // white cloth in the sun keeps its stripes
  return dry(new THREE.MeshStandardMaterial(o), { key: 'fig' });
}

// The trunk in its shirt: half width, front and back every 2 cm, so that the arms can stay out of it.
const TRUNK = ['Hips', 'Spine', 'Spine1', 'Spine2'], STEP = 0.02;
function torso(g) {
  let m = null; g.traverse((o) => { if (o.isSkinnedMesh && /_shirt$/.test(o.name)) m = o; }); const A = m.geometry.attributes, on = m.skeleton.bones.map((b) => TRUNK.includes(b.name)), rows = [];
  for (let i = 0; i < A.position.count; i++) {
    let w = 0; for (let k = 0; k < 4; k++) if (on[A.skinIndex.getComponent(i, k)]) w += A.skinWeight.getComponent(i, k); if (w < 0.8) continue;
    const r = (rows[Math.round(A.position.getY(i) / STEP)] ??= [0, -9, 9]); r[0] = Math.max(r[0], Math.abs(A.position.getX(i))); r[1] = Math.max(r[1], A.position.getZ(i)); r[2] = Math.min(r[2], A.position.getZ(i));
  }
  const lo = rows.findIndex((r) => r), hi = rows.length - 1; for (let i = lo; i <= hi; i++) rows[i] ??= rows[i - 1];
  return { rows, lo: lo * STEP, hi: hi * STEP };
}

export const loadFigures = (L) => (L.figsLoad ??= load(L));
async function load(L) {
  L.figs = {};
  for (const [id, src] of Object.entries(SRC)) {
    const file = await parse(src), g = file.scene, mats = new Map(), pics = new Set();
    g.traverse((o) => { if (o.isBone) o.name = plain(o.name); if (!o.isMesh) return; const s = o.material; if (!mats.has(s)) mats.set(s, surface(s)); o.material = mats.get(s); o.castShadow = o.receiveShadow = !/Lens/.test(s.name); if (/Hair|Beard/.test(s.name) && o.geometry.index?.count > 25000) o.castShadow = false; /* single strands: the head throws the shadow */ for (const t of [s.map, s.normalMap]) if (t) { t.anisotropy = globalThis.__aniso || 16; pics.add(t); } });
    for (const t of pics) await adopt(L, t);
    // the figure's own clips, one reader per bone
    const clips = {};
    for (const c of file.animations) { const read = {}; let hip = null; for (const t of c.tracks) { const [n, k] = t.name.split('.'); if (k === 'quaternion') read[plain(n)] = t.createInterpolant(); else if (k === 'position' && plain(n) === 'Hips') hip = t.createInterpolant(); } clips[c.name] = { T: c.duration, read, hip }; }
    const fist = {}; for (const n in clips.Cheer.read) if (/Hand./.test(n)) fist[n] = new THREE.Quaternion().fromArray(clips.Cheer.read[n].evaluate(0));
    L.figs[id] = { g, clips, fist, torso: torso(g) };
  }
  return L;
}

const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), m0 = new THREE.Matrix4(), smooth = (x) => x * x * (3 - 2 * x);
export class Figure extends Person {
  constructor(L, fig, o) {
    super(L, 'p1', { ...o, far: true, size: 1 }); this.fig = fig; this.easy = 0; // easy: arms hang straight, only the shoulders swing them
    const F = (this.F0 = L.figs[fig]); let body = null; this.m.traverse((x) => { if (x.isSkinnedMesh) { body ??= x; x.visible = false; } });
    // both skeletons at rest, seen from the group
    this.g.updateMatrixWorld(true); const inv = this.g.matrixWorld.clone().invert(), base = inv.clone().multiply(body.matrixWorld).multiply(body.bindMatrix.clone().invert()), S = body.skeleton, src = {}, pos = {};
    S.bones.forEach((b, i) => { const M = base.clone().multiply(S.boneInverses[i].clone().invert()), n = b.name.replace('Bip01_', ''); src[n] = new THREE.Quaternion().setFromRotationMatrix(m0.extractRotation(M)); pos[n] = new THREE.Vector3().setFromMatrixPosition(M); });
    { const w = (n, v) => v.setFromMatrixPosition(this.B[`Bip01_${n}`].matrixWorld), k = w('L_Thigh', v0).distanceTo(w('L_Calf', v1)) / pos.L_Thigh.distanceTo(pos.L_Calf); for (const n in pos) pos[n].multiplyScalar(k); } // the library's file counts in another unit
    const r = (this.r = clone(F.g)); this.g.add(r); r.updateMatrixWorld(true);
    let sk = null; r.traverse((x) => { if (!x.isSkinnedMesh) return; sk ??= x.skeleton; x.skeleton = sk; x.frustumCulled = true; x.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.45); if (x.morphTargetDictionary) this.skin = x; }); this.sk = sk;
    const R = (this.R = {}); sk.bones.forEach((b) => (R[b.name] = b)); inv.copy(r.matrixWorld).invert();
    const rest = {}, at = {}; for (const b of sk.bones) { m0.copy(inv).multiply(b.matrixWorld); at[b.name] = new THREE.Vector3().setFromMatrixPosition(m0); rest[b.name] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m0)); }
    this.ankle = Math.min(at.LeftFoot.y, at.RightFoot.y); this.srcAnkle = Math.min(pos.L_Foot.y, pos.R_Foot.y);
    // the elbow almost stretched: how the lower arm lies beside the upper one while he walks
    const straight = (sd) => { const d = (a, b) => new THREE.Vector3().subVectors(at[sd + b], at[sd + a]).normalize(), up = d('Arm', 'ForeArm'), lo = d('ForeArm', 'Hand'); return rest[`${sd}Arm`].clone().invert().multiply(new THREE.Quaternion().setFromUnitVectors(lo, up.lerp(lo, 0.25).normalize())).multiply(rest[`${sd}ForeArm`]); };
    // for every bone: [its own, the one it follows, that one's rest turned back, its own rest first turned to the other's direction, its rest beside its parent]
    this.links = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase'].map((k) => s + k))].map((n) => {
      const s = /^(Left|Right)(.*)$/.exec(n), a = new THREE.Quaternion(); let k = s?.[2]; if (k === 'Hand') k = 'ForeArm';
      if (s && TO[k]) { const from = v0.copy(at[s[1] + TO[k][0]]).sub(at[s[1] + k]).normalize(), L1 = s[1][0]; a.setFromUnitVectors(from, v1.copy(pos[`${L1}_${TO[k][1]}`]).sub(pos[`${L1}_${MAP[s[1] + k].slice(2)}`]).normalize()); }
      return { n, b: R[n], s: this.B[`Bip01_${MAP[n]}`], back: src[MAP[n]].clone().invert(), own: a.multiply(rest[n]), local: /ForeArm/.test(n) ? straight(s[1]) : R[n].quaternion.clone(), fore: /ForeArm/.test(n), arm: /^(Left|Right)Arm$/.test(n) ? (s[1] === 'Left' ? 1 : -1) : 0, damp: n === 'Head' ? 0.9 : 1 };
    });
    const linked = new Set(this.links.map((l) => l.n)); this.free = sk.bones.filter((b) => /Hand./.test(b.name) && !linked.has(b.name)); // the fingers
    // the eyes turn about the figure's own upright and sideways axes
    this.eyes2 = ['LeftEye', 'RightEye'].map((n) => ({ b: R[n], q: R[n].quaternion.clone(), h: rest.Head.clone() }));
    R.Hips.parent.updateMatrixWorld(true); this.toHips = m0.copy(R.Hips.parent.matrixWorld).invert().multiply(r.matrixWorld).clone(); this.srcHip = pos.Pelvis.clone(); this.hipUp = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(new THREE.Matrix4().copy(inv).multiply(R.Hips.parent.matrixWorld)));
    this.trunk = TRUNK.slice(1).map((n, i) => ({ b: R[n], back: sk.boneInverses[sk.bones.indexOf(R[n])].clone().invert(), y: at[n].y + 0.06 + 0.02 * i })); // back: from the bone to the figure at rest
    this.hipAt = at.Hips.clone(); this.pace = (at.LeftUpLeg.y - at.LeftFoot.y) / (pos.L_Thigh.y - pos.L_Foot.y); // shorter legs, shorter steps
    this.grip = 0; this.open = 0.05; this.wide = fig === 'f2' ? 0.056 : 0.048; // half an arm, sleeve included
     this.act('Idle', 0); this.w = this.wTo = 0; this.follow(0);
  }
  /** One of the figure's own clips instead of the captured motion; null: back to it. */
  act(name, fade = 0.5, offset = 0) {
    const c = name && this.F0.clips[name]; this.fade = fade;
    if (c) { if (this.own && this.wTo > 0 && this.own.c !== c) { this.was = this.own; this.turn = 0; } this.own = { c, t: offset }; this.wTo = 1; if (!fade) this.w = 1; } else { this.wTo = 0; if (!fade) this.w = 0; }
    return this;
  }
  // blinking, small eye movements, speech and a smile on the figure's face shapes
  face(dt) {
    if (!this.skin) return; const f = (this.f ??= { t: Math.random() * 9, blink: 1 + Math.random() * 4, sac: 0, ex: 0, ey: 0, x: 0, y: 0, m: 0 }), M = this.skin.morphTargetInfluences, D = this.skin.morphTargetDictionary;
    f.t += dt; f.blink -= dt; if (f.blink < -0.17) f.blink = 1.6 + Math.random() * 4.2; f.sac -= dt; if (f.sac < 0) { f.sac = 0.5 + Math.random() * 1.8; f.ex = (Math.random() - 0.5) * 0.20; f.ey = (Math.random() - 0.5) * 0.08; }
    const t = f.t, talk = this.talk ? Math.max(0, Math.sin(t * 17.3) * 0.5 + Math.sin(t * 11.1 + 1) * 0.35 + 0.30) * (0.35 + 0.65 * Math.max(0, Math.sin(t * 2.3) + 0.6)) * this.talk : 0;
    f.m += (talk - f.m) * Math.min(1, dt * 26); f.x += (f.ex - f.x) * Math.min(1, dt * 40); f.y += (f.ey - f.y) * Math.min(1, dt * 40);
    M[D.blink] = f.blink < 0 ? Math.sin(Math.min(1, -f.blink / 0.17) * Math.PI) : 0; M[D.mouthOpen] = Math.min(0.62, f.m * 0.6); M[D.smile] = 0.75 * (this.smile || 0); M[D.browUp] = 0.25 * (this.smile || 0) + 0.5 * this.talk * Math.max(0, Math.sin(t * 1.7) - 0.55);
    for (const e of this.eyes2) e.b.quaternion.copy(e.h).invert().multiply(q0.setFromEuler(EUL.set(f.y, f.x, 0, 'YXZ'))).multiply(e.h).multiply(e.q);
  }
  update(dt) { super.update(dt); if (this.links) this.follow(dt); }
  follow(dt) {
    this.easy += ((/walk|stroll/.test(this.name) && !this.wTo ? 0.85 : 0) - this.easy) * (dt ? Math.min(1, dt * 5) : 0);
    if (this.pose) this.easy = 0; this.g.updateMatrixWorld(true);
    // his own clip: how far it is, and how much of it counts
    const O = this.own; O.t = (O.t + dt) % O.c.T; if (this.was) { this.was.t = (this.was.t + dt) % this.was.c.T; this.turn += dt / (this.fade || 1e-3); if (this.turn >= 1) this.was = null; }
    if (dt) this.w = this.wTo ? Math.min(1, this.w + dt / (this.fade || 1e-3)) : Math.max(0, this.w - dt / (this.fade || 1e-3));
    const w = smooth(this.w), idle = this.F0.clips.Idle, mine = (n, out) => { out.fromArray(O.c.read[n].evaluate(O.t)); if (this.was) out.slerp(q1.fromArray(this.was.c.read[n].evaluate(this.was.t)), 1 - smooth(Math.min(1, this.turn))); return out; };
    const gq = this.g.getWorldQuaternion(new THREE.Quaternion()), gi = gq.clone().invert(), W = new Map(), my = new THREE.Quaternion();
    for (const l of this.links) {
      const up = W.get(l.b.parent) || this.hipUp, want = gi.clone().multiply(l.s.getWorldQuaternion(q0)).multiply(l.back).multiply(l.own); // where it should point, seen from the group
      if (l.arm && !this.pose) want.premultiply(q0.setFromAxisAngle(v0.set(0, 0, 1), l.arm * this.open)); // room for the shirt
      const loc = up.clone().invert().multiply(want); if (l.fore) loc.slerpQuaternions(l.local, loc.clone(), 1 - this.easy); else if (l.damp < 1) loc.slerpQuaternions(l.local, loc.clone(), l.damp * (this.still ?? 1));
      if (w > 0 && O.c.read[l.n]) loc.slerp(mine(l.n, my), l.n === 'Neck' || l.n === 'Head' ? w * (1 - 0.8 * this.lookK) : w);
      l.b.quaternion.copy(loc); W.set(l.b, up.clone().multiply(loc));
    }
    for (const b of this.free) { b.quaternion.fromArray(idle.read[b.name].evaluate(0)); if (w > 0) b.quaternion.slerp(mine(b.name, my), w); if (this.grip) b.quaternion.slerp(this.F0.fist[b.name], this.grip); }
    // feet on the floor: the hips are as high as the legs allow
    v0.setFromMatrixPosition(this.B.Bip01_Pelvis.matrixWorld); this.g.worldToLocal(v0).sub(this.srcHip); const H = this.R.Hips;
    H.position.copy(v1.copy(this.hipAt).add(v0.set(v0.x, 0, v0.z))).applyMatrix4(this.toHips); this.r.updateMatrixWorld(true);
    const y = (n) => this.r.worldToLocal(v1.setFromMatrixPosition(this.R[n].matrixWorld)).y, f = (n) => this.g.worldToLocal(v1.setFromMatrixPosition(this.B[n].matrixWorld)).y;
    if (this.pose) { // on the knees: they are where the library person's are, and so are the hands
      const at = (B, a, b, o) => o.setFromMatrixPosition(B[a].matrixWorld).add(v1.setFromMatrixPosition(B[b].matrixWorld)).multiplyScalar(0.5);
      const want = at(this.B, 'Bip01_L_Calf', 'Bip01_R_Calf', new THREE.Vector3()), d = want.sub(at(this.R, 'LeftLeg', 'RightLeg', v0)); d.y += 0.012; H.position.add(d.applyMatrix4(m0.copy(H.parent.matrixWorld).invert().setPosition(0, 0, 0))); this.r.updateMatrixWorld(true);
      for (const [s, l] of [['Left', 'L'], ['Right', 'R']]) bend3(this.R[`${s}Arm`], this.R[`${s}ForeArm`], this.R[`${s}Hand`], new THREE.Vector3().setFromMatrixPosition(this.B[`Bip01_${l}_Hand`].matrixWorld), 1);
      this.clear(); return;
    }
    const low = Math.min(y('LeftFoot'), y('RightFoot')), lift = Math.max(0, Math.min(f('Bip01_L_Foot'), f('Bip01_R_Foot')) - this.srcAnkle - 0.03) * (1 - w);
    v0.set(0, this.ankle - low + lift, 0).applyMatrix4(m0.copy(this.toHips).setPosition(0, 0, 0)); H.position.add(v0); this.r.updateMatrixWorld(true); if (O.c === this.F0.clips.Clap && w > 0) this.applaud(dt, w); this.clear();
  }
  // Clapping: palm on palm in front of the chest, the left hand steeper than the right.
  applaud(dt, amount) {
    const R = this.R; this.beatT = (this.beatT ?? Math.random()) + dt * (this.clapRate ??= 2.3 + Math.random() * 0.5); const s = this.beatT % 1, gap = 0.17 * (0.5 - 0.5 * Math.cos(6.2832 * s)) ** 0.8;
    const c = this.where('LeftArm', new THREE.Vector3()).add(this.where('RightArm', v0)).multiplyScalar(0.5), X1 = new THREE.Vector3(1, 0, 0).transformDirection(this.g.matrixWorld), Z1 = new THREE.Vector3(0, 0, 1).transformDirection(this.g.matrixWorld);
    c.addScaledVector(Z1, 0.33); c.y += -0.13 + 0.008 * Math.sin(this.beatT * 2.1);
    for (const [side, k, t] of [['Left', 1, 1.02], ['Right', -1, 0.72]]) {
      const H = R[`${side}Hand`], d = Z1.clone().multiplyScalar(Math.cos(t)); d.y = Math.sin(t); const n = X1.clone().multiplyScalar(-k), a = k > 0 ? new THREE.Vector3().crossVectors(n, d) : new THREE.Vector3().crossVectors(d, n);
      const own = ((this.palm ??= {})[side] ??= (() => { const f = R[`${side}HandMiddle1`].position.clone().normalize(), x = R[`${side}HandIndex1`].position.clone().sub(R[`${side}HandPinky1`].position); x.addScaledVector(f, -x.dot(f)).normalize(); const p = k > 0 ? new THREE.Vector3().crossVectors(f, x) : new THREE.Vector3().crossVectors(x, f); return { q: new THREE.Quaternion().setFromRotationMatrix(k > 0 ? new THREE.Matrix4().makeBasis(f, x, p) : new THREE.Matrix4().makeBasis(x, f, p)).invert(), l: R[`${side}HandMiddle1`].position.length() }; })());
      const size = H.getWorldScale(v1).x, w = c.clone().addScaledVector(X1, k * (gap / 2 + 0.021)).addScaledVector(d, -0.72 * own.l * size);
      bend3(R[`${side}Arm`], R[`${side}ForeArm`], H, w, amount);
      const want = new THREE.Quaternion().setFromRotationMatrix(k > 0 ? new THREE.Matrix4().makeBasis(d, a, n) : new THREE.Matrix4().makeBasis(a, d, n)).multiply(own.q); H.parent.getWorldQuaternion(q0); H.quaternion.slerp(q0.invert().multiply(want), amount); H.updateMatrixWorld(true);
    }
  }
  // How far a point has to move to be outside the shirt, with room r around it. The trunk bends: every point is taken back to the figure at rest.
  outside(p, r, out) {
    const T = this.F0.torso; let sum = 0; q3.set(0, 0, 0);
    for (const t of this.trunk) { t.m ??= new THREE.Matrix4(); v2.copy(p).applyMatrix4(t.m); t.k = Math.exp(-(((v2.y - t.y) / 0.09) ** 2)) + 1e-4; sum += t.k; q3.addScaledVector(v2, t.k); }
    q3.multiplyScalar(1 / sum); out.set(0, 0, 0); const end = Math.min(smooth(clamp01((q3.y - T.lo + 0.05) / 0.05)), smooth(clamp01((T.hi - 0.02 - q3.y) / 0.08))); if (end <= 0) return 0;
    const f = clamp(q3.y / STEP, T.lo / STEP, T.hi / STEP - 0.001), i = Math.floor(f), a = T.rows[i], b = T.rows[i + 1] || a, at = (k) => a[k] + (b[k] - a[k]) * (f - i), W = at(0) + r, D = (at(1) - at(2)) / 2 + r, c = (at(1) + at(2)) / 2, z = q3.z - c, n = 2.5;
    const e = ((Math.abs(q3.x) / W) ** n + (Math.abs(z) / D) ** n) ** (1 / n); if (e >= 1) return 0;
    const s = Math.min(1 / Math.max(e, 0.35) - 1, 1.2) * end; v2.set(q3.x * s, 0, z * s); const deep = v2.length();
    for (const t of this.trunk) out.addScaledVector(q4.copy(v2).applyMatrix3(t.r), t.k / sum); return deep;
  }
  // The arms go round the shirt and not through it: the hand gives way until the lower arm is clear,
  // and an elbow that is still deep inside swings outwards.
  clear() {
    for (const t of this.trunk) { (t.m ??= new THREE.Matrix4()).copy(t.back).multiply(m0.copy(t.b.matrixWorld).invert()); (t.r ??= new THREE.Matrix3()).setFromMatrix4(m0.copy(t.m).invert()); }
    for (const s of ['Left', 'Right']) {
      const U = this.R[`${s}Arm`], E = this.R[`${s}ForeArm`], H = this.R[`${s}Hand`], K = this.R[`${s}HandMiddle1`], keep = H.getWorldQuaternion(new THREE.Quaternion()), S = new THREE.Vector3().setFromMatrixPosition(U.matrixWorld), e = new THREE.Vector3(), h = new THREE.Vector3(), k = new THREE.Vector3(), o = new THREE.Vector3(), best = new THREE.Vector3(), w = this.wide; let moved = false;
      const place = () => { e.setFromMatrixPosition(E.matrixWorld); h.setFromMatrixPosition(H.matrixWorld); }, hand = () => { H.parent.getWorldQuaternion(q0); H.quaternion.copy(q0.invert().multiply(keep)); H.updateMatrixWorld(true); };
      place(); k.setFromMatrixPosition(K.matrixWorld).sub(h); // the knuckles move with the hand
      for (let n = 0; n < 5; n++) {
        let most = 0; for (const [t, r] of [[0.42, w - 0.022], [0.7, w - 0.018], [1, w - 0.016], [2, w - 0.022]]) { const d = this.outside(t === 2 ? v0.copy(h).add(k) : v0.copy(e).lerp(h, t), r, o) / Math.min(1, t); if (d > most) { most = d; best.copy(o).multiplyScalar(1 / Math.min(1, t)); } }
        if (most < 1e-3) break; bend3(U, E, H, best.multiplyScalar(0.85).add(h), 1); place(); moved = true;
      }
      ax.copy(h).sub(S).normalize(); const deep = (a) => this.outside(v1.copy(e).sub(S).applyQuaternion(q1.setFromAxisAngle(ax, a)).add(S), 0.004, o) - 0.010;
      if (deep(0) > 0) {
        v0.set(s === 'Left' ? 1 : -1, -0.25, -0.15).transformDirection(m1.copy(this.trunk[1].b.matrixWorld).multiply(m0.copy(this.trunk[1].back).invert())); const sign = v1.crossVectors(ax, v2.copy(e).sub(S)).dot(v0) >= 0 ? 1 : -1; // which way is out
        let a = 0, b = 0.12; while (b < 1.7 && deep(sign * b) > 0) { a = b; b += 0.12; } for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (deep(sign * m) > 0) a = m; else b = m; }
        q1.setFromAxisAngle(ax, sign * b); U.getWorldQuaternion(q0); U.parent.getWorldQuaternion(q2); U.quaternion.copy(q2.invert().multiply(q1).multiply(q0)); U.updateMatrixWorld(true); moved = true;
      }
      if (moved) hand();
    }
  }
  /** Where a bone is in the world. */
  where(n, out = new THREE.Vector3()) { return out.setFromMatrixPosition(this.R[n].matrixWorld); }
  dispose() { super.dispose(); this.sk.dispose(); }
}
const EUL = new THREE.Euler(), m1 = new THREE.Matrix4(), ax = new THREE.Vector3(), v2 = new THREE.Vector3(), q2 = new THREE.Quaternion(), q3 = new THREE.Vector3(), q4 = new THREE.Vector3(), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), clamp01 = (x) => clamp(x, 0, 1);
