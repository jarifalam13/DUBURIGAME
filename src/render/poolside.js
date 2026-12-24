// Who is at the pool: the team along the start wall, two launch crew on
// their knees at the edge, people walking the deck, spectators in the seats and a safety swimmer in the water.
// Everyone keeps living during the match; you see them through the surface.

import * as THREE from 'three';
import { Person, reach, kneel, grasp, loopPath } from './people.js';
import { dry } from './hall.js';
import { Figure } from './figures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { crate, chair, bucket, coil, towel, clipboard, camera, gamepad, place } from './props.js';

const DECK = 0.3, PI = Math.PI;
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), X = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), T = new THREE.Vector3(), M = new THREE.Matrix4();

// light: people with fewer triangles, for graphics built into a processor
export function createPoolside(scene, L, bx, kit, light = false) {
  const g = new THREE.Group(); g.name = 'people'; scene.add(g);
  const all = [], team = [], walkers = [];
  const put = (id, o) => { const p = new Person(L, id, light ? { ...o, far: true } : o); g.add(p.g); all.push(p); return p; };
  // four of the six figures of the team: the pilot with the controller, the oldest of them, who leads, and two more.
  // Places at the edge while the vehicle goes in; during the match each of them strolls to and fro behind the start wall.
  const figure = (id, o) => { const p = new Figure(L, id, o); g.add(p.g); all.push(p); return p; };
  const line = [['f4', 1.38, 26.30, 'breathe', 0, 1, 0, 'walkA'], ['f2', 2.18, 26.52, 'idleB', 0.05, 1, 0, 'walkB'], ['f3', -1.75, 26.60, 'nod', 0, -1, 28.15, 'walkA'], ['f1', -2.75, 26.85, 'idleA', 0.3, -1, 28.5, 'stroll']];
  line.forEach(([id, x, z, clip, turned, from, there, gait], i) => { const p = figure(id, { at: [bx + x, DECK, z], yaw: PI - x * 0.09 + turned, clip, offset: i * 1.7 }); p.lookK = 0.7; p.base = clip; p.gait = gait; p.home = { x: bx + x, z, yaw: p.g.rotation.y, from, there }; team.push(p); });
  const [pilot, lead] = team, stick = gamepad(dry); g.add(stick); stick.hold = false;
  const stroll = () => { stick.hold = false; pilot.act(null, 0); team.forEach((p, i) => { const [a, b, t, z, r] = [[1.3, 4.3, 0.1, 26.58, 0.2], [-4.7, -1.4, 0.55, 26.72, 0.24], [5.9, 10.2, 0.6, 26.85, 0.3], [-10.8, -6.3, 0.05, 26.62, 0.2]][i]; p.route = loopPath([bx + a, z], [bx + b, z], DECK, { r, t, k: p.pace }); // clear of the stand, the chairs and the cases
    p.g.visible = !S.below; p.eyes = null; p.talk = 0; p.lookK = 0.45; p.play(p.gait, 0.5, i); }); };
  // the controller lies between the pilot's hands: thumbs on the sticks, forefingers on the far edge
  function controller() {
    stick.visible = stick.hold && pilot.g.visible && !S.below; if (!stick.visible) return;
    const at = (n, v) => pilot.where(n, v); at('LeftHand', tmp).sub(at('RightHand', tmp2)); X.copy(tmp).normalize(); at('LeftHand', tmp).add(tmp2).multiplyScalar(0.5); at('LeftHandMiddle1', F).add(at('RightHandMiddle1', tmp2)).multiplyScalar(0.5).sub(tmp); F.addScaledVector(X, -F.dot(X)).normalize(); N.crossVectors(F, X);
    stick.position.copy(tmp).addScaledVector(F, 0.026).addScaledVector(N, -0.011); stick.quaternion.setFromRotationMatrix(M.makeBasis(X, N, F));
  }
  // launch crew: two more of them on their knees at the edge, the vehicle in their hands
  const crew = [figure('f5', { at: [bx - 0.60, DECK, 25.3], yaw: PI - 0.40, clip: 'breathe', offset: 1 }), figure('f6', { at: [bx + 0.60, DECK, 25.3], yaw: PI + 0.40, clip: 'breathe', offset: 3.1 })];
  crew.forEach((p, i) => { p.lookK = 0.7; p.floor = DECK; p.kneelAt = new THREE.Vector3(bx + (i ? 0.62 : -0.62), 0, 25.13); p.bend = 0; p.pose = () => kneel(p, p.bend, i ? { spread: 0.16, sit: 0.16 } : {}); });
  // the judge behind them: clipboard on the left hand, pen in the right. signal 1 = right arm straight up
  const judge = put('p8', { at: [bx + 0.03, DECK, 26.08], yaw: PI, clip: 'check', offset: 3.4 }), pad = clipboard(dry), P = (n, v) => v.setFromMatrixPosition(judge.B[`Bip01_${n}`].matrixWorld);
  judge.lookK = 0.3; judge.up = 0.2; judge.signal = 0; judge.home = judge.g.position.clone(); const sheet = new THREE.Group(); sheet.add(pad.board, pad.pen); g.add(sheet);
  function judgeHands() {
    const B = judge.B, a = 0.62, k = judge.signal; X.set(1, 0, 0).applyQuaternion(judge.g.quaternion); F.set(0, 0, 1).applyQuaternion(judge.g.quaternion); // his left, his front
    if (k > 0) { P('R_UpperArm', tmp).addScaledVector(X, -0.10).addScaledVector(F, 0.10); tmp.y += 0.56; reach(B, 'R', tmp, k); tmp.y += 0.3; grasp(B, 'R', tmp, 0, k); }
    // the sheet leans towards his face
    N.set(0, Math.cos(a), 0).addScaledVector(F, -Math.sin(a)); T.set(0, Math.sin(a), 0).addScaledVector(F, Math.cos(a));
    P('L_Hand', tmp).lerp(P('L_Finger2', tmp2), 0.7).addScaledVector(X, -0.035).addScaledVector(T, 0.045).addScaledVector(N, 0.032);
    pad.board.position.copy(tmp); pad.board.quaternion.setFromRotationMatrix(M.makeBasis(X.negate(), N, T.clone().negate()));
    // the writing hand stays on the paper's side of the board
    if (k < 0.02) { tmp.copy(pad.board.position); N.set(0, Math.cos(a), 0).addScaledVector(F, -Math.sin(a)); let low = 9; for (const n of ['R_Finger12', 'R_Finger22', 'R_Finger32', 'R_Finger02', 'R_Finger1']) if (B[`Bip01_${n}`]) { P(n, tmp2).sub(tmp); if (tmp2.length() < 0.24) low = Math.min(low, tmp2.dot(N)); } if (low < 0.020 && low > -0.16) reach(B, 'R', P('R_Hand', tmp2).addScaledVector(N, 0.020 - low), 1); }
    // pen: tip below the forefinger, its end in the fold of the thumb
    P('R_Finger12', tmp).lerp(P('R_Finger1', tmp2), -0.35); P('R_Finger0', tmp2).lerp(P('R_Finger1', T), 0.6); tmp2.y += 0.012; T.copy(tmp2).sub(tmp).normalize();
    pad.pen.position.copy(tmp); pad.pen.quaternion.setFromUnitVectors(tmp2.set(0, 1, 0), T);
  }
  // one of the team takes pictures: the camera is between his hands, its screen towards his face
  const pics = team.find((p) => p.base === 'photo'), cam = camera(dry); if (pics) g.add(cam);
  function photo() {
    if (!pics) return;
    const at = (n, v) => v.setFromMatrixPosition(pics.B[`Bip01_${n}`].matrixWorld); at('R_Finger1', tmp); at('L_Finger1', tmp2); const d = tmp.distanceTo(tmp2);
    tmp.lerp(tmp2, 0.5 * (1 - THREE.MathUtils.smoothstep(d, 0.18, 0.34))); at('Head', tmp2); tmp2.y += 0.06; cam.position.copy(tmp); cam.lookAt(tmp.multiplyScalar(2).sub(tmp2));
  }
  // walking the deck
  for (const [id, a, b, clip, t, k] of [['p4', [15.85, 22], [15.85, -21], 'walkA', 0.30, 1], ['p7', [17.6, -8], [17.6, 25], 'walkF', 0.30, 1], ['p6', [-13.55, -17], [-13.55, 20], 'stroll', 0.36, 1], ['p5', [8.5, 29.2], [-9.5, 29.2], 'walkB', 0.10, 1], ['p2', [-9, -26.9], [9.5, -26.9], 'walkA', 0.2, 1]]) {
    const p = put(id, { at: [a[0], DECK, a[1]], clip, far: true }); p.route = loopPath(a, b, DECK, { t, k }); walkers.push(p);
  }
  // two standing by the windows, one on the phone
  { const a = put('p3', { at: [15.2, DECK, 27.6], yaw: PI + 0.5, clip: 'phone', far: true }), b = put('p4', { at: [11.6, DECK, 28.7], yaw: PI + 0.35, clip: 'idleA', offset: 5, far: true }); a.lookK = 0; b.lookK = 0.7; }
  // spectators
  const ids = ['p5', 'p1', 'p2', 'p4', 'p7', 'p3', 'p6', 'p1', 'p4', 'p5', 'p2', 'p7'];
  ids.forEach((id, i) => { const r = i % 4, z = 19.5 - i * 1.8 + (i % 3) * 0.3, f = id === 'p7'; const p = put(id, { at: [-15.22 - r * 0.92, DECK + 0.42 * (r + 1) - 0.03, z], yaw: PI / 2, clip: f ? 'sitF' : i % 2 ? 'sit' : 'sitLook', offset: i * 2.3, far: true }); p.lookK = 0.5; });

  // safety swimmer: back to the start wall, one hand on the edge
  const sx = bx + 1.75, swim = put('diver', { at: [sx, -1.5, 24.62], yaw: PI + 0.55, clip: 'breathe', size: 1 });
  swim.lookK = 1;
  { // dive mask
    const m = new THREE.Group(), rubber = dry(new THREE.MeshStandardMaterial({ color: 0x0c1013, roughness: 0.5 })), glass = new THREE.MeshPhysicalMaterial({ color: 0x9fd6e4, roughness: 0.04, transparent: true, opacity: 0.35, clearcoat: 1 });
    // one-piece dive mask: wide at the brow, a pocket for the nose
    const outline = (k) => { const S = new THREE.Shape(), x = (v) => v * k + Math.sign(v) * 0, y = (v) => v * k; S.moveTo(0, y(0.036)); S.bezierCurveTo(x(0.05), y(0.038), x(0.080), y(0.034), x(0.080), y(0.006)); S.bezierCurveTo(x(0.080), y(-0.024), x(0.056), y(-0.036), x(0.034), y(-0.034)); S.bezierCurveTo(x(0.024), y(-0.034), x(0.024), y(-0.058), 0, y(-0.058)); S.bezierCurveTo(x(-0.024), y(-0.058), x(-0.024), y(-0.034), x(-0.034), y(-0.034)); S.bezierCurveTo(x(-0.056), y(-0.036), x(-0.080), y(-0.024), x(-0.080), y(0.006)); S.bezierCurveTo(x(-0.080), y(0.034), x(-0.05), y(0.038), 0, y(0.036)); return S; };
    const s = outline(1), hole = new THREE.Path(outline(0.80).getPoints(24)); s.holes.push(hole); glass.opacity = 0.16;
    const f = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.028, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 24 }), rubber), l = new THREE.Mesh(new THREE.ShapeGeometry(outline(0.82), 24), glass), st = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.006, 8, 40, PI * 2 - 1.7).rotateZ(PI / 2 + 0.85).scale(0.95, 1.12, 2.2).rotateX(PI / 2), rubber);
    l.position.z = 0.022; st.position.z = -0.072;
    const tubeM = new THREE.MeshPhysicalMaterial({ color: 0xd6e6ea, roughness: 0.12, transparent: true, opacity: 0.62, clearcoat: 1 }), V = (x, y, z) => new THREE.Vector3(x, y, z);
    const path = new THREE.CatmullRomCurve3([V(0.006, -0.108, 0.030), V(0.040, -0.128, 0.034), V(0.082, -0.100, 0.006), V(0.098, -0.02, -0.030), V(0.104, 0.09, -0.052), V(0.106, 0.22, -0.075)]);
    const pipe = new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.0105, 14), tubeM), top = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 16), dry(new THREE.MeshStandardMaterial({ color: 0x1b5f8f, roughness: 0.4 }))), mouth = new THREE.Mesh(new THREE.SphereGeometry(0.017, 16, 12).scale(1.3, 0.6, 0.8), rubber);
    top.position.set(0.107, 0.235, -0.078); top.rotation.x = -0.12; mouth.position.set(0.0, -0.106, 0.026); m.add(f, l, st, pipe, top, mouth); swim.mask = m; g.add(m);
  }

  // gear at the launch spot
  { const sets = new Map(), at = (parts, x, y, z, ry) => { for (const [k, o] of place(parts, bx + x, DECK + y, z, ry)) { if (!sets.has(k)) sets.set(k, []); const n = o.index ? o.toNonIndexed() : o; for (const a of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(a)) n.deleteAttribute(a); sets.get(k).push(n); } };
    at(bucket(), -1.62, 0, 25.62, 0.6); at(chair(), -2.75, 0, 27.55, 2.5); at(chair(), 2.75, 0, 27.6, -2.6 + PI); at(crate('yellow', 0.62, 0.3, 0.42), 1.42, 0, 25.72, 0.25); at(towel('blue'), 1.40, 0.31, 25.70, 0.5); at(coil('black', 0.19), -1.2, 0, 26.15, 2.2); at(crate('black', 0.7, 0.34, 0.46), 5.1, 0, 26.2, -0.3); at(towel('white'), -2.72, 0.47, 27.51, 0.9);
    for (const [k, list] of sets) { const m = new THREE.Mesh(mergeGeometries(list, false), kit[k]); m.castShadow = m.receiveShadow = true; g.add(m); } }

  const S = { hold: 0, bend: 0.45, rest: null, bot: null, dims: [0.54, 0.66, 0.36], focus: new THREE.Vector3(bx, 0, 22), t: 0, excite: 0 };
  function treadWater() {
    const t = S.t;
    const B = swim.B, k = t * 2.1; swim.g.position.y = -1.5 + Math.sin(t * 1.25) * 0.025;
    B.Bip01_L_Thigh.rotateZ(0.22 + 0.30 * Math.sin(k)); B.Bip01_R_Thigh.rotateZ(0.22 - 0.30 * Math.sin(k)); B.Bip01_L_Calf.rotateZ(-0.45 - 0.35 * Math.sin(k + 0.9)); B.Bip01_R_Calf.rotateZ(-0.45 + 0.35 * Math.sin(k + 0.9));
    swim.g.updateMatrixWorld(true);
    reach(B, 'L', tmp.set(sx + 0.50, 0.33, 25.06), 1); reach(B, 'R', tmp.set(sx - 0.40, -0.10 + 0.05 * Math.sin(t * 1.7), 24.22 + 0.08 * Math.sin(t * 1.1)), 0.8);
    { const h = B.Bip01_Head; h.updateMatrixWorld(true); tmp.setFromMatrixPosition(B.Bip01_LEye.matrixWorld).add(tmp2.setFromMatrixPosition(B.Bip01_REye.matrixWorld)).multiplyScalar(0.5); const q = new THREE.Quaternion(), hq = new THREE.Quaternion(); swim.rest ??= h.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(swim.g.quaternion.clone()); h.getWorldQuaternion(hq); q.copy(hq).multiply(swim.rest); swim.mask.quaternion.copy(q); swim.mask.position.copy(tmp).add(tmp2.set(0, 0, 0.012).applyQuaternion(q)); }
  }
  return {
    // a good run: the team claps, the judge writes it down
    cheer() { judge.play('note', 0.6, 3.4); setTimeout(() => judge.play('check', 0.7, 3.4), 4300); team.forEach((p, i) => { if (p === pics) return; const go = p.route; p.route = null; p.play(p.base, 0.4, i * 0.7).act('Clap', 0.4, i * 0.13); p.smile = 1; setTimeout(() => { p.act(null, 0.5); p.route = go; if (go) p.play(p.gait, 0.8, i); p.smile = 0; }, 4200 + i * 180); }); },
    group: g, all, team, pilot, lead, stick, pad: sheet, crew, stroll, walkers, swim, judge, state: S,
    // Seen from under water only the swimmer is there; the others are in the live picture on the surface.
    below(on) { if (S.below === on) return; S.below = on; for (const o of g.children) if (o !== swim.g && o !== swim.mask) o.visible = !on; },
    // calm: nobody can see the deck in this frame, so only the swimmer moves; the others catch up later
    update(dt, calm = false) {
      if (calm) { S.owed = (S.owed || 0) + dt; S.t += dt; swim.look = S.focus; swim.update(dt); treadWater(); return; }
      const own = dt; dt += S.owed || 0; S.owed = 0;
      S.t += own; if (S.rest !== null) S.bend += (S.rest - S.bend) * Math.min(1, dt * 1.5);
      const t = S.t;
      crew.forEach((c, i) => { c.bend = S.bend * (i ? 0.95 : 1) + 0.02 * Math.sin(t * 1.3 + i * 2); c.g.rotation.y = PI + (i ? 1 : -1) * (0.86 - 0.46 * THREE.MathUtils.smoothstep(c.bend, 0.15, 0.85)); }); // turned to the vehicle, and straight ahead when they lean out, so their heads stay apart
            for (const p of all) { p.look = p.eyes || S.focus; p.update(p === swim ? own : dt); }
      judgeHands(); photo(); controller();
      treadWater();
      // hands on the frame; after the release they draw back and rest on the knees
      crew.forEach((c, i) => {
        const side = i ? 1 : -1, d = S.dims;
        ['L', 'R'].forEach((h, j) => {
          const front = (j ^ i) ? -1 : 1; // the hand further out over the water holds the front
          if (S.bot && S.hold > 0) { // wrist a palm's width off the frame, fingers over it; the back one higher, over the thruster
            const g = tmp2.set(side * (d[1] / 2 - 0.10), d[2] * 0.16, front * -d[0] * 0.24 + 0.02).applyQuaternion(S.bot.quaternion).add(S.bot.position).clone(), w = new THREE.Vector3(side * 0.085, front < 0 ? 0.090 : 0.055, 0.03).add(g);
            reach(c.B, h, w, S.hold); grasp(c.B, h, g, 1, S.hold);
          }
if (S.hold < 1) { const r = c.kneelAt, g = tmp.set(r.x + (h === 'L' ? -1 : 1) * 0.21, DECK + 0.055, 25.03); reach(c.B, h, g, 1 - S.hold); grasp(c.B, h, g.add(tmp2.set(0, -0.03, -0.2)), 0.15, 1 - S.hold); }
        });
        c.grip = 0.62 * S.hold; c.follow(0);
      });
    },
    dispose() { scene.remove(g); for (const p of all) p.dispose(); g.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) o.geometry.dispose(); }); pad.dispose(); stick.dispose(); cam.dispose(); swim.mask.traverse((o) => o.material?.dispose()); },
  };
}
