"""Turn a Codex character sheet (magenta background, full figure + 7 puppet pieces) into game assets.

usage: build_hero.py <sheet.png> <hero_id> <height_units> [--skin #hex] [--jacket #hex] [--trousers #hex] [--pack #hex]

Writes assets/hero_<id>/{full,head,torso,pack,armF,armB,legF,legB}.png and assets/hero_<id>/rig.json,
then regenerates js/hero-meta.js from every assets/hero*/rig.json (the game is opened from file://,
so the tables must be embedded as a script instead of fetched).
Pieces are recognised by shape and colour, not by position, so the sheet layout may vary."""
import sys, os, json, glob, argparse
import numpy as np
from PIL import Image, ImageEnhance
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FINAL_UPP = 0.2087           # world units per output pixel (same density as the original hero)


def hexrgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)


def unmix(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    R, G, B = im[..., 0], im[..., 1], im[..., 2]
    m = np.minimum(R, B) - G
    a = np.clip(1.0 - (m - 24.0) / (255.0 - 24.0), 0, 1)
    K = np.array([255, 0, 255], np.float32)
    F = np.clip((im - (1 - a)[..., None] * K) / np.maximum(a, 1e-3)[..., None], 0, 255)
    return np.dstack([F, a * 255]).astype(np.uint8), a


def pieces(rgba, a):
    mask = ndimage.binary_closing(a > 0.35, iterations=2)
    mask = ndimage.binary_fill_holes(mask)
    lab, n = ndimage.label(mask)
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab)):
        area = int((lab[sl] == i + 1).sum())
        if area < 1500: continue
        ys, xs = sl; pad = 6
        y0, x0 = max(0, ys.start - pad), max(0, xs.start - pad)
        y1, x1 = min(a.shape[0], ys.stop + pad), min(a.shape[1], xs.stop + pad)
        crop = rgba[y0:y1, x0:x1].copy()
        own = ndimage.binary_dilation(lab[y0:y1, x0:x1] == i + 1, iterations=4)
        crop[..., 3] = np.where(own, crop[..., 3], 0)
        out.append({'img': crop, 'x': x0, 'y': y0, 'w': x1 - x0, 'h': y1 - y0, 'area': area})
    return out


def colour_share(p, col, tol=48):
    px = p['img'][..., :3].astype(np.float32); al = p['img'][..., 3] > 200
    d = np.sqrt(((px - col) ** 2).sum(-1))
    return float(((d < tol) & al).sum()) / max(1, al.sum())


def lum(p):
    px = p['img'][..., :3].astype(np.float32); al = p['img'][..., 3] > 200
    return float((px[al] @ np.array([0.3, 0.59, 0.11])).mean())


