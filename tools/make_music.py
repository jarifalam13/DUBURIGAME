"""The music of the opening: 120 beats a minute, D minor, written for this scene.

    0:00  harp, low strings            the hall
    0:04  strings start, a horn        the judge on his way round the pool
    0:08  the theme, at half speed     the team
    0:12  thin and ticking             a look at the vehicle; at 0:15.5 the judge nods
    0:16  drums and brass build up     the vehicle goes down
    0:19.5  half a second of nothing   the hands let go
    0:20  the theme, everybody         SPLASH, the team, and at 0:23.5 the judge: go
    0:24  as if heard under water      the camera goes under, then it opens up again
    0:30  last chord                   the match begins; it rings out until 0:34

Played with real recordings, both CC0 (public domain):
    VSCO 2 Community Edition   https://github.com/sgossner/VSCO-2-CE
    Virtuosity Drums           https://github.com/sfzinstruments/virtuosity_drums
The bass, the pad and the sound effects between the instruments are computed here.

    python3 tools/make_music.py <folder with both repositories>      -> assets/sounds/music.mp3
"""
import glob, os, re, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt, sosfiltfilt

SRC = sys.argv[1].rstrip('/') + '/'; V = SRC + 'VSCO-2-CE/'; D = SRC + 'virtuosity_drums/Samples/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sounds', 'music.mp3')
SR = 44100; BEAT = .5; LEN = 34.5; n = int(LEN * SR); T = np.arange(n) / SR; rng = np.random.default_rng(3)
NAME = {k: i for i, k in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}

# ------------------------------------------------------------------ instruments
def load(f):
    x, sr = sf.read(f, always_2d=True, dtype='float64'); x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, 1)
    if sr != SR: x = resample_poly(x, SR, sr, axis=0)
    e = np.abs(x).max(1); k = int(.003 * SR); e = np.convolve(e, np.ones(k) / k, 'same'); a = max(0, int(np.argmax(e > .06 * e.max())) - int(.004 * SR)); return x[a:]
def filt(x, f, kind='low', o=2): return sosfilt(butter(o, f, kind, fs=SR, output='sos'), x, axis=0)
class Inst:
    def __init__(s, pattern, up=2):  # these recordings call middle C "C3"
        s.by = {}
        for f in sorted(glob.glob(V + pattern)):
            m = re.search(r'_([A-G]#?)(-?\d)(?:_|\.)', os.path.basename(f)); s.by.setdefault(NAME[m[1]] + 12 * (int(m[2]) + up), []).append(f)
        s.cache, s.turn = {}, 0
        assert s.by, pattern
    def note(s, p, dur, vel=1., rel=.2, attack=0.):
        q = min(s.by, key=lambda k: (abs(k - p), k)); s.turn += 1; f = s.by[q][s.turn % len(s.by[q])]
        if f not in s.cache: x = load(f); s.cache[f] = resample_poly(x / (np.sqrt((x[:int(1.2 * SR)] ** 2).mean()) + 1e-9) * .12, 2, 1, axis=0)
        x = s.cache[f]; r = 2 ** ((p - q) / 12) * 2; m = min(int((dur + rel) * SR), int((len(x) - 2) / r)); i = np.arange(m) * r; y = np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
        t = np.arange(m) / SR; g = np.where(t < dur, 1, np.exp(-(t - dur) / (rel / 4))); g *= np.minimum(1, (m - np.arange(m)) / 400)
        if attack: g *= np.minimum(1, t / attack) ** .7
        if vel < .95: y = filt(y, 900 + 13000 * vel ** 1.6, 'low', 1)   # softer playing is darker
        return y * (g * vel ** 1.3)[:, None]
class Hits:
    def __init__(s, *patterns, base=V):
        s.f = [f for p in patterns for f in sorted(glob.glob(base + p))]; s.cache = {}; s.turn = 0; assert s.f, patterns
    def hit(s, vel=1., tune=0., length=None):
        s.turn += 1; f = s.f[s.turn % len(s.f)]
        if f not in s.cache: x = load(f); s.cache[f] = x / np.abs(x).max()
        x = s.cache[f]
        if tune: r = 2 ** (tune / 12); i = np.arange(int((len(x) - 1) / r)) * r; x = np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
        if length: m = min(len(x), int(length * SR)); x = x[:m] * np.minimum(1, (m - np.arange(m)) / (.25 * m))[:, None]
        return x * vel
def kit(kind, name):  # the drum kit's microphones, mixed
    return [(D + f'{m}/{kind}/{m}_{name}.flac', g) for m, g in (('mid', .55), ('oh', .5), ('room', .55), ('kickmic', .8 if kind == 'kick' else 0), ('snaremic', .7 if kind == 'snare' else 0)) if g]
KC = {}
def drum(kind, name, vel=1.):
    if name not in KC:
        L = [(load_raw(f), g) for f, g in kit(kind, name) if os.path.exists(f)]; m = max(len(x) for x, _ in L); y = np.zeros((m, 2))
        for x, g in L: y[:len(x)] += x / np.abs(x).max() * g
        e = np.abs(y).max(1); a = max(0, int(np.argmax(e > .08 * e.max())) - 100); KC[name] = y[a:] / np.abs(y).max()
    return KC[name] * vel
