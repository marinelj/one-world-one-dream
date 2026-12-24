# dog, cat and horse: smooth bodies built from rounded cones, meshed, coloured and rigged (bones only move, never turn, in the rest pose)
import numpy as np,json,struct,sys
from skimage.measure import marching_cubes
import fast_simplification as fs
def hexc(h): c=np.array([int(h[i:i+2],16) for i in (1,3,5)])/255;return np.where(c<.04045,c/12.92,((c+.055)/1.055)**2.4)
S=lambda *p:[np.array(p,float)]
class Beast:
    def __init__(s,name,vox,k): s.name=name;s.vox=vox;s.k=k;s.pr=[];s.bones=[];s.eyes=[]
    def bone(s,n,parent,at): s.bones.append((n,parent,np.array(at,float)))
    def cone(s,bone,a,b,ra,rb,sx=1,k=None,col=None,sz=1): s.pr.append((bone,np.array(a,float),np.array(b,float),ra,rb,sx,s.k if k is None else k,col,sz))
    def pair(s,bone,a,b,ra,rb,**q):
        for sg,sd in ((1,'l'),(-1,'r')): s.cone(bone.replace('?',sd),(a[0]*sg,a[1],a[2]),(b[0]*sg,b[1],b[2]),ra,rb,**q)
    def one(s,P,q):
        _,a,b,ra,rb,sx,_,_,sz=q;w=np.array([sx,1,sz]);m=(a+b)/2;A=(a-m)/w;B=(b-m)/w;Q=(P-m)/w;ba=B-A;L=max(ba@ba,1e-9);h=np.clip(((Q-A)@ba)/L,0,1);return (np.linalg.norm(Q-A-h[...,None]*ba,axis=-1)-(ra+(rb-ra)*h))*min(sx,sz,1)
    def sdf(s,P):
        d=None
        for q in s.pr:
            e=s.one(P,q);k=q[6]
            if d is None: d=e;continue
            h=np.clip(.5+.5*(d-e)/k,0,1);d=d*(1-h)+e*h-k*h*(1-h)
        return d
    def build(s,tris,colour,out):
        pts=np.array([p for q in s.pr for p in (q[1]-q[3],q[1]+q[3],q[2]-q[4],q[2]+q[4])]);lo=pts.min(0)-3*s.vox;hi=pts.max(0)+3*s.vox
        ax=[np.arange(lo[i],hi[i],s.vox) for i in range(3)];shp=[len(a) for a in ax];D=np.empty(shp,np.float32)
        for i,x in enumerate(ax[0]): g=np.stack(np.meshgrid([x],ax[1],ax[2],indexing='ij'),-1)[0];D[i]=s.sdf(g)
        V,F,_,_=marching_cubes(D,0,spacing=(s.vox,)*3);V=V+lo;F=F[:,::-1] if np.dot(np.cross(V[F[0,1]]-V[F[0,0]],V[F[0,2]]-V[F[0,0]]),np.ones(3)) is None else F
        V,F=fs.simplify(V.astype(np.float32),F.astype(np.int32),target_count=tris);V=V.astype(float)
        e=s.vox*.6;N=np.stack([s.sdf(V+np.eye(3)[i]*e)-s.sdf(V-np.eye(3)[i]*e) for i in range(3)],-1);V=V-N/np.maximum((N**2).sum(-1,keepdims=True),1e-12)*s.sdf(V)[:,None]*2*e*.9;N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
        c=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);
        if (c*N[F[:,0]]).sum()<0: F=F[:,::-1]
        names=[b[0] for b in s.bones];W=np.zeros((len(V),len(names)));ds=np.stack([s.one(V,q) for q in s.pr],1);sg=s.k*.75
        for j,q in enumerate(s.pr): W[:,names.index(q[0])]=np.maximum(W[:,names.index(q[0])],np.exp(-(np.maximum(ds[:,j],0)/sg)**2))
        C=colour(V,N,ds,s)
        # eyes
        for (x,y,z,r,cl) in s.eyes:
            for sg_ in (1,-1):
                n=len(V);u,v=np.meshgrid(np.linspace(0,2*np.pi,13),np.linspace(0,np.pi,9));q=np.stack([np.sin(v)*np.cos(u),np.cos(v),np.sin(v)*np.sin(u)],-1).reshape(-1,3);fw=np.array([sg_*.75,.12,.65]);fw/=np.linalg.norm(fw);dt=q@fw
                V=np.vstack([V,q*r+[sg_*x,y,z]]);N=np.vstack([N,q]);f=[];[f.extend([[n+a*13+b,n+a*13+b+1,n+a*13+b+13],[n+a*13+b+1,n+a*13+b+14,n+a*13+b+13]]) for a in range(8) for b in range(12)];F=np.vstack([F,np.array(f)[:,::-1] if np.cross(q[14]-q[13],q[26]-q[13])@q[13]<0 else np.array(f)])
                w=np.zeros((len(q),len(names)));w[:,names.index('head')]=1;W=np.vstack([W,w]);iris=hexc(cl);C=np.vstack([C,np.where(dt[:,None]>.80,hexc('#050403'),np.where(dt[:,None]>.45,iris,hexc('#0c0806')))])
        J=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,J,1);w[w<.02]=0;bad=w.sum(1)<=0;w[bad,0]=1;w/=w.sum(1,keepdims=True);J=np.where(w>0,J,0)
        write(out,V,N,C,J,w,F,s.bones);print(s.name,len(V),'verts',len(F),'tris',V.min(0).round(2),V.max(0).round(2))