def hist(arr):
    al = arr[..., 3] > 200
    q = (arr[..., :3][al] // 32).astype(np.int32)
    h = np.bincount(q[:, 0] * 64 + q[:, 1] * 8 + q[:, 2], minlength=512).astype(np.float32)
    return h / max(1, h.sum())


def classify(ps, pal, pack=True):
    want = 8 if pack else 7
    ps = sorted(ps, key=lambda p: -p['h'])
    if len(ps) < want:
        raise SystemExit(f'expected {want} pieces, found {len(ps)}: {[ (p["w"], p["h"]) for p in ps]}')
    if len(ps) > want:
        print(f'warning: {len(ps)} pieces, keeping the {want} largest by area')
        full = ps[0]; ps = [full] + sorted(ps[1:], key=lambda p: -p['area'])[:want - 1]
    full, rest = ps[0], ps[1:]
    # limbs are tall and narrow
    limbs = sorted(rest, key=lambda p: -(p['h'] / p['w']))[:4]
    blobs = [p for p in rest if all(p is not q for q in limbs)]
    # legs carry the trouser colour, arms the jacket colour; fall back to length
    def legness(p): return colour_share(p, pal['trousers']) - colour_share(p, pal['jacket']) + p['h'] / 4000
    limbs.sort(key=legness)
    arms, legs = limbs[:2], limbs[2:]
    arms.sort(key=lum, reverse=True)           # the brighter arm is the near (front) arm
    legs.sort(key=lambda p: p['x'])
    out = {}
    if pack:
        out['pack'] = max(blobs, key=lambda p: colour_share(p, pal['pack']))
        blobs = [p for p in blobs if p is not out['pack']]
    # the head is the blob whose colours best match the top fifth of the full figure
    top = full['img'][: int(full['h'] * 0.2)]
    ref = hist(top)
    head = max(blobs, key=lambda p: np.minimum(hist(p['img']), ref).sum())
    blobs = [p for p in blobs if p is not head]
    torso = blobs[0]
    out.update({'full': full, 'head': head, 'torso': torso,
                'armF': arms[0], 'armB': arms[1], 'legF': legs[0], 'legB': legs[1]})
    return out


def ends(arr, top=True, frac=0.04):
    a = arr[..., 3] > 128
    rows = np.where(a.any(1))[0]; r0, r1 = rows[0], rows[-1]
    band = a[r0:r0 + int((r1 - r0) * frac) + 2] if top else a[r1 - int((r1 - r0) * frac) - 2:r1 + 1]
    cols = np.where(band.any(0))[0]
    return (cols[0] + cols[-1]) / 2, (r0 if top else r1), r0, r1


def find_eye(arr):
    """darkest compact blob in the front half of the face: used to draw blinks"""
    rgb = arr[..., :3].astype(np.float32); al = arr[..., 3] > 200
    L = rgb @ np.array([0.3, 0.59, 0.11])
    h, w = L.shape
    zone = np.zeros_like(al); zone[int(h * 0.25):int(h * 0.75), int(w * 0.55):] = True
    dark = (L < 70) & al & zone
    lab, n = ndimage.label(dark)
    best = None
    for i, sl in enumerate(ndimage.find_objects(lab)):
        ys, xs = sl; hh, ww = ys.stop - ys.start, xs.stop - xs.start
        area = (lab[sl] == i + 1).sum()
        if area < 12 or hh > h * 0.2 or ww > w * 0.15: continue
        fill = area / (hh * ww)
        if fill < 0.45 or hh < ww * 0.8: continue   # eyes are filled ovals; outlines are thin lines
        score = area * fill
        if not best or score > best[0]: best = (score, (xs.start + xs.stop) / 2, (ys.start + ys.stop) / 2, ww, hh)
    return best


def resize(arr, S):
    img = Image.fromarray(arr, 'RGBA')
    w, h = max(1, round(img.width * S)), max(1, round(img.height * S))
    f = np.asarray(img).astype(np.float32) / 255; pm = f.copy(); pm[..., :3] *= pm[..., 3:4]
    small = Image.fromarray((pm * 255).astype(np.uint8), 'RGBA').resize((w, h), Image.LANCZOS)
    s2 = np.asarray(small).astype(np.float32) / 255; al = np.maximum(s2[..., 3:4], 1e-4)
    s2[..., :3] = np.where(s2[..., 3:4] > 0, s2[..., :3] / al, 0)
    return Image.fromarray((np.clip(s2, 0, 1) * 255).astype(np.uint8), 'RGBA')


def build(sheet, hid, height, pal, kind='hero'):
    rgba, a = unmix(sheet)
    parts = classify(pieces(rgba, a), pal, pack=(kind == 'hero'))
    _, _, f0, f1 = ends(parts['full']['img'])
    src_upp = height / (f1 - f0)               # world units per sheet pixel
    S = src_upp / FINAL_UPP
    out = os.path.join(ROOT, 'assets', f'{kind}_{hid}')
    os.makedirs(out, exist_ok=True)
    meta = {}
    # pivots in sheet pixels; inset values are expressed as a fraction of the full figure height
    fh = f1 - f0
    for n, p in parts.items():
        arr = p['img']
        if n == 'legB': arr = np.asarray(ImageEnhance.Brightness(Image.fromarray(arr, 'RGBA')).enhance(0.8))
        info = {}
        if n == 'head':
            cx, by, _, _ = ends(arr, top=False); info['pivot'] = [cx, by - fh * 0.044]
            e = find_eye(arr)
            if e:
                info['eye'] = [e[1], e[2]]; info['eyeSize'] = [e[3], e[4]]
                # skin tone just below the eye, used to paint the closed lid
                ex, ey, ew, eh = int(e[1]), int(e[2]), int(e[3]), int(e[4])
                patch = arr[ey + eh: ey + eh * 2 + 2, max(0, ex - ew * 2): ex + ew // 2]
                ok = patch[..., 3] > 240
                px = patch[..., :3][ok].astype(np.float32)
                if len(px):
                    L = px @ np.array([0.3, 0.59, 0.11]); px = px[L > np.percentile(L, 40)]
                    info['skin'] = '#%02x%02x%02x' % tuple(int(v) for v in np.median(px, 0))
        elif n == 'torso':
            cx, by, r0, r1 = ends(arr, top=False); info['pivot'] = [cx, by - fh * 0.012]
            info['top'] = r0
        elif n in ('armF', 'armB'):
            cx, ty, r0, r1 = ends(arr, top=True); inset = fh * 0.05
            info['pivot'] = [cx, ty + inset]; info['len'] = r1 - ty - inset
        elif n in ('legF', 'legB'):
            cx, ty, r0, r1 = ends(arr, top=True); inset = fh * 0.06
            info['pivot'] = [cx, ty + inset]; info['len'] = r1 - ty - inset
        elif n == 'pack':
            info['pivot'] = [arr.shape[1] * 0.5, arr.shape[0] * 0.5]
        elif n == 'full':
            cx, by, _, _ = ends(arr, top=False); info['pivot'] = [arr.shape[1] * 0.5, by]
        small = resize(np.ascontiguousarray(arr), S)
        small.save(os.path.join(out, f'{n}.png'), optimize=True)
        info['w'], info['h'] = small.width, small.height
        for k in ('pivot', 'eye', 'eyeSize'):
            if k in info: info[k] = [round(v * S, 1) for v in info[k]]
        for k in ('len', 'top'):
            if k in info: info[k] = round(info[k] * S, 1)
        meta[n] = info
    meta['_unitsPerPx'] = FINAL_UPP
    meta['_height'] = height
    meta['_skin'] = meta['head'].get('skin') or '#%02x%02x%02x' % tuple(int(v) for v in pal['skin'])
    json.dump(meta, open(os.path.join(out, 'rig.json'), 'w'), indent=1)
    print(json.dumps(meta, indent=1))


def write_meta_js():
    tables = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'assets', 'hero*', 'rig.json'))):
        d = os.path.basename(os.path.dirname(f))
        hid = 'kid' if d == 'hero' else d[len('hero_'):]
        m = json.load(open(f)); m['_dir'] = 'assets/' + d
        tables[hid] = m
    zombies = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'assets', 'zombie_*', 'rig.json'))):
        d = os.path.basename(os.path.dirname(f))
        m = json.load(open(f)); m['_dir'] = 'assets/' + d
        zombies[d[len('zombie_'):]] = m
    js = ('/* generated by tools/build_hero.py — do not edit by hand.\n'
          '   Rig tables for the illustrated heroes (embedded because fetch() fails on file://). */\n'
          'window.YW = window.YW || {};\nYW.HERO_META = ' + json.dumps(tables, separators=(',', ':')) + ';\n'
          'YW.ZOMBIE_META = ' + json.dumps(zombies, separators=(',', ':')) + ';\n')
    open(os.path.join(ROOT, 'js', 'hero-meta.js'), 'w').write(js)
    print('wrote js/hero-meta.js with', list(tables))


if __name__ == '__main__':
    if len(sys.argv) == 2 and sys.argv[1] == '--meta-only':
        write_meta_js(); sys.exit()
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('id'); ap.add_argument('height', type=float)
    ap.add_argument('--skin', default='#EBC4A0'); ap.add_argument('--jacket', default='#6E7A4E')
    ap.add_argument('--trousers', default='#3F4A5C'); ap.add_argument('--pack', default='#8B6A45')
    ap.add_argument('--kind', default='hero', choices=['hero', 'zombie'])
    o = ap.parse_args()
    build(o.sheet, o.id, o.height, {k: hexrgb(getattr(o, k)) for k in ('skin', 'jacket', 'trousers', 'pack')}, o.kind)
    write_meta_js()
