// What keeps the picture smooth. No drawing in here, only numbers, so it can be tested
// without a graphics card (tests/governor.test.mjs plays it on imaginary computers).
//
//  pace  how often the screen refreshes; one picture for every refresh, or evenly for every
//        2nd, 3rd...; and steady time steps, so that movement does not tremble
//  fit   from measured costs: how large the picture can be with room to spare
//  hold  while playing: watch the card's own clock and the refreshes that were missed, and
//        move the drawing size a little at a time. Nothing is ever rebuilt for that.

export const GOAL = 0.70; // share of the time between two pictures that the graphics card may be busy
const HOT = 0.94, WARM = 0.78, COOL = 0.50; // without missed refreshes a card may look busier than it is: it slows its clock down when it can
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Governor {
  constructor() {
    this.T = 1000 / 60; // milliseconds between two refreshes of the screen
    this.every = 1; // refreshes for each picture
    this.base = 1; // the same, as chosen by fit()
    this.k = this.want = this.cap = 1; // drawing size now, where it is going, how far it may go
    this.min = 0.5;
    this.gpu = null; // milliseconds the card needs for a picture, smoothed; null: unknown
    this.js = 0; // the same for the script
    this.quiet = true; // nothing is being drawn: a good moment to look at the screen's pace
    this.raw = []; this.last = this.lastRaw = 0; this.debt = 0; this.missed = 0;
    this.rest();
  }
  rest() { this.miss = 0; this.calm = 0; this.since = 0; this.sum = 0; this.tries = 0; this.wait = this.leave = 0; this.slow = 0; this.probe = 0; this.backoff = 8000; }

  // ------------------------------------------------------------------ pace
  /** Call on every refresh with its time stamp. Returns the seconds to move on by, or 0: leave this refresh out. */
  tick(t) {
    const raw = this.lastRaw ? t - this.lastRaw : 0; this.lastRaw = t;
    if (raw > 0.5 && raw < 200) this.learn(raw);
    const every = this.T * this.every;
    if (!this.last) { this.last = t; this.missed = this.debt = 0; this.gap = every; return every / 1000; }
    const d = t - this.last;
    if (d < every - this.T * 0.4) return 0;
    this.last = t; this.gap = d;
    if (d > 400) { this.debt = 0; this.missed = 0; return Math.min(d, 100) / 1000; } // another tab, a dialog
    const n = Math.max(1, Math.round(d / this.T)); this.missed = Math.max(0, n - this.every);
    // the time stamps tremble a little; the screen does not
    let step = Math.abs(d - n * this.T) < this.T * 0.3 ? n * this.T : d; this.debt += d - step;
    const most = 0.12 + Math.max(0, Math.abs(this.debt) - 6) * 0.1, pay = clamp(this.debt * 0.04, -most, most); // a debt that grows is a wrong idea of the screen's pace: the game must not run slower or faster for it
    this.debt -= pay; step += pay;
    return Math.min(step, 100) / 1000;
  }
  // Slow pictures make long gaps between refreshes, never short ones: look at the short ones.
  learn(raw) {
    const R = this.raw; R.push(raw); if (R.length < 32) return;
    const s = R.sort((a, b) => a - b), lo = s[this.quiet ? 16 : 8]; let m = lo, n = 0; for (let i = 0; i < 4; i++) { let sum = 0; n = 0; for (const x of s) if (Math.abs(x - m) < m * 0.22) { sum += x; n++; } m = sum / n; }
    this.raw = []; if (n < 8) return;
    const slower = m > this.T * 1.06, ours = !this.quiet && !(this.gpu !== null && this.gpu < this.T * 0.8 && this.js < this.T * 0.8); // it may be our own doing
    if (m < this.T * 0.94 || (slower && !ours)) { if (this.guess && Math.abs(this.guess - m) < m * 0.05) { this.setRefresh(m); this.guess = 0; } else this.guess = m; } else if (!slower) { this.guess = 0; let sum = 0, c = 0; for (const x of s) { const k = Math.round(x / this.T); if (k > 0 && k < 5) { sum += x; c += k; } } if (c) this.T += (sum / c - this.T) * 0.3; }
  }
  setRefresh(ms) { const I = this.T * this.every; this.T = ms; this.debt = 0; this.every = this.base = Math.max(1, Math.round(Math.min(I, 1000 / 58) / ms)); }
  /** Refreshes for one picture so that it is still 58 a second or more. */
  slowest() { return Math.max(1, Math.floor(1000 / 58 / this.T + 0.02)); }
  get interval() { return this.T * this.every; }

  // ------------------------------------------------------------------ fit
  /** The size at which a picture that takes ms at full size is done in the time GOAL leaves it. share: how much of the work goes with the number of points. */
  size(ms, share, every = this.every, goal = GOAL) { return Math.sqrt(Math.max(0, (goal * every * this.T - ms * (1 - share)) / (ms * share))); }
  /** The fastest pace at which these pictures keep nearly their full size: mostly .85, never below .62 of it. */
  pace(cost, share) {
    const top = this.slowest(); let n = 1; for (; n < top; n++) { const k = cost.map((ms) => this.size(ms, share, n)); if (Math.min(...k) >= 0.62 && k.filter((x) => x >= 0.85).length >= k.length * 0.7) break; }
    return n;
  }
  /**
   * cost: milliseconds at full size for each of the views; min: the smallest size allowed; every: the
   * pace wanted, or nothing: as fast as all of them allow at full size. Returns the size for each view.
   */
  fit(cost, share, min, every = 0) {
    this.min = min;
    let n = every || this.slowest(); if (!every) while (n > 1 && cost.every((ms) => ms <= GOAL * (n - 1) * this.T)) n--;
    // if even the smallest picture is too much for most of them: a slower pace instead of a stumbling one
    const holds = (m) => cost.filter((ms) => this.size(ms, share, m, HOT * 0.97) >= min).length >= cost.length * 0.6;
    while (!holds(n) && (n + 1) * this.T < 1000 / 28) n++;
    this.every = this.base = n; this.rest();
    return cost.map((ms) => clamp(this.size(ms, share), min, 1));
  }
  /** A new shot or a new scene: take its own size at once (a cut hides it). */
  cut(k) { this.k = this.want = this.cap = clamp(k ?? this.cap, this.min, 1); this.gpu = this.gpu === null ? null : GOAL * this.interval * 0.95; this.miss = 0; this.since = this.sum = 0; this.calm = 0; this.probe = 0; }

  // ------------------------------------------------------------------ hold
  /** A finished measurement of the card's clock, in milliseconds. */
  measured(ms) { if (this.gpu !== null && ms > this.gpu * 1.6 && !this.odd) { this.odd = true; return; } this.odd = false; if (ms > 0 && ms < 500) this.gpu = this.gpu === null ? ms : this.gpu + (ms - this.gpu) * 0.22; }
  /** After every picture. js: milliseconds of script in it. */
  hold(js = 0) {
    const I = this.interval, load = this.gpu === null ? null : this.gpu / I; this.js += (js - this.js) * 0.1;
    this.miss = this.miss * 0.965 + (this.missed ? 1 : 0); this.calm = this.missed ? 0 : this.calm + I; this.since++;
    if (this.wait > 0) this.wait -= I; if (this.leave > 0) this.leave -= I;
    if (this.miss > 0.9) this.slow += I; else this.slow = Math.max(0, this.slow - I * 2);
    this.sum += Math.min(this.gap, 100);
    const down = (k) => { this.want = Math.max(this.min, k); this.since = this.sum = 0; if (this.probe) { this.wait = this.backoff; this.backoff = Math.min(120000, this.backoff * 2); this.probe = 0; } };
    if (load !== null) { // the card tells how busy it is
      if (this.since > 6 && (load > HOT || (load > WARM && this.miss > 1.4)) && this.k > this.min + 0.002) down(this.k * Math.max(0.86, Math.sqrt(GOAL / load)));
      else if (this.since > 20 && this.k === this.want) {
        if (this.want < this.cap - 0.002) { if (load < WARM ? this.calm > 1000 : load < HOT - 0.02 && this.calm > 2500 && this.wait <= 0) this.up(); } // back to a size that is known to work
        else if (this.cap < 1 && load < COOL && this.calm > 5000 && this.wait <= 0) this.up(); // room for more than was measured
      }
    } else if (this.since > 24 && this.leave <= 0 && this.miss > (this.probe || this.slow > 1200 ? 1 : 2.5)) { // only the missed refreshes: try smaller, see whether the pictures come faster
      const mean = this.sum / this.since;
      if (!this.tries) { this.from = this.k; this.tries = 1; this.stuck = 0; } else this.stuck = mean > this.mean * 0.97 ? this.stuck + 1 : 0;
      this.mean = mean;
      if (this.stuck > 1) { this.want = this.from; this.tries = 0; this.leave = 30000; this.since = this.sum = 0; } // the size is not the reason
      else if (this.k > this.min + 0.002) down(this.k * 0.92);
    } else if (this.calm > 2500) { this.tries = 0; if (this.wait <= 0 && this.k === this.want && this.want < 1 && this.calm > (this.want < this.cap - 0.002 ? 2500 : 9000)) this.up(); }
    // nothing left to make smaller, or the script is what takes so long: a slower but even pace; and back when there is room again
    const small = this.k <= this.min + 0.003, card = load !== null && load > HOT * 0.97;
    if (this.slow > 2500 && this.miss > 2.2 && (this.every + 1) * this.T < 1000 / 28 && (small || (load !== null && !card))) { this.every++; this.rest(); this.sinceEvery = 0; }
    this.sinceEvery = (this.sinceEvery || 0) + I;
    if (this.every > this.base && this.calm > 8000 && this.sinceEvery > 20000 && this.js < (this.every - 1) * this.T * 0.7 && (load === null || (load * this.every) / (this.every - 1) < 0.85)) { this.every--; this.sinceEvery = 0; this.miss = this.slow = this.calm = 0; }
    // the first measurement was far too high (something else kept the card busy): back to a picture for every refresh
    else if (this.every > 1 && this.every === this.base && this.interval > 1000 / 58 && this.k > 0.97 && load !== null && this.calm > 8000 && this.sinceEvery > 12000 && (load * this.every) / (this.every - 1) < GOAL && this.js < (this.every - 1) * this.T * 0.7) { this.every--; this.base = this.every; this.sinceEvery = 0; this.miss = this.slow = this.calm = 0; }
    // small steps: down within a few pictures, up over a second or two
    const d = this.want - this.k; this.k = Math.abs(d) < 0.0006 ? this.want : this.k + clamp(d, -0.022 * this.k, 0.004 * this.k);
    return this.k;
  }
  up() { const above = this.want >= this.cap - 0.002, f = this.gpu !== null && this.gpu < this.interval * 0.38 ? 1.14 : 1.05; if (above) this.cap = Math.min(1, this.cap * f); this.probe = this.want; this.want = Math.min(this.cap, this.want * f); this.since = this.sum = 0; this.calm = 0; }
}

/** The graphics card's own stopwatch (EXT_disjoint_timer_query_webgl2; Chrome and Edge have it). */
export class CardClock {
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.free = []; this.open = []; this.now = null; }
  get works() { return !!this.ext && !this.broken; }
  start(tag = null) { if (!this.works || this.now || this.open.length > 90) return; const q = this.free.pop() || this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.now = { q, tag }; }
  stop() { if (!this.now) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.open.push(this.now); this.now = null; }
  /** Hands out the finished measurements: fn(milliseconds, tag). */
  read(fn) {
    if (!this.works) return; const { gl, open } = this;
    while (open.length && gl.getQueryParameter(open[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const { q, tag } = open.shift(), bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.free.push(q);
      if (!bad) fn(ms, tag); this.stuck = 0;
    }
    if (open.length > 8 && (this.stuck = (this.stuck || 0) + 1) > 240) this.broken = true; // it never answers
  }
  dispose() { for (const o of this.open) this.gl.deleteQuery(o.q); for (const q of this.free) this.gl.deleteQuery(q); this.open = []; this.free = []; }
}
