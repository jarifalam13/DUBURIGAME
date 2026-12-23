// The smoothness control played on imaginary computers: a screen, a graphics card and a processor
// made of numbers. Counts the pictures that came late and watches the drawing size.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Governor, GOAL } from '../src/render/governor.js';

// cost(s): milliseconds of the card at full size at second s; share: part that goes with the pixels
function play({ hz = 60, cost = () => 5, share = 0.8, js = () => 3, clock = true, lazy = false, jitter = 0.3, seconds = 20, min = 0.5, fit = true, cap = null, seed = 7 }) {
  const G = new Governor(), T = 1000 / hz; let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  // a quiet moment first: the loading screen
  let t = 0; for (let i = 0; i < 140; i++) { G.tick(t + (rnd() - 0.5) * jitter); t += T; } G.quiet = false; G.last = 0;
  if (fit) G.cut(G.fit([cost(0)], share, min)[0]); else G.min = min; if (cap) G.cut(cap);
  let free = t, before = t, vs = Math.round(t / T), speed = 1; const shown = [], ks = [], steps = [], answers = []; const t0 = t;
  while (t < t0 + seconds * 1000) {
    const s = (t - t0) / 1000, dt = G.tick(t + (rnd() - 0.5) * jitter);
    if (!dt) { vs++; t = vs * T; continue; }
    while (answers.length && answers[0].at <= t) G.measured(answers.shift().ms);
    const full = cost(s), need = full * (1 - share) + full * share * G.k * G.k;
    // a lazy card slows down until it is about 85 % busy
    if (lazy) speed += (Math.max(0.45, Math.min(1, need / (0.85 * T * G.every))) - speed) * 0.1;
    const g = need / speed, end = Math.max(t + js(s) * 0.6, free) + g; free = end; if (clock) answers.push({ at: end + T, ms: g });
    const show = Math.ceil(end / T - 1e-6); shown.push(show); ks.push(G.k); steps.push(dt * 1000);
    G.hold(js(s));
    vs = Math.max(vs + 1, Math.ceil((t + js(s)) / T), Math.ceil(before / T - 1e-6)); before = end; t = vs * T; // the browser waits for the picture before the last one
  }
  const gaps = shown.slice(1).map((x, i) => x - shown[i]), late = gaps.filter((x) => x !== G.every).length;
  return { G, k: ks.at(-1), ks, gaps, late, fps: (shown.length / seconds), steps, seconds, elapsed: t - t0, lateAfter: (sec) => { let n = 0; shown.forEach((x, i) => { if (i && x * T > t0 + sec * 1000 && x - shown[i - 1] !== G.every) n++; }); return n; } };
}

