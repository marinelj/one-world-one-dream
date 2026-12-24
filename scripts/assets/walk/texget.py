# downloads albedo / normal / rough 1k maps and packs: <out>_a.webp (albedo) and <out>_n.webp (normal x, normal y, roughness)
import json,sys,os,io,urllib.request,concurrent.futures as cf
from PIL import Image
os.makedirs('tex',exist_ok=True);os.makedirs('texout',exist_ok=True)
def J(u): return json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=60).read())
def G(u,p):
    if not os.path.exists(p): open(p,'wb').write(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=120).read())
    return Image.open(p)
def f(a):
    out,n,sz=a.split('=')[0],a.split('=')[1].split(':')[0],int((a.split(':')+['1024'])[1])
    try:
        j=J('https://api.polyhaven.com/files/'+n)
        k=[x for x in j if x.lower() in('diffuse','diff','col','col_01','coll1','col1','diff_png')] or [x for x in j if 'diff' in x.lower() or 'col' in x.lower()]
        A=G(j[k[0]]['1k']['jpg']['url'],f'tex/{n}_a.jpg').convert('RGB')
        N=G(j['nor_gl']['1k']['jpg']['url'],f'tex/{n}_n.jpg').convert('RGB')
        rk=[x for x in j if 'rough' in x.lower()]
        r=G(j[rk[0]]['1k']['jpg']['url'],f'tex/{n}_r.jpg').convert('L') if rk else Image.new('L',N.size,220)
        r=r.resize(N.size);x,y,_=N.split()
        A.resize((sz,sz),Image.LANCZOS).save(f'texout/{out}_a.webp',quality=80,method=6)
        Image.merge('RGB',(x,y,r)).resize((sz,sz),Image.LANCZOS).save(f'texout/{out}_n.webp',quality=82,method=6)
        return f'{out} {n} {k[0]} a{os.path.getsize(f"texout/{out}_a.webp")//1024}K n{os.path.getsize(f"texout/{out}_n.webp")//1024}K'
    except Exception as e: return f'{out} {n} ERR {e!r}'
with cf.ThreadPoolExecutor(8) as ex:
    for r in ex.map(f,sys.argv[1:]): print(r)
