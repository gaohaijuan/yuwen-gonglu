# cut winter sprites: single objects (drop floating bits above, e.g. painted smoke) or a 3x3 sheet
# 图像 Python：环境变量 YW_IMG_PY（装了 Pillow、numpy、opencv 的虚拟环境），不设时用当前解释器
import sys, json, subprocess, os, tempfile
from PIL import Image
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PY=os.environ.get('YW_IMG_PY') or sys.executable
def cut(name):
    out=os.path.join(tempfile.gettempdir(),f'wc_{name}')
    subprocess.run([PY,'-I',f'{root}/tools/cut_sheet.py',f'{root}/art/raw/{name}.png',out],check=True,capture_output=True)
    return out, json.load(open(f'{out}/parts.json'))
def merge(out, parts, dst, maxw):
    x0=min(p['x'] for p in parts); y0=min(p['y'] for p in parts)
    x1=max(p['x']+p['w'] for p in parts); y1=max(p['y']+p['h'] for p in parts)
    c=Image.new('RGBA',(x1-x0,y1-y0),(0,0,0,0))
    for p in parts: c.alpha_composite(Image.open(f"{out}/{p['file']}"),(p['x']-x0,p['y']-y0))
    if c.width>maxw: c=c.resize((maxw,round(c.height*maxw/c.width)),Image.LANCZOS)
    c.save(dst,'WEBP',quality=88,method=6); print(dst,c.size)
def single(name, dst, maxw=900):
    out,parts=cut(name)
    main=max(parts,key=lambda p:p['area'])
    keep=[p for p in parts if p['y']+p['h']>main['y']+0.25*main['h']]
    merge(out,keep,f'{root}/assets/winter/{dst}.webp',maxw)
def sheet(name, ids, cols=3, rows=3, maxw=520):
    out,parts=cut(name)
    W,H=Image.open(f'{root}/art/raw/{name}.png').size
    cells={}
    for p in parts:
        cx=(p['x']+p['w']/2)/W; cy=(p['y']+p['h']/2)/H
        cells.setdefault((min(rows-1,int(cy*rows)),min(cols-1,int(cx*cols))),[]).append(p)
    for i,id in enumerate(ids):
        k=(i//cols,i%cols)
        if id and k in cells: merge(out,cells[k],f'{root}/assets/winter/{id}.webp',maxw)
        elif id: print('MISSING',id)
mode=sys.argv[1]
if mode=='single': single(sys.argv[2],sys.argv[3],int(sys.argv[4]) if len(sys.argv)>4 else 900)
elif mode=='sheet': sheet(sys.argv[2],sys.argv[3].split(','),*map(int,sys.argv[4:6]))   # optional: cols rows (default 3 3)
