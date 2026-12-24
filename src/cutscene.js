// The opening, cut from many angles: across the hall, the judge on his way round the pool, the
// team walking in, their talk before the match, the test of the thrusters with the controller,
// everybody to his place, a look at the vehicle, two crew on their knees who lower it by hand,
// the splash, the judge's start signal, and under water into the match.
// Cut to its music (tools/make_music.py): 120 beats a minute, every cut on a beat, and the
// vehicle touches the water where the whole orchestra comes in.
import * as THREE from 'three';

const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;
const V = (a) => new THREE.Vector3(...a);
// seconds; the same places in the music
const WALK = 4, ARRIVE = 6, COME = 8, BRIEF = 12, TEST = 20, TEAM = 24, CHECK = 28, LOWER = 32, HIT = 36, CHEER = 37, SIGNAL = 42.5, DIVE = 44, END = 50;
const STEP = 1.16; // metres a second, all four together

// Every shot: [starts at, camera from, to, looks from, to, angle from, to, moves with].
// With 'judge', 'lead' or 'bot' the places are measured from him or it.
const shots = (x) => [
  [0, [10.5, 6.6, 2.0], [8.4, 5.0, 8.0], [-1, 1.2, 27], [x, 1.0, 26.5], 44, 41],
  [2, [x + 3.2, 0.24, 9.0], [x + 1.5, 0.34, 16.0], [x - 0.6, 1.2, 26], [x, 1.15, 26], 40, 35],
  [WALK, [-0.75, 1.20, 3.1], [-1.0, 1.42, 2.2], [0.10, 1.22, 0], [0.05, 1.42, 0], 33, 30, 'judge'],
  [ARRIVE, [2.5, 1.50, 0.55], [1.9, 1.58, 0.50], [-1.6, 1.22, -0.25], [-1.6, 1.30, -0.25], 41, 38, 'judge'],
  // the team comes in
  [COME, [4.0, 1.02, -0.62], [3.3, 1.22, -0.45], [-0.3, 1.06, -0.02], [-0.2, 1.20, -0.02], 38, 35, 'lead'],
  [10, [2.25, 1.44, -1.95], [2.45, 1.50, -1.55], [-0.02, 1.26, 0.02], [0, 1.36, 0.02], 35, 31, 'lead'],
  // their talk, the pool behind him
  [BRIEF, [x - 1.70, 1.94, 28.95], [x - 2.10, 1.88, 28.75], [x - 3.95, 1.22, 26.2], [x - 3.98, 1.26, 26.2], 42, 40],
  [14, [x - 3.38, 1.82, 27.18], [x - 3.50, 1.84, 27.04], [x - 4.10, 1.58, 25.85], [x - 4.10, 1.66, 25.85], 38, 33],
  [17, [x - 4.62, 1.76, 26.16], [x - 4.60, 1.76, 26.20], [x - 3.52, 1.58, 27.2], [x - 3.48, 1.58, 27.2], 43, 41],
  [18.5, [x - 4.64, 1.88, 28.20], [x - 4.60, 1.86, 27.98], [x - 4.12, 1.46, 25.85], [x - 4.12, 1.52, 25.85], 36, 33],
  // controller and thrusters
  [TEST, [x + 1.40, 1.72, 23.75], [x + 1.50, 1.72, 23.95], [x + 1.75, 1.42, 26.4], [x + 1.75, 1.46, 26.4], 36, 34],
  [21.5, [x + 1.13, 1.80, 25.34], [x + 1.20, 1.78, 25.40], [x + 1.37, 1.40, 26.0], [x + 1.37, 1.40, 26.0], 33, 30],
  [22.5, [x - 0.95, 1.30, 23.80], [x + 0.15, 1.16, 23.60], [x - 0.03, 0.96, 24.86], [x + 0.02, 0.94, 24.86], 29, 26],
  // to their places
  [TEAM, [x + 3.7, 1.72, 24.1], [x + 2.7, 1.70, 23.95], [x + 2.15, 1.46, 26.5], [x + 1.75, 1.46, 26.4], 35, 34],
  [26, [x + 1.75, 1.80, 24.92], [x + 1.85, 1.80, 25.02], [x + 2.17, 1.74, 26.5], [x + 2.17, 1.76, 26.5], 29, 26],
  [27, [x - 3.9, 1.35, 24.15], [x - 2.7, 1.38, 24.05], [x - 3.7, 1.32, 26.75], [x - 2.5, 1.34, 26.75], 37, 35],
  [CHECK, [x + 1.35, 1.46, 23.95], [x + 1.02, 1.36, 23.62], [x + 0.02, 0.96, 24.86], [x - 0.02, 0.94, 24.86], 31, 28],
  [29.5, [x + 0.04, 1.16, 20.7], [x + 0.02, 1.20, 21.1], [x - 0.10, 1.34, 25.6], [x - 0.10, 1.36, 25.6], 32, 31],
  [31, [x - 1.20, 1.92, 24.55], [x - 1.05, 1.90, 24.65], [x + 0.03, 1.82, 26.08], [x + 0.03, 1.84, 26.08], 25, 23],
  [LOWER, [x + 3.1, 4.0, 22.6], [x + 2.1, 3.2, 23.0], [x + 0.15, 0.75, 24.95], [x + 0.10, 0.45, 24.75], 37, 34],
  [34, [x + 1.62, 1.95, 23.75], [x + 1.48, 1.78, 23.60], [x + 0.02, 0.62, 24.6], [x + 0.02, 0.50, 24.5], 40, 38],
  [35, [x - 1.80, 0.40, 22.7], [x - 1.50, 0.28, 22.85], [x + 0.04, 0.70, 24.6], [x + 0.05, 0.52, 24.5], 48, 47],
  // it floats
  [CHEER, [x + 1.55, 1.46, 23.55], [x + 1.75, 1.50, 23.40], [x + 1.85, 1.50, 26.45], [x + 1.88, 1.52, 26.45], 35, 34],
  [38.5, [x + 1.85, 1.76, 24.62], [x + 1.98, 1.78, 24.84], [x + 2.18, 1.58, 26.5], [x + 2.18, 1.64, 26.5], 33, 29],
  [40.5, [x - 3.40, 1.46, 23.70], [x - 3.10, 1.50, 23.58], [x - 2.25, 1.50, 26.7], [x - 2.25, 1.52, 26.7], 36, 34],
  [SIGNAL, [x - 1.24, 1.54, 24.3], [x - 1.06, 1.54, 24.5], [x + 0.0, 1.95, 26.08], [x + 0.0, 1.95, 26.08], 38, 36],
  [DIVE, [x + 1.05, -1.15, 22.95], [x + 0.55, -1.02, 23.35], [x, -0.05, 24.4], [0, 0, 0], 55, 53],
  [46, [-1.00, -0.06, -0.62], [-0.70, 0.10, 1.05], [0, 0, -0.05], [0, 0, -0.20], 46, 52, 'bot'],
];

