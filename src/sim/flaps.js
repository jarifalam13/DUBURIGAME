// The two pictures in the gate: light boards on short cords under the top pipe. A vehicle that
// meets one does not go through it: the board gives way and is lifted over the hull, slides along
// it, and sinks back slowly behind the vehicle.
//
// A board is a flat pendulum in water. Hardly any weight pulls it down, a lot of water has to move
// out of its way: that is why it comes down so gently and swings only once or twice.
//   I w' = -G sin(a) - (c + K |u|) u,   u = w r - (flow of the water across the board)
// a: angle from hanging straight, positive in the gate's direction.

export const FLAP = {
  lat: 0.76, half: 0.1525, near: 0.082, far: 0.388, // place beside the middle of the gate, half width, distance of the upper and lower edge from the pipe (m)
  I: 0.7, G: 0.5, c: 0.9, K: 14, r: 0.25, // kg m2 with the water that moves along, N m, N s, N s2/m, m
  most: 2.05, rate: 9, // it stops against the pipe; fastest turn (rad/s)
};
const ROWS = 13, COLS = 5, SKIN = 0.008;

export const makeFlaps = () => [-1, 1].map((side) => ({ side, lat: side * FLAP.lat, a: 0, w: 0, prev: 0, touch: null, way: 0 }));

/** Does the board of a gate, turned by a, reach into the vehicle's hull? */
export function meets(gate, f, a, veh, skin = SKIN) {
  const R = veh.R, S = Math.sin(a), C = Math.cos(a), P = veh.p, D = gate.dir, N = gate.right;
  for (let i = 0; i < ROWS; i++) {
    const r = FLAP.near + ((FLAP.far - FLAP.near) * i) / (ROWS - 1), s = r * S, z = gate.topDepth + r * C - P[2];
    for (let k = 0; k < COLS; k++) {
      const l = f.lat + FLAP.half * ((2 * k) / (COLS - 1) - 1), x = gate.pos[0] + D[0] * s + N[0] * l - P[0], y = gate.pos[1] + D[1] * s + N[1] * l - P[1];
      const bx = R[0] * x + R[3] * y + R[6] * z, by = R[1] * x + R[4] * y + R[7] * z, bz = R[2] * x + R[5] * y + R[8] * z;
      for (const b of veh.d.hull) if (Math.abs(bx - b[0]) < b[3] + skin && Math.abs(by - b[1]) < b[4] + skin && Math.abs(bz - b[2]) < b[5] + skin) return true;
    }
  }
  return false;
}

export function stepFlaps(flaps, dt, env, gate, vehs) {
  const D = gate.dir, N = gate.right, top = gate.topDepth;
  for (const f of flaps) {
    f.prev = f.a; f.touch = null;
    // ---- hanging in the water
    const S = Math.sin(f.a), C = Math.cos(f.a), s = FLAP.r * S, u = env.fluidVelocity(gate.pos[0] + D[0] * s + N[0] * f.lat, gate.pos[1] + D[1] * s + N[1] * f.lat, Math.max(0, top + FLAP.r * C));
    const v = f.w * FLAP.r - ((u[0] * D[0] + u[1] * D[1]) * C - u[2] * S);
    f.w += ((-FLAP.G * S - (FLAP.c + FLAP.K * Math.abs(v)) * v) / FLAP.I) * dt; f.a += f.w * dt;
    // ---- a vehicle in the way
    for (const veh of vehs) {
      const x = veh.p[0] - gate.pos[0], y = veh.p[1] - gate.pos[1], cs = x * D[0] + y * D[1], cl = x * N[0] + y * N[1], cz = veh.p[2] - top;
      if (Math.abs(cs) > 1 || Math.abs(cl - f.lat) > 0.72 || cz < -0.6 || cz > 1 || !meets(gate, f, f.a, veh)) continue;
      // the shortest turn that sets it free; if none does in one step, on in the way it was going, or away from the side the hull is on
      const from = f.a, lim = FLAP.rate * dt, free = (way) => {
        let lo = 0, hi = 0.01; while (hi < lim && meets(gate, f, from + way * hi, veh)) { lo = hi; hi += 0.01; } if (hi >= lim) { hi = lim; if (meets(gate, f, from + way * hi, veh)) return Infinity; }
        for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; if (meets(gate, f, from + way * m, veh)) lo = m; else hi = m; } return hi;
      };
      const up = free(1), down = free(-1), off = cs * Math.cos(from) - cz * Math.sin(from), vel = veh.worldVel(), along = vel[0] * D[0] + vel[1] * D[1];
      const way = up < down ? 1 : down < up ? -1 : f.way || (Math.abs(off) > 0.02 ? -Math.sign(off) : Math.sign(along) || 1), hi = Math.min(up, down, lim); f.way = way;
      f.a = from + way * hi; const w = Math.max(-FLAP.rate, Math.min(FLAP.rate, (f.a - f.prev) / dt)), was = f.w; f.w += (w - f.w) * 0.6; f.touch = veh;
      // the hull feels it: the push that set board and water in motion
      const J = Math.max(0, way * (FLAP.I * (f.w - was))) + (FLAP.K * (w * FLAP.r) ** 2 + FLAP.G * Math.abs(Math.sin(f.a))) * dt, k = (-way * Math.min(J / 0.3, 1.2)) / veh.Mt[0]; const c = Math.cos(f.a) * k;
      veh.nudge([D[0] * c, D[1] * c, -Math.sin(f.a) * k]);
    }
    if (!f.touch) f.way = 0;
    if (Math.abs(f.a) > FLAP.most) { f.a = Math.sign(f.a) * FLAP.most; f.w = 0; }
  }
}
