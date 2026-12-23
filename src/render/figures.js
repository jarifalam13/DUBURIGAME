// Six game figures of the team, brought in as files of their own (assets/people/fig1..6.glb.gz):
// their own heads and arms, clothes from the library cut to their size.
// A hidden library person moves; the figure's own 22 bones follow it.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Person, parse, bend3, adopt } from './people.js';
import { dry } from './hall.js';
import f1 from '../../assets/people/fig1.glb.gz'; import f2 from '../../assets/people/fig2.glb.gz'; import f3 from '../../assets/people/fig3.glb.gz';
import f4 from '../../assets/people/fig4.glb.gz'; import f5 from '../../assets/people/fig5.glb.gz'; import f6 from '../../assets/people/fig6.glb.gz';

// size: to a natural height
const INFO = { f1: { src: f1, size: 0.905 }, f2: { src: f2, size: 0.955 }, f3: { src: f3, size: 0.985 }, f4: { src: f4, size: 1.0 }, f5: { src: f5, size: 0.995 }, f6: { src: f6, size: 0.985 } };
const MAP = { Hips: 'Pelvis', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head' };
for (const [a, b] of [['Left', 'L'], ['Right', 'R']]) Object.assign(MAP, { [`${a}Shoulder`]: `${b}_Clavicle`, [`${a}Arm`]: `${b}_UpperArm`, [`${a}ForeArm`]: `${b}_Forearm`, [`${a}Hand`]: `${b}_Hand`, [`${a}UpLeg`]: `${b}_Thigh`, [`${a}Leg`]: `${b}_Calf`, [`${a}Foot`]: `${b}_Foot` });
const TO = { Arm: ['ForeArm', 'Forearm'], ForeArm: ['Hand', 'Hand'], UpLeg: ['Leg', 'Calf'], Leg: ['Foot', 'Foot'] };

export const loadFigures = (L) => (L.figsLoad ??= load(L));
async function load(L) {
  L.figs = {};
  for (const [id, info] of Object.entries(INFO)) {
    const g = (await parse(info.src)).scene;
    g.traverse((o) => {
      if (!o.isMesh) return; const s = o.material, head = /Head|Skin/.test(s.name); for (const t of [s.map, s.normalMap, s.roughnessMap]) t.anisotropy = globalThis.__aniso || 16;
      o.material = dry(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, normalScale: s.normalScale.clone(), roughnessMap: s.roughnessMap, aoMap: s.roughnessMap, aoMapIntensity: 0.8, vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide, shadowSide: THREE.FrontSide }), { key: head ? 'fighead' : o.geometry.attributes.color ? 'figc' : 'fig', skin: head, rough: 'roughnessFactor = clamp(roughnessFactor, .38, 1.);' });
      o.castShadow = o.receiveShadow = true;
    });
    const pics = new Set(); g.traverse((o) => { if (o.isMesh) for (const t of [o.material.map, o.material.normalMap, o.material.roughnessMap]) pics.add(t); });
    for (const t of pics) await adopt(L, t);
    L.figs[id] = { g, info };
  }
  return L;
}

