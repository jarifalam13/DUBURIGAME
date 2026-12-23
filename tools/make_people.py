"""Textures of the people around the pool, at the full size of the originals (2048 px).

Source: Microsoft Rocketbox avatars (MIT licence), https://github.com/microsoft/Microsoft-Rocketbox
Four of them get a team jersey, one a wetsuit, one the shirt of a judge. The faces are the library's own.

    ARCHIVO=Archivo-Bold.ttf python3 tools/make_people.py <Microsoft-Rocketbox>/Assets/Avatars

Per avatar pN it writes to assets/people:
    pN_body / pN_head / pN_op   colour (op = hair cards, with alpha)
    pN_bn / pN_hn               surface detail; grey, 2048 x 4096: upper half x, lower half y
    pN_br / pN_hr               gloss, from the avatar's specular map (square root, grey)
"""
import glob, os, sys
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont

R = sys.argv[1].rstrip('/') + '/'
HERE = os.path.dirname(os.path.abspath(__file__)); A = HERE + '/../assets/'; O = A + 'people/'
S = 2048; K = S // 1024
FONT = os.environ.get('ARCHIVO', HERE + '/archivo.ttf')  # the Archivo typeface as .ttf, https://github.com/Omnibus-Type/Archivo

def path(n, k): return sorted(f for f in glob.glob(f'{R}*/{n}/Textures/*_{k}.tga'))[0]
def rd(n, k, s=S):
    i = Image.open(path(n, k)).convert('RGB'); return i if i.size == (s, s) else i.resize((s, s), Image.LANCZOS)
def arr(i): return np.asarray(i).astype(np.float32) / 255
def blur(a, r): return cv2.GaussianBlur(a, (0, 0), r * K)
yy, xx = (np.mgrid[0:S, 0:S] / S).astype(np.float32)

