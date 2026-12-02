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


def classify_seg(ps, pal, pack=True):
    """jointed sheet: full figure, head, torso, (pack), upper arm, forearm, thigh, shin"""
    want = 8 if pack else 7
    ps = sorted(ps, key=lambda p: -p['h'])
    full = ps[0]
    rest = sorted(ps[1:], key=lambda p: -p['area'])[:want - 1]
    limbs = sorted(rest, key=lambda p: -(p['h'] / p['w']))[:4]
    blobs = [p for p in rest if all(p is not q for q in limbs)]
    # palette-free: the two longer pieces are the lower segments; the one ending in a wide boot is the shin.
    # the thigh is whichever upper segment shares the shin's cloth colour
    def rows_alpha(p): al = p['img'][..., 3] > 128; return al, np.where(al.any(1))[0]
    def foot_ratio(p):
        al, r = rows_alpha(p); n = len(r)
        w = lambda rr: np.ptp(np.where(al[rr])[0]) if al[rr].any() else 0
        return np.mean([w(rr) for rr in r[int(n * 0.9):]]) / max(1, np.median([w(rr) for rr in r[int(n * 0.3):int(n * 0.6)]]))
    def cloth(p, a0=0.25, a1=0.6):
        al, r = rows_alpha(p); sl = slice(r[int(len(r) * a0)], r[int(len(r) * a1)])
        return np.median(p['img'][sl][..., :3][al[sl]].astype(np.float32), 0)
    by_len = sorted(limbs, key=lambda p: -p['h'])
    lowers, uppers = by_len[:2], by_len[2:]
    shin = max(lowers, key=foot_ratio); fore = [p for p in lowers if p is not shin][0]
    thigh = min(uppers, key=lambda p: np.abs(cloth(p) - cloth(shin, 0.1, 0.45)).sum())
    upper_arm = [p for p in uppers if p is not thigh][0]
    arm, leg = (upper_arm, fore), (thigh, shin)
    out = {'full': full}
    ref = hist(full['img'][: int(full['h'] * 0.2)])
    head = max(blobs, key=lambda p: np.minimum(hist(p['img']), ref).sum())
    out['head'] = head
    blobs = [p for p in blobs if p is not head]
    # the torso is cut from the same jacket as the upper arm; whatever is left is the backpack
    out['torso'] = min(blobs, key=lambda p: np.abs(cloth(p, 0.3, 0.9) - cloth(upper_arm, 0.2, 0.8)).sum())
    if pack: out['pack'] = [p for p in blobs if p is not out['torso']][0]
    # the shorter piece of each pair is the upper segment (the lower one carries the hand / boot)
    out['seg'] = {'arm': (arm[0], arm[1]), 'leg': (leg[0], leg[1])}
    return out


def width_at(a, row):
    cols = np.where(a[row])[0]
    return (cols[0], cols[-1]) if len(cols) else (0, 0)


def vsplice(img, a, b, new_len):
    """stretch rows [a, b) of a piece to new_len rows, leaving the round caps / boot / hand untouched"""
    a, b = int(round(a)), int(round(b))
    mid = Image.fromarray(np.ascontiguousarray(img[a:b]), 'RGBA').resize((img.shape[1], max(1, int(round(new_len)))), Image.LANCZOS)
    return np.concatenate([img[:a], np.asarray(mid), img[b:]], 0)


