// Plays the rendered loops from assets/sounds: thrusters are blended between
// five speeds the way racing games blend engine recordings, everything else is
// a one-shot. Sound (audio.js) falls back to its live synthesis until these are
// decoded.
import t700 from '../../assets/sounds/thruster-700.mp3';
import t1300 from '../../assets/sounds/thruster-1300.mp3';
import t2000 from '../../assets/sounds/thruster-2000.mp3';
import t2700 from '../../assets/sounds/thruster-2700.mp3';
import t3400 from '../../assets/sounds/thruster-3400.mp3';
import splashBig from '../../assets/sounds/splash-big.mp3';
import splashSmall from '../../assets/sounds/splash-small.mp3';
import plunge from '../../assets/sounds/plunge.mp3';
import poolAir from '../../assets/sounds/pool-air.mp3';
import poolUnder from '../../assets/sounds/pool-under.mp3';
import applause from '../../assets/sounds/applause.mp3';
import step from '../../assets/sounds/step.mp3';
import music from '../../assets/sounds/music.mp3';

import { bytes } from '../files.js';

const LEVELS = [700, 1300, 2000, 2700, 3400], PAD = 0.25;
const FILES = { t700, t1300, t2000, t2700, t3400, splashBig, splashSmall, plunge, poolAir, poolUnder, applause, step, music };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Samples {
  constructor(ctx, out) {
    this.ctx = ctx; this.buf = {}; this.ready = false; this.voices = []; this.loops = {};
    // everything a thruster makes passes one filter: open under water, dull through the surface
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 6500;
    this.bus = ctx.createGain(); this.bus.connect(this.lp); this.lp.connect(out);
    this.airLP = ctx.createBiquadFilter(); this.airLP.type = 'lowpass'; this.airLP.frequency.value = 18000; this.airLP.connect(out);
    this.air = ctx.createGain(); this.air.connect(this.airLP);
    // the music goes straight out: neither the water nor the limiter of the effects may touch it
    this.tune = ctx.createGain(); this.tune.gain.value = 0.6; this.tune.connect(ctx.destination);
    Promise.all(Object.entries(FILES).map(async ([k, url]) => {
      this.buf[k] = await ctx.decodeAudioData((await bytes(url)).slice().buffer);
    })).then(() => { this.ready = true; }).catch((e) => console.warn('sound files not decoded, using live synthesis', e));
  }
  tgt(p, v, tau = 0.08) { p.setTargetAtTime(v, this.ctx.currentTime, tau); }
  loop(key, out) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), b = this.buf[key];
    s.buffer = b; s.loop = true;
    // mp3 decoders may add a little lead-in; the content is periodic, so any window of the loop length is seamless
    const L = 4; s.loopStart = PAD * 0.6; s.loopEnd = PAD * 0.6 + L;
    g.gain.value = 0; s.connect(g); g.connect(out); s.start(0, s.loopStart + Math.random() * (L - 0.1));
    return { s, g };
  }
  voice(i) {
    if (!this.voices[i]) {
      const pan = this.ctx.createStereoPanner(); pan.connect(this.bus);
      this.voices[i] = { pan, L: LEVELS.map((l) => this.loop(`t${l}`, pan)), rpm: 0 };
    }
    return this.voices[i];
  }
  thrusters(vehicles, paused, under) {
    this.tgt(this.lp.frequency, under ? 6500 : 700, 0.1);
    const own = vehicles.filter((v) => !(v.dist > 0.05)).length || 1;
    for (let i = 0; i < 4; i++) {
      const v = vehicles[i];
      if (!v && !this.voices[i]) continue;
      const V = this.voice(i);
      let e = 0, w = 0, mx = 0;
      if (v && !paused) for (const n of v.n) { const a = Math.abs(n), p = a ** 1.5; e += p; w += p * a; mx = Math.max(mx, a); }
      const mean = e > 1e-5 ? w / e : 0, rpm = mean * (v?.maxRpm || 3500);
      const near = v ? (v.dist > 0.05 ? 0.5 / (1 + v.dist * v.dist * 0.09) : 1 / Math.sqrt(own)) : 0;
      const g = rpm > 90 ? near * (under ? 0.85 : 0.35) * (0.10 + 0.9 * Math.min(1, e / 3.2) ** 0.7) * clamp((rpm - 90) / 350, 0, 1) : 0;
      this.tgt(V.pan.pan, clamp(v?.pan || 0, -0.9, 0.9));
      V.L.forEach((q, k) => {
        const l = LEVELS[k], a = LEVELS[k - 1] ?? 0, b = LEVELS[k + 1] ?? 9999;
        let x = rpm <= l ? (k === 0 ? 1 : (rpm - a) / (l - a)) : (k === 4 ? 1 : (b - rpm) / (b - l));
        x = Math.sin(clamp(x, 0, 1) * Math.PI / 2);
        this.tgt(q.g.gain, g * x, 0.07);
        this.tgt(q.s.playbackRate, clamp(rpm / l, 0.45, 1.6), 0.09);
      });
    }
  }
  play(key, { gain = 1, rate = 1, pan = 0, air = true } = {}) {
    if (!this.ready) return null;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
    s.buffer = this.buf[key]; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan;
    s.connect(g); g.connect(p); p.connect(air ? this.air : this.bus); s.start();
    return { stop: (t = 0.3) => { this.tgt(g.gain, 0, t / 3); s.stop(this.ctx.currentTime + t); } };
  }
  // The opening's music from a given second on. `now` is the second being heard:
  // the picture follows it, so the splash stays on the beat.
  music(from = 0) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), at = c.currentTime + 0.03;
    s.buffer = this.buf.music; s.connect(g); g.connect(this.tune);
    g.gain.setValueAtTime(from > 0 ? 0 : 1, at); if (from > 0) g.gain.linearRampToValueAtTime(1, at + 0.15);
    s.start(at, from);
    return { now: () => (c.state === 'running' ? c.currentTime - at - (c.outputLatency || 0) + from : null), stop: (t) => { this.tgt(g.gain, 0, t / 4); s.stop(c.currentTime + t); } };
  }
  // background beds: how loud the hall and the water are right now
  beds({ under, music }) {
    if (!this.ready) return;
    this.tgt(this.airLP.frequency, under ? 480 : 18000, 0.1); this.tgt(this.air.gain, under ? 0.4 : 1, 0.1);
    for (const [k, v] of [['poolAir', under ? 0 : music ? 0.2 : 0.5], ['poolUnder', !under ? 0 : music ? 0.25 : 0.5]]) {
      const l = (this.loops[k] ??= this.loop(k, k === 'poolUnder' ? this.bus : this.air));
      this.tgt(l.g.gain, v, 0.18);
    }
  }
}
