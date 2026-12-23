// The leaderboard's storage and ranking.
import test from 'node:test';
import assert from 'node:assert/strict';

const box = new Map(); let refuse = false;
globalThis.localStorage = { getItem: (k) => { if (refuse) throw new Error('refused'); return box.has(k) ? box.get(k) : null; }, setItem: (k, v) => { if (refuse) throw new Error('refused'); box.set(k, String(v)); } };
const S = await import('../src/scores.js');
const run = (name, points, o = {}) => ({ name, points, bot: 'duburi', time: 300, scores: { gate: points }, scenario: 'day', depth: 2.1, minutes: 15, ...o });

test('a finished run is saved, ranked and still there after a reload', () => {
  S.clearRuns();
  assert.equal(S.lastRun(), null);
  assert.equal(S.addRun(run('A', 4000), 1000).rank, 1);
  assert.equal(S.addRun(run('B', 6000), 2000).rank, 1);
  assert.equal(S.addRun(run('C', 5000), 3000).rank, 2);
  S.forget(); // the page is opened again
  assert.deepEqual(S.ranking().map((r) => r.name), ['B', 'C', 'A']);
  assert.equal(S.lastRun().name, 'C');
  assert.equal(S.lastRun().points, 5000);
});
test('same points: the faster run is first; the last run is the one that ended last', () => {
  S.clearRuns();
  S.addRun(run('slow', 5000, { time: 400 }), 1000); S.addRun(run('fast', 5000, { time: 200 }), 1000); S.addRun(run('zero', 0), 1000);
  assert.deepEqual(S.ranking().map((r) => r.name), ['fast', 'slow', 'zero']);
  assert.equal(S.lastRun().name, 'zero'); // three runs in the same millisecond keep their order
});
test('CPU runs have their own list', () => {
  S.clearRuns(); S.addRun(run('CPU', 9000, { cpu: true }), 1); S.addRun(run('Me', 100), 2);
  assert.equal(S.ranking().length, 1); assert.equal(S.ranking()[0].name, 'Me'); assert.equal(S.ranking(true)[0].name, 'CPU'); assert.equal(S.lastRun().name, 'Me');
});
test('a full list drops the lowest run, never the new one', () => {
  S.clearRuns(); for (let i = 0; i < 400; i++) S.addRun(run(`p${i}`, 1000 + i), i);
  const e = S.addRun(run('new', 5), 999); assert.equal(S.allRuns().length, 400); assert.equal(e.name, 'new'); assert.equal(S.lastRun().name, 'new'); assert.ok(!S.ranking().some((r) => r.name === 'p0'));
});
test('damaged or refused storage does not stop the game', () => {
  box.set('life-as-duburi-3-scores', '{"not":"a list"'); S.forget(); assert.deepEqual(S.ranking(), []);
  box.set('life-as-duburi-3-scores', JSON.stringify([null, { name: 5 }, run('ok', 10), { ...run('ok', 10), when: 5 }])); S.forget(); assert.equal(S.ranking().length, 1);
  refuse = true; S.forget(); assert.equal(S.addRun(run('X', 70), 9).rank, 1); assert.equal(S.lastRun().points, 70); refuse = false;
});
