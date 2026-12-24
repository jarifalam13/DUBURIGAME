// Things standing around on the deck: transport cases, folding chairs, a bucket,
// a cable coil, bottles. Each builder returns [material name, geometry] pairs
// around its own origin (on the floor); place() moves them where they belong.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI, up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
const box = (w, h, d, x, y, z, r = 0.004, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01)).translate(x, y, z);
const tube = (a, b, r, seg = 12) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); return new THREE.CylinderGeometry(r, r, L, seg).applyQuaternion(q.setFromUnitVectors(up, d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); };
const bend = (pts, r, seg = 8, n = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, seg);

/** Hard case with ribs, latches and a handle; its front faces -z. */
export function crate(color, w = 0.8, h = 0.4, d = 0.5) {
  const out = [], yb = h * 0.60, f = -d / 2;
  out.push([color, box(w, yb - 0.004, d, 0, yb / 2, 0, 0.028, 4)], [color, box(w, h - yb - 0.004, d, 0, (h + yb) / 2 + 0.002, 0, 0.028, 4)], ['black', box(w - 0.02, 0.014, d - 0.02, 0, yb, 0)]);
  out.push([color, box(w + 0.018, 0.026, d + 0.018, 0, yb - 0.018, 0, 0.008)], [color, box(w + 0.018, 0.026, d + 0.018, 0, yb + 0.020, 0, 0.008)]);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = (i - 1.5) * w * 0.26; out.push([color, box(0.034, yb * 0.78, 0.018, x, yb * 0.46, s * (d / 2 + 0.003), 0.007)], [color, box(0.034, (h - yb) * 0.7, 0.018, x, h - (h - yb) * 0.45, s * (d / 2 + 0.003), 0.007)]); }
  for (let i = 0; i < 3; i++) out.push([color, box(w * 0.86, 0.012, 0.045, 0, h + 0.002, (i - 1) * d * 0.28, 0.005)]);
  for (const x of [-w * 0.30, w * 0.30]) out.push(['dark', box(0.058, 0.075, 0.024, x, yb, f - 0.018, 0.006)], ['steel', box(0.036, 0.012, 0.028, x, yb + 0.026, f - 0.020, 0.003)]);
  out.push(['dark', bend([[-0.085, yb - 0.05, f - 0.012], [-0.08, yb - 0.052, f - 0.05], [0, yb - 0.054, f - 0.056], [0.08, yb - 0.052, f - 0.05], [0.085, yb - 0.05, f - 0.012]], 0.0105)]);
  for (const s of [-1, 1]) out.push(['dark', bend([[s * (w / 2 + 0.008), yb * 0.62, -0.075], [s * (w / 2 + 0.036), yb * 0.60, -0.06], [s * (w / 2 + 0.036), yb * 0.60, 0.06], [s * (w / 2 + 0.008), yb * 0.62, 0.075]], 0.009)]);
  return out;
}
/** White folding chair; the sitter looks towards -z. */
export function chair() {
  const out = [];
  for (const s of [-0.21, 0.21]) out.push(['white', bend([[s, 0, -0.24], [s, 0.44, 0.02], [s, 0.86, 0.255]], 0.0125, 10, 20)], ['white', tube([s * 0.92, 0, 0.27], [s * 0.92, 0.46, -0.16], 0.0115)], ['black', new THREE.SphereGeometry(0.017, 12, 8).translate(s, 0.008, -0.24)], ['black', new THREE.SphereGeometry(0.017, 12, 8).translate(s * 0.92, 0.008, 0.27)]);
  for (const [y, z] of [[0.17, -0.14], [0.17, 0.12], [0.86, 0.255]]) out.push(['white', tube([-0.2, y, z], [0.2, y, z], 0.0095)]);
  const seat = box(0.40, 0.022, 0.38, 0, 0, 0, 0.010, 3).rotateX(-0.07).translate(0, 0.455, -0.02), back = box(0.40, 0.21, 0.016, 0, 0, 0, 0.008, 3).rotateX(-0.30).translate(0, 0.74, 0.187);
  out.push(['white', seat], ['white', back]);
  return out;
}
export function bucket() {
  const pts = [[0, 0], [0.128, 0], [0.131, 0.006], [0.146, 0.33], [0.152, 0.332], [0.152, 0.352], [0.147, 0.354], [0.147, 0.366], [0.140, 0.372], [0, 0.372]].map((p) => new THREE.Vector2(...p));
  return [['white', new THREE.LatheGeometry(pts, 56)], ['blue', new THREE.CylinderGeometry(0.1435, 0.1378, 0.115, 56, 1, true).translate(0, 0.17, 0)], ['steel', bend([[-0.153, 0.335, 0], [-0.13, 0.22, -0.09], [0, 0.155, -0.155], [0.13, 0.22, -0.09], [0.153, 0.335, 0]], 0.0028, 6, 40)]];
}
/** Loose coil of cable with one end running off along the deck. */
export function coil(color = 'yellow', r = 0.17) {
  const p = []; for (let i = 0; i <= 190; i++) { const t = (i / 190) * 2 * PI * 6.4, k = r + 0.022 * Math.sin(t * 0.77) + 0.012 * Math.sin(t * 2.3); p.push(new THREE.Vector3(Math.cos(t) * k, 0.012 + 0.0095 * (t / 6.283) + 0.004 * Math.sin(t * 1.7), Math.sin(t) * k)); }
  const e = p[p.length - 1]; for (const [x, z] of [[0.3, 0.1], [0.55, 0.02], [0.8, -0.12], [1.1, -0.10], [1.45, 0.05]]) p.push(new THREE.Vector3(e.x + x, 0.008, e.z + z));
  return [[color, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 620, 0.0062, 8)]];
}
export function bottle(cap = 'blue') { const pts = [[0, 0], [0.030, 0], [0.033, 0.006], [0.033, 0.145], [0.029, 0.165], [0.013, 0.190], [0.0125, 0.205], [0, 0.205]].map((p) => new THREE.Vector2(...p)); return [['clear', new THREE.LatheGeometry(pts, 24)], [cap, new THREE.CylinderGeometry(0.0145, 0.0145, 0.018, 18).translate(0, 0.212, 0)], ['white', new THREE.CylinderGeometry(0.0335, 0.0335, 0.05, 24, 1, true).translate(0, 0.085, 0)]]; }
/** Rolled towel. */
export function towel(color = 'white') { const p = []; for (let i = 0; i <= 60; i++) { const t = (i / 60) * 2 * PI * 2.6, r = 0.018 + 0.0105 * (t / 6.283) * 1.6; p.push([Math.cos(t) * r, Math.sin(t) * r]); } const R = 0.018 + 0.0105 * 2.6 * 1.6; return [[color, new THREE.CylinderGeometry(R, R, 0.34, 28).rotateZ(PI / 2).translate(0, R, 0)]]; }