def write(path,V,N,C,J,W,F,bones):
    b=b'';bv=[];ac=[]
    def add(a,t,ct,tgt=34962,norm=False):
        nonlocal b
        while len(b)%4:b+=b'\0'
        r=a.tobytes();bv.append(dict(buffer=0,byteOffset=len(b),byteLength=len(r),**({'target':tgt} if tgt else {})));b+=r;d=dict(bufferView=len(bv)-1,componentType=ct,count=len(a),type=t)
        if norm:d['normalized']=True
        if ct==5126 and t=='VEC3':d['min']=a.min(0).tolist();d['max']=a.max(0).tolist()
        ac.append(d);return len(ac)-1
    n4=np.zeros((len(N),4),np.int8);n4[:,:3]=np.clip(np.round(N*127),-127,127);c4=np.full((len(C),4),255,np.uint8);c4[:,:3]=np.clip(np.round(np.clip(C,0,1)*255),0,255);w=np.round(W*255).astype(int);w[:,0]+=255-w.sum(1)
    p=add(V.astype(np.float32),'VEC3',5126);nn=len(ac);b+=b'\0'*(-len(b)%4);bv.append(dict(buffer=0,byteOffset=len(b),byteLength=n4.nbytes,byteStride=4,target=34962));b+=n4.tobytes();ac.append(dict(bufferView=len(bv)-1,componentType=5120,normalized=True,count=len(N),type='VEC3'))
    at=dict(POSITION=p,NORMAL=nn,COLOR_0=add(c4,'VEC4',5121,norm=True),JOINTS_0=add(J.astype(np.uint8),'VEC4',5121),WEIGHTS_0=add(w.astype(np.uint8),'VEC4',5121,norm=True));ix=add(F.astype(np.uint16 if len(V)<65536 else np.uint32).reshape(-1),'SCALAR',5123,34963)
    nm=[q[0] for q in bones];pos={q[0]:q[2] for q in bones};nodes=[];ib=np.zeros((len(bones),16),np.float32)
    for i,(n,par,at_) in enumerate(bones): nodes.append(dict(name=n,translation=(at_-(pos[par] if par else 0)).tolist()));M=np.eye(4);M[:3,3]=-at_;ib[i]=M.T.reshape(-1)
    for i,(n,par,_) in enumerate(bones):
        if par: nodes[nm.index(par)].setdefault('children',[]).append(i)
    ibm=add(ib,'MAT4',5126,None);nodes.append(dict(name='mesh',mesh=0,skin=0));nodes.append(dict(name='root',children=[0,len(nodes)-1]))
    j=dict(asset=dict(version='2.0',generator='animals.py'),scene=0,scenes=[dict(nodes=[len(nodes)-1])],nodes=nodes,meshes=[dict(primitives=[dict(attributes=at,indices=ix,material=0)])],skins=[dict(joints=list(range(len(bones))),inverseBindMatrices=ibm,skeleton=0)],materials=[dict(name='fur',pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.85))],accessors=ac,bufferViews=bv)
    # a still clip marks the file as rigged
    t=add(np.array([0,1],np.float32),'SCALAR',5126,None);ac[t]['min']=[0];ac[t]['max']=[1];r=add(np.array([[0,0,0,1]]*2,np.float32),'VEC4',5126,None);j['animations']=[dict(name='rest',channels=[dict(sampler=0,target=dict(node=0,path='rotation'))],samplers=[dict(input=t,output=r)])]
    j['buffers']=[dict(byteLength=len(b)+(-len(b)%4))];b+=b'\0'*(-len(b)%4);s=json.dumps(j,separators=(',',':')).encode();s+=b' '*(-len(s)%4);open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(s)+len(b))+struct.pack('<II',len(s),0x4E4F534A)+s+struct.pack('<II',len(b),0x004E4942)+b)
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def mix(C,h,t): return C*(1-t[:,None])+hexc(h)*t[:,None]
def noise(P,f,sd=0):
    r=np.random.default_rng(sd);o=np.zeros(len(P))
    for i in range(7): d=r.normal(size=3);d/=np.linalg.norm(d);o+=np.sin(P@d*f*r.uniform(.6,1.7)+r.uniform(0,6))
    return o/3.2
