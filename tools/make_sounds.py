"""Renders the game's recordings-quality sound loops into assets/sounds/.

Thrusters: a T200 heard through water by a camera on the hull. Published
measurements put motor noise above propeller noise (MIT thesis 1721.1/152736),
so the model leads with the motor: 7 pole pairs, six-step commutation (42 pulses
a turn) with its sidebands, ringing in the hull plates, then the three-blade
pass, wash noise that breathes at the blade rate, and cavitation near full speed.
Eight thrusters never run at one speed, so eight slightly different ones are
mixed: that beating is what makes a real vehicle sound alive.

Every loop is exactly periodic over LOOP seconds and padded on both sides, so
any codec can be used and the game loops the middle.
To use your own recording: replace thruster-<rpm>.mp3 (same length layout:
0.25 s lead-in, 4 s loop, 0.25 s tail) and run `npm run build`.
"""
import numpy as np, subprocess, os, sys
from scipy.signal import butter, sosfilt, sosfiltfilt, lfilter, fftconvolve
SR, LOOP, PAD = 44100, 4.0, 0.25
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sounds'); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(45)

def save(name, x, rate='112k', peak=0.9):
    x = np.asarray(x, float); x = x / (np.abs(x).max() + 1e-9) * peak
    ch = 1 if x.ndim == 1 else 2
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-b:a', rate, os.path.join(OUT, name + '.mp3')], stdin=subprocess.PIPE)
    p.communicate(x.astype('<f4').tobytes())
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)

N = int(SR * LOOP); t = np.arange(N) / SR; f = np.fft.rfftfreq(N, 1 / SR)
def shaped_noise(mag):  # periodic noise with a given spectrum
    return np.fft.irfft(mag * np.exp(2j * np.pi * rng.random(len(f))) * np.sqrt(N), N)
def ring(f0, q, g): return g / (1 + (q * (f / f0 - f0 / np.maximum(f, 1))) ** 2)
# what the hull, the ducts and the mounting plates do to everything that shakes them
hull = 0.16 + ring(205, 3, .55) + ring(430, 5, .75) + ring(790, 7, .8) + ring(1240, 9, .7) + ring(1910, 10, .5) + ring(2850, 12, .32) + ring(4300, 9, .14)
hull *= 1 / (1 + (f / 5200) ** 4) * (1 - np.exp(-(f / 70) ** 2))
HULL = lambda fr: np.interp(fr, f, hull)

def thruster(rpm):
    drive = rpm / 3500; rps = rpm / 60; out = np.zeros(N)
    for i in range(8):
        r = rps * (1 + rng.normal(0, .010)); r = round(r * LOOP) / LOOP
        # slow periodic speed hunting of the controller
        wob = sum(rng.normal(0, .0011 / k) * np.sin(2 * np.pi * k * t / LOOP * m + rng.random() * 6.28) for k, m in ((1, 1), (2, 3), (3, 7)))
        th = 2 * np.pi * (r * t + np.cumsum(wob - wob.mean()) / SR * r)
        gain = rng.uniform(.6, 1); s = np.zeros(N)
        lines = {1: .10, 2: .05, 3: .34, 6: .20, 9: .10, 12: .06, 7: .16, 14: .30, 21: .10, 28: .16, 35: .07, 39: .09, 42: .62, 45: .10, 49: .10, 56: .11, 70: .06, 84: .30, 81: .05, 87: .05, 126: .13, 168: .06}
        for k, a in lines.items():
            fr = k * r
            if fr > 9000: continue
            am = 1 + .22 * np.sin(th * (1 if k % 3 else 3) + rng.random() * 6.28)
            s += a * HULL(fr) * am * np.sin(k * th + rng.random() * 6.28) * (.55 + .45 * drive if k < 14 else 1)
        # brush of the bearings: noise gated by each turn
        s += .05 * shaped_noise(hull * np.exp(-((f - 2600) / 1500) ** 2)) * (1 + .7 * np.sin(th + rng.random() * 6.28))
        # wash: broadband flow noise breathing at the blade rate
        w = shaped_noise((1 / (1 + (f / (160 + 330 * drive)) ** 1.55)) * (1 - np.exp(-(f / 90) ** 2)))
        blade = 1 + (.30 + .25 * drive) * np.sin(3 * th + rng.random() * 6.28) + .14 * np.sin(6 * th + rng.random() * 6.28)
        s += w * blade * .19 * drive ** 1.35
        if rpm > 2500:  # cavitation: tiny collapses, most of them once per blade
            c = np.zeros(N); n = int(LOOP * 520 * (drive - .66) / .34); ph = rng.random(n); idx = (np.floor(rng.random(n) * r * 3 * LOOP) + rng.normal(0, .07, n)) / (r * 3 * LOOP) * N
            np.add.at(c, np.mod(idx, N).astype(int), rng.exponential(1, n) * np.sign(ph - .5))
            k = np.exp(-np.arange(400) / 34) * np.sin(np.arange(400) * .62); c = np.fft.irfft(np.fft.rfft(c) * np.fft.rfft(k, N), N); s += c * .10
        out += s * gain
    # slow gusts in the mix, still periodic
    out *= 1 + .06 * np.sin(2 * np.pi * t / LOOP + 1) + .05 * np.sin(2 * np.pi * 3 * t / LOOP)
    return out / 2.6
