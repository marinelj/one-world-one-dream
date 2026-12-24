# a full conifer: trunk + whorls of drooping boughs. The bough picture is composed from twigs of the scanned fir.
import json,struct,io,sys,pickle,numpy as np
from PIL import Image,ImageFilter
sys.argv=['x'];exec(open('/home/user/qa/treeglb.py').read().split('import os\n')[0])
rng=np.random.default_rng(11)
d=open('/home/user/qa/tree_fir_a.orig.glb','rb').read();l=struct.unpack('<I',d[12:16])[0];J=json.loads(d[20:20+l]);bn=d[20+l+8:]
def im(k): b=J['bufferViews'][J['images'][k]['bufferView']];o=b.get('byteOffset',0);return bn[o:o+b['byteLength']]
A=Image.open(io.BytesIO(im(2))).convert('RGBA')
# twigs that point to the right after turning; crop boxes in the 1024 atlas: (box, angle)
raw=A.crop((512,640,860,990));raw2=A.crop((700,560,1024,890))
def trim(i,ang):
    r=i.rotate(ang,expand=True,resample=Image.BICUBIC);return r.crop(r.getchannel('A').point(lambda v:255 if v>90 else 0).getbbox())
T=[trim(raw,42),trim(raw2,42)]
def bough(W=1024,H=512,seed=0):
    r=np.random.default_rng(seed);S=Image.new('RGBA',(W,H));cy=H/2
    def put(t,x,y,ang,ln,dark):
        s=ln/t.width;q=t.resize((max(4,int(t.width*s)),max(4,int(t.height*s*1.15))),Image.LANCZOS)
        if r.random()<.5:q=q.transpose(Image.FLIP_TOP_BOTTOM)
        a=np.asarray(q).astype(np.float32).copy();a[...,:3]*=np.array([dark*.92,dark,dark*.95]);q=Image.fromarray(np.clip(a,0,255).astype(np.uint8),'RGBA')
        c=Image.new('RGBA',(2*q.width+4,2*q.width+4));c.paste(q,(q.width+2,q.width+2-q.height//2),q);c=c.rotate(ang,resample=Image.BICUBIC);S.alpha_composite(Image.new('RGBA',(1,1)));
        X,Y=int(x-c.width/2),int(y-c.height/2);L=Image.new('RGBA',S.size);L.paste(c,(X,Y));S.alpha_composite(L)
    n=17
    for layer in range(2):
        for i in range(n):
            t=(i+.5*layer)/n;x=26+t*(W*.80);reach=H*.47*(.35+.65*min(1,t*4))*(1-t*.62)
            for sd in (1,-1):
                put(T[int(r.integers(2))],x+r.uniform(-9,9),cy,sd*(50-t*16+r.uniform(-7,7)),reach*1.28*r.uniform(.85,1.1),(.58+.5*t)*(1 if layer else .72)*r.uniform(.9,1.12))
    for k in range(3): put(T[k%2],W*.70+k*12,cy,r.uniform(-7,7),W*.27,1.1)
    return S
B=[bough(seed=3),bough(seed=8)];AT=Image.new('RGBA',(1024,1024));AT.paste(B[0],(0,0));AT.paste(B[1],(0,512));AT=bleed(AT)
bb=io.BytesIO();AT.save(bb,'PNG')
def tree(H,key,nl,Lm,seed):
    r=np.random.default_rng(seed);P=[];N=[];U=[];C=[];I=[]
    def strip(o,az,pit,L,tile,droop,lit,roll,ph):
        # a bough bent over 4 steps, folded like a shallow roof along its stem
        nonlocal P
        f=np.array([np.sin(az),0,np.cos(az)]);sd=np.array([np.cos(az),0,-np.sin(az)]);up=np.array([0,1.,0]);wid=L*.46;p=o.copy();b=len(P);ns=4;a=pit
        for i in range(ns+1):
            t=i/ns;d_=f*np.cos(a)+up*np.sin(a);nn=-f*np.sin(a)+up*np.cos(a);s2=sd*np.cos(roll)+nn*np.sin(roll)
            for j in (-1,0,1):
                q=p+s2*j*wid*.5*(1 if i else .9)-nn*abs(j)*wid*.13;P.append(q);g=nn*.75+f*.35*(t+.2)+s2*j*.35;N.append(g/np.linalg.norm(g));U.append([.012+.976*t,(tile+.5+j*.485)/2]);C.append([min(1,(t*.7+.1)*(.25+.75*L/Lm)),lit*(.30+.70*t),ph,1])
            p=p+d_*L/ns;a-=droop/ns if i<ns-1 else -droop*.55
        for i in range(ns):
            for j in (0,1):
                a0=b+i*3+j;I.extend([a0,a0+1,a0+3,a0+1,a0+4,a0+3])
    y0=.07*H
    for k in range(nl):
        t=k/(nl-1);y=y0+(H*.985-y0)*(1-(1-t)**1.12);L=Lm*(1-t)**.82*(.62+.38*min(1,t*7))+.10*Lm*(1-t*.6);n=int(round(8.4-3.2*t));a0=r.uniform(0,6.28)
        for q in range(n):
            az=a0+q*6.283/n+r.uniform(-.2,.2);l2=L*r.uniform(.78,1.14);pit=.62*t-.10+r.uniform(-.1,.1);o=np.array([0,y+r.uniform(-.5,.5)*H/nl,0]);strip(o,az,pit,l2,int(r.integers(2)),.62-.25*t,.55+.45*t,r.uniform(-.16,.16),r.random())
    for q in range(3): strip(np.array([0,H*.93,0]),q*2.1,1.36,H*.085,q%2,0,1,0,.5)
    P_=np.array(P);print(key,'boughs',len(P)//15,'tris',len(I)//3,'half',np.abs(P_[:,[0,2]]).max(),'top',P_[:,1].max())
    glb([dict(name='leaf',p=P_,n=np.array(N),u=np.array(U),c=np.array(C),i=np.array(I),tex=[bb.getvalue()],mask=1)],f'treeraw/{key}_leaf.glb')
    ns=9;hs=[0,.02,.05,.2,.5,.8,1.0];rr=[.0215,.0165,.0145,.0125,.0080,.0036,.0006];p=[];n_=[];u=[];ii=[]
    for i,(h,rad) in enumerate(zip(hs,rr)):
        for j in range(ns+1):
            a=j/ns*6.2832;p.append([np.sin(a)*rad*H,h*H-.15*(i==0),np.cos(a)*rad*H]);n_.append([np.sin(a),.05,np.cos(a)]);u.append([j/ns*1.5,h*H*.9])
    for i in range(len(hs)-1):
        for j in range(ns): a=i*(ns+1)+j;ii+= [a,a+1,a+ns+1,a+1,a+ns+2,a+ns+1]
    glb([dict(name='wood_fir',p=np.array(p),n=np.array(n_),u=np.array(u),i=np.array(ii),tex=[png(0),png(1)])],f'treeraw/{key}_wood.glb')
def png(k): b=io.BytesIO();Image.open(io.BytesIO(im(k))).convert('RGB').save(b,'PNG');return b.getvalue()
tree(8.6,'sprucea',30,2.05,4);tree(7.6,'spruceb',25,1.45,9)
b=Image.new('RGB',AT.size,(200,120,200));b.paste(AT,(0,0),AT);b.save('/tmp/bough.jpg')
