"""The handbook figures printed on the gate, bin and board, enlarged with clean lines
(256 or 512 px -> 1024 or 1536 px), so they stay sharp when the vehicle is close.
    python3 tools/make_prints.py"""
import os
import cv2, numpy as np
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')

def sharpen_lines(im, depth, r):
    """Pull colours towards the middle of the edges they belong to (warp sharpening)."""
    h, w = im.shape[:2]; g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    e = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)); e = np.minimum(e, .5); e = cv2.GaussianBlur(e, (0, 0), r)
    dx, dy = cv2.Sobel(e, cv2.CV_32F, 1, 0), cv2.Sobel(e, cv2.CV_32F, 0, 1); yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    return cv2.remap(im, xx - dx * depth, yy - dy * depth, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

for f, k in (('shark', 4), ('sawfish', 4), ('bin-shark', 4), ('bin-sawfish', 4), ('board-shark-top', 3), ('board-sawfish-top', 3)):
    im = cv2.imread(f'{A}/{f}.jpg'); im = cv2.fastNlMeansDenoisingColored(im, None, 3, 5, 5, 13).astype(np.float32) / 255
    while k > 1:
        s = 2 if k % 2 == 0 else 1.5; k = k / s
        im = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_LANCZOS4); im = np.clip(im, 0, 1)
        im = sharpen_lines(im, .55, 1.1); im = np.clip(im + .42 * (im - cv2.GaussianBlur(im, (0, 0), 1.5)), 0, 1)
    out = (np.clip(im, 0, 1) * 255 + .5).astype(np.uint8); cv2.imwrite(f'{A}/{f}-xl.webp', out, [cv2.IMWRITE_WEBP_QUALITY, 90]); print(f, out.shape, os.path.getsize(f'{A}/{f}-xl.webp') // 1024, 'KB')