/** The judge's clipboard with a run sheet, and a pen. Both lie flat around their own middle: the sheet faces +y, its top is at -z; the pen's tip is the origin. */
export function clipboard(dry) {
  const m = (o) => dry(new THREE.MeshStandardMaterial(o)), mesh = (g, mat) => { const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o; }, board = new THREE.Group(), pen = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 768; c.height = 1056; const g = c.getContext('2d');
  g.fillStyle = '#f7f7f3'; g.fillRect(0, 0, 768, 1056); g.fillStyle = '#12508c'; g.fillRect(48, 92, 672, 70); g.fillStyle = '#fff'; g.font = '700 44px Archivo, sans-serif'; g.textBaseline = 'middle'; g.fillText('RUN SHEET', 68, 129);
  g.fillStyle = '#20303c'; g.strokeStyle = '#5d6b75'; g.lineWidth = 3; g.font = '600 34px Archivo, sans-serif';
  ['Weight and size', 'Kill switch', 'Gate', 'Slalom', 'Bin', 'Torpedoes', 'Octagon', 'Return home'].forEach((t, i) => { const y = 216 + i * 84; g.fillText(t, 118, y); g.strokeRect(58, y - 20, 38, 38); g.beginPath(); g.moveTo(48, y + 40); g.lineTo(720, y + 40); g.globalAlpha = 0.35; g.stroke(); g.globalAlpha = 1; if (i < 2) { g.save(); g.strokeStyle = '#1c3fae'; g.lineWidth = 7; g.beginPath(); g.moveTo(63, y - 2); g.lineTo(75, y + 14); g.lineTo(103, y - 28); g.stroke(); g.restore(); } });
  g.save(); g.strokeStyle = '#1c3fae'; g.lineWidth = 4; g.beginPath(); for (let i = 0; i <= 90; i++) g.lineTo(420 + i * 2.6, 960 + Math.sin(i * 0.9) * 15 * Math.exp(-i / 60) + Math.sin(i * 0.33) * 8); g.stroke(); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  const steel = m({ color: 0xc9d1d6, roughness: 0.25, metalness: 0.9 });
  board.add(mesh(box(0.232, 0.0035, 0.318, 0, 0, 0, 0.0016), m({ color: 0x6b4526, roughness: 0.62 })), mesh(new THREE.PlaneGeometry(0.212, 0.2915).rotateX(-PI / 2).translate(0, 0.0026, 0.008), m({ map: t, roughness: 0.85, color: 0xc4c4c4 })),
    mesh(box(0.105, 0.007, 0.030, 0, 0.0055, -0.143, 0.003), steel), mesh(tube([-0.045, 0.0105, -0.131], [0.045, 0.0105, -0.131], 0.0042), steel), mesh(box(0.060, 0.004, 0.020, 0, 0.009, -0.160, 0.002), steel));
  pen.add(mesh(new THREE.CylinderGeometry(0.0043, 0.0043, 0.118, 14).translate(0, 0.075, 0), m({ color: 0x16357f, roughness: 0.3 })), mesh(new THREE.ConeGeometry(0.0043, 0.016, 14).rotateX(PI).translate(0, 0.008, 0), steel), mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.010, 14).translate(0, 0.018, 0), steel), mesh(box(0.0022, 0.040, 0.0022, 0.0052, 0.112, 0, 0.0008), steel));
  return { board, pen, dispose() { t.dispose(); for (const o of [...board.children, ...pen.children]) { o.geometry.dispose(); o.material.dispose(); } } };
}

