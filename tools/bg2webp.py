import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
# crop to 16:9 then 1600x900
W, H = im.size; tw = min(W, round(H * 16 / 9)); th = round(tw * 9 / 16)
l = (W - tw) // 2; t = (H - th) // 2
im.crop((l, t, l + tw, t + th)).resize((1600, 900), Image.LANCZOS).save(dst, quality=86)
print(dst, im.size)
