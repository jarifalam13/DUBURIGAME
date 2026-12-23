// The opening, cut from many angles: across the hall, the judge on his way round the
// pool, the team, a look at the vehicle, two crew on their knees who lower it by hand,
// the splash, the judge's start signal, and under water into the match.
// Cut to its music (tools/make_music.py): 120 beats a minute, every cut on a beat, and the
// vehicle touches the water where the whole orchestra comes in.
import * as THREE from 'three';

const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;
const V = (a) => new THREE.Vector3(...a);
// seconds; the same places in the music
const WALK = 4, ARRIVE = 6, TEAM = 8, CHECK = 12, LOWER = 16, HIT = 20, CHEER = 21, SIGNAL = 22.5, DIVE = 24, END = 30;

// Every shot: [starts at, camera from, to, looks from, to, angle from, to, moves with].
// With 'judge' or 'bot' the places are measured from him or it.
const shots = (x) => [
  [0, [10.5, 6.6, 2.0], [8.4, 5.0, 8.0], [-1, 1.2, 27], [x, 1.0, 26.5], 44, 41],
  [2, [x + 3.2, 0.24, 9.0], [x + 1.5, 0.34, 16.0], [x - 0.6, 1.2, 26], [x, 1.15, 26], 40, 35],
  [WALK, [-0.75, 1.20, 3.1], [-1.0, 1.42, 2.2], [0.10, 1.22, 0], [0.05, 1.42, 0], 33, 30, 'judge'],
  [ARRIVE, [2.5, 1.50, 0.55], [1.9, 1.58, 0.50], [-1.6, 1.22, -0.25], [-1.6, 1.30, -0.25], 41, 38, 'judge'],
  [TEAM, [x + 4.5, 1.66, 24.0], [x + 2.2, 1.62, 23.8], [x + 3.5, 1.62, 26.8], [x + 1.9, 1.62, 26.7], 27, 27],
  [10, [x + 5.05, 1.70, 27.75], [x + 4.75, 1.78, 27.45], [x + 3.70, 1.52, 26.2], [x + 3.62, 1.55, 26.2], 37, 35],
  [11, [x - 4.6, 0.95, 24.7], [x - 4.0, 1.05, 24.45], [x - 2.9, 1.62, 26.8], [x - 2.4, 1.62, 26.8], 36, 34],
  [CHECK, [x - 0.95, 1.22, 23.85], [x + 0.30, 1.05, 23.62], [x - 0.05, 0.95, 24.86], [x + 0.02, 0.92, 24.86], 27, 24],
  [13.5, [x + 0.04, 0.92, 21.5], [x + 0.02, 1.00, 22.2], [x, 1.22, 25.6], [x, 1.26, 25.6], 33, 32],
  [15, [x - 1.20, 1.92, 24.55], [x - 1.05, 1.90, 24.65], [x + 0.03, 1.82, 26.08], [x + 0.03, 1.84, 26.08], 25, 23],
  [LOWER, [x + 3.1, 4.0, 22.6], [x + 2.1, 3.2, 23.0], [x + 0.15, 0.75, 24.95], [x + 0.10, 0.45, 24.75], 37, 34],
  [18, [x + 1.40, 2.90, 27.0], [x + 1.25, 2.78, 26.85], [x - 0.05, 0.50, 24.4], [x - 0.05, 0.38, 24.35], 41, 39],
  [19, [x - 1.80, 0.40, 22.7], [x - 1.50, 0.28, 22.85], [x + 0.04, 0.70, 24.6], [x + 0.05, 0.52, 24.5], 48, 47],
  [CHEER, [x + 0.95, 1.10, 23.7], [x + 1.25, 1.22, 23.5], [x + 2.6, 1.62, 26.7], [x + 2.7, 1.66, 26.7], 37, 35],
  [SIGNAL, [x - 1.24, 1.54, 24.3], [x - 1.06, 1.54, 24.5], [x + 0.0, 1.95, 26.08], [x + 0.0, 1.95, 26.08], 38, 36],
  [DIVE, [x - 0.80, -1.22, 23.05], [x - 0.35, -1.06, 23.5], [x, -0.05, 24.4], [0, 0, 0], 55, 53],
  [26, [-1.00, -0.06, -0.62], [-0.70, 0.10, 1.05], [0, 0, -0.05], [0, 0, -0.20], 46, 52, 'bot'],
];