export class Opening {
  // people: poolside; bot: the first vehicle's group; end: { position, quaternion } it must finish in
  constructor({ people, bot, dims, end, splash, bubbles, sound, bx }) {
    Object.assign(this, { people, bot, dims, end, splash, bubbles, sound, bx });
    this.t = 0; this.cam = new THREE.PerspectiveCamera(36, 1, 0.05, 120); this.done = false; this.fired = {}; this.tune = null; this.wait = 0; this.at = new THREE.Vector3(); this.far = new THREE.Vector3(); this.near = new THREE.Vector3(); this.talkTo = new THREE.Vector3();
    this.spin = new Array(8).fill(0); // speed of each thruster, 0..1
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
    const hh = this.dims[2] / 2, out = ease((t - LOWER + 0.3) / 2.7), low = ease((t - LOWER - 0.7) / (HIT - 0.12 - LOWER - 0.7)), drop = Math.max(0, t - (HIT - 0.16));
    let y = mix(0.92, hh + 0.10, low) - Math.min(4.9 * drop * drop, 0.13), z = mix(24.86, 24.36, out), rock = (1 - low) * 0.016 + 0.01;
    if (t > HIT) { const s = t - HIT; y = mix(hh - 0.03, -0.07, ease(s / 0.42)) - 0.12 * Math.sin(Math.min(1, s / 0.8) * Math.PI) + 0.022 * Math.sin(s * 4.4) * Math.exp(-s * 0.8); }
    b.position.set(bx + Math.sin(t * 1.3) * rock * 0.5, y, z);
    S.bend = mix(0.12 + 0.02 * Math.sin(t), 1, ease((t - LOWER + 0.3) / 3.5)) - 0.6 * ease((t - HIT - 0.45) / 1.5);
    b.quaternion.setFromEuler(new THREE.Euler(Math.sin(t * 1.7) * rock * 1.6, Math.sin(t * 0.9) * rock, Math.sin(t * 2.1 + 1) * rock * 1.8)).premultiply(this.qAir);
    const go = ease((t - DIVE - 1.2) / 4.4);
    if (go > 0) { b.position.lerp(this.end.position, go); b.position.y -= Math.sin(go * Math.PI) * 0.62; b.quaternion.slerp(this.end.quaternion, ease((t - DIVE - 2.4) / 3.2)); b.rotateX(-0.20 * Math.sin(go * Math.PI)); }
    S.focus.copy(b.position);
    this.thrusters(t);
    // ---- people
    S.hold = 1 - ease((t - HIT - 0.25) / 0.7);
    this.judge(t); this.team(t); P.judge.g.visible = !S.below && !((t >= TEAM && t < 27) || (t >= CHEER && t < 40.5)); P.pad.visible = P.judge.g.visible;
    this.once('hit', HIT, () => { this.splash.burst(b.position.x, b.position.z, 0.8, 0.31); this.sound.samples?.play('splashBig', { gain: 1 }); });
    this.once('hit2', HIT + 0.14, () => { this.splash.burst(b.position.x, b.position.z, 0.45, 0.42); for (let i = 0; i < 26; i++) this.bubbles.emit(bx + (Math.random() - 0.5) * 0.6, -0.14 - Math.random() * 0.22, z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7, -0.9 * Math.random(), (Math.random() - 0.5) * 0.7, 14, 0.004 + 0.010 * Math.random() ** 2); });
    // the team lets go: clapping, and the pilot keeps the controller in his hands
    this.once('joy', HIT + 0.35, () => { this.sound.samples?.play('applause', { gain: 0.65 }); P.lead.play(P.lead.base, 0.4, 1).act('Clap', 0.45); });
    this.once('joy2', HIT + 2.6, () => P.team.slice(2).forEach((p, i) => p.act('Clap', 0.45, 0.2 + i * 0.37)));
    this.once('dive', DIVE, () => this.sound.samples?.play('plunge', { gain: 0.9 }));
    if (t > HIT + 0.5 && t < DIVE + 5 && Math.random() < dt * 60) this.bubbles.emit(b.position.x + (Math.random() - 0.5) * 0.5, b.position.y - 0.05, b.position.z + (Math.random() - 0.5) * 0.4, 0, 0, 0.3 * go, 2, 0.005);
    if (S.hold < 0.95 && t < HIT + 3 && Math.random() < 0.35) for (const c of P.crew) { const h = c.B.Bip01_R_Hand.matrixWorld.elements; this.splash.drip(h[12], h[13] - 0.08, h[14]); }
    this.steps(c);
    const joy = ease((t - HIT - 0.2) / 0.6); P.team.forEach((p) => (p.smile = Math.max(joy, p === P.lead ? 0.4 * ease((t - 26.2) / 0.8) : p === P.pilot ? 0.35 * ease((t - 23.6) / 0.8) : 0))); P.crew.forEach((p) => (p.smile = joy * 0.8));
    // ---- camera
    let n = this.shots.length - 1; while (n && t < this.shots[n][0]) n--; this.shot = n;
    const [t0, p0, p1, l0, l1, f0, f1, by] = this.shots[n], k = Math.min(1, (t - t0) / ((this.shots[n + 1]?.[0] ?? DIVE + 4.6) - t0)), e = mix(k, ease(k), 0.45), o = this.with(by);
    c.position.copy(V(p0)).lerp(V(p1), e); this.at.copy(V(l0)).lerp(t0 === DIVE ? b.position : V(l1), e); c.fov = mix(f0, f1, e); if (o) { c.position.add(o); this.at.add(o); }
    if (t > HIT - 1 && t < CHEER) { const s = Math.max(0, t - HIT); c.position.x += Math.sin(t * 19) * 0.007 * Math.exp(-s * 3) * (s > 0 ? 1 : 0); c.position.y += Math.sin(t * 23) * 0.004 * Math.exp(-s * 3) * (s > 0 ? 1 : 0); }
    c.position.x += Math.sin(t * 0.7) * 0.010; c.position.y += Math.sin(t * 0.9 + 1) * 0.007; // held by hand
    c.up.set(0, 1, 0); c.lookAt(this.at);
    if (this.chase && t > DIVE + 2.9) { const k = ease((t - DIVE - 2.9) / 2.8); this.chase.updateMatrixWorld(); c.position.lerp(this.chase.position, k); c.quaternion.slerp(this.chase.quaternion, k); c.fov = mix(c.fov, this.chase.fov, k); }
    c.updateProjectionMatrix();
    if (t >= Opening.LENGTH) this.finish();
    return c;
  }
  /** What a camera moves with. */
  with(by) { const P = this.people; return by === 'judge' ? P.judge.g.position : by === 'lead' ? P.lead.g.position : by === 'bot' ? this.bot.position : null; }
  /** Behind the loading note: the camera in the middle of shot n, with everybody where he is then. */
  rehearse(n, c) {
    const [t0, p0, p1, l0, l1, f0, f1, by] = this.shots[n], x = this.bx; this.stage((t0 + (this.shots[n + 1]?.[0] ?? DIVE + 4.6)) / 2);
    this.bot.position.set(x, t0 >= DIVE ? -0.12 : t0 >= HIT - 1 ? 0.2 : 0.85, t0 >= DIVE ? 24.3 : 24.7); this.bot.quaternion.copy(this.qAir); const o = this.with(by);
    c.position.copy(V(p0)).lerp(V(p1), 0.5); this.at.copy(V(l0)).lerp(t0 === DIVE ? this.bot.position : V(l1), 0.5); if (o) { c.position.add(o); this.at.add(o); }
    c.fov = (f0 + f1) / 2; c.up.set(0, 1, 0); c.lookAt(this.at); c.updateProjectionMatrix(); return c;
  }
  // Where everybody is at second t, whatever he is doing there.
  stage(t) {
    const P = this.people, x = this.bx, [pilot, lead, a, b] = P.team, at = (p, X, Z, yaw) => { p.g.position.set(X, 0.3, Z); p.g.rotation.y = yaw; }, J = P.judge, w = J.L.speed.walkRead * 1.067;
    // the judge: along the windows, up to the edge, then at his place behind the crew
    if (t < ARRIVE) at(J, 14.3, 11.4 + (t - WALK) * w, 0); else if (t < COME) at(J, x + 8.3 - (t - ARRIVE) * w, 26.95, -Math.PI / 2); else { J.g.position.copy(J.home); J.g.rotation.y = Math.PI; }
    for (const p of P.team) p.g.visible = t >= COME && !P.state.below;
    if (t < BRIEF) { // through the hall together, the lead in front
      const X = x - 14.0 + STEP * (t - COME), s = (k) => 0.03 * Math.sin(t * 0.9 + k);
      at(lead, X, 27.30, Math.PI / 2); at(pilot, X - 0.55, 26.42 + s(1), Math.PI / 2); at(a, X - 0.70, 28.10 + s(2), Math.PI / 2); at(b, X - 1.60, 26.86 + s(3), Math.PI / 2);
    } else if (t < TEST) { // in a half circle around him
      const face = (p, X, Z) => at(p, x + X, Z, Math.atan2(-4.1 - X, 25.85 - Z)); at(lead, x - 4.1, 25.85, 0.18); face(pilot, -2.92, 26.72); face(a, -3.92, 27.42); face(b, -5.0, 27.06);
    } else for (const p of P.team) { // their places at the edge: two are there, two come walking
      const h = p.home, v = p.L.speed[p.gait] * p.pace, left = h.there - t, side = (-h.from * Math.PI) / 2; let d = h.yaw - side; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (!h.there) at(p, h.x, h.z, h.yaw); else if (left > 0) at(p, h.x + h.from * v * left, h.z + 0.08 * Math.sin(left * 0.5), side); else at(p, h.x, h.z, side + d * ease(-left / 0.8));
    }
  }
  // The four of the team: they walk in together, talk it over, test the controller and stand at the edge.
  team(t) {
    const P = this.people, [pilot, lead, a, b] = P.team, walk = (p, off, v) => p.play(p.gait, 0, off, v ? { speed: v / (p.L.speed[p.gait] * p.pace) } : {}); this.stage(t);
    this.once('come', COME, () => { walk(lead, 0, STEP); walk(pilot, 0.35, STEP); walk(a, 0.62, STEP); walk(b, 0.9, STEP); });
    this.once('brief', BRIEF, () => { lead.play('showL', 0, 1.2); pilot.play('nodC', 0, 0.4); a.play('nod', 0, 1.6); b.play('idleA', 0, 3); });
    this.once('brief2', 18.5, () => lead.play('talk', 0, 6.5));
    this.once('test', TEST, () => { P.stick.hold = true; pilot.play('breathe', 0, 0).act('UseController', 0, 0.3); lead.play('talk', 0, 4.6); walk(a, 0.2); walk(b, 0.7); });
    this.once('place', TEAM, () => lead.play('idleB', 0, 2));
    for (const p of [a, b]) this.once(`there${p.fig}`, p.home.there, () => p.play(p.base, 0.45, 1));
    this.once('rest', HIT + 5.2, () => lead.act(null, 0.7)); this.once('rest2', SIGNAL + 0.4, () => { for (const p of [a, b]) p.act(null, 0.7); });
    // who speaks, and who looks where
    const on = (from, to) => ease((t - from) / 0.25) * (1 - ease((t - to) / 0.3)), head = lead.where('Head', this.near); head.y += 0.08;
    lead.talk = on(12.2, 14.9) + on(15.3, 17.4) + on(17.9, 19.6) + 0.8 * on(20.3, 21.3);
    if (t < BRIEF) { this.far.set(this.bx - 3, 1.45, 26.6); for (const p of P.team) { p.eyes = this.far; p.lookK = 0.35; } }
    else if (t < TEST) { for (const p of [pilot, a, b]) { p.eyes = head; p.lookK = 0.8; } const k = 0.5 + 0.5 * Math.sin((t - BRIEF) * 1.1 - 0.6); lead.eyes = this.talkTo.set(this.bx - mix(4.7, 3.1, k), 1.78, mix(27.2, 26.9, k)); lead.lookK = 0.45; lead.still = 0.6; }
    else for (const p of P.team) { p.still = 1; p.eyes = null; p.lookK = p === lead && t < TEAM ? 0.55 : 0.7; }
  }
  // One thruster after the other, then all of them for a moment; later the first strokes after the dive.
  thrusters(t) {
    const all = ease((t - 23.35) / 0.12) * (1 - ease((t - 23.75) / 0.25)), under = Math.min(1, Math.max(0, (t - DIVE - 1) / 1.2)) * 0.45;
    for (let k = 0; k < 8; k++) { const s = 22.4 + k * 0.10, one = ease((t - s) / 0.12) * (1 - ease((t - s - 0.22) / 0.16)); this.spin[k] = Math.max(one * 0.34, all * 0.42, under * (k % 2 ? 1 : 0.6)); }
  }
  // The judge: walks along the windows and up to the team reading his sheet, looks at
  // the vehicle, writes, nods; when it floats his arm goes up, and down: go.
  judge(t) {
    const J = this.people.judge, x = this.bx, v = 1.067;
    for (const at of [0, WALK]) this.once(`walk${at}`, at, () => J.play('walkRead', 0, 0.225 * 1.067, { speed: v })); // a step on every beat
    this.once('stand', COME, () => J.play('check', 0, 3.4));
    this.once('note', CHECK, () => J.play('note', 0, 4.1));
    this.once('done', LOWER - 0.4, () => J.play('check', 0.7, 3.4));
    // where he looks: up from the sheet while walking, at the thrusters during the test, at the sheet while writing, then at the crew
    const u = t - LOWER + 16, up = t < COME ? ease((t - 4.7) / 0.5) : t < CHECK ? 0.8 * ease((t - TEST) / 0.6) * (1 - ease((t - CHECK + 0.6) / 0.5)) : u < 14.9 ? 0 : u < 16.4 ? ease((u - 14.95) / 0.4) : t < HIT ? 1 - 0.75 * ease((u - 16.4) / 0.8) : ease((t - HIT) / 0.4) * (1 - 0.8 * ease((t - DIVE - 1) / 1));
    J.up = up; J.lookK = t < COME ? up * 0.8 : mix(0.15, 0.8, up); J.nod = 0.24 * (Math.sin(Math.min(1, Math.max(0, (u - 15.35) / 0.42)) * Math.PI) + 0.7 * Math.sin(Math.min(1, Math.max(0, (u - 15.8) / 0.36)) * Math.PI));
    J.eyes = t < ARRIVE ? this.far.set(12.5, 1.5, 30) : t < COME ? this.far.set(x + 2, 1.55, 26.4) : u > 14.9 && u < 16.4 ? this.far.set(x - 0.5, 1.15, 25.0) : null;
    J.signal = ease((t - SIGNAL - 0.05) / 0.70) * (1 - ease((t - SIGNAL - 0.98) / 0.50)); J.smile = 0.2 * ease((u - 15.3) / 0.4) * (1 - ease((u - 17) / 1)) + 0.2 * ease((t - SIGNAL - 1) / 0.3);
  }
  // footsteps of whoever walks close by, twice a stride
  steps(cam) {
    for (const p of this.people.walkers) {
      if (!/walk|stroll/.test(p.name) || !p.g.visible) continue;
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
    P.walkers.splice(P.walkers.indexOf(P.judge), 1 + P.team.length); this.stage(DIVE); for (const p of P.team) { p.g.visible = !S.below; p.eyes = null; p.talk = 0; p.lookK = 0.7; if (p.name !== p.base) p.play(p.base, 0.3, 1); }
    J.g.position.copy(J.home); J.g.rotation.y = Math.PI; J.signal = J.nod = 0; J.g.visible = P.pad.visible = !S.below; J.up = 0.2; J.lookK = 0.3; J.eyes = null; if (J.name !== 'check') J.play('check', 0.3, 3.4);
    this.bot.position.copy(this.end.position); this.bot.quaternion.copy(this.end.quaternion);
    setTimeout(() => P.stroll(), 1500);
  }
}