def load_raw(f): x, sr = sf.read(f, always_2d=True, dtype='float64'); x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, 1); return resample_poly(x, SR, sr, axis=0) if sr != SR else x

vln_s, vla_s, vc_s = Inst('Strings/Violin Section/Spic/*_v2_*.wav'), Inst('Strings/Viola Section/spic/*_v2_*.wav'), Inst('Strings/Cello Section/spic/*_v2_*.wav')
vln, vla, vc, cb = Inst('Strings/Violin Section/susVib/*_v2.wav'), Inst('Strings/Viola Section/susvib/*_v[23]*.wav'), Inst('Strings/Cello Section/susvib/*_v3_1.wav'), Inst('Strings/Solo Contrabass/SusVib/*_v3_*.wav')
trem, harp = Inst('Strings/Violin Section/Trem/*_v2.wav'), Inst('Strings/Harp/*.wav', 1)
horn, horn_s, tbn, tbn_s, tuba, tpt = Inst('Brass/F Horn/sus/*_v[34]_1.wav'), Inst('Brass/F Horn/stac/*_v3_*.wav'), Inst('Brass/Tenor Trombone/sus/*_v3_1.wav'), Inst('Brass/Tenor Trombone/stac/*_v3*.wav'), Inst('Brass/Tuba/sus/*_v3_*.wav'), Inst('Brass/Trumpet/sus/*_v3_*.wav')
giant = Hits('VSCO 1 Percussion/drums/other/ethnic/giant/mallet/*_ff_*.wav', 'VSCO 1 Percussion/drums/other/ethnic/giant/sticks/*_ff_*.wav', 'VSCO 1 Percussion/drums/other/ethnic/giant/hand/*_ff_*.wav')
bass_drum, crash, gong = Hits('VSCO 1 Percussion/drums/bass/bdrum_fff_*.wav'), Hits('VSCO 1 Percussion/varMetal/Cymbals/clash/crash_hit_fff_loose*.wav'), Hits('VSCO 1 Percussion/varMetal/Gong/*.wav')
timp = {}
for f in sorted(glob.glob(V + 'Percussion/Timpani/Timpani*_Hit_v[34]_*.wav')): timp.setdefault(re.search(r'Timpani(\d)', os.path.basename(f))[1], []).append(f)
def pitch_of(x):
    w = x[int(.15 * SR):int(.15 * SR) + 32768].mean(1); w = w * np.hanning(len(w)); s = np.abs(np.fft.rfft(w, 1 << 18)); fr = np.fft.rfftfreq(1 << 18, 1 / SR); k = (fr > 60) & (fr < 230); return 69 + 12 * np.log2(fr[k][np.argmax(s[k])] / 440)
TM = {k: (pitch_of(load(v[-1])), Hits(*[f[len(V):] for f in v])) for k, v in timp.items()}
def kettle(p, vel=1., length=None): q, h = min(TM.values(), key=lambda a: abs(a[0] - p)); return h.hit(vel, p - q, length)

# ------------------------------------------------------------------ mixing desk
KEYS = ('short', 'long', 'brass', 'low', 'kit', 'cym', 'harp', 'synth', 'sub', 'fx')
# The opening lasts 50 seconds, the score 30. Its parts in the order they are played, in beats of
# the score; a part may leave out some of the desks, so that no repeat sounds like the first time.
#        from, to, plays at, without
PLAN = [(0, 16, 0, ()),
        (16, 24, 16, ()),                                      # the team walks in
        (24, 32, 24, ('brass', 'kit', 'fx', 'cym')),           # the talk: strings and harp
        (16, 24, 32, ('brass', 'low', 'kit', 'cym', 'short')),  # held notes only
        (24, 32, 40, ('fx',)),                                 # the thrusters: the ticking part
        (16, 24, 48, ('low',)),                                # to their places
        (24, 32, 56, ()),                                      # a look at the vehicle
        (32, 40, 64, ()),                                      # lowered by hand, a breath
        (40, 48, 72, ()),                                      # the splash
        (40, 48, 80, ()),                                      # it floats, they clap
        (48, 60, 88, ())]                                      # under water
LONG = 54.5; N = int(LONG * SR); BIG = {k: np.zeros((N, 2)) for k in KEYS}
def put(bus, x, beat, gain=1., pan=0., human=.004):
    y = None
    for a, b, to, off in PLAN:
        if not a - 1e-6 <= beat < b - 1e-6 and not (b == 60 and beat >= 60) or bus in off: continue
        if to == 80 and beat == 40 and bus in ('cym', 'low'): continue  # one splash, not two
        y = x * gain * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414 if y is None else y
        i = max(0, int(((beat - a + to) * BEAT + rng.normal(0, human)) * SR)); m = min(len(y), N - i)
        if m > 0: BIG[bus][i:i + m] += y[:m]