export class Opening {
  // people: poolside; bot: the first vehicle's group; end: { position, quaternion } it must finish in
  constructor({ people, bot, dims, end, splash, bubbles, sound, bx }) {
    Object.assign(this, { people, bot, dims, end, splash, bubbles, sound, bx });
    this.t = 0; this.cam = new THREE.PerspectiveCamera(36, 1, 0.05, 120); this.done = false; this.fired = {}; this.tune = null; this.wait = 0; this.at = new THREE.Vector3(); this.far = new THREE.Vector3(); this.near = new THREE.Vector3();
    this.qAir = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)); // nose to the course
    const S = people.state; S.bot = bot; S.hold = 1; S.bend = 0; S.rest = null; S.dims = dims; this.shots = shots(bx);
    people.walkers.push(people.judge, ...people.team); // their steps are heard too
  }
  static LENGTH = END;
  // The music leads, the picture follows: it runs a touch faster or slower to stay on
  // the beat, and jumps ahead after a standstill (another tab, a very slow moment).
  // Both start together, once the first pictures are out and the sound files are ready.
  beat(dt) {
    const A = this.sound.samples, on = this.sound.ctx?.state === 'running';
    if (!this.tune) {
      this.wait += dt;
      if (this.t < 0.01 && this.wait < (on && !A?.ready ? 2 : 0.12)) return 1e-4;
      if (on && A?.ready) this.tune = A.music(this.t);
      return dt;
    }
    const now = this.tune.now(), late = now === null ? 0 : now - this.t - dt;
    if (late > 0.4) { this.late = 0; return dt + late; }
    this.late = (this.late || 0) + (late - (this.late || 0)) * 0.08; // the sound clock moves in small jumps: follow it gently
    return dt * Math.min(1.12, Math.max(0.9, 1 + this.late * 1.5));
  }
  once(k, at, fn) { if (this.t >= at && !this.fired[k]) { this.fired[k] = 1; fn(); } }
  update(dt) {
    this.t += dt;
    const t = this.t, bx = this.bx, P = this.people, S = P.state, b = this.bot, c = this.cam;
    // ---- the vehicle
    // held above the edge, out over the water and down; let go a hand's width above the surface
    const hh = this.dims[2] / 2, out = ease((t - 15.7) / 2.7), low = ease((t - 16.7) / (HIT - 0.12 - 16.7)), drop = Math.max(0, t - (HIT - 0.16));
    let y = mix(0.92, hh + 0.10, low) - Math.min(4.9 * drop * drop, 0.13), z = mix(24.86, 24.36, out), rock = (1 - low) * 0.016 + 0.01;
    if (t > HIT) { const s = t - HIT; y = mix(hh - 0.03, -0.07, ease(s / 0.42)) - 0.12 * Math.sin(Math.min(1, s / 0.8) * Math.PI) + 0.022 * Math.sin(s * 4.4) * Math.exp(-s * 0.8); }
    b.position.set(bx + Math.sin(t * 1.3) * rock * 0.5, y, z);
    S.bend = mix(0.12 + 0.02 * Math.sin(t), 1, ease((t - 15.7) / 3.5)) - 0.5 * ease((t - HIT - 1.2) / 1.6);
    b.quaternion.setFromEuler(new THREE.Euler(Math.sin(t * 1.7) * rock * 1.6, Math.sin(t * 0.9) * rock, Math.sin(t * 2.1 + 1) * rock * 1.8)).premultiply(this.qAir);
    const go = ease((t - 25.2) / 4.4);
    if (go > 0) { b.position.lerp(this.end.position, go); b.position.y -= Math.sin(go * Math.PI) * 0.32; b.quaternion.slerp(this.end.quaternion, ease((t - 26.4) / 3.2)); b.rotateX(-0.10 * Math.sin(go * Math.PI)); }
    S.focus.copy(b.position);
    // ---- people
    S.hold = 1 - ease((t - HIT - 0.25) / 0.7);
    this.judge(t); this.walkIn(t);
    this.once('hit', HIT, () => { this.splash.burst(b.position.x, b.position.z, 0.8, 0.31); this.sound.samples?.play('splashBig', { gain: 1 }); });
    this.once('hit2', HIT + 0.14, () => { this.splash.burst(b.position.x, b.position.z, 0.45, 0.42); for (let i = 0; i < 26; i++) this.bubbles.emit(bx + (Math.random() - 0.5) * 0.6, -0.14 - Math.random() * 0.22, z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7, -0.9 * Math.random(), (Math.random() - 0.5) * 0.7, 14, 0.004 + 0.010 * Math.random() ** 2); });
    // the team lets go: arms up, fists, clapping
    this.once('joy', HIT + 0.35, () => { this.sound.samples?.play('applause', { gain: 0.65 }); P.team.forEach((p, i) => p.play(p.female ? 'cheerF' : 'clap', 0.35, p.female ? 0.9 : i * 0.37)); });
    this.once('dive', DIVE, () => this.sound.samples?.play('plunge', { gain: 0.9 }));
    if (t > HIT + 0.5 && t < 29 && Math.random() < dt * 60) this.bubbles.emit(b.position.x + (Math.random() - 0.5) * 0.5, b.position.y - 0.05, b.position.z + (Math.random() - 0.5) * 0.4, 0, 0, 0.3 * go, 2, 0.005);
    if (S.hold < 0.95 && t < HIT + 3 && Math.random() < 0.35) for (const c of P.crew) { const h = c.B.Bip01_R_Hand.matrixWorld.elements; this.splash.drip(h[12], h[13] - 0.08, h[14]); }
    this.steps(c);
    const joy = ease((t - HIT - 0.2) / 0.6); P.team.forEach((p, i) => (p.smile = Math.max(joy, i === 1 || i === 2 ? 0.45 * ease((t - TEAM - 0.3) / 1.5) : 0))); P.crew.forEach((p) => (p.smile = joy * 0.8));
    // ---- camera
    let n = this.shots.length - 1; while (n && t < this.shots[n][0]) n--; this.shot = n;
    const [t0, p0, p1, l0, l1, f0, f1, by] = this.shots[n], k = Math.min(1, (t - t0) / ((this.shots[n + 1]?.[0] ?? 28.6) - t0)), e = mix(k, ease(k), 0.45), o = by === 'judge' ? P.judge.g.position : by === 'bot' ? b.position : null;
    c.position.copy(V(p0)).lerp(V(p1), e); this.at.copy(V(l0)).lerp(t0 === DIVE ? b.position : V(l1), e); c.fov = mix(f0, f1, e); if (o) { c.position.add(o); this.at.add(o); }
    if (t > 19 && t < CHEER) { const s = Math.max(0, t - HIT); c.position.x += Math.sin(t * 19) * 0.007 * Math.exp(-s * 3) * (s > 0 ? 1 : 0); c.position.y += Math.sin(t * 23) * 0.004 * Math.exp(-s * 3) * (s > 0 ? 1 : 0); }
    c.position.x += Math.sin(t * 0.7) * 0.010; c.position.y += Math.sin(t * 0.9 + 1) * 0.007; // held by hand
    c.up.set(0, 1, 0); c.lookAt(this.at);
    if (this.chase && t > 26.9) { const k = ease((t - 26.9) / 2.8); this.chase.updateMatrixWorld(); c.position.lerp(this.chase.position, k); c.quaternion.slerp(this.chase.quaternion, k); c.fov = mix(c.fov, this.chase.fov, k); }
    c.updateProjectionMatrix();
    if (t >= Opening.LENGTH) this.finish();
    return c;
  }
  /** Behind the loading note: the camera in the middle of shot n, with the judge where he is then. */
  rehearse(n, c) {
    const [t0, p0, p1, l0, l1, f0, f1, by] = this.shots[n], J = this.people.judge.g, x = this.bx, o = by === 'judge' ? J.position : by === 'bot' ? this.bot.position : null;
    if (t0 === WALK) { J.position.set(14.3, 0.3, 12.5); J.rotation.y = 0; } else if (t0 === ARRIVE) { J.position.set(x + 7.2, 0.3, 26.95); J.rotation.y = -Math.PI / 2; } else { J.position.copy(this.people.judge.home); J.rotation.y = Math.PI; }
    this.bot.position.set(x, t0 >= DIVE ? -0.12 : t0 >= HIT - 1 ? 0.2 : 0.85, t0 >= DIVE ? 24.3 : 24.7); this.bot.quaternion.copy(this.qAir);
    c.position.copy(V(p0)).lerp(V(p1), 0.5); this.at.copy(V(l0)).lerp(t0 === DIVE ? this.bot.position : V(l1), 0.5); if (o) { c.position.add(o); this.at.add(o); }
    c.fov = (f0 + f1) / 2; c.up.set(0, 1, 0); c.lookAt(this.at); c.updateProjectionMatrix(); return c;
  }
  // The team comes from both sides of the hall, everyone at his own pace, and stops at the edge.
  walkIn(t) {
    this.people.team.forEach((p, i) => {
      const h = p.home, v = p.L.speed[p.gait] * p.pace, left = h.there - t; this.once(`come${i}`, 0, () => p.play(p.gait, 0, i * 0.6));
      if (left > 0) { p.g.position.set(h.x + h.from * v * left, 0.3, h.z + 0.10 * Math.sin(left * 0.5)); p.g.rotation.y = (-h.from * Math.PI) / 2; p.lookK = 0.25; }
      else { this.once(`there${i}`, h.there, () => p.play(p.base, 0.45, i)); const k = ease((t - h.there) / 0.8), a = (-h.from * Math.PI) / 2; let d = h.yaw - a; d = Math.atan2(Math.sin(d), Math.cos(d)); p.g.position.set(h.x, 0.3, h.z); p.g.rotation.y = a + d * k; p.lookK = 0.25 + 0.45 * k; }
    });
  }
  // The judge: walks along the windows and up to the team reading his sheet, looks at
  // the vehicle, writes, nods; when it floats his arm goes up, and down: go.
  judge(t) {
    const J = this.people.judge, x = this.bx, v = 1.067, w = J.L.speed.walkRead * v, team = this.people.team, at = (a, y) => { J.g.position.set(...a); J.g.rotation.y = y; };
    for (const at of [0, WALK]) this.once(`walk${at}`, at, () => J.play('walkRead', 0, 0.225 * 1.067, { speed: v })); // a step on every beat
    if (t < ARRIVE) at([14.3, 0.3, 11.4 + (t - WALK) * w], 0); else if (t < TEAM) at([x + 8.3 - (t - ARRIVE) * w, 0.3, 26.95], -Math.PI / 2);
    else this.once('stand', TEAM, () => { J.g.position.copy(J.home); J.g.rotation.y = Math.PI; J.play('check', 0, 3.4); });
    this.once('note', CHECK, () => J.play('note', 0, 4.1));
    this.once('done', 15.6, () => J.play('check', 0.7, 3.4));
    // where he looks: up from the sheet while walking, at the sheet while writing, then at the crew
    const up = t < TEAM ? ease((t - 4.7) / 0.5) : t < 14.9 ? 0 : t < 16.4 ? ease((t - 14.95) / 0.4) : t < HIT ? 1 - 0.75 * ease((t - 16.4) / 0.8) : ease((t - HIT) / 0.4) * (1 - 0.8 * ease((t - 25) / 1));
    J.up = up; J.lookK = t < TEAM ? up * 0.8 : mix(0.15, 0.8, up); J.nod = 0.24 * (Math.sin(Math.min(1, Math.max(0, (t - 15.35) / 0.42)) * Math.PI) + 0.7 * Math.sin(Math.min(1, Math.max(0, (t - 15.8) / 0.36)) * Math.PI));
    J.eyes = t < ARRIVE ? this.far.set(12.5, 1.5, 30) : t < TEAM ? this.far.set(x + 2, 1.55, 26.4) : t > 14.9 && t < 16.4 ? this.far.set(x - 0.5, 1.15, 25.0) : null;
    J.signal = ease((t - SIGNAL - 0.05) / 0.38) * (1 - ease((t - 23.5) / 0.22)); J.smile = 0.9 * ease((t - 15.3) / 0.4) * (1 - ease((t - 17) / 1)) + 0.6 * ease((t - 23.5) / 0.3);
    // the nearest ones turn to him as he comes
    const h = t > 5.8 && t < TEAM + 0.2; team.forEach((p, i) => (p.eyes = h && i > 1 && i < 6 ? this.near.copy(J.g.position).setY(1.9) : null));
  }
  // footsteps of whoever walks close by, twice a stride
  steps(cam) {
    for (const p of this.people.walkers) {
      if (!/walk|stroll/.test(p.name)) continue;
      const c = p.now.getClip(), h = Math.floor(((p.now.time / c.duration) * 2 * (c.cycles || 1) + 0.55) % 2); if (h === p.foot) continue; const first = p.foot === undefined; p.foot = h; if (first) continue;
      const d = cam.position.distanceTo(p.g.position); if (d > 14 || cam.position.y < 0) continue;
      this.sound.samples?.play('step', { gain: 0.28 / (1 + d * d * 0.045), rate: 0.9 + Math.random() * 0.2, pan: THREE.MathUtils.clamp(p.g.position.clone().project(cam).x * 0.6, -0.8, 0.8) });
    }
  }
  // also used by Skip: put everyone where the match expects them
  finish() {
    if (this.done) return; this.done = true;
    if (this.t < END) this.tune?.stop(0.5); // skipped; otherwise the last chord rings on into the match
    const P = this.people, S = P.state, J = P.judge; S.hold = 0; S.bot = null; S.rest = 0.45;
    P.walkers.splice(P.walkers.indexOf(P.judge), 1 + P.team.length); P.team.forEach((p) => p.g.rotation.set(0, p.home.yaw, 0)); P.team.forEach((p) => (p.eyes = null)); J.g.position.copy(J.home); J.g.rotation.y = Math.PI; J.signal = J.nod = 0; J.up = 0.2; J.lookK = 0.3; J.eyes = null; if (J.name !== 'check') J.play('check', 0.3, 3.4);
    this.bot.position.copy(this.end.position); this.bot.quaternion.copy(this.end.quaternion);
    setTimeout(() => P.stroll(), 1500);
  }
}
