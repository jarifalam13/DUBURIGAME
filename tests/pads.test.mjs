// Controllers the browser has no layout for: do their buttons end up where the game expects them?
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
const { standard, padName } = await import('../src/ui/input.js');
const pad = (id, held, axes, n = 14, mapping = '') => ({ id, index: 0, connected: true, mapping, axes, buttons: Array.from({ length: n }, (_, i) => ({ pressed: held.includes(i), value: held.includes(i) ? 1 : 0 })) });
const down = (p) => standard(p).buttons.map((b, i) => (b.pressed ? i : -1)).filter((i) => i >= 0);

test('a standard pad is left alone', () => { const p = pad('Xbox 360 Controller (XInput STANDARD GAMEPAD)', [0], [0, 0, 0, 0], 17, 'standard'); assert.equal(standard(p), p); });
test('a raw DualShock: cross, square, D-pad, right stick, resting triggers', () => {
  const id = 'Wireless Controller (Vendor: 054c Product: 05c4)', ax = [0, 0, 0.5, -1, -1, -0.7, 0, 0, 0, 3.28];
  assert.deepEqual(down(pad(id, [1], ax)), [0]); assert.deepEqual(down(pad(id, [0], ax)), [2]); assert.deepEqual(standard(pad(id, [], ax)).axes, [0, 0, 0.5, -0.7]); assert.deepEqual(down(pad(id, [], ax)), []);
  for (const [v, b] of [[-1, [12]], [-0.714, [12, 15]], [-0.428, [15]], [0.142, [13]], [0.714, [14]], [1, [12, 14]]]) assert.deepEqual(down(pad(id, [], [...ax.slice(0, 9), v])), b);
});
test('a cheap USB pad: the lower button joins, start is start', () => {
  const id = 'USB Gamepad  (Vendor: 0079 Product: 0006)', ax = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1.28];
  assert.deepEqual(down(pad(id, [2], ax, 12)), [0]); assert.deepEqual(down(pad(id, [9], ax, 12)), [9]); assert.equal(standard(pad(id, [], ax, 12)).buttons.length, 17);
});
test('names without the technical part', () => { assert.equal(padName({ id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)' }), 'DualSense Wireless Controller'); assert.equal(padName({ id: '054c-0ce6-DualSense Wireless Controller' }), 'DualSense Wireless Controller'); });