def swell(beat0, beat1, a, b, power=1.5):  # a gain curve over a stretch of the piece
    return lambda b_: a + (b - a) * np.clip((b_ - beat0) / (beat1 - beat0), 0, 1) ** power

# in beats: where each part of the picture begins (src/cutscene.js has the same places in seconds)
WALK, TEAM, CHECK, BUILD, GAP, DROP, DIVE, LAST = 8, 16, 24, 32, 39, 40, 48, 60
# chords: (first beat, last beat, bass note, notes)
Dm, Bb, F, C, Gm, Bb2 = (62, 65, 69), (58, 62, 65), (60, 65, 69), (60, 64, 67), (58, 62, 67), (62, 65, 70)
CH = [(0, 4, 38, Dm), (4, 8, 34, Bb), (8, 12, 41, F), (12, 16, 36, C), (16, 20, 38, Dm), (20, 24, 34, Bb), (24, 28, 41, F), (28, 32, 36, C), (32, 36, 43, Gm), (36, 37.5, 45, (57, 62, 64)), (37.5, 39, 45, (57, 61, 64)),
      (40, 42, 38, Dm), (42, 44, 34, Bb2), (44, 46, 41, F), (46, 48, 36, C), (48, 50, 38, Dm), (50, 52, 34, Bb2), (52, 54, 41, F), (54, 56, 36, C), (56, 58, 34, Bb2), (58, 60, 36, C), (60, 65, 38, (62, 66, 69))]
chord = lambda b: next((c for c in CH if c[0] <= b < c[1]), None)
line = lambda b, *pts: float(np.interp(b, *zip(*pts)))

# --- the hall: harp, low strings, a far drum
A = [62, 69, 74, 76, 77, 76, 74, 69, 58, 65, 70, 74, 77, 76, 74, 72]
short = lambda p: p in (76, 72)  # the neighbour note is damped, so it never rubs against the F that keeps ringing
for i, p in enumerate(A): put('harp', harp.note(p, .3 if short(p) else 1.5, .55 + .12 * (i % 4 == 0), .35 if short(p) else .9), i * .5, .95, -.25 + .5 * ((i * 5) % 7) / 6); put('harp', harp.note(p + 12, .25 if short(p) else .9, .35, .3 if short(p) else .6), i * .5 + .25, .35, .35 - .5 * (i % 3) / 2)
for b, p in ((0, 38), (4, 34)): put('harp', harp.note(p, 1.9, .7, .6), b, 1.0); put('harp', harp.note(p + 12, 1.9, .6, .6), b, .6)
put('low', bass_drum.hit(.55), 0, .8); put('low', bass_drum.hit(.35), 4, .7)
for (a, b, r, notes), v in zip(CH[:2], (.40, .55)):
    put('long', cb.note(r, 1.95, v, .5, .5), a, .9, .25); put('long', vc.note(r + 12, 1.95, v, .5, .5), a, .9, .2); put('long', vla.note(notes[2] - 12, 1.95, v * .8, .5, .6), a, .7, -.05)
for p in (81, 86): put('long', trem.note(p, 1.9, .42, .3, 1.6), 4, .55, -.35)

# --- the short strings: sixteenths from the judge's first step to the last chord
def bow(bus, inst, p, v, b, g, pan):  # a section, not a machine: two players per desk, a little apart, and the bow rings on
    for i in (0, 1): put(bus, inst.note(p + rng.normal(0, .05), .20 + rng.uniform(0, .05), np.clip(v * rng.uniform(.86, 1.08), .2, 1), .26), b + abs(rng.normal(0, .016)) + .012 * i, g * .62, pan + .14 * (i - .5), .003)
for k in range((LAST - WALK) * 4):
    b = WALK + k / 4; c = chord(b)
    if c is None: continue
    r, notes, j = c[2], c[3], k % 8; low = r + 12 if r < 40 else r
    f5 = low + 7; third = low + (3 if (notes[0] % 12, notes[1] % 12, notes[2] % 12) in ((2, 5, 9), (10, 2, 7)) else 4)
    seq = [low, f5, low + 12, f5, third + 12, f5, low + 12, f5]
    v = line(b, (8, .55), (15.9, .58), (16, .68), (23.9, .72), (24, .44), (31, .46), (32, .72), (39, 1.0), (40, .80), (47.9, .80), (48, .55), (54, .60), (60, .85)) * (1 if j % 4 == 0 else .8 if j % 2 == 0 else .68)
    bow('short', vc_s, seq[j], v, b, 1.0, .28)
    if not CHECK <= b < CHECK + 6 or j % 2 == 0: bow('short', vla_s, seq[j] + 12, v * .9, b, .8, -.02)
    if (b >= BUILD and k % 4 != 3) or b >= GAP: up = [notes[0], notes[1], notes[2], notes[1]][k % 4] + 12 + (12 if b >= BUILD + 4 and k % 8 > 5 else 0); bow('short', vln_s, up, v * .92, b, .85, -.34)

