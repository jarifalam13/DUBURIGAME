// Headless tests of Life as Duburi: vehicle physics, task judging by the
// handbook rules and complete autopilot runs for every vehicle and water.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, POINTS } from '../src/sim/game.js';
import { Autopilot } from '../src/sim/autopilot.js';
import { DT } from '../src/sim/vehicle.js';
import { BOTS, BOT_ORDER } from '../src/sim/bots.js';
import { SCENARIO_ORDER, SCENARIOS } from '../src/sim/scenarios.js';
import { botStats } from '../src/sim/stats.js';
import { boardLocal } from '../src/sim/course.js';
import { stepFlaps, meets } from '../src/sim/flaps.js';

const run = (g, sec, fn) => { const n = Math.round(sec / DT); for (let i = 0; i < n && !g.over; i++) { fn?.(); g.step(DT); } };
const solo = (opts = {}) => new Game({ players: [{ bot: 'duburi' }], seed: 3, coinFlip: false, ...opts });

test('every vehicle floats slightly positive and dives on depth hold', () => {
  for (const id of BOT_ORDER) {
    const g = new Game({ players: [{ bot: id }], seed: 1, coinFlip: false });
    const v = g.players[0].veh;
    assert.ok(botStats(BOTS[id]).buoyancy.day > 0, `${id} positive in fresh water`);
    v.depthTarget = 1.5;
    run(g, 10);
    assert.ok(Math.abs(v.p[2] - 1.5) < 0.2, `${id} holds 1.5 m (at ${v.p[2].toFixed(2)})`);
    const [r, p] = v.euler();
    assert.ok(Math.abs(r) < 0.1 && Math.abs(p) < 0.1, `${id} stays level`);
  }
});

test('roll input flips the vehicle and the stabiliser levels it again', () => {
  const g = solo();
  const v = g.players[0].veh;
  v.depthTarget = 1.5;
  run(g, 6);
  v.input.roll = 1;
  let acc = 0;
  run(g, 2.4, () => { acc += v.w[0] * DT; });
  v.input.roll = 0;
  assert.ok(acc > Math.PI * 1.5, `rolled ${(acc * 57.3).toFixed(0)} deg`);
  run(g, 4);
  assert.ok(Math.abs(v.euler()[0]) < 0.1, 'level again');
});

test('surfacing outside the octagon after leaving the start zone is a breach', () => {
  const g = solo();
  const p = g.players[0], v = p.veh;
  v.depthTarget = 1.2;
  run(g, 5);
  v.input.surge = 1;
  run(g, 6);
  v.input.surge = 0;
  assert.equal(p.run.state, 'running');
  v.depthTarget = 0; v.input.heave = 1;
  run(g, 8);
  assert.equal(p.run.state, 'ended');
  assert.match(p.run.reason, /Breach/);
});

test('leaving the start zone on the surface is a breach', () => {
  const g = solo();
  const p = g.players[0];
  p.veh.input.surge = 1;
  run(g, 15);
  assert.equal(p.run.state, 'ended');
});

test('markers in the bin before the gate score nothing (gate first)', () => {
  const g = solo();
  const p = g.players[0], bin = g.course.bin;
  p.veh.reset([bin.pos[0], bin.pos[1], 1.2], 0);
  p.veh.depthTarget = 1.2;
  run(g, 2);
  g.action(0, 'marker');
  run(g, 6);
  assert.equal(p.run.scores.bin, 0);
  assert.equal(p.run.markers, 1);
});

test('new run forfeits the points and restocks payloads', () => {
  const g = solo();
  const p = g.players[0];
  p.run.scores.gate = 600; p.run.markers = 0;
  g.action(0, 'restart');
  assert.equal(g.total(p), 0);
  assert.equal(p.run.markers, 2);
  assert.equal(p.run.torpedoes, 2);
});

test('board coordinates: openings are on the board, far line is 2 m out', () => {
  const g = solo();
  const b = g.course.board;
  for (const o of b.openings) assert.ok(Math.abs(o.u) + o.r < b.size / 2 && Math.abs(o.v) + o.r < b.size / 2);
  const front = [b.pos[0] + b.dir[0] * 2, b.pos[1] + b.dir[1] * 2, b.depth];
  assert.ok(Math.abs(boardLocal(b, front).n - 2) < 1e-9);
});

