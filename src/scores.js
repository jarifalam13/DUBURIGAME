// The leaderboard: every finished run of everyone who plays in this browser.
// Kept in localStorage; where that is refused, it lasts until the page closes.

const KEY = 'life-as-duburi-3-scores', MAX = 400;
let runs = null;

const clean = (r) => r && Number.isFinite(r.points) && r.points >= 0 && typeof r.name === 'string' && Number.isFinite(r.when);
export function allRuns() {
  if (!runs) { try { runs = JSON.parse(localStorage.getItem(KEY)); } catch { /* none, or refused */ } runs = Array.isArray(runs) ? runs.filter(clean) : []; }
  return runs;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(runs)); } catch { /* only for this visit */ } }

// more points first; the same points in less time first; then the older run
const order = (a, b) => b.points - a.points || (a.time || 0) - (b.time || 0) || a.when - b.when || (a.id > b.id ? 1 : -1);
/** Runs of people (or of the autopilot), best first, each with its rank. */
export function ranking(cpu = false) { return allRuns().filter((r) => !!r.cpu === cpu).sort(order).map((r, i) => ({ ...r, rank: i + 1 })); }
/** The run that ended last. */
export function lastRun(cpu = false) { const l = ranking(cpu); return l.reduce((a, r) => (!a || r.when > a.when || (r.when === a.when && r.seq > a.seq) ? r : a), null); }

let seq = 0;
/** Add a finished run: { name, bot, points, time, scores, scenario, depth, minutes, reason, cpu }. Returns it with its rank. */
export function addRun(run, when = Date.now()) {
  const r = { ...run, when, seq: seq++, id: `${when.toString(36)}-${Math.random().toString(36).slice(2, 7)}` };
  allRuns().push(r);
  if (runs.length > MAX) { // drop the lowest, never the one just finished
    const out = runs.filter((x) => x !== r && !!x.cpu === !!r.cpu).sort(order).pop() || runs[0]; runs.splice(runs.indexOf(out), 1);
  }
  save();
  return ranking(!!r.cpu).find((x) => x.id === r.id);
}
export function clearRuns() { runs = []; save(); }
/** For tests: forget what was read from the browser. */
export function forget() { runs = null; }