# --- the judge walks: a horn alone
for b, d, p in ((8, 1.5, 57), (9.5, .5, 58), (10, 1.9, 60), (12, 1.5, 55), (13.5, .5, 60), (14, 1.9, 64)): put('brass', horn.note(p, d * BEAT, .62, .25, .05), b, .95, -.22); put('long', vc.note(p, d * BEAT, .6, .25, .06), b, .55, .2)
for a, ps in ((8, (72, 77)), (12, (72, 76))):
    for p in ps: put('long', trem.note(p, 1.9, .42, .3, .6), a, .5, -.35)

# --- the team: the theme of the splash, at half its speed, already here
for b, d, p in ((16, 2.95, 62), (19, .95, 64), (20, 2.95, 65), (23, .95, 64)):
    for g, inst, q, pan in ((.95, horn, p, -.24), (.55, tbn, p - 12, .15)): put('brass', inst.note(q, d * BEAT, .72, .22, .05), b, g, pan)
    for g, inst, q, pan in ((.75, vln, p + 12, -.36), (.45, vln, p, -.2), (.6, vla, p, .02), (.6, vc, p - 12, .22)): put('long', inst.note(q, d * BEAT, .78, .25, .05), b, g, pan)
for a, b, r, notes in CH[4:6]: put('long', cb.note(r, 1.95, .75, .3, .08), a, .8, .25); put('brass', tuba.note(r + 12 if r < 36 else r, 1.9, .6, .3), a, .5, .05); [put('long', trem.note(p + 24 if p < 64 else p + 12, 1.9, .5, .3, .4), a, .35, -.35) for p in notes[:2]]

# --- a look at the vehicle: thin, a clock, the theme goes on with one horn
for b, d, p in ((24, 2.95, 60), (27, .95, 65), (28, 1.95, 67), (30, 1.7, 64)): put('brass', horn.note(p, d * BEAT, .5, .3, .08), b, .85, -.2); put('long', vla.note(p, d * BEAT, .45, .3, .1), b, .4, .05)
for a, ps in ((24, (65, 72, 77, 81, 77, 72, 69, 72)), (28, (64, 72, 76, 79, 76, 72, 67, 72))):
    for i, p in enumerate(ps): put('harp', harp.note(p, .7, .5 + .12 * (i % 4 == 0), .5), a + i * .5, .85, -.3 + .6 * ((i * 3) % 8) / 7); put('harp', harp.note(p + 12, .5, .3, .4), a + i * .5 + .25, .3, .3 - .6 * ((i * 3) % 8) / 7)
for a, ps in ((24, (84, 89)), (28, (84, 88))):
    for p in ps: put('long', trem.note(p, 1.95, .36, .3, .5), a, .42, -.35)
put('low', bass_drum.hit(.5), CHECK, .8)
for i in range(15): put('kit', drum('hh', f'hh_closed_vl{3 + (i % 2 == 0)}_rr{1 + i % 4}', .26 if i % 2 == 0 else .13), CHECK + i / 2, .8, .25)
put('low', kettle(36, .6), 31, .75); put('low', giant.hit(.45, -3), 31, .7); bow('short', vc_s, 36, .9, 31, 1.2, .25)  # the nod

# --- brass into the splash
def grow(x, a=.12, k=1.8): t = np.linspace(0, 1, len(x)); return x * (a + (1 - a) * t ** k)[:, None]
for a, b, ps in ((32, 36, (43, 50, 55, 58, 62)), (36, 39, (45, 52, 57, 61, 64))):
    first = a == BUILD
    for p in ps: put('brass', grow(tbn.note(p, (b - a) * BEAT, .9, .05), .22 if first else .45), a, .62, .15)
    for p in ps[2:]: put('brass', grow(horn.note(p, (b - a) * BEAT, .9, .05), .2 if first else .4), a, .55, -.25)
for a, b, p in ((32, 34, 74), (34, 36, 79), (36, 37.5, 81), (37.5, 39, 85)): put('long', grow(trem.note(p, (b - a) * BEAT, .95, .05), .6, 1), a, .5 + .2 * (a - 32) / 6, -.35); put('long', grow(vln.note(p - 12, (b - a) * BEAT, .9, .05, .05), .6, 1), a, .5, -.3)

# --- drums before the splash
for bar in (8, 12, 16, 20):
    k = 1 if bar < TEAM else 1.25
    for o, v in ((0, .8), (1.5, .5), (2.5, .6), (3, .45), (3.75, .35)): put('low', giant.hit(min(1, v * k), -2), bar + o, .8, .1)
    for i in range(8 if bar < TEAM else 16): q = i / 2 if bar < TEAM else i / 4; put('kit', drum('hh', f'hh_closed_vl{3 + i % 2}_rr{1 + i % 4}', (.20 + .10 * (i % 2 == 0)) * (1 if bar < TEAM else (1.05 if i % 4 == 0 else .6))), bar + q, .8, .3)
    if bar >= TEAM:
        for o in (0, 2, 2.75): put('kit', drum('kick', f'kick_snoff_vl4_rr{1 + int(o * 4) % 4}', .62 if o != 2.75 else .4), bar + o, .9)
        for o in (1, 3): put('kit', drum('snare', 'snare_center_vl18', .30), bar + o, .8, .04)