test('a scripted run completes every task in the pool (DUBURI)', () => {
  const g = new Game({ players: [{ bot: 'duburi' }], seed: 3, coinFlip: true });
  const ap = new Autopilot(g, 0);
  while (!g.over && g.time < 600) { ap.update(DT); g.step(DT); }
  const s = g.players[0].run.scores;
  assert.equal(g.players[0].run.reason, 'Run complete — returned home');
  assert.equal(s.coin, POINTS.coinFlip);
  assert.ok(s.gate >= POINTS.gatePass + POINTS.gateAnimal);
  assert.ok(s.style > 0);
  assert.equal(s.slalom, 3 * (POINTS.slalomSet + POINTS.slalomSide + POINTS.slalomInside));
  assert.equal(s.bin, 2 * (POINTS.binAny + POINTS.binCorrect));
  assert.ok(s.torpedo >= POINTS.torpedoThrough);
  assert.ok(s.octagon >= POINTS.octSurface + POINTS.basketAny);
  assert.equal(s.home, POINTS.home);
  assert.ok(s.time > 0, 'time bonus earned');
});

test('four vehicles in the same water: every one finishes in each scenario', () => {
  for (const sc of SCENARIO_ORDER) {
    const g = new Game({ scenario: sc, seed: 5, coinFlip: true, players: ['duburi', 'dubomini', 'duburi', 'dubomini'].map((bot) => ({ bot })) });
    const aps = g.players.map((_, i) => new Autopilot(g, i));
    while (!g.over && g.time < 900) { aps.forEach((a) => a.update(DT)); g.step(DT); }
    for (const p of g.players) {
      assert.equal(p.run.state, 'ended', `${sc} ${p.bot}`);
      assert.ok(p.run.gatePassed, `${sc} ${p.bot} passed the gate`);
      assert.ok(p.best > 3000, `${sc} ${p.bot} scored ${p.best}`);
    }
  }
});

test('skip moves through the tasks in order and scores nothing for skipped ones', () => {
  const g = solo();
  const p = g.players[0];
  const seen = [];
  for (let k = 0; k < 6; k++) { seen.push(g.currentTask(p)); g.action(0, 'skip'); run(g, 0.5); }
  assert.deepEqual(seen, ['gate', 'slalom', 'bin', 'torpedo', 'octagon', 'home']);
  assert.equal(p.run.state, 'ended');
  assert.equal(g.total(p), 0);
  assert.ok(p.run.chosen === 'shark' || p.run.chosen === 'sawfish');
});

test('after skipping the gate the next tasks still score', () => {
  const g = solo();
  const p = g.players[0], bin = g.course.bin;
  g.action(0, 'skip'); // gate
  g.action(0, 'skip'); // slalom -> bin start
  p.veh.reset([bin.pos[0] - p.design.marker[0], bin.pos[1], g.course.floor - 1.0], bin.heading);
  run(g, 3);
  g.action(0, 'marker');
  run(g, 6);
  assert.ok(p.run.scores.bin >= POINTS.binAny);
});

test('a player can leave; the others keep playing and the match ends when everyone is done', () => {
  const g = new Game({ players: [{ bot: 'duburi' }, { bot: 'dubomini' }], seed: 3, coinFlip: false });
  g.action(1, 'leave');
  assert.ok(g.players[1].left);
  assert.equal(g.players[0].run.state, 'running');
  run(g, 3);
  assert.ok(!g.over);
  g.action(0, 'forfeit');
  assert.equal(g.players[0].run.state, 'running');
  g.action(0, 'leave');
  run(g, 3);
  assert.ok(g.over);
});


test('the pool and the gate follow the RoboSub handbook: 7 ft deep, 3 x 1.5 m gate just below the surface', () => {
  const c = solo().course;
  assert.equal(c.floor, 2.1);
  assert.ok(c.gate.topDepth < 0.5 && c.gate.legDepth[1] < c.floor);
  assert.ok(Math.abs(c.gate.width - 3.048) < 1e-9 && Math.abs(c.gate.legDepth[1] - c.gate.legDepth[0] - 1.5) < 1e-9);
  for (const s of c.slalom.sets) assert.ok(s.band[0] > 0.3 && s.band[1] < c.floor);
});

test('three kinds of light, one pool: same water, depth follows the lobby choice', () => {
  assert.deepEqual(SCENARIO_ORDER, ['day', 'evening', 'night']);
  assert.deepEqual(Object.keys(SCENARIOS).sort(), ['day', 'evening', 'night']);
  assert.equal(new Game({ scenario: 'night' }).course.floor, 2.1);
  const g = new Game({ scenario: 'day', depth: 7, players: [{ bot: 'duburi' }] });
  assert.equal(g.course.floor, 7);
  assert.ok(Math.abs(g.course.board.depth - 6) < 1e-9);
});

test('both vehicles have eight thrusters and full 6-DOF control, with the published masses', () => {
  for (const [id, m] of [['duburi', 26], ['dubomini', 14.6]]) {
    const st = botStats(BOTS[id]);
    assert.equal(st.thrusters, 8);
    assert.equal(st.mass, m);
    assert.deepEqual(st.dof, ['Surge', 'Sway', 'Heave', 'Roll', 'Pitch', 'Yaw'], id);
  }
});