/** Pocket camera; the lens looks to +z, the screen to -z. */
export function camera(dry) {
  const g = new THREE.Group(), m = (o) => dry(new THREE.MeshStandardMaterial(o)), add = (q, mat) => { const o = new THREE.Mesh(q, mat); o.castShadow = o.receiveShadow = true; g.add(o); }, black = m({ color: 0x15181b, roughness: 0.42 });
  add(box(0.106, 0.062, 0.028, 0, 0, 0, 0.007, 3), black); add(new THREE.CylinderGeometry(0.021, 0.023, 0.020, 28).rotateX(PI / 2).translate(-0.012, -0.003, 0.023), m({ color: 0x2b3136, roughness: 0.3, metalness: 0.6 })); add(new THREE.CylinderGeometry(0.014, 0.014, 0.002, 24).rotateX(PI / 2).translate(-0.012, -0.003, 0.0335), m({ color: 0x0a1a2c, roughness: 0.04 }));
  add(box(0.018, 0.005, 0.016, 0.030, 0.0325, 0, 0.002), m({ color: 0xc4cbd0, roughness: 0.25, metalness: 0.9 })); add(new THREE.PlaneGeometry(0.066, 0.047).rotateY(PI).translate(0.008, 0, -0.0145), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.20, 0.42, 0.55), fog: false }));
  g.dispose = () => g.children.forEach((o) => { o.geometry.dispose(); o.material.dispose(); });
  return g;
}