for b, p in ((8, 41), (12, 36), (16, 38), (20, 34 + 12)): put('low', kettle(p, .6), b, .8)
put('cym', crash.hit(.42), TEAM, .7, -.1); put('cym', crash.hit(.35), BUILD, .7, .15)
for k in range(8): put('kit', drum('snare', f'snare_center_vl{[12, 18][k > 4]}', .05 + .035 * k), 30 + k / 4, .8, -.05)
rise = lambda b: (b - BUILD) / (GAP - BUILD)
for k in range(28):
    b = BUILD + k / 4; strong = k % 4 == 0; v = .45 + .55 * rise(b) ** 1.5
    if strong or (b >= BUILD + 2 and k % 2 == 0) or b >= BUILD + 4.5: put('low', giant.hit(v * (1 if strong else .72), -2 + (k % 3)), b, .85, .25 * np.sin(k))
    put('kit', drum('snare', f'snare_center_vl{[12, 18, 24, 28, 32, 34][min(5, int(6 * rise(b) ** 1.1))]}', .16 + .55 * rise(b) ** 1.6), b, .9, -.05)
    if b >= BUILD + 4: put('kit', drum('snare', 'snare_center_vl28', .18 + .3 * ((b - BUILD - 4) / 3)), b + .125, .8, .05)
for k in range(24): put('low', kettle(45, .22 + .5 * (k / 24) ** 1.5, .5), BUILD + 4 + k / 8, .6, -.1)
roll = load(glob.glob(V + 'VSCO 1 Percussion/varMetal/Cymbals/susp/susp_hit_softmall_roll2_cresc.wav')[0]); m = int(3.0 * SR); e = np.convolve(np.abs(roll).max(1), np.ones(4000) / 4000, 'same'); top = max(m, int(np.argmax(e))); r2 = roll[top - m:top] / np.abs(roll).max(); r2 = r2 * (np.linspace(0, 1, m) ** 1.6)[:, None]; r2[-600:] *= np.linspace(1, 0, 600)[:, None]; put('cym', r2, GAP - 6, 1.0, .1, 0)

# --- half a second of air: a cymbal played backwards into the splash
cr = crash.hit(1.0); q = int(.62 * SR); rev = cr[:q][::-1] * (np.linspace(0, 1, q) ** 2.2)[:, None]; put('cym', rev, DROP - q / SR / BEAT, .8, 0, 0)

# --- the splash: everything
def impact(b, big=1.0):
    put('low', giant.hit(1, -4), b, 1.1 * big, -.1, 0); put('low', giant.hit(1, -7), b, .9 * big, .15, 0); put('low', bass_drum.hit(1), b, 1.2 * big, 0, 0); put('low', kettle(38, 1), b, 1.0 * big, 0, 0); put('cym', crash.hit(1), b, 1.0 * big, .1, 0); put('cym', gong.hit(.5), b, .4 * big, -.2, 0)
    t = np.arange(int(2.2 * SR)) / SR; f = 30 + 62 * np.exp(-t / .09); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .62) + np.sin(4 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .2) * .3; put('sub', np.repeat(np.tanh(x * 1.6)[:, None], 2, 1), b, .95 * big, 0, 0)
impact(DROP); KICK = []
for bar in (40, 44, 48, 52, 56):  # under water the drums fall to half time and come back
    k = {48: .75, 52: .85}.get(bar, 1.0)
    for o, v in ((0, 1), (.75, .55), (1.5, .8), (2.5, .95), (3.25, .5)):
        if bar == 48 and o not in (0, 2.5): continue
        put('kit', drum('kick', f'kick_snoff_vl4_rr{1 + int(o * 4) % 4}', v * k), bar + o, 1.0, 0, .002); KICK.append(bar + o)
    for o in (1, 3):
        if bar != 48 or o == 3: put('kit', drum('snare', f'snare_center_vl{36 if o == 1 else 34}', k), bar + o, .95, .04, .002); put('low', giant.hit(.55 * k, 3), bar + o, .5, -.2)
    for i in range(16): put('kit', drum('hh', f'hh_{"open" if i % 8 == 6 else "closed"}_vl{4 if i % 2 == 0 else 3}_rr{1 + i % 4}', k * (.34 if i % 4 == 0 else .24 if i % 2 == 0 else .15)), bar + i / 4, .75, .32)
    for o, v in ((0, .9), (1.5, .6), (2.5, .75), (3.5, .6), (3.75, .5)): put('low', giant.hit(v * k, -3), bar + o, .7, .2)