def padded(x): p = int(PAD * SR); return np.concatenate([x[-p:], x, x[:p]])
levels = [700, 1300, 2000, 2700, 3400]
loops = [thruster(r) for r in levels]
for r, x in zip(levels, loops): save(f'thruster-{r}', padded(x) / 1, peak=.85)

# ---------------------------------------------------------------- water
def bubble(fr, dur, xi=.12):  # van den Doel: a rising, decaying ring of one air bubble
    n = int(dur * SR); tt = np.arange(n) / SR; d = .13 * fr / 90 + .0072 * fr ** 1.5 / 90
    return np.exp(-d * tt) * np.sin(2 * np.pi * (fr * tt + .5 * fr * xi * d * tt * tt)) * np.minimum(1, tt / .0012)
def scatter(x, at, s, g):
    i = int(at * SR); n = min(len(s), len(x) - i)
    if n > 0: x[i:i + n] += s[:n] * g
def splash(dur=3.2, size=1.0, seed=1):
    global rng; rng = np.random.default_rng(seed); n = int(dur * SR); x = np.zeros(n); tt = np.arange(n) / SR
    slap = bp(rng.normal(0, 1, n), 180, 5200) * np.exp(-tt / .035) * (1 - np.exp(-tt / .0015)) * 1.5                # contact
    sheet = bp(rng.normal(0, 1, n), 900, 9000) * (1 - np.exp(-tt / .03)) * np.exp(-tt / (.26 * size)) * .75          # the crown tearing up
    body = lp(rng.normal(0, 1, n), 260) * np.exp(-tt / .11) * 3.2 + np.sin(2 * np.pi * (78 * tt - 40 * tt ** 2)) * np.exp(-tt / .12) * .55
    x += slap + sheet + body
    for _ in range(int(420 * size)):                                                                                # drops falling back
        at = .16 + rng.gamma(2.2, .2) * size
        fr = np.exp(rng.uniform(np.log(900), np.log(6500))); scatter(x, at, bubble(fr, .05, .25), rng.exponential(.10))
        scatter(x, at, bp(rng.normal(0, 1, 500), 2500, 12000) * np.exp(-np.arange(500) / 50), rng.exponential(.10))
    for _ in range(int(130 * size)):                                                                                # air dragged under, gurgling up
        at = .05 + rng.gamma(1.9, .24) * size; fr = np.exp(rng.uniform(np.log(140), np.log(1500))); scatter(x, at, bubble(fr, .16), rng.exponential(.34) * (400 / fr) ** .25)
    return x * np.minimum(1, (dur - tt) / .4)
save('splash-big', splash(3.4, 1.25, 3)); save('splash-small', splash(1.8, .5, 8))
rng = np.random.default_rng(12)
def bubbles(dur, rate, lo, hi):
    x = np.zeros(int(dur * SR))
    for _ in range(int(dur * rate)): fr = np.exp(rng.uniform(np.log(lo), np.log(hi))); scatter(x, rng.random() * dur * .93, bubble(fr, .14), rng.exponential(.3) * (500 / fr) ** .3)
    return x
b = bubbles(3.0, 95, 220, 2600); e = np.arange(len(b)) / SR; save('plunge', lp(b, 3400) * np.exp(-e / .9) + lp(rng.normal(0, 1, len(b)), 420) * np.exp(-e / .4) * 1.4)
def wrap(x, n):  # fold the tail back on the start: a seamless loop
    y = x[:n].copy(); y[:len(x) - n] += x[n:]; return y