/** A game controller, held level: x to the holder's left, y up out of its top, z away from him. */
export function gamepad(dry) {
  const g = new THREE.Group(), m = (o) => dry(new THREE.MeshStandardMaterial(o)), add = (q, mat) => { const o = new THREE.Mesh(q, mat); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const shell = m({ color: 0x1a1e22, roughness: 0.46 }), soft = m({ color: 0x0b0d0f, roughness: 0.72 }), key = m({ color: 0x3a4148, roughness: 0.38 });
  // half of the outline from the middle of the far edge round the grip to the middle of the near edge, mirrored for the other half
  const half = [[0, 0.0205], [0.030, 0.0205], [0.046, 0.0185], [0.058, 0.0075], [0.064, -0.012], [0.0655, -0.034], [0.061, -0.052], [0.0515, -0.0575], [0.0435, -0.049], [0.0365, -0.030], [0.026, -0.0205], [0, -0.0195]], all = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
  const line = new THREE.CatmullRomCurve3(all.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal').getPoints(120).slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y)), S = new THREE.Shape(line);
  { let b = new THREE.ExtrudeGeometry(S, { depth: 0.012, bevelThickness: 0.012, bevelSize: 0.0085, bevelSegments: 8, curveSegments: 12 }).translate(0, 0, -0.006).rotateX(PI / 2); b.deleteAttribute('uv'); b.deleteAttribute('normal'); b = mergeVertices(b, 1e-5); b.computeVertexNormals(); add(b, shell); } // one smooth skin
  const top = 0.0178;
  for (const s of [-1, 1]) {
    // sticks with a dished cap, in a ring
    add(new THREE.TorusGeometry(0.0118, 0.0014, 10, 36).rotateX(PI / 2).translate(s * 0.032, top, 0.009), soft); add(new THREE.CylinderGeometry(0.0046, 0.0060, 0.010, 20).translate(s * 0.032, top + 0.003, 0.009), soft);
    add(new THREE.LatheGeometry([[0, 0.0066], [0.0060, 0.0072], [0.0082, 0.0088], [0.0092, 0.0084], [0.0094, 0.0070], [0.0086, 0.0056], [0.0040, 0.0052]].map((q) => new THREE.Vector2(...q)), 32).translate(s * 0.032, top + 0.0022, 0.009), soft);
    // shoulder key and trigger on the far edge
    add(box(0.0270, 0.0088, 0.0110, 0, 0, 0, 0.0038, 3).rotateY(s * 0.22).translate(s * 0.0445, 0.0085, 0.0225), key); add(box(0.0215, 0.0130, 0.0130, 0, 0, 0, 0.0050, 3).rotateY(s * 0.22).translate(s * 0.0435, -0.0040, 0.0245), soft);
  }
  // four round keys at his right thumb, a cross at the left
  [[0, 0.0088, 0x2fbf71], [0.0088, 0, 0xd8433f], [-0.0088, 0, 0x2f7fe0], [0, -0.0088, 0xe0b02f]].forEach(([x, z, color]) => add(new THREE.CylinderGeometry(0.0037, 0.0039, 0.0045, 20).translate(-0.0545 + x * 0.9, top - 0.0004, -0.0125 + z * 0.9), m({ color, roughness: 0.32 })));
  add(box(0.0165, 0.0045, 0.0058, 0.0545, top - 0.0006, -0.0125, 0.0014), key); add(box(0.0058, 0.0045, 0.0165, 0.0545, top - 0.0006, -0.0125, 0.0014), key);
  add(box(0.0230, 0.0022, 0.0130, 0, top + 0.0002, 0.0110, 0.0009), key); add(new THREE.PlaneGeometry(0.018, 0.0016).rotateX(-PI / 2).translate(0, top + 0.0008, -0.0025), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.5, 2.2), fog: false })).castShadow = false;
  g.dispose = () => { const M = new Set(g.children.map((o) => o.material)); g.children.forEach((o) => o.geometry.dispose()); M.forEach((o) => o.dispose()); };
  return g;
}

/** Move a set of parts: x, y, z, turn about the vertical. */
export function place(parts, x, y, z, ry = 0) { const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z); for (const [, g] of parts) g.applyMatrix4(m); return parts; }