const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), m0 = new THREE.Matrix4();
export class Figure extends Person {
  constructor(L, fig, o) {
    super(L, 'p1', { ...o, far: true, size: 1 }); this.fig = fig; this.easy = 0; // easy: arms hang straight, only the shoulders swing them
    const F = L.figs[fig]; let body = null; this.m.traverse((x) => { if (x.isSkinnedMesh) { body ??= x; x.visible = false; } });
    // both skeletons at rest, seen from the group
    this.g.updateMatrixWorld(true); const inv = this.g.matrixWorld.clone().invert(), base = inv.clone().multiply(body.matrixWorld).multiply(body.bindMatrix.clone().invert()), S = body.skeleton, src = {}, pos = {};
    S.bones.forEach((b, i) => { const M = base.clone().multiply(S.boneInverses[i].clone().invert()), n = b.name.replace('Bip01_', ''); src[n] = new THREE.Quaternion().setFromRotationMatrix(m0.extractRotation(M)); pos[n] = new THREE.Vector3().setFromMatrixPosition(M); });
    { const w = (n, v) => v.setFromMatrixPosition(this.B[`Bip01_${n}`].matrixWorld), k = w('L_Thigh', v0).distanceTo(w('L_Calf', v1)) / pos.L_Thigh.distanceTo(pos.L_Calf); for (const n in pos) pos[n].multiplyScalar(k); } // the library's file counts in another unit
    const r = (this.r = clone(F.g)); r.scale.setScalar(F.info.size); this.g.add(r); r.updateMatrixWorld(true);
    let sk = null; r.traverse((x) => { if (x.isSkinnedMesh) { sk ??= x.skeleton; x.skeleton = sk; x.frustumCulled = true; x.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35); } }); this.sk = sk;
    const R = (this.R = {}); sk.bones.forEach((b) => (R[b.name] = b)); inv.copy(r.matrixWorld).invert();
    const rest = {}, at = {}; for (const b of sk.bones) { m0.copy(inv).multiply(b.matrixWorld); at[b.name] = new THREE.Vector3().setFromMatrixPosition(m0); rest[b.name] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m0)); }
    this.ankle = Math.min(at.LeftFoot.y, at.RightFoot.y); this.srcAnkle = Math.min(pos.L_Foot.y, pos.R_Foot.y);
    // the elbow almost stretched: how the lower arm lies beside the upper one while he walks
    const straight = (sd) => { const d = (a, b) => new THREE.Vector3().subVectors(at[sd + b], at[sd + a]).normalize(), up = d('Arm', 'ForeArm'), lo = d('ForeArm', 'Hand'); return rest[`${sd}Arm`].clone().invert().multiply(new THREE.Quaternion().setFromUnitVectors(lo, up.lerp(lo, 0.25).normalize())).multiply(rest[`${sd}ForeArm`]); };
    // for every bone: [its own, the one it follows, that one's rest turned back, its own rest first turned to the other's direction, its rest beside its parent]
    this.links = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'].map((k) => s + k))].map((n) => {
      const s = /^(Left|Right)(.*)$/.exec(n), a = new THREE.Quaternion(); let k = s?.[2]; if (k === 'Hand') k = 'ForeArm';
      if (s && TO[k]) { const from = v0.copy(at[s[1] + TO[k][0]]).sub(at[s[1] + k]).normalize(), L1 = s[1][0]; a.setFromUnitVectors(from, v1.copy(pos[`${L1}_${TO[k][1]}`]).sub(pos[`${L1}_${MAP[s[1] + k].slice(2)}`]).normalize()); }
      return { b: R[n], s: this.B[`Bip01_${MAP[n]}`], back: src[MAP[n]].clone().invert(), own: a.multiply(rest[n]), local: /ForeArm/.test(n) ? straight(s[1]) : R[n].quaternion.clone(), fore: /ForeArm/.test(n), damp: n === 'Head' ? 0.9 : 1 };
    });
    this.hip = R.Hips.position.clone(); this.srcHip = pos.Pelvis.clone(); this.hipUp = new THREE.Quaternion(); R.Hips.parent.updateMatrixWorld(true); this.toHips = m0.copy(R.Hips.parent.matrixWorld).invert().multiply(r.matrixWorld).clone();
    this.hipAt = at.Hips.clone(); this.pace = ((at.LeftUpLeg.y - at.LeftFoot.y) * F.info.size) / (pos.L_Thigh.y - pos.L_Foot.y); this.follow(0); // shorter legs, shorter steps
  }
  update(dt) { super.update(dt); if (this.links) this.follow(dt); }
  follow(dt) {
    this.easy += ((/walk|stroll/.test(this.name) ? 0.85 : 0) - this.easy) * (dt ? Math.min(1, dt * 5) : 0);
    if (this.pose) this.easy = 0; this.g.updateMatrixWorld(true);
    const gq = this.g.getWorldQuaternion(new THREE.Quaternion()), gi = gq.clone().invert(), W = new Map();
    for (const l of this.links) {
      const up = W.get(l.b.parent) || this.hipUp, want = gi.clone().multiply(l.s.getWorldQuaternion(q0)).multiply(l.back).multiply(l.own); // where it should point, seen from the group
      const loc = up.clone().invert().multiply(want); if (l.fore) loc.slerpQuaternions(l.local, loc.clone(), 1 - this.easy); else if (l.damp < 1) loc.slerpQuaternions(l.local, loc.clone(), l.damp);
      l.b.quaternion.copy(loc); W.set(l.b, up.clone().multiply(loc));
    }
    // feet on the floor: the hips are as high as the legs allow
    v0.setFromMatrixPosition(this.B.Bip01_Pelvis.matrixWorld); this.g.worldToLocal(v0).sub(this.srcHip); const k = 1 / this.r.scale.x, H = this.R.Hips;
    H.position.copy(v1.copy(this.hipAt).add(v0.set(v0.x * k, 0, v0.z * k))).applyMatrix4(this.toHips); this.r.updateMatrixWorld(true);
    const y = (n) => this.r.worldToLocal(v1.setFromMatrixPosition(this.R[n].matrixWorld)).y, f = (n) => this.g.worldToLocal(v1.setFromMatrixPosition(this.B[n].matrixWorld)).y;
    if (this.pose) { // on the knees: they are where the library person's are, and so are the hands
      const at = (B, a, b, o) => o.setFromMatrixPosition(B[a].matrixWorld).add(v1.setFromMatrixPosition(B[b].matrixWorld)).multiplyScalar(0.5);
      const want = at(this.B, 'Bip01_L_Calf', 'Bip01_R_Calf', new THREE.Vector3()), d = want.sub(at(this.R, 'LeftLeg', 'RightLeg', v0)); d.y += 0.012; H.position.add(d.applyMatrix4(m0.copy(H.parent.matrixWorld).invert().setPosition(0, 0, 0))); this.r.updateMatrixWorld(true);
      for (const [s, l] of [['Left', 'L'], ['Right', 'R']]) bend3(this.R[`${s}Arm`], this.R[`${s}ForeArm`], this.R[`${s}Hand`], new THREE.Vector3().setFromMatrixPosition(this.B[`Bip01_${l}_Hand`].matrixWorld), 1);
      return;
    }
    const low = Math.min(y('LeftFoot'), y('RightFoot')), lift = Math.max(0, Math.min(f('Bip01_L_Foot'), f('Bip01_R_Foot')) - this.srcAnkle - 0.03);
    v0.set(0, this.ankle - low + lift * k, 0).applyMatrix4(m0.copy(this.toHips).setPosition(0, 0, 0)); H.position.add(v0); this.r.updateMatrixWorld(true);
  }
  dispose() { super.dispose(); this.sk.dispose(); }
}