def skin_mask(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (r > g * 1.10) & (g > b * 1.04) & (r > .32) & ((r - b) > .10) & ((r - b) < .62)
    m = cv2.medianBlur((m * 255).astype(np.uint8), 5 * K - 1); return cv2.GaussianBlur(m, (0, 0), 1.6 * K).astype(np.float32) / 255
def tan(a, mul, mask=None):
    t = np.power(np.clip(a, 0, 1), 1.12) * np.array(mul, np.float32)
    return t if mask is None else a * (1 - mask[..., None]) + t * mask[..., None]
white = arr(rd('Business_Male_06', 'body_color')).mean(2)
def folds(n):
    """Light and dark of the cloth, worked out from the avatar's own surface detail: for shirts whose picture has a print or stripes in it."""
    a = arr(rd(n, 'body_normal')); nx, ny = (blur(a[..., i] * 2 - 1, 1.6) for i in (0, 1)); d = np.gradient(nx, axis=1) - np.gradient(ny, axis=0); d = blur(d, 1.2) + 1.5 * blur(d, 5); return np.clip(-d / (np.std(d[int(.05 * S):int(.85 * S), int(.34 * S):int(.66 * S)]) * 3.2), -1, 1)
logo4 = np.asarray(Image.open(A + 'logo-4x.webp').convert('RGB')).astype(np.float32) / 255
logo = Image.fromarray(((1 - np.clip((logo4[..., 0] - .22) / .74, 0, 1)) * 255).astype(np.uint8)) # the printed (blue) part
F = ImageFont.truetype(FONT, 66 * K)
def stamp(art, w, x, y): l = logo.resize((int(S * w), int(S * w * logo.height / logo.width)), Image.LANCZOS); art.paste(l, (int(S * x), int(S * y)))

def jersey(a, cloth=None, torso=(.325, .675, .035, .875), sleeve=(.44, 1.0), keep_skin=None):
    x0, x1, y0, y1 = torso; T = (xx > x0) & (xx < x1) & (yy > y0) & (yy < y1); sl = ((xx < .305) | (xx > .695)) & (yy > sleeve[0]) & (yy < sleeve[1])
    own = a.mean(2); hp = own - blur(own, 22); shade = np.clip(.80 + hp * 1.5 if cloth is None else .82 + .20 * cloth, .25, 1.25)[..., None]
    # royal blue at the shoulders fading to light sky at the hem, like a team polo
    d = np.where(yy < .455, (.455 - yy) / .40, (yy - .455) / .40); d = np.clip(d, 0, 1); k = np.clip((d - .18) / .75, 0, 1)[..., None]
    top, low, cuff = (np.array(c, np.float32) for c in ((.030, .165, .46), (.50, .74, .90), (.10, .36, .66)))
    col = top * (1 - k) + low * k; ds = np.clip((yy - sleeve[0]) / .2, 0, 1)[..., None]; cs = top * (1 - ds * .25) + cuff * ds * .25
    # knit: a very fine weave, only visible up close
    weave = 1 + .035 * (np.sin(xx * S * 1.57) * np.sin(yy * S * 1.57))[..., None]
    pipe = ((np.abs(xx - x0 - .018) < .0035) | (np.abs(xx - x1 + .018) < .0035)) & T
    art = Image.new('L', (S, S), 0); stamp(art, .100, .512, .600)
    t = Image.new('L', (int(S * .3), 110 * K), 0); ImageDraw.Draw(t).text((t.width / 2, 52 * K), 'DUBURI', font=F, fill=255, anchor='mm'); t = t.rotate(180); art.paste(t, (int(S * .35), int(S * .27)))
    P = (np.asarray(art) / 255.).astype(np.float32)[..., None]
    j = np.where(T[..., None], col, cs) * shade * weave; j = np.where(pipe[..., None], np.array([.92, .96, .98], np.float32) * shade, j); j = j * (1 - P) + np.array([.95, .98, 1.], np.float32) * shade * P
    m = (T | sl).astype(np.float32)
    if keep_skin is not None: m = m * (1 - keep_skin)
    m = m * (own > .012)
    return a * (1 - m[..., None]) + j * m[..., None]
def eyes(a): # iris to dark brown
    m = ((xx - .2625) ** 2 + (yy - .932) ** 2) < .026 ** 2; q = m & (a.mean(2) < .62); a = a.copy(); a[q] = a[q] * np.array([.62, .42, .30], np.float32); return a
total = 0
def save(name, im, q):
    global total; im.save(f'{O}{name}.webp', quality=q, method=6); total += os.path.getsize(f'{O}{name}.webp')
def rgb(name, a, q=90): save(name, Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)), q)

J = [('p1', 'Male_Adult_09', (.80, .62, .50)), ('p2', 'Male_Adult_01', (.74, .60, .50)), ('p3', 'Male_Adult_10', (.80, .70, .74)), ('p5', 'Male_Adult_02', (.76, .59, .47))]
for id, n, mul in J:
    b = arr(rd(n, 'body_color')); sk = skin_mask(b); sk = np.where((xx > .32) & (xx < .68), 0, sk)
    if n in ('Male_Adult_10', 'Male_Adult_02'): sk = np.where(yy < .8, 0, sk)
    short = n in ('Male_Adult_09', 'Male_Adult_01'); b = tan(b, mul, sk)
    rgb(f'{id}_body', jersey(b, folds(n) if short else None, (.325, .675, .0, .91) if n == 'Male_Adult_01' else (.325, .675, .035, .875), (.44, .60) if short else (.44, .85), np.where(yy < .6, 0, sk) if n == 'Male_Adult_01' else sk), 88); rgb(f'{id}_head', eyes(tan(arr(rd(n, 'head_color')), mul)))
