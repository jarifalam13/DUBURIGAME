// Fine particles hanging in the water (the website's drifting specks), wrapped
// around whichever camera is drawing.
import * as THREE from 'three';
import { WATER } from './water.js';

export function createMotes(scene, count, k = 1) {
  const p = new Float32Array(count * 3), s = new Float32Array(count);
  for (let i = 0; i < count; i++) { p.set([Math.random() * 9, Math.random() * 5, Math.random() * 9], i * 3); s[i] = Math.random(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
  const U = { uT: WATER.uT, c: { value: new THREE.Vector3() }, px: { value: 800 }, h: { value: k } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: `attribute float seed; uniform float uT, px; uniform vec3 c; varying float a;
      void main(){ vec3 q = position; q.y -= uT * (.006 + seed * .014); q.x += sin(uT * .21 + seed * 40.) * .07;
        vec3 b = vec3(9., 5., 9.); q = mod(q - c + b * .5, b) - b * .5 + c;
        vec4 v = viewMatrix * vec4(q, 1.); float d = -v.z; gl_Position = projectionMatrix * v;
        float z = (.0026 + .0045 * pow(seed, 9.)) * px / max(d, .05);
        gl_PointSize = clamp(z, 1., 22.);
        a = smoothstep(.25, 1.1, d) * exp(-d * .42) * min(1., z) * (.35 + .65 * fract(seed * 7.)) * step(q.y, -.01); }`,
    fragmentShader: `uniform float h; varying float a; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.62,.86,.92) * a * h * smoothstep(1., .15, r) * .55, 1.); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 5; m.name = 'motes';
  scene.add(m);
  return { points: m, aim(camera, h) { U.c.value.setFromMatrixPosition(camera.matrixWorld); U.px.value = h * camera.projectionMatrix.elements[5] * 0.5; }, dispose() { scene.remove(m); g.dispose(); m.material.dispose(); } };
}