for i in range(6): put('low', giant.hit(.6 + .07 * i, -5 + 2 * (i % 3)), 58.5 + i / 4, .8, -.3 + .12 * i); put('kit', drum('snare', 'snare_center_vl32', .5 + .08 * i), 58.5 + i / 4, .8)
put('cym', crash.hit(.8), 47, .8, -.15, 0); put('low', kettle(36, .9), 47, .9, 0, 0); put('low', giant.hit(1, -2), 47, .9, .1, 0); [put('brass', tbn_s.note(p, .3, 1, .12), 47, .5, .15) for p in (48, 55, 60, 64)]  # go
put('cym', crash.hit(.7), 56, .8, .15)
THEME = [(40, 1.5, 74), (41.5, .5, 76), (42, 1.5, 77), (43.5, .5, 76), (44, 1.5, 72), (45.5, .5, 77), (46, 1, 79), (47, 1, 76), (56, 1.5, 74), (57.5, .5, 77), (58, 1, 79), (59, 1, 81)]
for b, d, p in THEME:
    put('brass', tpt.note(p, d * BEAT * .96, .92, .12), b, .60, .22); put('brass', horn.note(p - 12, d * BEAT * .98, 1, .14), b, .85, -.28); put('brass', horn_s.note(p - 12, min(.3, d * BEAT), .9, .1), b, .4, -.28); put('long', vln.note(p, d * BEAT, .95, .18, .02), b, .62, -.36); put('long', vln.note(p + 12 if p < 75 else p, d * BEAT, .8, .18, .02), b, .4, -.2)
# its answer, low, under water
for b, d, p in ((48, 1.5, 57), (49.5, .5, 55), (50, 1.5, 53), (51.5, .5, 50), (52, 1.5, 60), (53.5, .5, 57), (54, 1, 55), (55, 1, 60)):
    put('brass', horn.note(p, d * BEAT * .98, .9, .2, .03), b, 1.05, -.25); put('long', vc.note(p, d * BEAT, .9, .2, .03), b, .9, .2); put('long', vla.note(p + 12, d * BEAT, .8, .2, .03), b, .5, 0); put('long', vln.note(p + 12, d * BEAT, .8, .2, .03), b, .5, -.35)
for a, ps in ((48, (62, 69, 74, 77)), (50, (58, 65, 70, 74)), (52, (60, 65, 69, 77)), (54, (60, 64, 67, 76))):
    for i, p in enumerate(ps): put('harp', harp.note(p, .6, .6, .5), a + i * .5, .7, -.3 + .2 * i)
for a, b, r, notes in [c for c in CH if DROP <= c[0] < LAST]:
    d = (b - a) * BEAT * .97; k = .7 if DIVE <= a < DIVE + 8 else 1
    for p in (r + 12, notes[0] - 12 if notes[0] - 12 > r + 12 else notes[1] - 12, notes[2] - 12): put('brass', tbn.note(p, d, .95, .12), a, .52 * k, .15); put('brass', tbn_s.note(p, .25, .95, .1), a, .4 * k, .15)
    put('brass', tuba.note(r if r >= 34 else r + 12, d, .95, .12), a, .7 * k, .05); put('long', cb.note(r, d, .95, .15, .02), a, .7, .25); put('long', vc.note(r + 12, d, .9, .15, .02), a, .6 * k, .25)
    for p in notes: put('long', vla.note(p, d, .8, .15, .02), a, .34 * k, 0)
# last chord, D major, rings out
impact(LAST, .95)
for p in (38, 50, 57, 62): put('brass', tbn.note(p, 1.7, 1, .9), LAST, .55, .15)
for p in (62, 66, 69): put('brass', horn.note(p, 1.7, 1, .9), LAST, .62, -.28)
for p in (74, 78, 81): put('brass', tpt.note(p, 1.5, .9, .9), LAST, .45, .22)
put('brass', tuba.note(38, 1.7, 1, .9), LAST, .8, .05); put('long', cb.note(38, 2.6, .9, 1.4), LAST, .8, .25); put('long', vc.note(50, 2.6, .9, 1.4), LAST, .7, .25)
for p in (74, 78, 81, 86): put('long', vln.note(p, 2.6, .85, 1.5), LAST, .45, -.36)
for p in (62, 66, 69): put('long', vla.note(p, 2.6, .8, 1.5), LAST, .4, 0)
for i, p in enumerate((62, 66, 69, 74, 78, 81, 86)): put('harp', harp.note(p, 2.2, .6, 1.4), LAST + 1 + i * .25, .7, -.3 + .1 * i)