def skeleton(b,Z):
    b.bone('body',None,Z['body'])
    for n,p in (('neck','body'),('head','neck'),('t1','body'),('t2','t1'),('t3','t2')): b.bone(n,p,Z[n])
    for q,k in (('f','f'),('b','b')):
        for sg,sd in ((1,'l'),(-1,'r')):
            for i in (1,2,3): a=Z[k+str(i)];b.bone(f'{q}{sd}{i}','body' if i==1 else f'{q}{sd}{i-1}',(a[0]*sg,a[1],a[2]))
def dog():
    b=Beast('dog',.0065,.030);skeleton(b,dict(body=(0,.47,-.02),neck=(0,.53,.27),head=(0,.70,.42),t1=(0,.53,-.36),t2=(0,.505,-.50),t3=(0,.52,-.62),f1=(.080,.45,.22),f2=(.082,.30,.17),f3=(.08,.125,.19),b1=(.075,.46,-.26),b2=(.090,.30,-.19),b3=(.085,.155,-.355)))
    c=b.cone;p=b.pair
    c('body',(0,.455,.20),(0,.47,-.04),.128,.118,sx=.86);c('body',(0,.47,-.04),(0,.495,-.27),.112,.104,sx=.84);c('body',(0,.39,.19),(0,.41,.02),.085,.075,sx=.85);c('body',(0,.47,.27),(0,.42,.27),.085,.07,sx=.95)
    c('neck',(0,.51,.25),(0,.64,.375),.094,.072,sx=.92);c('neck',(0,.60,.36),(0,.69,.42),.070,.060)
    c('head',(0,.735,.43),(0,.730,.475),.070,.060,sx=.98);c('head',(0,.712,.515),(0,.698,.60),.040,.031,sx=.95,k=.022);c('head',(0,.683,.49),(0,.674,.585),.027,.018,sx=1.05,k=.010);p('head',(.030,.757,.485),(.030,.757,.485),.018,.018,k=.014);c('head',(0,.716,.622),(0,.713,.630),.0135,.0125,sx=1.15,k=.005)
    p('head',(.052,.785,.415),(.075,.735,.425),.020,.030,sx=.50,k=.010);p('head',(.075,.735,.425),(.080,.685,.440),.030,.019,sx=.50,k=.010)
    p('f?1',(.072,.46,.215),(.078,.33,.175),.068,.044,k=.030);p('f?2',(.080,.31,.170),(.080,.15,.185),.036,.0225,k=.016);p('f?3',(.080,.13,.187),(.080,.045,.200),.0225,.0215,k=.012);p('f?3',(.080,.030,.205),(.080,.024,.238),.028,.023,sx=1.12,k=.012)
    p('b?1',(.066,.46,-.255),(.082,.33,-.205),.088,.058,k=.030);p('b?2',(.086,.31,-.20),(.085,.175,-.335),.045,.022,k=.018);p('b?3',(.085,.165,-.350),(.085,.045,-.338),.021,.020,k=.012);p('b?3',(.085,.030,-.332),(.085,.024,-.298),.027,.022,sx=1.12,k=.012)
    c('t1',(0,.535,-.35),(0,.505,-.48),.036,.032,sx=.8,k=.03);c('t2',(0,.505,-.48),(0,.520,-.60),.032,.030,sx=.75,k=.02);c('t2',(0,.475,-.50),(0,.480,-.60),.022,.026,sx=.5,k=.03);c('t3',(0,.520,-.60),(0,.590,-.70),.030,.009,sx=.75,k=.02);c('t3',(0,.485,-.61),(0,.545,-.685),.026,.010,sx=.5,k=.03);b.eyes=[(.0365,.7495,.5105,.0112,'#4a2a12')]
    def col(V,N,ds,s):
        C=np.tile(hexc('#b9803f'),(len(V),1));C=mix(C,'#e2c08a',sm(.30,-.75,N[:,1])*.85+0*V[:,1]);C=mix(C,'#dcb87e',sm(.34,.12,V[:,1])*.7);C=mix(C,'#8f5a28',sm(.0,.9,N[:,1])*sm(-.3,.2,noise(V,14))*.35);ear=np.array([q[0]=='head' and abs(q[1][0])>.05 for q in s.pr]);e=ds[:,ear].min(1);C=mix(C,'#7d4a20',sm(.010,.0,e)*.85)
        C=mix(C,'#e8cfa4',sm(.53,.60,V[:,2])*sm(.72,.69,V[:,1])*.7);nose=ds[:,[i for i,q in enumerate(s.pr) if q[0]=='head' and q[1][2]>.62]].min(1);C=mix(C,'#0b0908',sm(.004,.0012,nose));mouth=(np.abs(V[:,1]-(.690-.10*(V[:,2]-.5)))<.0035)&(V[:,2]>.515);C=mix(C,'#1c100a',mouth*.85);C=mix(C,'#3a2414',sm(.020,.012,np.linalg.norm(np.abs(V)*[1,1,1]-[.0365,.7495,.5105],axis=1))*.8);return C
    b.build(9000,col,'animals/animal_dog.glb')
