// The team's two real vehicles. Each is a physical description in the body FRD
// frame (x forward, y right, z down, origin at the CG): mass, inertia, added
// mass, linear + quadratic damping (Fossen form) and a thruster layout that
// runs through the simulator's own T200 model (src/physics/thruster.js) and
// allocation (src/alloc/allocation.js). Masses and sizes are the published
// ones (Duburi 4.5: 26 kg; Dubomini 2.0: 14.6 kg, 54.6 x 46.4 x 16.7 cm);
// thruster places and angles are read off the 3D models; the hydrodynamic
// coefficients are scaled from the identified BlueROV2 Heavy (Wu 2018).

// model units (10 cm, website frame) -> body metres; cy = height of the CG in the model
const body = (x, y, z, cy) => [z * 0.1, -x * 0.1, (cy - y) * 0.1];
const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

// lift + drive thruster at every corner; the drive thrusters are turned by `ang`
function eight({ lift, drive, ang, cy, driveFirst }) {
  const out = [];
  for (const [sx, sz] of CORNERS) {
    const a = ang(sx, sz), side = `${sz > 0 ? 'front' : 'rear'}-${sx > 0 ? 'left' : 'right'}`;
    const L = { name: `Lift ${side}`, pos: body(sx * lift[0], lift[1], sz * lift[2], cy), axis: [0, 0, -1] };
    const D = { name: `Drive ${side}`, pos: body(sx * drive[0], drive[1], sz * drive[2], cy), axis: [Math.cos(a), -Math.sin(a), 0] };
    out.push(...(driveFirst ? [D, L] : [L, D]));
  }
  return out.map((t, i) => ({ ...t, preset: 't200-16v', hand: i % 2 ? -1 : 1 }));
}

export const BOTS = {
  duburi: {
    id: 'duburi',
    name: 'Duburi 4.5',
    kind: 'Octagonal hull, 8 × T200, claw, torpedoes, DVL',
    blurb: 'The competition vehicle. Marine 5083 aluminium, brass-ringed windows, full 6-DOF. Steady and precise, built for the torpedo board and the octagon.',
    color: '#35a7d8',
    mass: 26, Bnet: 2.6, dims: [0.54, 0.66, 0.36], zB: 0.034,
    inertia: [0.78, 0.66, 0.98],
    addedMass: [9, 11, 24, 0.25, 0.25, 0.3],
    dampLin: [14, 16, 32, 1.0, 1.0, 0.8],
    dampQuad: [130, 165, 230, 2.4, 2.4, 2.4],
    thrusters: eight({ lift: [2.76, -0.42, 2.18], drive: [1.9, -0.86, 1.76], cy: -1.1, ang: (sx, sz) => sx * sz * (-Math.PI / 4.4) + (sz < 0 ? Math.PI : 0) }),
    spheres: [[0.1, 0, 0, 0.2], [-0.1, 0, 0, 0.2]],
    hull: [[0, 0, 0, 0.245, 0.215, 0.172], [0, 0, -0.045, 0.275, 0.332, 0.085]], // boxes: middle, half sizes. The frame up to its hooks; the thrusters
    gripper: [0.0, 0, 0.183], marker: [-0.11, -0.078, 0.12],
    torpedo: [0.2, 0, 0.088], torpedoTubes: [[0.2, 0.054, 0.088], [0.2, -0.054, 0.088]],
  },
  dubomini: {
    id: 'dubomini',
    name: 'Dubomini 2.0',
    kind: 'Compact partner vehicle, 8 × T200',
    blurb: 'The smaller vehicle that takes the slalom. Same eight thrusters on almost half the weight, so it is quick, agile and easy to overdrive.',
    color: '#ffb547',
    mass: 14.6, Bnet: 1.7, dims: [0.6, 0.46, 0.24], zB: 0.022,
    inertia: [0.24, 0.34, 0.46],
    addedMass: [4.5, 8, 16, 0.1, 0.15, 0.16],
    dampLin: [9, 11, 22, 0.5, 0.6, 0.5],
    dampQuad: [78, 112, 160, 1.1, 1.3, 1.3],
    thrusters: eight({ lift: [1.88, -0.35, 0.85], drive: [1.88, -0.52, 2.75], cy: -0.8, driveFirst: true, ang: (sx, sz) => sx * sz * (-Math.PI / 4) }),
    spheres: [[0.13, 0, 0.02, 0.16], [-0.13, 0, 0.02, 0.16]],
    hull: [[0, 0, 0.01, 0.30, 0.15, 0.115], [0, 0, -0.045, 0.335, 0.246, 0.07]],
    gripper: [-0.02, 0, 0.178], marker: [-0.135, 0, 0.13],
    torpedo: [0.22, 0, 0.1], torpedoTubes: [[0.22, 0.054, 0.1], [0.22, -0.054, 0.1]],
  },
};

export const BOT_ORDER = ['duburi', 'dubomini'];
export const PLAYER_COLORS = ['#35a7d8', '#ffb547', '#f5604f', '#58d08b', '#a78bfa', '#f2e35c', '#ee6fb0', '#e8eef0'];
// the tube the next torpedo leaves from (`left` = torpedoes still on board)
export const torpedoMount = (d, left) => d.torpedoTubes?.[left - 1] ?? d.torpedo;
