"""assets/logo.jpg (520 px) -> assets/logo-4x.webp (2080 px): the same logo with clean edges,
so it stays sharp on the 8 m board in the hall and on the jerseys.
    python3 tools/make_logo.py"""
import os
import cv2, numpy as np
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
im = cv2.imread(f'{A}/logo.jpg').astype(np.float32) / 255
K, H, W = 4, *im.shape[:2]
# white share of every pixel: 0 = the blue, 1 = white
blue = np.array([.76, .50, .05], np.float32)
m = np.clip((im[..., 2] - .22) / .74, 0, 1)
up = cv2.resize(m, (W * K, H * K), interpolation=cv2.INTER_CUBIC)
up = cv2.GaussianBlur(up, (0, 0), 1.5)
e = np.clip((up - .5) * 3.6 + .5, 0, 1); e = e * e * (3 - 2 * e)
# the blue below the letters, filled in from around them (keeps the soft wave on the right)
w = np.clip(1 - m * 2.4, 0, 1) ** 2; w = cv2.erode(w, np.ones((3, 3)))[..., None]
c = np.zeros_like(im); s = np.zeros((H, W, 1), np.float32)
for r, k in ((1.2, 1), (4, .05), (14, .002), (50, .00002)):
    c += k * cv2.GaussianBlur(im * w, (0, 0), r); s += k * cv2.GaussianBlur(w, (0, 0), r).reshape(H, W, 1)
c = cv2.resize(c / np.maximum(s, 1e-9), (W * K, H * K), interpolation=cv2.INTER_CUBIC); c = cv2.GaussianBlur(c, (0, 0), 3)
out = c * (1 - e[..., None]) + e[..., None]
out = (np.clip(out, 0, 1) * 255 + .5).astype(np.uint8)
cv2.imwrite(f'{A}/logo-4x.webp', out, [cv2.IMWRITE_WEBP_QUALITY, 92])
print(out.shape, os.path.getsize(f'{A}/logo-4x.webp') // 1024, 'KB')