def cat():
    b=Beast('cat',.0040,.016);skeleton(b,dict(body=(0,.225,0),neck=(0,.255,.125),head=(0,.300,.180),t1=(0,.245,-.185),t2=(0,.265,-.265),t3=(0,.33,-.320),f1=(.036,.205,.105),f2=(.037,.135,.083),f3=(.036,.055,.095),b1=(.036,.215,-.125),b2=(.044,.140,-.080),b3=(.040,.075,-.165)))
    c=b.cone;p=b.pair
    c('body',(0,.215,.100),(0,.215,-.03),.056,.057,sx=.86);c('body',(0,.215,-.03),(0,.228,-.140),.056,.055,sx=.86);c('body',(0,.185,.06),(0,.180,-.07),.040,.044,sx=.9)
    c('neck',(0,.245,.115),(0,.290,.165),.042,.036);c('head',(0,.312,.178),(0,.308,.195),.0435,.040,sx=1.12);c('head',(0,.293,.222),(0,.290,.232),.0165,.0135,sx=1.35,k=.012);p('head',(.0095,.290,.232),(.0095,.290,.232),.0110,.0110,k=.006);c('head',(0,.279,.215),(0,.278,.224),.0120,.0095,k=.006);p('head',(.026,.300,.205),(.026,.300,.205),.016,.016,k=.012);c('head',(0,.2975,.2440),(0,.2975,.2440),.0050,.0050,sx=1.35,k=.002)
    p('head',(.027,.340,.172),(.036,.378,.166),.0190,.0030,k=.006,sz=.45)
    p('f?1',(.031,.210,.100),(.036,.145,.085),.031,.0195,k=.014);p('f?2',(.037,.135,.083),(.036,.060,.094),.0170,.0118,k=.008);p('f?3',(.036,.050,.096),(.036,.022,.100),.0115,.0120,k=.006);p('f?3',(.036,.014,.103),(.036,.012,.116),.0145,.0118,sx=1.1,k=.006)
    p('b?1',(.030,.215,-.120),(.040,.150,-.088),.045,.029,k=.014);p('b?2',(.042,.142,-.084),(.040,.082,-.158),.022,.0120,k=.009);p('b?3',(.040,.076,-.163),(.040,.022,-.150),.0112,.0110,k=.006);p('b?3',(.040,.014,-.146),(.040,.012,-.126),.0140,.0115,sx=1.1,k=.006)
    c('t1',(0,.245,-.180),(0,.250,-.265),.0170,.0145,k=.014);c('t2',(0,.250,-.265),(0,.325,-.322),.0145,.0135,k=.010);c('t3',(0,.325,-.322),(0,.420,-.318),.0135,.0100,k=.008);b.eyes=[(.0195,.3135,.2235,.0098,'#8fae3a')]
    def col(V,N,ds,s):
        C=np.tile(hexc('#b8763a'),(len(V),1));st=np.sin(V[:,2]*95+np.sin(V[:,1]*30)*1.3+np.abs(V[:,0])*30);C=mix(C,'#6f3c18',sm(.15,.75,st)*sm(.12,.2,V[:,1])*.75);hs=np.sin(np.abs(V[:,0])*330)*sm(.325,.345,V[:,1])*(V[:,2]>.15);C=mix(C,'#6f3c18',np.clip(hs,0,1)*.6);C=mix(C,'#f0e6d6',sm(-.25,-.8,N[:,1])*.8);C=mix(C,'#f3ebde',sm(.030,.018,V[:,1])*1.0);C=mix(C,'#f3ebde',sm(.300,.288,V[:,1])*sm(.195,.215,V[:,2]));C=mix(C,'#f3ebde',sm(.12,.15,V[:,2])*sm(.275,.235,V[:,1])*sm(.0,.5,N[:,2]))
        ear=ds[:,[i for i,q in enumerate(s.pr) if q[4]<.0031]].min(1);C=mix(C,'#c98f86',sm(.003,0,ear)*sm(.4,.8,N[:,2])*.8);nose=ds[:,[i for i,q in enumerate(s.pr) if q[3]==.0050]].min(1);C=mix(C,'#c4706a',sm(.003,.001,nose));C=mix(C,'#3a1e10',sm(.0140,.0105,np.linalg.norm(np.abs(V)-[.0195,.3135,.2235],axis=1))*.9);return C
    b.build(8000,col,'animals/animal_cat.glb')
