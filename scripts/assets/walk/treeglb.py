# npz/pkl -> raw glb (wood parts + leaf cards) and the packed atlases
from scipy.ndimage import uniform_filter
import sys,struct,json,pickle,io,numpy as np
from PIL import Image,ImageFilter
def bleed(im):  # spread leaf colour under the transparent pixels so mip levels stay green
    a=np.asarray(im.convert('RGBA')).astype(np.float32);rgb=a[...,:3]*(a[...,3:]/255);w=a[...,3:]/255;out=a[...,:3].copy();mask=w[...,0]<.98
    cr,cw=rgb,w;acc=np.zeros_like(rgb);aw=np.zeros_like(w)
    for r in (2,6,18,50):
        def bl(x): return np.stack([uniform_filter(x[...,i],r*2+1) for i in range(x.shape[2])],-1)
        b=bl(rgb.astype(np.float32));bw=bl(w.astype(np.float32));k=(aw<.02);acc=np.where(k,b,acc);aw=np.where(k,bw,aw)
    fill=acc/np.maximum(aw,1e-4);t=w;out=np.where(mask[...,None],a[...,:3]*t+fill*(1-t),out);return Image.fromarray(np.concatenate([np.clip(out,0,255),a[...,3:]],-1).astype(np.uint8),'RGBA')
def glb(prims,path):
    bin=b'';acc=[];bv=[];mats=[];imgs=[];texs=[];ps=[]
    def add(b,target=None):
        nonlocal bin
        while len(bin)%4: bin+=b'\0'
        bv.append(dict(buffer=0,byteOffset=len(bin),byteLength=len(b),**({'target':target} if target else {})));bin+=b;return len(bv)-1
    def ac(a,t,ct=5126,target=34962):
        a=np.asarray(a);d=dict(bufferView=add(a.tobytes(),target),componentType=ct,count=len(a),type=t)
        if t=='VEC3' and ct==5126: d['min']=a.min(0).tolist();d['max']=a.max(0).tolist()
        acc.append(d);return len(acc)-1
    def tex(p):
        b=open(p,'rb').read() if isinstance(p,str) else p;imgs.append(dict(bufferView=add(b),mimeType='image/png' if b[:4]==b'\x89PNG' else 'image/jpeg'));texs.append(dict(source=len(imgs)-1,sampler=0));return dict(index=len(texs)-1)
    for q in prims:
        at=dict(POSITION=ac(q['p'].astype(np.float32),'VEC3'),NORMAL=ac(q['n'].astype(np.float32),'VEC3'),TEXCOORD_0=ac(q['u'].astype(np.float32),'VEC2'))
        if 'c' in q: at['COLOR_0']=ac(q['c'].astype(np.float32),'VEC4')
        idx=q.get('i');idx=np.arange(len(q['p'])) if idx is None else idx
        m=dict(name=q['name'],pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=1))
        if q['tex'][0]: m['pbrMetallicRoughness']['baseColorTexture']=tex(q['tex'][0])
        if len(q['tex'])>1 and q['tex'][1]: m['normalTexture']=tex(q['tex'][1])
        if q.get('mask'): m['alphaMode']='MASK';m['alphaCutoff']=.4;m['doubleSided']=True
        mats.append(m);ps.append(dict(attributes=at,indices=ac(idx.astype(np.uint32),'SCALAR',5125,34963),material=len(mats)-1))
    J=dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0,name='tree')],meshes=[dict(primitives=ps)],materials=mats,accessors=acc,bufferViews=bv,buffers=[dict(byteLength=len(bin))],images=imgs,textures=texs,samplers=[dict(wrapS=10497,wrapT=10497)])
    j=json.dumps(J).encode();j+=b' '*(-len(j)%4);bin+=b'\0'*(-len(bin)%4)
    open(path,'wb').write(struct.pack('<III',0x46546C67,2,12+8+len(j)+8+len(bin))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(bin),0x004E4942)+bin)
import os
def grow(p,f): q=p.reshape(-1,4,3);c=q.mean(1,keepdims=True);return (c+(q-c)*f).reshape(-1,3)
for key in sys.argv[1:]:
    L=np.load(f'tree/{key}_leaf.npz');W=pickle.load(open(f'tree/{key}_wood.pkl','rb'))
    A=Image.new('RGBA',(1024,1024))
    for j in range(4): A.paste(bleed(Image.open(f'tree/{key}_t{j}.png')),((j%2)*512,(j//2)*512))
    b=io.BytesIO();A.save(b,'PNG');os.makedirs(f'treeraw',exist_ok=True)
    glb([dict(name='wood_'+w['name'],p=w['p'],n=w['n'],u=w['u'],tex=w['tex'][:2]) for w in W],f'treeraw/{key}_wood.glb')
    glb([dict(name='leaf',p=grow(L['pos'],{'jac':1.55,'small':1.3}.get(key,1)),n=L['nor'],u=L['uv'],c=L['col'],i=L['idx'],tex=[b.getvalue()],mask=1)],f'treeraw/{key}_leaf.glb')
    bleed(Image.open(f'tree/{key}_far.png')).save(f'treeraw/{key}_far.png');print(key,L['H'],L['half'],len(L['idx'])//3,sum(len(w['p'])//3 for w in W))
