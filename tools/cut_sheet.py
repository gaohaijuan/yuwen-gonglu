"""Cut a magenta-background sprite sheet into transparent parts.
Alpha is recovered from the colour-mix ratio against #FF00FF (no hard threshold), colours are un-mixed,
then pieces are split by connected regions. usage: cut_sheet.py <sheet.png> <outdir> [scale]"""
import sys, os, json
import numpy as np
from PIL import Image
from scipy import ndimage

src, out = sys.argv[1], sys.argv[2]
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
os.makedirs(out, exist_ok=True)
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
R, G, B = im[..., 0], im[..., 1], im[..., 2]
# magenta spill: how much the pixel looks like the key (R and B high, G low)
m = np.minimum(R, B) - G
a = np.clip(1.0 - (m - 24.0) / (255.0 - 24.0), 0, 1)
# un-mix: P = a*F + (1-a)*K  ->  F = (P - (1-a)K) / a
K = np.array([255, 0, 255], np.float32)
safe = np.maximum(a, 1e-3)[..., None]
F = np.clip((im - (1 - a)[..., None] * K) / safe, 0, 255)
rgba = np.dstack([F, a * 255]).astype(np.uint8)

mask = a > 0.35
mask = ndimage.binary_closing(mask, iterations=2)
lab, n = ndimage.label(mask)
objs = ndimage.find_objects(lab)
parts = []
for i, sl in enumerate(objs):
    ys, xs = sl
    area = int((lab[sl] == i + 1).sum())
    if area < 1500: continue
    parts.append((xs.start, ys.start, xs.stop, ys.stop, i + 1, area))
parts.sort(key=lambda p: (round(p[1] / 300), p[0]))
meta = []
for j, (x0, y0, x1, y1, li, area) in enumerate(parts):
    pad = 6
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1, y1 = min(im.shape[1], x1 + pad), min(im.shape[0], y1 + pad)
    crop = rgba[y0:y1, x0:x1].copy()
    own = ndimage.binary_dilation(lab[y0:y1, x0:x1] == li, iterations=4)
    crop[..., 3] = np.where(own, crop[..., 3], 0)
    img = Image.fromarray(crop, 'RGBA')
    if scale != 1.0:
        # premultiplied resize keeps edges clean
        arr = np.asarray(img).astype(np.float32) / 255
        pm = arr.copy(); pm[..., :3] *= pm[..., 3:4]
        pim = Image.fromarray((pm * 255).astype(np.uint8), 'RGBA')
        w, h = max(1, round(img.width * scale)), max(1, round(img.height * scale))
        pim = pim.resize((w, h), Image.LANCZOS)
        p2 = np.asarray(pim).astype(np.float32) / 255
        al = np.maximum(p2[..., 3:4], 1e-4)
        p2[..., :3] = np.where(p2[..., 3:4] > 0, p2[..., :3] / al, 0)
        img = Image.fromarray((np.clip(p2, 0, 1) * 255).astype(np.uint8), 'RGBA')
    name = f'part{j}.png'
    img.save(os.path.join(out, name), optimize=True)
    meta.append({'file': name, 'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0, 'area': area})
json.dump(meta, open(os.path.join(out, 'parts.json'), 'w'), indent=1)
print(json.dumps(meta, indent=1))