def horse():
    b=Beast('horse',.0165,.075);skeleton(b,dict(body=(0,1.22,0),neck=(0,1.36,.50),head=(0,1.86,.95),t1=(0,1.38,-.74),t2=(0,1.12,-.86),t3=(0,.82,-.88),f1=(.15,1.10,.46),f2=(.15,.76,.42),f3=(.145,.44,.45),b1=(.15,1.18,-.52),b2=(.18,.84,-.42),b3=(.165,.56,-.70)))
    c=b.cone;p=b.pair
    c('body',(0,1.20,.38),(0,1.19,-.05),.285,.300,sx=.84);c('body',(0,1.19,-.05),(0,1.24,-.50),.295,.285,sx=.88);c('body',(0,1.40,.36),(0,1.36,.12),.10,.10,sx=.7);c('body',(0,1.12,.55),(0,1.05,.52),.17,.15)
    c('neck',(0,1.32,.50),(0,1.62,.78),.215,.150,sx=.66);c('neck',(0,1.62,.78),(0,1.83,.92),.150,.112,sx=.66);c('head',(0,1.86,.97),(0,1.70,1.13),.112,.088,sx=.76);c('head',(0,1.74,1.10),(0,1.50,1.30),.085,.062,sx=.80);c('head',(0,1.52,1.285),(0,1.47,1.325),.062,.055,sx=.90,k=.04);p('head',(.034,1.485,1.352),(.034,1.485,1.352),.024,.024,k=.022);c('head',(0,1.50,1.22),(0,1.44,1.285),.042,.036,k=.03);p('head',(.052,1.76,1.02),(.052,1.76,1.02),.062,.062,k=.05);p('head',(.052,1.835,1.055),(.052,1.835,1.055),.030,.030,k=.03)
    p('head',(.048,1.955,.945),(.058,2.075,.965),.034,.006,k=.018,sz=.6)
    p('f?1',(.125,1.12,.45),(.148,.80,.43),.150,.080,k=.07);p('f?2',(.150,.78,.425),(.147,.50,.445),.072,.048,k=.035);p('f?2',(.146,.47,.452),(.146,.44,.452),.052,.050,k=.03);p('f?3',(.146,.41,.450),(.145,.17,.448),.036,.034,k=.03);p('f?3',(.145,.15,.452),(.145,.10,.480),.044,.038,k=.025);p('f?3',(.145,.07,.495),(.145,.03,.512),.050,.064,k=.012)
    p('b?1',(.120,1.20,-.52),(.165,.90,-.45),.205,.125,k=.08);p('b?2',(.170,.86,-.44),(.165,.62,-.66),.100,.052,k=.045);p('b?2',(.165,.59,-.685),(.165,.54,-.69),.052,.050,k=.03);p('b?3',(.165,.52,-.69),(.163,.17,-.660),.041,.036,k=.03);p('b?3',(.163,.15,-.655),(.163,.10,-.625),.045,.039,k=.025);p('b?3',(.163,.07,-.61),(.163,.03,-.592),.050,.064,k=.012)
    c('t1',(0,1.42,-.76),(0,1.31,-.84),.045,.058,k=.05);c('t1',(0,1.31,-.84),(0,1.16,-.885),.058,.070,k=.05);c('t2',(0,1.18,-.88),(0,.84,-.905),.070,.084,k=.05);c('t3',(0,.86,-.904),(0,.62,-.895),.084,.066,k=.05);c('t3',(0,.62,-.895),(.01,.36,-.87),.066,.016,k=.05)
    rr=np.random.default_rng(3)
    for i in range(26):
        t=i/25;y=1.425+.545*t;z=.36+.545*t-.045*np.sin(t*3.14);l=rr.uniform(.13,.21);c('neck' if t<.92 else 'head',(.018,y+.018,z-.030),(.088-.02*t+rr.uniform(-.006,.006),y-l,z+.045+rr.uniform(-.02,.02)),.034,.016,sx=.7,k=.030)
    c('head',(0,1.985,.975),(.01,1.86,1.075),.034,.012,k=.02);b.eyes=[(.0935,1.790,1.050,.0235,'#2a150a')]
    def col(V,N,ds,s):
        C=np.tile(hexc('#6b3a1d'),(len(V),1));C=mix(C,'#8a5230',sm(.3,-.6,N[:,1])*.5);C=mix(C,'#4c2712',sm(-.1,.5,noise(V,4))*.3);C=mix(C,'#15100d',sm(.78,.52,V[:,1])*(np.abs(V[:,2])<.80)*(np.abs(V[:,0])>.03));mane=[i for i,q in enumerate(s.pr) if q[4] in(.016,.012)];tl=[i for i,q in enumerate(s.pr) if q[0][0]=='t'];C=mix(C,'#120d0b',sm(.022,.004,ds[:,mane].min(1)));C=mix(C,'#120d0b',sm(.05,.02,ds[:,tl].min(1))*sm(-.74,-.80,V[:,2]));C=mix(C,'#221611',sm(1.60,1.48,V[:,1])*(V[:,2]>1.15)*.9)
        bl=sm(.034,.022,np.abs(V[:,0]))*(V[:,2]>1.0)*sm(1.50,1.56,V[:,1])*sm(1.90,1.84,V[:,1])*sm(.2,.5,N[:,2]);C=mix(C,'#efe8dc',bl);C=mix(C,'#2b241f',sm(.075,.06,V[:,1]));sock=sm(.085,.10,V[:,1])*sm(.26,.22,V[:,1])*(V[:,2]<0)*(V[:,2]>-.80);C=mix(C,'#e9e2d6',sock*.95);return C
    b.build(12000,col,'animals/animal_horse.glb')
for n in sys.argv[1:]: globals()[n]()
