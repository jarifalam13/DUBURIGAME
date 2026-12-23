// The competition pool, in three kinds of light. The water is the same fresh
// water each time (temperature and salinity go through EOS-80 for the density),
// so a score counts the same whatever the hour; only the look changes.

import { ROBOSUB_DEPTH } from './course.js';

const POOL = {
  env: { temperature: 26, salinity: 0, current: [0, 0, 0], turbulence: { sigma: 0, tau: 2 }, waves: { amplitude: 0.01, period: 2.2, direction: 30 }, visibility: 40 },
  depth: ROBOSUB_DEPTH,
  pool: { length: 50, width: 25, style: 'tiles' },
};

export const SCENARIOS = {
  day: { id: 'day', name: 'Midday', blurb: 'High sun through the glass roof, sharp caustics on the floor.', ...POOL },
  evening: { id: 'evening', name: 'Evening', blurb: 'The last practice slot. Low sun through the glass, long shafts of light, the pool lamps coming on.', ...POOL },
  night: { id: 'night', name: 'Night run', blurb: 'Overnight testing. Pool lamps along the walls and the headlights on your vehicle.', ...POOL },
};

export const SCENARIO_ORDER = ['day', 'evening', 'night'];
export const DEPTH_CHOICES = [ROBOSUB_DEPTH, 4, 7];

export function waterDepth(id, override = 0) { return override > 0 ? override : (SCENARIOS[id] ?? SCENARIOS.day).depth; }
export function environmentConfig(id, depth = 0) {
  const s = SCENARIOS[id] ?? SCENARIOS.day;
  return { ...s.env, pool: { ...s.pool, depth: waterDepth(id, depth), floor: 'flat', freeboard: 0.3 } };
}