test('a strong card keeps full size on every refresh', () => {
  for (const hz of [50, 60, 75]) { const p = play({ hz, cost: () => 6 }); assert.equal(p.G.every, 1); assert.equal(p.k, 1); assert.ok(p.late <= 1, `${hz} Hz: ${p.late} late`); assert.ok(Math.abs(p.fps - hz) < 1.5); }
});
test('the screen is recognised', () => {
  for (const hz of [30, 50, 59.94, 60, 75, 90, 100, 120, 144, 165, 240, 360]) { const p = play({ hz, cost: () => 1, jitter: 0.5, seconds: 5 }); assert.ok(Math.abs(1000 / p.G.T - hz) < hz * 0.015, `${hz}: ${(1000 / p.G.T).toFixed(1)}`); }
});
test('fast screens: as many pictures as the card can do, evenly', () => {
  const a = play({ hz: 144, cost: () => 3.5 }); assert.equal(a.G.every, 1); assert.equal(a.k, 1); assert.ok(a.late <= 2);
  const b = play({ hz: 144, cost: () => 8 }); assert.equal(b.G.every, 2); assert.equal(b.k, 1); assert.ok(b.late <= 2, `${b.late} late`);
  const c = play({ hz: 240, cost: () => 10 }); assert.equal(c.G.every, 4); assert.ok(c.k > 0.98 && c.late <= 2, `${c.k} ${c.late}`);
  const d = play({ hz: 165, cost: () => 14 }); assert.equal(d.G.every, 2); assert.ok(d.k > 0.6 && d.k < 0.85 && d.late <= 4, `${d.k} ${d.late}`);
});
test('a weaker card gets a smaller picture and stays smooth', () => {
  const p = play({ cost: () => 20 }); assert.equal(p.G.every, 1); assert.ok(p.k > 0.65 && p.k < 0.8, `${p.k}`); assert.ok(p.late <= 3, `${p.late} late`);
});
test('a heavy scene: down quickly, back up afterwards, in small steps', () => {
  const p = play({ cost: (s) => (s > 5 && s < 15 ? 19 : 11), seconds: 40 });
  assert.ok(Math.min(...p.ks) > 0.6 && Math.min(...p.ks) < 0.92, `${Math.min(...p.ks)}`); assert.ok(p.k > 0.95, `back to ${p.k}`);
  assert.ok(p.late <= 14, `${p.late} late`);
  p.ks.slice(1).forEach((k, i) => assert.ok(k - p.ks[i] < 0.0045 && k - p.ks[i] > -0.0225, `step ${k - p.ks[i]}`));
});
test('a card that slows its clock when idle is not mistaken for a weak one', () => {
  const p = play({ cost: () => 8, lazy: true, seconds: 40 }); assert.ok(p.k > 0.97, `${p.k}`); assert.ok(p.late <= 3, `${p.late}`);
  const q = play({ cost: (s) => (s > 5 && s < 8 ? 26 : 10), lazy: true, seconds: 60 }); assert.ok(q.k > 0.93, `after a heavy moment ${q.k}`); assert.ok(q.lateAfter(12) <= 8, `${q.lateAfter(12)} late afterwards`);
});
test('without a stopwatch it still finds the size', () => {
  const p = play({ clock: false, fit: false, cost: () => 24, seconds: 60 }); assert.ok(p.k < 0.86 && p.k > 0.55, `${p.k}`); assert.ok(p.lateAfter(20) <= 20, `${p.lateAfter(20)} late`);
  const q = play({ clock: false, cost: () => 6, seconds: 30 }); assert.equal(q.k, 1); assert.ok(q.late <= 1);
});
test('a slow processor: the size stays, the pace becomes even', () => {
  const p = play({ cost: () => 5, js: () => 19, seconds: 30 }); assert.ok(p.k > 0.98, `${p.k}`); assert.equal(p.G.every, 2); assert.ok(p.lateAfter(10) <= 1, `${p.lateAfter(10)} late`);
});
test('a card that is far too slow gets an even half pace', () => {
  const p = play({ cost: () => 45, seconds: 30, min: 0.6 }); assert.equal(p.G.every, 2); assert.ok(p.k >= 0.6); assert.ok(p.lateAfter(3) <= 3, `${p.lateAfter(3)} late`);
});
test('time steps are even and add up', () => {
  const p = play({ hz: 144, cost: () => 4, jitter: 1.6, seconds: 20 }), T = 1000 / 144, s = p.steps.slice(5);
  assert.ok(Math.max(...s) - Math.min(...s) < 0.35, `${Math.min(...s)}..${Math.max(...s)}`); const sum = p.steps.reduce((a, b) => a + b, 0); assert.ok(Math.abs(sum - p.elapsed) < 3 * T, `${sum} ${p.elapsed}`);
});
test('many shots: each gets its own size', () => {
  const G = new Governor(), k = G.fit([4, 9, 14, 30, 12], 0.8, 0.5); assert.equal(k[0], 1); assert.equal(k[1], 1); assert.ok(k[2] < 1 && k[2] > 0.85); assert.ok(k[3] < 0.65); const I = G.interval; assert.ok(14 * 0.2 + 14 * 0.8 * k[2] ** 2 <= GOAL * I + 1e-6);
  G.cut(k[3]); assert.equal(G.k, k[3]); G.cut(k[0]); assert.equal(G.k, 1);
});
const p0 = { done: false };
test('a first measurement that was far too high does not slow the whole match', () => {
  for (const [hz, wrong] of [[60, 400], [60, 45], [144, 400], [144, 45]]) {
    const p = play({ hz, cost: (s) => (s === 0 && !p0.done ? ((p0.done = true), wrong) : 5), seconds: 90 }); p0.done = false;
    assert.ok(p.k > 0.97, `${hz}/${wrong}: size ${p.k}`); assert.ok(p.G.interval < 1000 / 58, `${hz}/${wrong}: every ${p.G.every}`);
  }
});
test('the window moves to another screen: the game keeps its speed', () => {
  for (const [from, to] of [[75, 60], [100, 60], [144, 60], [165, 60], [60, 144]]) for (const gpu of [null, 6]) {
    const G = new Governor(); let t = 0, sum = 0; const go = (hz, n, count) => { for (let i = 0; i < n; i++) { t += 1000 / hz; const dt = G.tick(t); if (dt) { if (count) sum += dt * 1000; if (gpu) G.measured(gpu); G.hold(2); } } };
    go(from, 200); G.quiet = false; G.fit([gpu ?? 6], 0.8, 0.5); go(from, 300); go(to, to * 4); const t0 = t; go(to, to * 30, true);
    assert.ok(Math.abs(sum / (t - t0) - 1) < 0.02, `${from} -> ${to}: speed ${(sum / (t - t0)).toFixed(3)}`);
  }
});