for id, n, mul in [('p4', 'Male_Adult_17', (.95, .90, .86)), ('p6', 'Business_Male_06', (.74, .58, .49)), ('p7', 'Female_Adult_12', (.76, .60, .50))]:
    b = arr(rd(n, 'body_color')); sk = skin_mask(b)
    if n in ('Business_Male_06', 'Male_Adult_17'): sk = np.where((yy < .8) | ((xx > .3) & (xx < .7)), 0, sk)
    b = tan(b, mul, sk)
    if n == 'Male_Adult_17': r0, r1 = int(S * .485), int(S * .535); b[r0:r1, int(S * .515):int(S * .515) + int(S * .07)] = b[r0:r1, int(S * .41):int(S * .41) + int(S * .07)][:, ::-1]  # printed mark on the chest
    if n == 'Female_Adult_12':  # plain hoodie: no print
        c = b.max(2) - b.min(2); m = (c > .26) & (sk < .2) & (yy < .98) & ~((yy < .32) & ((xx < .36) | (xx > .64))); m = cv2.dilate((m * 255).astype(np.uint8), np.ones((9, 9))).astype(np.float32)[..., None] / 255; b = b * (1 - m) + np.array([.03, .12, .30], np.float32) * m
    rgb(f'{id}_body', b, 88); rgb(f'{id}_head', eyes(tan(arr(rd(n, 'head_color')), mul)))

# the judge: a red shirt with the word on back and chest, a card on a ribbon round the neck
def judge(a):
    T = (xx > .30) & (xx < .70) & (yy > .148) & (yy < .895); sl = (yy > .40) & (yy < .846) & ((xx < .355) | (xx > .645));
    shoe = (yy > .727) & ((xx > .225) & (xx < .325) | (xx > .675) & (xx < .775))
    m = blur(((T | sl) & ~shoe & (a[..., 0] - a[..., 2] < .065) & (a.mean(2) > .085)).astype(np.float32), .8); own = a.mean(2); shade = np.clip(1 + (own - blur(own, 26)) * 2.4, .35, 1.6) * np.clip(blur(own, 26) / .42, .55, 1.12); red = np.array([.66, .085, .075], np.float32)
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im); P = lambda *q: [(int(u * S), int(v * S)) for u, v in q]
    for u in (-1, 1): d.line(P((.5 + u * .062, .515), (.5 + u * .050, .60), (.5 + u * .004, .735)), fill=(18, 34, 70, 255), width=int(.0125 * S), joint='curve')
    d.rectangle(P((.4955, .728), (.5045, .748)), fill=(170, 175, 180, 255)); d.rounded_rectangle(P((.462, .745), (.538, .845)), 10 * K, fill=(240, 243, 246, 255)); d.rounded_rectangle(P((.462, .745), (.538, .776)), 10 * K, fill=(20, 96, 165, 255)); d.text((.5 * S, .7605 * S), 'JUDGE', font=ImageFont.truetype(FONT, 17 * K), fill=(255, 255, 255, 255), anchor='mm')
    d.rectangle(P((.470, .784), (.494, .822)), fill=(150, 165, 178, 255)); [d.rectangle(P((.500, v), (.500 + w, v + .005)), fill=(90, 100, 110, 255)) for v, w in ((.787, .030), (.798, .024), (.809, .030), (.829, .020))]
    d.text((.590 * S, .628 * S), 'JUDGE', font=ImageFont.truetype(FONT, 19 * K), fill=(250, 250, 250, 255), anchor='mm')
    t = Image.new('RGBA', (int(S * .34), 120 * K), (0, 0, 0, 0)); ImageDraw.Draw(t).text((t.width / 2, t.height / 2), 'JUDGE', font=ImageFont.truetype(FONT, 66 * K), fill=(250, 250, 250, 255), anchor='mm'); t = t.rotate(180); im.paste(t, (int(S * .33), int(S * .285)), t)
    p = np.asarray(im).astype(np.float32) / 255; o = a * (1 - m[..., None]) + red * shade[..., None] * m[..., None]; k = p[..., 3:]; return o * (1 - k) + p[..., :3] * np.clip(shade, .6, 1.15)[..., None] * k
b = arr(rd('Male_Adult_14', 'body_color')); sk = np.where(yy > .82, skin_mask(b), 0); rgb('p8_body', judge(tan(b, (.95, .88, .83), sk)), 90); rgb('p8_head', tan(arr(rd('Male_Adult_14', 'head_color')), (.95, .88, .83)))