p = N
lap = np.zeros(p + SR); 
for _ in range(150): fr = np.exp(rng.uniform(np.log(260), np.log(1900))); scatter(lap, rng.random() * LOOP, bubble(fr, .12), rng.exponential(.12))
slow = 1 + .5 * np.sin(2 * np.pi * t / LOOP * 2) + .3 * np.sin(2 * np.pi * 5 * t / LOOP + 2)
save('pool-air', padded(wrap(lap, p) + shaped_noise(np.exp(-((np.log(np.maximum(f, 1)) - np.log(1300)) / .9) ** 2)) * .022 * slow), '80k')
save('pool-under', padded(shaped_noise(1 / (1 + (f / 110) ** 1.5) * (1 - np.exp(-(f / 35) ** 2))) * .3 * (1 + .2 * np.sin(2 * np.pi * t / LOOP))), '64k')

# ---------------------------------------------------------------- people: applause and footsteps
rng = np.random.default_rng(5); T = 5.5; n = int(T * SR); m = int(.035 * SR); tt = np.arange(m) / SR; clap = np.zeros((n, 2))
for person in range(48):  # cupped hands ring at two pitches, plus the slap itself
    rate = rng.normal(3.9, .45); at = rng.uniform(0, .8) * rng.random(); a = rng.uniform(650, 1500); b2 = a * rng.uniform(1.7, 2.4); d = rng.uniform(.0035, .007); pan = rng.random(); g = rng.uniform(.35, 1) ** 1.5; end = T - rng.uniform(.5, 2.6); cut = rng.uniform(3500, 9000)
    while at < end:
        e = rng.normal(0, 1, m + 300); y = bp(e, a * .75, a * 1.35)[300:] * np.exp(-tt / d) + bp(e, b2 * .7, b2 * 1.4)[300:] * np.exp(-tt / (d * .7)) * .8 + e[300:] * np.exp(-tt / .0012) * .25
        i = int(at * SR); q = min(m, n - i); y = lp(y, cut, 1)[:q] * g * rng.uniform(.65, 1) * min(1, (end - at) / .9 + .15) * min(1, at / .5 + .35); clap[i:i + q, 0] += y * np.sqrt(1 - pan); clap[i:i + q, 1] += y * np.sqrt(pan); at += max(.12, rng.normal(1, .07) / rate)
h = int(1.2 * SR); tt = np.arange(h) / SR; ir = np.zeros((h, 2))
for lo, hi, r in ((200, 900, 1.2), (900, 3000, .96), (3000, 8000, .6)): ir += np.stack([bp(rng.normal(0, 1, h), lo, hi) for _ in (0, 1)], 1) * np.exp(-6.9 * tt / r)[:, None]
w = np.stack([fftconvolve(clap[:, c], ir[:, c])[:n] for c in (0, 1)], 1); save('applause', (clap + w * np.sqrt((clap ** 2).mean() / (w ** 2).mean()) * .9) * np.minimum(1, (T - np.arange(n) / SR) / .35)[:, None], '96k')
st = np.zeros(int(.3 * SR)); tt = np.arange(len(st)) / SR; st += lp(rng.normal(0, 1, len(st)), 420) * np.exp(-tt / .022) * 1.6 + bp(rng.normal(0, 1, len(st)), 700, 4200) * np.exp(-np.abs(tt - .012) / .012) * .35 + bp(rng.normal(0, 1, len(st)), 1500, 6000) * np.exp(-np.abs(tt - .11) / .03) * .10; save('step', st, '64k')
print({n: os.path.getsize(os.path.join(OUT, n)) // 1024 for n in sorted(os.listdir(OUT))})
if len(sys.argv) > 1:
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    fig, ax = plt.subplots(2, 5, figsize=(20, 7))
    for a, r, x in zip(ax[0], levels, loops): a.specgram(x, 4096, SR, noverlap=3000, vmin=-150, vmax=-50); a.set_ylim(0, 6000); a.set_title(f'{r} rpm')
    for a, (n, x) in zip(ax[1], dict(splash=splash(3.4, 1.25, 3), plunge=b, clap=clap[:, 0], step=st).items()): a.specgram(x / np.abs(x).max(), 1024, SR, noverlap=768, vmin=-140, vmax=-40); a.set_ylim(0, 10000); a.set_title(n)
    plt.tight_layout(); plt.savefig(sys.argv[1], dpi=60)
