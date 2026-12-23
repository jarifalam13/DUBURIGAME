// The water surface seen from below: total internal reflection of the real
// pool (a mirror pass per view), the hall through Snell's window, and ripples
// from a GPU wave simulation that vehicles and splashes stir up.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GLSL_WATER, WATER } from './water.js';
import { HALL } from './hall.js';

const SIM = [1024, 512]; // along z (50 m), along x (25 m)
const DROPS = 12;

export function createSurface(scene, { arena, hallTexture }) {
  const W = arena.width, L = arena.length;

  // ---- wave simulation: r = height, g = velocity
  const mk = () => new THREE.WebGLRenderTarget(SIM[0], SIM[1], { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  let a = mk(), b = mk();
  const drops = Array.from({ length: DROPS }, () => new THREE.Vector4());
  const foams = new Float32Array(DROPS);
  let nDrops = 0;
  const simMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, px: { value: new THREE.Vector2(1 / SIM[0], 1 / SIM[1]) }, size: { value: new THREE.Vector2(L, W) }, drop: { value: drops }, fo: { value: foams }, n: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D t; uniform vec2 px, size; uniform vec4 drop[${DROPS}]; uniform float fo[${DROPS}]; uniform int n;
      void main(){ vec4 c = texture2D(t, u);
        float s = (texture2D(t, u + vec2(px.x, 0.)).r + texture2D(t, u - vec2(px.x, 0.)).r + texture2D(t, u + vec2(0., px.y)).r + texture2D(t, u - vec2(0., px.y)).r) * .25;
        c.g += (s - c.r) * .62; c.g *= .9925; c.r += c.g; c.r *= .9992;
        c.b = mix(c.b, (texture2D(t, u + vec2(px.x, 0.)).b + texture2D(t, u - vec2(px.x, 0.)).b + texture2D(t, u + vec2(0., px.y)).b + texture2D(t, u - vec2(0., px.y)).b) * .25, .10) * .9905;
        for (int i = 0; i < ${DROPS}; i++) { if (i >= n) break; vec2 d = (u - drop[i].xy) * size; float e = exp(-dot(d, d) / (drop[i].w * drop[i].w)); c.g += drop[i].z * e; c.b += fo[i] * e; }
        gl_FragColor = vec4(clamp(c.rg, -.2, .2), min(c.b, 1.), 1.); }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new FullScreenQuad(simMat);
  let acc = 0, cleared = false;

  const U = {
    uT: WATER.uT, tMirror: { value: null }, tBelow: { value: null }, mirS: { value: new THREE.Vector2(1, 1) }, mirR: { value: new THREE.Vector4(0, 0, 1, 1) }, belS: { value: new THREE.Vector2(1, 1) }, belR: { value: new THREE.Vector4(0, 0, 1, 1) }, res: { value: new THREE.Vector2(1, 1) }, mirrorM: { value: new THREE.Matrix4() }, hasMirror: { value: 0 },
    tHall: { value: hallTexture }, tRip: { value: a.texture }, tRip0: { value: b.texture }, ripK: { value: 1 }, size: { value: new THREE.Vector2(L, W) }, rpx: { value: new THREE.Vector2(1 / SIM[0], 1 / SIM[1]) },
    glow: { value: new THREE.Color() }, haze: { value: 0.04 }, sunC: { value: new THREE.Color() }, chop: { value: 0.5 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: /* glsl */`varying vec3 w; uniform float uT, haze, hasMirror, chop; uniform sampler2D tMirror, tRip, tRip0, tBelow; uniform float ripK; uniform vec2 res, mirS, belS; uniform vec4 mirR, belR; uniform samplerCube tHall; uniform mat4 mirrorM; uniform vec2 size, rpx; uniform vec3 glow, sunC;
      // the reflection and the view through the water fill only a part of their targets
      vec3 mirrored(vec4 q) { return textureLod(tMirror, clamp(q.xy / q.w * mirS, mirR.xy, mirR.zw), 0.).rgb; }
      vec4 rip(vec2 p) { return mix(texture2D(tRip0, p), texture2D(tRip, p), ripK); }
      ${GLSL_WATER}
      vec2 waves(vec2 p, float keep) { // slope of seven crossing wave trains; short ones fade with distance
        vec2 g = vec2(0.); float a = .10, k = 1.6, t = .6;
        for (int i = 0; i < 7; i++) { vec2 d = vec2(cos(t), sin(t)); g += d * a * cos(dot(d, p) * k + uT * sqrt(k * 9.) * .55 + t * 3.) * exp(-k * keep); k *= 1.7; a *= .86; t += 2.1; }
        return g; }
      vec2 ripple(vec2 p) { vec2 u = vec2(p.y / size.x, p.x / size.y) + .5;
        float dz = rip(u + vec2(rpx.x, 0.)).r - rip(u - vec2(rpx.x, 0.)).r, dx = rip(u + vec2(0., rpx.y)).r - rip(u - vec2(0., rpx.y)).r;
        return vec2(dx, dz) / (2. * .0488); }
      vec3 hall(vec3 p, vec3 d) { // box-projected lookup, so the windows stay where they are
        vec3 hi = vec3(${HALL.x.toFixed(1)}, ${HALL.y.toFixed(1)}, ${HALL.z.toFixed(1)}), lo = vec3(-hi.x, -1., -hi.z);
        vec3 t = max((hi - p) / d, (lo - p) / d); vec3 q = p + d * min(min(t.x, max(t.y, 0.)), t.z);
        return textureCube(tHall, q - vec3(0., ${HALL.cy.toFixed(1)}, 0.)).rgb; }
      float sh(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float sn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + 1.), f.x), f.y); }
      float foam(vec2 p) { float f = rip(vec2(p.y / size.x, p.x / size.y) + .5).b; if (f < .004) return 0.; vec2 q = p * 34. + uT * .35; float n = sn(q) * .55 + sn(q * 2.3 + 4.) * .3 + sn(q * 5.1) * .15; return smoothstep(.62 - f * .62, .80 - f * .45, n) * min(1., f * 2.6); }
      void main(){
        vec3 V = w - cameraPosition; float dist = length(V); V /= dist;
        float px = fwidth(length(w.xz - cameraPosition.xz));
        vec2 g = waves(w.xz, .004 * dist + px * .25) * chop + ripple(w.xz) * 1.6;
        if (cameraPosition.y < w.y) {
          float calm = 1. / (1. + dist * .075);
          vec3 n = normalize(vec3(g.x * calm, -1., g.y * calm));
          vec3 t = refract(V, n, 1.333);
          float fr = dot(t, t) > .01 ? 1. - pow(1. - clamp(t.y, 0., 1.), 4.) : 0.;
          vec3 sky = vec3(0.);
          if (fr > 0.) {
            // a little colour splitting at the rim of the window
            vec3 t2 = refract(V, n, 1.338);
            sky = hall(w, normalize(t)) * vec3(.74, .97, 1.); if (dot(t2, t2) > .01) sky.r = mix(sky.r, hall(w, normalize(t2)).r * .80, .7);
            sky += sunC * (pow(max(dot(normalize(t), SUN), 0.), 60.) * 3. + pow(max(dot(normalize(t), SUN), 0.), 900.) * 30.);
          }
          vec3 wet = exp(-dist * W_ABS), air = vec3(1.); float hz = exp(-dist * haze);
          vec3 gl = waterGlow(V, glow);
          sky = sky * wet * hz + gl * (1. - hz);
          vec3 r = reflect(V, n), mir;
          if (hasMirror > .5) {
            vec4 q = mirrorM * vec4(w.x + g.x * calm * min(dist, 4.) * .55, w.y, w.z + g.y * calm * min(dist, 4.) * .55, 1.);
            mir = mirrored(q);
          } else mir = waterGlow(r, glow) * .9;
          vec3 c = mix(mir, sky, fr); c = mix(c, vec3(.62, .84, .88) * (.25 + .75 * max(fr, .25)) * wet, foam(w.xz) * .85 * hz);
          gl_FragColor = vec4(c, 1.);
        } else {
          float calm = 1. / (1. + dist * .05);
          vec3 n = normalize(vec3(-g.x * calm, 1., -g.y * calm)); vec3 r = reflect(V, n); r.y = max(abs(r.y), .02);
          float f = .02 + .98 * pow(1. - clamp(dot(-V, n), 0., 1.), 5.);
          vec2 uv = gl_FragCoord.xy / res;
          vec2 off = (mat3(viewMatrix) * vec3(g.x, 0., g.y)).xy * vec2(res.y / res.x, 1.) * .55 / (1. + dist * .30) * smoothstep(0., .45, min(size.y * .5 - abs(w.x), size.x * .5 - abs(w.z)));
          vec3 below = hasMirror > .5 ? textureLod(tBelow, clamp((uv + off) * belS, belR.xy, belR.zw), 0.).rgb : glow * 1.6, refl;
          if (hasMirror > .5) { vec4 q = mirrorM * vec4(w.x - g.x * calm * 1.1, w.y, w.z - g.y * calm * 1.1, 1.); refl = mirrored(q); } else refl = hall(w, r);
          vec3 c = mix(below, refl, f) + sunC * (pow(max(dot(r, SUN), 0.), 700.) * 34. + pow(max(dot(r, SUN), 0.), 60.) * .25);
          c = mix(c, vec3(.80, .88, .90) * (.35 + .65 * sunC.r), foam(w.xz) * .92);
          gl_FragColor = vec4(c, 1.);
        }
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), mat);
  mesh.name = 'surface';
  scene.add(mesh);

  // ---- mirror pass
  const vcam = new THREE.PerspectiveCamera(), flip = new THREE.Matrix4().makeScale(1, -1, 1), flipX = new THREE.Matrix4().makeScale(-1, 1, 1), plane = new THREE.Plane(), nor = new THREE.Vector3(), cp = new THREE.Vector4(), qv = new THREE.Vector4(), pv = new THREE.Matrix4();
  const hidden = [], groups = { pool: [], dry: [] }, vis = [];
  const WIDE = 0.86; // the mirror sees a bit more than the view, so ripples never pull in the edge

  // The part of the view that the surface fills: its rectangle cut off at the edges of the
  // view, as [x0, y0, x1, y1] from -1 to 1. Only there the reflection has to be drawn.
  const box = [0, 0, 0, 0];
  function part(camera) {
    const e = pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    let A = [[-W / 2, -L / 2], [W / 2, -L / 2], [W / 2, L / 2], [-W / 2, L / 2]].map(([x, z]) => [e[0] * x + e[8] * z + e[12], e[1] * x + e[9] * z + e[13], e[2] * x + e[10] * z + e[14], e[3] * x + e[11] * z + e[15]]);
    for (let p = 0; p < 5 && A.length; p++) { // cut at the near plane, then left, right, bottom, top
      const d = (q) => (p === 0 ? q[2] : p === 1 ? q[0] : p === 2 ? -q[0] : p === 3 ? q[1] : -q[1]) + q[3], B = [];
      for (let i = 0; i < A.length; i++) { const a = A[i], b = A[(i + 1) % A.length], da = d(a), db = d(b); if (da >= 0) B.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db); B.push(a.map((v, k) => v + (b[k] - v) * t)); } }
      A = B;
    }
    if (A.length < 3) return null;
    box[0] = box[1] = 9; box[2] = box[3] = -9; for (const q of A) { const w = Math.max(q[3], 1e-6), x = q[0] / w, y = q[1] / w; box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); }
    return box;
  }
  // draw only this part (0..1) of a picture, and read only from there
  function crop(pic, S, R, x0, y0, x1, y1) {
    const a = Math.max(0, Math.floor(x0 * pic.w)), b = Math.max(0, Math.floor(y0 * pic.h)), c = Math.min(pic.w, Math.ceil(x1 * pic.w)), d = Math.min(pic.h, Math.ceil(y1 * pic.h));
    pic.rt.scissor.set(a, b, Math.max(1, c - a), Math.max(1, d - b)); pic.rt.scissorTest = true;
    S.value.copy(pic.s); R.value.set((a + 0.5) / pic.W, (b + 0.5) / pic.H, (Math.max(a + 1, c) - 0.5) / pic.W, (Math.max(b + 1, d) - 0.5) / pic.H);
  }

  return {
    mesh, uniforms: U,
    hidden, // never in the reflection
    groups, // pool: left out of the reflection from above; dry: left out of the view down through the water
    disturb(x, z, strength, radius, foam = 0) { if (nDrops < DROPS) { foams[nDrops] = foam; drops[nDrops++].set(z / L + 0.5, x / W + 0.5, strength, radius); } },
    simulate(renderer, dt) {
      acc = Math.min(acc + dt, 0.05);
      const old = renderer.getRenderTarget();
      if (!cleared) { cleared = true; const c = renderer.getClearColor(new THREE.Color()), k = renderer.getClearAlpha(); renderer.setClearColor(0, 0); for (const r of [a, b]) { renderer.setRenderTarget(r); renderer.clear(); } renderer.setClearColor(c, k); } // still and without foam
      let first = true;
      while (acc >= 1 / 60) {
        acc -= 1 / 60;
        simMat.uniforms.t.value = a.texture; simMat.uniforms.n.value = first ? nDrops : 0;
        if (first) nDrops = 0;
        first = false;
        renderer.setRenderTarget(b); quad.render(renderer);
        [a, b] = [b, a];
      }
      U.tRip.value = a.texture; U.tRip0.value = b.texture; U.ripK.value = acc * 60; // drawn between the last two steps, so it runs smoothly at any frame rate
      renderer.setRenderTarget(old);
    },
    /**
     * Draw what the surface shows this camera: into `up` the pool upside down, and for a camera
     * above the water into `down` the view through it. Nothing when no water is in the view.
     */
    mirror(renderer, sc, camera, up, down, fine = 1) {
      U.hasMirror.value = 0;
      const above = camera.position.y >= 0;
      mesh.renderOrder = above ? -1 : 1; // from above first, so that nothing below it is lit in vain; from below after the things in front of it
      const p = part(camera); if (!p) return;
      vcam.matrixAutoUpdate = false; vcam.matrixWorldAutoUpdate = false;
      vcam.near = camera.near; vcam.far = camera.far;
      vcam.matrixWorld.multiplyMatrices(flip, camera.matrixWorld);
      // a mirrored camera would turn every triangle around: flip its x axis back and mirror the image instead
      vcam.matrixWorld.multiply(flipX);
      vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert();
      vcam.projectionMatrix.copy(camera.projectionMatrix);
      const P = vcam.projectionMatrix.elements;
      P[0] *= WIDE; P[5] *= WIDE; P[8] = -P[8] * WIDE; P[9] *= WIDE;
      U.mirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
      // clip everything above the water (oblique near plane)
      plane.set(nor.set(0, above ? 1 : -1, 0), 0.0).applyMatrix4(vcam.matrixWorldInverse);
      cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      qv.set((Math.sign(cp.x) + P[8]) / P[0], (Math.sign(cp.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
      cp.multiplyScalar(2 / cp.dot(qv));
      P[2] = cp.x; P[6] = cp.y; P[10] = cp.z + 1 - 0.0005; P[14] = cp.w;
      vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
      const st = renderer.getScissorTest(), dens = sc.fog.density, h = WIDE / 2, m = above ? 0.14 : 0.09; renderer.setScissorTest(false);
      crop(up, U.mirS, U.mirR, 0.5 - h * p[2] - m, 0.5 + h * p[1] - m, 0.5 - h * p[0] + m, 0.5 + h * p[3] + m);
      const hide = (list) => { for (const o of list) { vis.push(o, o.visible); o.visible = false; } }, show = () => { while (vis.length) { const on = vis.pop(); vis.pop().visible = on; } };
      WATER.uFine.value = fine; hide(hidden); if (above) hide(groups.pool); mesh.visible = false; sc.fog.density = above ? 0 : -dens;
      // the reflection goes first: everybody is in it, so this pass also draws the sun shadows for the frame
      renderer.setRenderTarget(up.rt); renderer.render(sc, vcam);
      sc.fog.density = dens; show();
      if (above) { // what the eye sees down through the surface
        crop(down, U.belS, U.belR, 0.5 + p[0] / 2 - 0.12, 0.5 + p[1] / 2 - 0.12, 0.5 + p[2] / 2 + 0.12, 0.5 + p[3] / 2 + 0.12);
        hide(groups.dry); renderer.setRenderTarget(down.rt); renderer.render(sc, camera); show(); U.tBelow.value = down.texture;
      }
      mesh.visible = true; renderer.setScissorTest(st);
      U.tMirror.value = up.texture; U.hasMirror.value = 1;
    },
    /**
     * Which sides of the live hall picture this camera can see through the surface: looks along a
     * few view rays and bends them as the water does. Fills n[0..5] with the number of rays.
     */
    through(camera, n) {
      n.fill(0); const C = camera.position; if (C.y >= 0) return 0; let all = 0; const E = camera.projectionMatrixInverse.elements, M = camera.matrixWorld.elements;
      for (let i = 0; i < 11; i++) for (let j = 0; j < 7; j++) {
        const x = i / 5 - 1, y = j / 3 - 1, vx = E[0] * x + E[12], vy = E[5] * y + E[13], l = 1 / Math.hypot(vx, vy, 1), dy = (M[1] * vx + M[5] * vy - M[9]) * l; if (dy < 0.05) continue;
        const dx = (M[0] * vx + M[4] * vy - M[8]) * l, dz = (M[2] * vx + M[6] * vy - M[10]) * l, t = -C.y / dy, px = C.x + dx * t, pz = C.z + dz * t; if (Math.abs(px) > W / 2 || Math.abs(pz) > L / 2) continue;
        const flat = Math.hypot(dx, dz), bent = 1.333 * flat; if (bent > 1.17) continue; // beyond that even a tilted wave only mirrors
        const k = flat > 1e-5 ? Math.min(0.995, bent) / flat : 1, tx = dx * k, tz = dz * k, ty = Math.sqrt(Math.max(0.01, 1 - tx * tx - tz * tz));
        const s = Math.min((Math.sign(tx) * HALL.x - px) / (tx || 1e-6), HALL.y / ty, (Math.sign(tz) * HALL.z - pz) / (tz || 1e-6)), qx = px + tx * s, qy = ty * s - HALL.cy, qz = pz + tz * s, ax = Math.abs(qx), ay = Math.abs(qy), az = Math.abs(qz);
        n[ax >= ay && ax >= az ? (qx > 0 ? 0 : 1) : ay >= az ? (qy > 0 ? 2 : 3) : qz > 0 ? 4 : 5]++; all++;
      }
      return all;
    },
    dispose() { scene.remove(mesh); mesh.geometry.dispose(); mat.dispose(); simMat.dispose(); quad.dispose(); a.dispose(); b.dispose(); },
  };
}