test('the two torpedoes leave from the two tubes', () => {
  const g = solo(), p = g.players[0];
  run(g, 1);
  g.action(0, 'torpedo'); g.action(0, 'torpedo');
  const t = g.items.filter((i) => i.kind === 'torpedo');
  assert.equal(t.length, 2);
  assert.ok(Math.abs(Math.hypot(t[0].pos[0] - t[1].pos[0], t[0].pos[1] - t[1].pos[1]) - 0.108) < 1e-6);
});

test('Dubomini 2.0 finishes a full run', () => {
  const g = new Game({ players: [{ bot: 'dubomini' }], seed: 4, coinFlip: false });
  const ap = new Autopilot(g, 0);
  while (!g.over && g.time < 800) { ap.update(DT); g.step(DT); }
  const r = g.players[0].run;
  assert.ok(r.gatePassed && r.scores.slalom > 0 && r.scores.octagon > 0, JSON.stringify(r.scores));
});

// ---- the pictures in the gate
function drive(bot, { lat, speed, depth = 0.86, back = false, seconds = 14 }) {
  const g = new Game({ scenario: 'day', runMinutes: 10, coinFlip: false, seed: 5, players: [{ name: 'A', bot }] }), v = g.players[0].veh, G = g.course.gate, f = g.flaps[lat < 0 ? 0 : 1];
  const start = back ? 1.6 : -1.6, way = back ? -1 : 1, at = (s) => [G.pos[0] + G.dir[0] * s + G.right[0] * lat, G.pos[1] + G.dir[1] * s + G.right[1] * lat, depth]; v.reset(at(start), G.heading + (back ? Math.PI : 0)); v.depthTarget = depth;
  const log = []; let deepest = 0, s = start, cut = 0;
  for (let i = 0; i < seconds * 120; i++) {
    if (!cut && Math.abs(s) < 1.7) { v.p = at(s); s += way * speed * DT; v.v = [speed, 0, 0]; v.w = [0, 0, 0]; } else if (!cut) { cut = g.time; v.reset(at(way * 6), G.heading); } else v.p = at(way * 6);
    stepFlaps(g.flaps, DT, g.env, G, [v]); g.env.step(DT); g.time += DT;
    if (!cut && meets(G, f, f.a, v, -0.012)) deepest++; log.push([i * DT, s, f.a, f.w]);
  }
  return { log, deepest, cut, f, G };
}
test('gate pictures: hang still in the water until something touches them', () => {
  const g = new Game({ scenario: 'day', runMinutes: 10, coinFlip: false, seed: 5, players: [{ name: 'A', bot: 'duburi' }] }); let most = 0;
  for (let i = 0; i < 120 * 20; i++) { g.step(DT); for (const f of g.flaps) most = Math.max(most, Math.abs(f.a)); }
  assert.ok(most < 0.25, `sways by ${most.toFixed(3)} rad at most`);
});
for (const bot of ['duburi', 'dubomini']) for (const speed of [0.3, 0.8, 1.4]) for (const back of [false, true]) test(`gate pictures: ${bot} at ${speed} m/s ${back ? 'coming home' : 'going out'} lifts the board, never goes through it, and it sinks back slowly`, () => {
  const { log, deepest, cut, f } = drive(bot, { lat: 0.8, speed, back, depth: bot === 'duburi' ? 0.86 : 0.76 }), way = back ? -1 : 1;
  const top = Math.max(...log.map((l) => l[2] * way)); assert.ok(top > 0.75, `lifted by ${top.toFixed(2)} rad`);
  assert.ok(Math.min(...log.map((l) => l[2] * way)) > -0.6, 'never pushed the wrong way');
  assert.ok(deepest <= 2, `board inside the hull in ${deepest} steps`);
  const jump = Math.max(...log.map((l, i) => (i ? Math.abs(l[2] - log[i - 1][2]) : 0))); assert.ok(jump <= 9 / 120 + 1e-6, 'moves without jumps');
  // free again: from half way up it takes its time, and in the end it hangs straight
  const k = log.findLastIndex((l) => l[2] * way > 0.7), low = log.findIndex((l, i) => i > k && l[2] * way < 0.1); assert.ok(low > 0 && log[low][0] - log[k][0] > 0.8, `down in ${(log[low][0] - log[k][0]).toFixed(2)} s`);
  assert.ok(Math.abs(f.a) < 0.25, `rests at ${f.a.toFixed(2)} rad`);
});
test('gate pictures: a vehicle that passes below leaves them alone', () => {
  const { log } = drive('duburi', { lat: 0.8, speed: 0.8, depth: 1.25 }); assert.ok(Math.max(...log.map((l) => Math.abs(l[2]))) < 0.3);
});