# ------------------------------------------------------------------ computed layers
def saw(freq, m, det=(0,), ph=None): t = np.arange(m) / SR; return sum(2 * ((freq * 2 ** (d / 1200) * t + rng.random()) % 1) - 1 for d in det) / len(det) ** .5
def lp_sweep(x, cut):  # low-pass that moves: blocks with overlap
    B, H = 2048, 1024; w = np.hanning(B)[:, None]; pad = np.vstack([np.zeros((B, 2)), x, np.zeros((B, 2))]); out = np.zeros_like(pad); fr = np.fft.rfftfreq(B, 1 / SR)
    for i in range(0, len(pad) - B, H): c = cut[min(len(cut) - 1, max(0, i + B // 2 - B))]; X = np.fft.rfft(pad[i:i + B] * w, axis=0); out[i:i + B] += np.fft.irfft(X / np.sqrt(1 + (fr / c) ** 6)[:, None], B, axis=0)
    return out[B:B + len(x)]
pad = np.zeros((n, 2)); cut = np.interp(T / BEAT, [0, 8, 16, 23.5, 24, 31, 32, 39, 39.05, 40, 60, 68], [500, 900, 1300, 2200, 700, 900, 1400, 5200, 300, 7500, 6500, 700])
for a, b, r, notes in CH:
    m = int((b - a) * BEAT * SR) if a < LAST else n - int(a * BEAT * SR); i = int(a * BEAT * SR); g = line(a, (0, .30), (8, .26), (15, .26), (16, .38), (23, .38), (24, .26), (31, .26), (32, .34), (39, .34), (40, .62), (47, .62), (48, .5), (55, .5), (56, .62), (60, .62))
    e = np.minimum(1, np.arange(m) / (.03 * SR if a >= DROP else .25 * SR)) * np.minimum(1, (m - np.arange(m)) / (.05 * SR))
    for ch in (0, 1): pad[i:i + m, ch] += sum(saw(440 * 2 ** ((p - 69) / 12), m, (-14, -6, 0, 7, 13)) for p in (r + 12, *notes, notes[0] + 12)) * e * g * .11
pad = lp_sweep(pad, cut); duck = np.ones(n)
for b in [x for x in KICK if x % 4 in (0, 1.5, 2.5)] + [LAST]: i = int(b * BEAT * SR); m = min(n - i, int(.30 * SR)); duck[i:i + m] = np.minimum(duck[i:i + m], .35 + .65 * np.linspace(0, 1, m) ** .8)
pad *= duck[:, None]
for a, b, to, off in PLAN:  # the held chords are one long picture: cut at the parts, joined softly
    if 'synth' in off: continue
    f = int(.02 * SR); i = int(a * BEAT * SR); o = int(to * BEAT * SR); m = min((n if b == 60 else int(b * BEAT * SR)) - i, N - o); g = np.ones(m); g[:f] = np.linspace(0, 1, f); g[-f:] = np.linspace(1, 0, f); BIG['synth'][o:o + m] += pad[i:i + m] * g[:, None]
for k in range((LAST - DROP) * 2):  # the bass: eighths from the splash on
    b = DROP + k / 2
    if DIVE <= b < DIVE + 4 and k % 2: continue
    r = chord(b)[2]; r = r if r >= 33 else r + 12; m = int(.235 * SR); t = np.arange(m) / SR; f = 440 * 2 ** ((r - 69) / 12); x = filt(np.repeat((saw(f, m, (-5, 5)) * .6 + np.sign(np.sin(2 * np.pi * f * t)) * .25)[:, None], 2, 1), 620, 'low', 2) + np.sin(2 * np.pi * f / (1 if r < 40 else 2) * t)[:, None] * .7; put('sub', x * (np.exp(-t / .22) * np.minimum(1, t / .004) * np.minimum(1, (m - np.arange(m)) / 300))[:, None], b, .42, 0, 0)
for a, b, r, _ in [c for c in CH if c[0] < GAP]: m = int((b - a) * BEAT * SR); t = np.arange(m) / SR; f = 440 * 2 ** (((r if r < 42 else r - 12) - 69) / 12); put('sub', np.repeat((np.sin(2 * np.pi * f * t) * np.minimum(1, t / .2) * np.minimum(1, (m - np.arange(m)) / 2000))[:, None], 2, 1), a, .16 if a < TEAM or CHECK <= a < BUILD else .22, 0, 0)
# risers: rushing air and a climbing tone
for a, b, g in ((29, 32, .35), (32, 39, 1.0), (56, 60, .7)):
    m = int((b - a) * BEAT * SR); k = np.linspace(0, 1, m); noise = rng.normal(0, 1, (m, 2)); fc = 300 * (9000 / 300) ** k; y = lp_sweep(noise, fc) - lp_sweep(noise, fc * .45); tone = np.sin(2 * np.pi * np.cumsum(146.8 * 2 ** (k * 2)) / SR) * .25; put('fx', (y * .55 + np.repeat(tone[:, None], 2, 1) * .4) * (k ** 2.1)[:, None] * np.minimum(1, (m - np.arange(m)) / 500)[:, None], a, .55 * g, 0, 0)

# ------------------------------------------------------------------ mix
def ir(seed, dur, rt, lo=160):
    g = np.random.default_rng(seed); m = int(dur * SR); t = np.arange(m) / SR; h = np.zeros((m, 2))
    for a, b, r in ((lo, 500, rt * 1.1), (500, 2000, rt), (2000, 6000, rt * .72), (6000, 13000, rt * .42)): h += sosfiltfilt(butter(2, [a, b], 'band', fs=SR, output='sos'), g.normal(0, 1, (m, 2)), axis=0) * np.exp(-6.9 * t / r)[:, None]
    h *= (1 - np.exp(-t / .012))[:, None]; p = int(.018 * SR); h = np.vstack([np.zeros((p, 2)), h]); return h / np.sqrt((h ** 2).sum(0))
HALL = ir(11, 3.0, 2.4)
def wet(x): return np.stack([fftconvolve(x[:, c], HALL[:, c])[:N] for c in (0, 1)], 1)
def comp(x, th, ratio, att=.004, rel=.12):
    e = np.abs(x).max(1); k = 32; e = e[:len(e) // k * k].reshape(-1, k).max(1); y = np.zeros_like(e); s = 0.; a, r = np.exp(-k / SR / att), np.exp(-k / SR / rel)
    for i, v in enumerate(e): s = v + (s - v) * (a if v > s else r); y[i] = s
    g = np.where(y > th, (np.maximum(y, 1e-9) / th) ** (1 / ratio - 1), 1); return x * np.interp(np.arange(len(x)), np.arange(len(g)) * k, g)[:, None]
#        level, low cut, reverb
DESK = {'short': (.80, 95, .30), 'long': (1.35, 60, .42), 'brass': (1.32, 75, .34), 'low': (1.3, 32, .24), 'kit': (1.7, 40, .11), 'cym': (.95, 250, .26), 'harp': (1.05, 60, .50), 'synth': (.95, 110, .22), 'sub': (.62, 24, .0), 'fx': (.8, 200, .30)}
dry = np.zeros((N, 2)); send = np.zeros((N, 2)); T = np.arange(N) / SR; GAP, DROP, DIVE, LAST = 71, 72, 88, 100; level = {}
for k, (g, lo, rv) in DESK.items():
    x = filt(BIG[k], lo, 'high', 2) * g
    if k == 'kit': x = comp(x, .5, 3.2, .006, .09)
    if k == 'low': x = comp(x, .8, 3, .010, .14)
    if k == 'short': x = x + filt(x, 2600, 'high', 1) * .8   # more bow, less body
    if k == 'long': x = x + filt(x, [1800, 6000], 'band', 1) * .5
    if k == 'brass': x = x + filt(x, [900, 3800], 'band', 1) * .25
    level[k] = x; dry += x; send += x * rv
hush = np.ones(N); a, b = int(GAP * BEAT * SR), int(DROP * BEAT * SR); hush[a:b] = np.maximum(.10, np.exp(-np.arange(b - a) / (.055 * SR)))   # the breath before the splash: the hall goes quiet too
keep = np.zeros((N, 2)); keep[a:b] = level['cym'][a:b]
mix = dry + wet(send) * .9; mix = mix * hush[:, None] + keep * (1 - hush)[:, None]
# under water from 0:44: only the low end gets through, then the surface opens again
cut = np.full(N, 20000.); t0, t1, t2, t3 = DIVE * BEAT, DIVE * BEAT + .12, DIVE * BEAT + 1.2, LAST * BEAT - .5; k = (T >= t0) & (T < t1); cut[k] = 20000 * (430 / 20000) ** ((T[k] - t0) / (t1 - t0)); cut[(T >= t1) & (T < t2)] = 430; k = (T >= t2) & (T < t3); cut[k] = 430 * (20000 / 430) ** (((T[k] - t2) / (t3 - t2)) ** 1.25)
i0, i1 = int((t0 - .3) * SR), int((t3 + .3) * SR); seg = lp_sweep(mix[i0:i1], cut[i0:i1]); w = np.interp(T[i0:i1], [t0 - .2, t0 - .05, t3, t3 + .2], [0, 1, 1, 0])[:, None]; mix[i0:i1] = mix[i0:i1] * (1 - w) + seg * w
mix *= np.interp(T, [0, .02, 11.8, 12.2, 19.8, 20.1, 31.9, 32.1, 35.5, 35.9, t0, t1, t2, t3, 52.0, LONG - .02], [0, 1, .95, .80, .80, .98, .95, .84, .82, 1.12, 1.08, 1.25, 1.25, 1.08, 1.05, 0])[:, None]   # held back before the splash, so that it hits
mix = filt(mix, 26, 'high', 2); mix = mix + filt(mix, 6500, 'high', 1) * 1.1 - filt(mix, [190, 420], 'band', 1) * .22   # air on top, less mud in the middle
mix = comp(mix / np.percentile(np.abs(mix), 99.7) * .62, .42, 2.0, .012, .18); mix = np.tanh(mix * 1.25) / np.tanh(1.25); mix = mix / np.abs(mix).max() * .93
if len(sys.argv) > 2: sf.write(sys.argv[2], mix, SR); np.savez(sys.argv[2] + '.npz', **{k: v.astype(np.float32) for k, v in level.items()})
p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-b:a', '192k', OUT], stdin=subprocess.PIPE); p.communicate(mix.astype('<f4').tobytes()); print('music.mp3', os.path.getsize(OUT) // 1024, 'KB')