def bleed(r):
    """Colour of the hair carried on into the see-through parts, so its edges do not pick up the skin painted behind it."""
    c, a = r[..., :3], r[..., 3:] / 255; w = np.clip((a - .35) / .4, 0, 1); n, d = c * w, w.copy()
    for s, k in ((3, .1), (9, .01), (30, .001), (120, .0001)): g = cv2.GaussianBlur(np.dstack([c * w, w]), (0, 0), s); n += k * g[..., :3]; d += k * g[..., 3:]
    f = n / np.maximum(d, 1e-9); return np.dstack([c * w + f * (1 - w), r[..., 3:]])
NAMES = dict(p1='Male_Adult_09', p2='Male_Adult_01', p3='Male_Adult_10', p4='Male_Adult_17', p5='Male_Adult_02', p6='Business_Male_06', p7='Female_Adult_12', p8='Male_Adult_14')
HAIR = dict(p1=(.80, .62, .50), p2=(.74, .60, .50), p3=(.8, .7, .6), p5=(.7, .6, .5), p7=(.8, .7, .6))
for id, n in NAMES.items():
    for k, t, q in (('body', 'bn', 74), ('head', 'hn', 74)):
        a = np.asarray(rd(n, f'{k}_normal')); save(f'{id}_{t}', Image.fromarray(np.vstack([a[..., 0], a[..., 1]])), q)
    for k, t, s, q in (('body', 'br', 1024, 76), ('head', 'hr', 2048, 58)):
        a = arr(rd(n, f'{k}_specular', s)).mean(2); save(f'{id}_{t}', Image.fromarray((np.sqrt(np.clip(a, 0, 1)) * 255 + .5).astype(np.uint8)), q)
    f = glob.glob(f'{R}*/{n}/Textures/*opacity_color.tga')
    if f:
        r = np.asarray(Image.open(f[0]).convert('RGBA')).astype(np.float32).copy(); r[..., :3] *= np.array(HAIR.get(id, (1, 1, 1))); r = bleed(r); Image.fromarray((r + .5).astype(np.uint8)).save(f'{O}{id}_op.webp', quality=88, method=6, exact=True); total += os.path.getsize(f'{O}{id}_op.webp')

# the safety swimmer: neoprene over the same body, blue flanks, light seams; hands keep their skin
b = arr(rd('Male_Adult_01', 'body_color')); own = b.mean(2); hp = own - blur(own, 18); hw = white - blur(white, 18)
sk = skin_mask(b); hands = np.where((yy > .80) & ((xx < .305) | (xx > .695)), sk, 0)[..., None]
hp = np.where(((yy > .02) & (yy < .90) & (xx > .325) & (xx < .675)) | ((yy > .43) & (yy < .63)), hw, hp); shade = np.clip(1 + hp * 2.2, .35, 1.8)[..., None]
col = np.ones((S, S, 3), np.float32) * np.array([.030, .034, .040], np.float32); T = (xx > .325) & (xx < .675) & (yy > .035) & (yy < .875)
col[T & ((np.abs(xx - .352) < .03) | (np.abs(xx - .648) < .03))] = (.02, .17, .42); col[T & ((np.abs(xx - .384) < .0018) | (np.abs(xx - .616) < .0018))] = (.32, .36, .40)
art = Image.new('L', (S, S), 0); stamp(art, .105, .512, .600); P = (np.asarray(art) / 255.).astype(np.float32)[..., None]
o = col * shade * (1 - P) + np.array([.85, .9, .93], np.float32) * P; rgb('diver_body', o * (1 - hands) + tan(b, (.74, .60, .50)) * hands, 88)

L = ["// textures of the people around the pool (Microsoft Rocketbox, MIT licence; jerseys and wetsuit added). Written by tools/make_people.py"]; ex = []
for id in list(NAMES) + ['diver']:
    ks = [t for t in ('body', 'head', 'bn', 'hn', 'br', 'hr', 'op') if os.path.exists(f'{O}{id}_{t}.webp')]
    L += [f"import {id}{t} from './{id}_{t}.webp';" for t in ks]; ex.append(f"  {id}: {{ {', '.join(f'{t}: {id}{t}' for t in ks)} }},")
open(O + 'textures.js', 'w').write('\n'.join(L + ['export default {'] + ex + ['};', '']))
print('textures', total // 1024, 'KB')
