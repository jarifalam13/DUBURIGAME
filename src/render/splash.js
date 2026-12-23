// Water thrown into the air: a crown of drops with real ballistics that light
// up against the hall, plus the foam and rings they leave on the surface.
import * as THREE from 'three';

export function createSplash(scene, surface, max = 2600) {
  const P = new Float32Array(max * 3), V = new Float32Array(max * 3), A = new Float32Array(max * 2); // size, alpha
  const vel = new Float32Array(max * 3), life = new Float32Array(max);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('vel', new THREE.BufferAttribute(V, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('sa', new THREE.BufferAttribute(A, 2).setUsage(THREE.DynamicDrawUsage));
  const U = { px: { value: 900 }, tHall: surface.uniforms.tHall, bright: { value: 1 } };
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `attribute vec3 vel; attribute vec2 sa; uniform float px; varying float a; varying vec2 dir; varying float st; varying vec3 vw;
      void main(){ vec4 m = viewMatrix * vec4(position, 1.); float d = max(-m.z, .05); gl_Position = projectionMatrix * m;
        vec3 v = (viewMatrix * vec4(vel, 0.)).xyz; float s = length(v.xy) * .010 / max(sa.x, .001); st = 1. + min(s, 3.5); dir = length(v.xy) > .01 ? normalize(v.xy) : vec2(0., 1.);
        float z = sa.x * st * px / d; gl_PointSize = clamp(z, 1.5, 120.); a = sa.y * min(1., z / 1.5); if (sa.y <= 0.) gl_Position = vec4(2., 2., 2., 1.);
        vw = normalize(position - cameraPosition); }`,
    fragmentShader: `uniform samplerCube tHall; uniform float bright; varying float a; varying vec2 dir; varying float st; varying vec3 vw;
      void main(){ vec2 p = gl_PointCoord * 2. - 1.; p.y = -p.y; vec2 q = vec2(dot(p, vec2(dir.y, -dir.x)) * st, dot(p, dir)); float r = length(q); if (r > 1.) discard;
        vec3 n = normalize(vec3(q, sqrt(1. - r * r) + .05)); vec3 up = textureLod(tHall, vec3(n.x, abs(n.y) * .8 + .4, n.z), 4.).rgb, bg = textureLod(tHall, vw + vec3(n.xy * -.5, 0.), 3.).rgb;
        float f = .08 + .92 * pow(1. - n.z, 2.4), hl = smoothstep(.30, .0, length(q - vec2(-.3, .4)));
        gl_FragColor = vec4((bg * .65 + up * f * 1.1 + vec3(2.6) * hl) * bright, a * (.42 + .58 * f + hl)); }`,
  }));
  pts.frustumCulled = false; pts.renderOrder = 6; scene.add(pts);
  let head = 0, live = 0;
  const put = (x, y, z, vx, vy, vz, s) => { const i = head; head = (head + 1) % max; P.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); A[i * 2] = s; A[i * 2 + 1] = 1; life[i] = 3; live = 3; };
  return {
    points: pts, uniforms: U,
    // k: 0..1 strength; r: half width of what hits the water
    burst(x, z, k, r) {
      const n = Math.floor(1300 * k + 60);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, rim = r * (0.75 + Math.random() * 0.4), e = Math.random(), up = (0.7 + 2.9 * k * e * e) * (0.6 + Math.random() * 0.5), out = (0.35 + 1.25 * k * (1 - e * 0.6)) * (0.5 + Math.random());
        put(x + Math.cos(a) * rim, 0.01, z + Math.sin(a) * rim * 0.8, Math.cos(a) * out, up, Math.sin(a) * out, 0.0026 + 0.0085 * Math.pow(Math.random(), 3.4) * (0.6 + k));
      }
      for (let i = 0; i < 6; i++) { const a = i * 1.05; surface.disturb(x + Math.cos(a) * r, z + Math.sin(a) * r, -0.032 * k, 0.14, 0.42 * k); }
      surface.disturb(x, z, 0.04 * k, r, 0.12 * k);
    },
    drip(x, y, z) { put(x, y, z, (Math.random() - 0.5) * 0.1, 0, (Math.random() - 0.5) * 0.1, 0.003 + Math.random() * 0.002); },
    update(dt, h) {
      if (h) U.px.value = h;
      if (live <= 0) { pts.visible = false; return; }
      live -= dt; pts.visible = true; let hits = 0;
      for (let i = 0; i < max; i++) {
        if (A[i * 2 + 1] <= 0) continue; const j = i * 3;
        vel[j + 1] -= 9.81 * dt; const drag = 1 - 0.35 * dt; vel[j] *= drag; vel[j + 2] *= drag;
        P[j] += vel[j] * dt; P[j + 1] += vel[j + 1] * dt; P[j + 2] += vel[j + 2] * dt; V[j] = vel[j]; V[j + 1] = vel[j + 1]; V[j + 2] = vel[j + 2]; life[i] -= dt;
        const deck = P[j + 2] > 25 ? 0.31 : 0;
        if (P[j + 1] < deck && vel[j + 1] < 0 || life[i] < 0) { A[i * 2 + 1] = 0; if (!deck && hits < 3 && Math.random() < 0.10) { hits++; surface.disturb(P[j], P[j + 2], -0.012, 0.05, 0.12); } }
      }
      for (const k of ['position', 'vel', 'sa']) g.attributes[k].needsUpdate = true;
    },
    dispose() { scene.remove(pts); g.dispose(); pts.material.dispose(); },
  };
}