def shin_ankle(a, top, bottom):
    """ankle row of a shin piece: walking up from the sole, where the boot narrows to the shin width"""
    rows = np.arange(int(top), int(bottom))
    widths = np.array([np.ptp(np.where(a[r])[0]) if a[r].any() else 0 for r in rows])
    shin = np.median(widths[: max(1, len(widths) // 2)])
    foot = [r for r, w in zip(rows, widths) if w > shin * 1.3]
    return float((foot[0] if foot else bottom - (bottom - top) * 0.25) - shin * 0.25)


def join_limb(up, lo, leg, balance=True):
    """stack the upper and lower segment so their round joint caps share one centre; returns the
    composite plus each segment drawn alone in the same frame, and joint rows in frame pixels"""
    ua, la = up['img'][..., 3] > 128, lo['img'][..., 3] > 128
    ur = np.where(ua.any(1))[0]; lr = np.where(la.any(1))[0]
    u0, u1, l0, l1 = ur[0], ur[-1], lr[0], lr[-1]
    # cap radius = half the piece width just inside each end
    def half(a, row): c0, c1 = width_at(a, row); return (c1 - c0) / 2, (c0 + c1) / 2
    ru_top, cx_top = half(ua, u0 + max(2, (u1 - u0) // 12))
    ru, cxu = half(ua, u1 - max(2, (u1 - u0) // 12))
    rl, cxl = half(la, l0 + max(2, (l1 - l0) // 12))
    if balance:
        # Codex draws the thigh / upper arm too short and the shin / forearm too long, which folds the knee
        # into odd places when crouching. Re-proportion the plain middle of each piece (caps, boot and hand
        # keep their drawn shape): thigh = shin (knee→ankle); upper arm 45% / forearm+hand 55%.
        U = (u1 - ru) - (u0 + ru_top)
        if leg:
            fixed_from = shin_ankle(la, l0 + rl, l1)
            L = fixed_from - (l0 + rl); tot = U + L; U2, L2 = tot / 2, tot / 2
        else:
            fixed_from = l1 - (l1 - l0) * 0.22
            L = fixed_from - (l0 + rl); fixed = l1 - fixed_from; tot = U + L + fixed
            U2 = 0.45 * tot; L2 = 0.55 * tot - fixed
        if L > 0 and U > 0 and abs(U2 / U - 1) > 0.08:
            print(f"  {'leg' if leg else 'arm'}: upper {U:.0f}px -> {U2:.0f}px, lower {L:.0f}px -> {L2:.0f}px")
            up = dict(up, img=vsplice(up['img'], u0 + ru_top, u1 - ru, U2))
            lo = dict(lo, img=vsplice(lo['img'], l0 + rl, fixed_from, L2))
            for d in (up, lo): d['h'], d['w'] = d['img'].shape[0], d['img'].shape[1]
            return join_limb(up, lo, leg, balance=False)
    ju, jl = u1 - ru, l0 + rl                       # joint centres inside each piece
    dx, dy = cxu - cxl, ju - jl                     # where the lower piece goes, relative to the upper
    x0 = min(0, dx); y0 = min(0, dy)
    W = int(max(up['w'], dx + lo['w']) - x0) + 1; H = int(max(up['h'], dy + lo['h']) - y0) + 1
    def place(arr, ox, oy):
        c = np.zeros((H, W, 4), np.uint8); ox, oy = int(round(ox - x0)), int(round(oy - y0))
        c[oy:oy + arr.shape[0], ox:ox + arr.shape[1]] = arr; return c
    U, L = place(up['img'], 0, 0), place(lo['img'], dx, dy)
    comp = L.copy(); m = U[..., 3:4].astype(np.float32) / 255
    comp = (U * m + comp * (1 - m)).astype(np.uint8); comp[..., 3] = np.maximum(U[..., 3], L[..., 3])
    info = {'pivot': [cx_top - x0, u0 + ru_top - y0], 'split': ju - y0}
    bottom = dy + l1 - y0
    if leg:
        # ankle: walking up from the sole, the first row where the boot narrows to the shin width
        la2 = L[..., 3] > 128; rows = np.arange(int(info['split'] + rl), int(bottom))
        widths = np.array([np.ptp(np.where(la2[r])[0]) if la2[r].any() else 0 for r in rows])
        shin = np.median(widths[: max(1, len(widths) // 2)])
        foot = [r for r, w in zip(rows, widths) if w > shin * 1.3]
        info['ankle'] = float((foot[0] if foot else bottom - (bottom - info['split']) * 0.25) - shin * 0.25)
    info['len'] = bottom - info['pivot'][1]
    return comp, U, L, info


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


def resize(arr, S, Sy=None):
    img = Image.fromarray(arr, 'RGBA')
    w, h = max(1, round(img.width * S)), max(1, round(img.height * (Sy or S)))
    f = np.asarray(img).astype(np.float32) / 255; pm = f.copy(); pm[..., :3] *= pm[..., 3:4]
    small = Image.fromarray((pm * 255).astype(np.uint8), 'RGBA').resize((w, h), Image.LANCZOS)
    s2 = np.asarray(small).astype(np.float32) / 255; al = np.maximum(s2[..., 3:4], 1e-4)
    s2[..., :3] = np.where(s2[..., 3:4] > 0, s2[..., :3] / al, 0)
    return Image.fromarray((np.clip(s2, 0, 1) * 255).astype(np.uint8), 'RGBA')


def build(sheet, hid, height, pal, kind='hero', seg=False):
    rgba, a = unmix(sheet)
    ps = pieces(rgba, a)
    if seg:
        parts = classify_seg(ps, pal, pack=(kind == 'hero'))
        for limb, leg in (('arm', False), ('leg', True)):
            comp, U, L, info = join_limb(*parts['seg'][limb], leg)
            for side in 'FB':
                parts[limb + side] = {'img': comp, 'segU': U, 'segL': L, 'joint': info}
        parts['seg_src'] = parts.pop('seg')
    else:
        parts = classify(ps, pal, pack=(kind == 'hero'))
    _, _, f0, f1 = ends(parts['full']['img'])
    src_upp = height / (f1 - f0)               # world units per sheet pixel
    S = src_upp / FINAL_UPP
    Sfull = S
    fit = {}
    if seg:
        # Codex tends to draw the loose pieces bigger than the reference figure: measure the head in both
        # (widest row of the head piece vs the widest row in the top band of the full figure) and rescale
        def widest(a, r0, r1): return max((np.ptp(np.where(a[r])[0]) if a[r].any() else 0) for r in range(r0, r1))
        fa = parts['full']['img'][..., 3] > 128; ha = parts['head']['img'][..., 3] > 128
        hr = np.where(ha.any(1))[0]
        k = widest(ha, hr[0], hr[-1]) / widest(fa, f0, f0 + int((f1 - f0) * 0.13))
        # refine on matching bands (crown down to 85% of the way to the neck), so loose hair spreading
        # below the chin or a scarf around the neck never counts on one side only
        hrgb0 = parts['head']['img'][..., :3].astype(np.float32)
        lo_arm0 = parts['seg_src']['arm'][1]['img']; al0 = lo_arm0[..., 3] > 220; rr = np.where(al0.any(1))[0]
        skin0 = np.median(lo_arm0[rr[int(len(rr) * 0.9)]:][..., :3][al0[rr[int(len(rr) * 0.9)]:]].astype(np.float32), 0)
        hsk0 = ndimage.binary_opening((np.sqrt(((hrgb0 - skin0) ** 2).sum(-1)) < 42) & ha, iterations=2)
        skr = np.where(hsk0.sum(1) >= 4)[0]
        neck0 = skr[-1] if len(skr) and skr[-1] > hr[0] + (hr[-1] - hr[0]) * 0.5 else hr[-1]
        band = (neck0 - hr[0]) * 0.85
        for _ in range(3):
            k = widest(ha, hr[0], hr[0] + int(band)) / widest(fa, f0, f0 + int(band / k))
        print(f'piece scale vs full figure: {k:.2f}')
        S = S / k
        # limb lengths: Codex rarely draws the loose limbs exactly as long as the figure's, so measure the
        # figure (hem = first trouser row over the feet, hand = lowest skin below the head) and fit each limb
        # colours sampled from the pieces themselves: the hand at the bottom of the forearm, the thigh's cloth
        def median_rgb(arr, r0=0.0, r1=1.0):
            al = arr[..., 3] > 220; rows = np.where(al.any(1))[0]; a0, a1 = rows[0], rows[-1]
            band = slice(int(a0 + (a1 - a0) * r0), int(a0 + (a1 - a0) * r1) + 1)
            return np.median(arr[band][..., :3][al[band]].astype(np.float32), 0)
        up_arm, lo_arm = parts['seg_src']['arm']; up_leg, _ = parts['seg_src']['leg']
        pal = dict(pal, skin=median_rgb(lo_arm['img'], 0.9, 1.0), trousers=median_rgb(up_leg['img'], 0.2, 0.8))
        print('sampled skin', pal['skin'].astype(int), 'trousers', pal['trousers'].astype(int))
        F = parts['full']['img']; fa2 = F[..., 3] > 200; fh0 = f1 - f0
        rgb = F[..., :3].astype(np.float32)
        near = lambda col, tol: (np.sqrt(((rgb - col) ** 2).sum(-1)) < tol) & fa2
        sole_cols = np.where(fa2[f1 - int(fh0 * 0.03)])[0]
        c0, c1 = sole_cols[0], sole_cols[-1]
        tr = near(pal['trousers'], 40)[:, c0:c1 + 1]
        # hem: climb from the knees while the trousers still fill the leg band
        share = lambda r: tr[r].sum() / max(1, fa2[r, c0:c1 + 1].sum())
        # (a hanging hand covers the band for a while: only stop after a long run without trousers)
        hem = r = f0 + int(fh0 * 0.75); gap = 0
        while r > f0 + fh0 * 0.4 and gap < fh0 * 0.06:
            r -= 1
            if share(r) >= 0.25: hem, gap = r, 0
            else: gap += 1
        # hand: bottom of the largest skin blob between the shoulders and the knees
        # (only over the leg columns, so the backpack never counts; shading splits the hand, so merge first)
        zone = np.zeros_like(fa2); zone[f0 + int(fh0 * 0.35): f0 + int(fh0 * 0.8), c0:c1 + 1] = True
        lab, n = ndimage.label(ndimage.binary_dilation(near(pal['skin'], 40) & zone, iterations=4) & zone)
        hand = None
        if n:
            big = 1 + int(np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))))
            hand = int(np.where((lab == big).any(1))[0][-1])
        fit = {}
        tor = parts['torso']['img'][..., 3] > 128; tr_rows = np.where(tor.any(1))[0]
        torso_h = (tr_rows[-1] - tr_rows[0]) / k * 0.988            # torso piece height in figure pixels
        leg_target = (f1 - hem) + 0.03 * fh0                         # hip sits 3% of the height above the hem
        fit['leg'] = leg_target * k / parts['legF']['joint']['len']
        if hand and hand < hem + fh0 * 0.03:
            print('hand not clearly below the hem: measurement unreliable, arms follow the legs'); hand = None
        if not hand:
            fit['arm'] = fit['leg'] * 0.85        # typical arm/leg correction across the other sheets
        if hand:
            shoulder = hem - 0.73 * torso_h                         # rig: shoulder = top + 0.27 * torso height
            fit['arm'] = (hand - shoulder) * k / (parts['armF']['joint']['len'] * 0.97)
        # torso: whatever height makes the assembled puppet as tall as the figure
        # (sole→hem + torso − neck overlap + head above the neck pivot), all in figure pixels
        hd = parts['head']['img'][..., 3] > 128; hd_rows = np.where(hd.any(1))[0]
        # neck = lowest skin row of the head piece (long hair hangs below it, so the piece's bottom edge lies)
        hrgb = parts['head']['img'][..., :3].astype(np.float32)
        hsk = (np.sqrt(((hrgb - pal['skin']) ** 2).sum(-1)) < 42) & (parts['head']['img'][..., 3] > 220)
        hsk = ndimage.binary_opening(hsk, iterations=2)
        sk_rows = np.where(hsk.sum(1) >= 4)[0]
        neck_row = sk_rows[-1] if len(sk_rows) and sk_rows[-1] > hd_rows[0] + (hd_rows[-1] - hd_rows[0]) * 0.5 else hd_rows[-1]
        parts['head']['neck'] = (float(np.median(np.where(hsk[neck_row])[0])) if hsk[neck_row].any() else None, float(neck_row))
        head_h = (neck_row - hd_rows[0]) / k
        torso_target = fh0 - (f1 - hem) + 0.035 * fh0 - (head_h - 0.044 * fh0)
        ty = torso_target / torso_h
        fit['tor'] = (ty ** 0.5, ty); fit['pac'] = 1.0     # the torso piece is drawn squat: stretch it mostly in height
        print('figure hem/hand rows', hem, hand, 'limb fit', {a: np.round(b, 2).tolist() for a, b in fit.items()})
    out = os.path.join(ROOT, 'assets', f'{kind}_{hid}')
    os.makedirs(out, exist_ok=True)
    meta = {}
    # pivots in sheet pixels; inset values are expressed as a fraction of the full figure height
    fh = (f1 - f0) * (Sfull / S)           # insets below are fractions of the figure, in piece pixels
    S_base = S
    src = parts.pop('seg_src', None)
    for n, p in parts.items():
        f = fit.get(n[:3], 1) if seg else 1
        fx, fy = f if isinstance(f, tuple) else (f, f)
        S = S_base * fx; Sy = S_base * fy
        arr = p['img']
        dim = (lambda x: np.asarray(ImageEnhance.Brightness(Image.fromarray(x, 'RGBA')).enhance(0.8)))
        if n == 'legB' or (n == 'armB' and 'joint' in p): arr = dim(arr)
        info = {}
        if 'joint' in p:
            # jointed limb: the two drawn segments, each alone in the limb's frame, plus true joint rows
            info = dict(p['joint'])
            for suf, key in (('_u', 'segU'), ('_l', 'segL')):
                sa = p[key] if n[-1] == 'F' else dim(p[key])
                resize(np.ascontiguousarray(sa), S).save(os.path.join(out, f'{n}{suf}.png'), optimize=True)
        elif n == 'head':
            cx, by, _, _ = ends(arr, top=False)
            if p.get('neck'):
                nx, ny = p['neck']; cx = nx if nx is not None else cx; by = ny
            info['pivot'] = [cx, by - fh * 0.044]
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
        elif n in ('armF', 'armB') and 'joint' not in p:
            cx, ty, r0, r1 = ends(arr, top=True); inset = fh * 0.05
            info['pivot'] = [cx, ty + inset]; info['len'] = r1 - ty - inset
        elif n in ('legF', 'legB') and 'joint' not in p:
            cx, ty, r0, r1 = ends(arr, top=True); inset = fh * 0.06
            info['pivot'] = [cx, ty + inset]; info['len'] = r1 - ty - inset
        elif n == 'pack':
            info['pivot'] = [arr.shape[1] * 0.5, arr.shape[0] * 0.5]
        elif n == 'full':
            cx, by, _, _ = ends(arr, top=False); info['pivot'] = [arr.shape[1] * 0.5, by]
        small = resize(np.ascontiguousarray(arr), Sfull if n == 'full' else S, Sfull if n == 'full' else Sy)
        small.save(os.path.join(out, f'{n}.png'), optimize=True)
        info['w'], info['h'] = small.width, small.height
        Sn, Sny = (Sfull, Sfull) if n == 'full' else (S, Sy)
        for k in ('pivot', 'eye', 'eyeSize'):
            if k in info: info[k] = [round(info[k][0] * Sn, 1), round(info[k][1] * Sny, 1)]
        if 'joint' in p: info['seg'] = 1
        for k in ('len', 'top', 'split', 'ankle'):
            if k in info: info[k] = round(info[k] * Sny, 1)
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
    ap.add_argument('--seg', action='store_true', help='jointed sheet: upper/lower arm and leg drawn as separate pieces')
    o = ap.parse_args()
    build(o.sheet, o.id, o.height, {k: hexrgb(getattr(o, k)) for k in ('skin', 'jacket', 'trousers', 'pack')}, o.kind, o.seg)
    write_meta_js()
