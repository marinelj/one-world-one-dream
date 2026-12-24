# scanned tree (millions of triangles) -> wood mesh + leaf cards + card atlas + side picture for far trees
import bpy,sys,os,json,struct,numpy as np
from mathutils import Matrix
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
CFG={ # file, object index, leaf material word, clusters, wood component min size (m), out id
 'jac':dict(f='jacaranda_tree',o='jacaranda_tree_LOD0',leaf=['leaves'],K=1350,minw=1.6,wood=6000,pad=1.42,slab=.16),
 'small':dict(f='tree_small_02',o='tree_small_02_LOD0',leaf=['leaves'],K=430,minw=.45,wood=4000,pad=1.38,slab=.34),
 'fira':dict(f='fir_sapling_medium',o='fir_sapling_medium_a_LOD0',leaf=['twigs'],K=250,minw=.5,wood=2500,pad=1.15),
 'firb':dict(f='fir_sapling_medium',o='fir_sapling_medium_b_LOD0',leaf=['twigs'],K=200,minw=.5,wood=2200,pad=1.15),
}
key=sys.argv[1];c=CFG[key];rng=np.random.default_rng(5)
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=f"ph/{c['f']}/{c['f']}_1k.gltf")
ob=bpy.data.objects[c['o']];me=ob.data;W=np.array(ob.matrix_world)
nv,nf,nl=len(me.vertices),len(me.polygons),len(me.loops)
V=np.empty(nv*3,np.float32);me.vertices.foreach_get('co',V);V=V.reshape(-1,3)@W[:3,:3].T.astype(np.float32);V-=0
VN=np.empty(nl*3,np.float32);me.corner_normals.foreach_get('vector',VN);VN=VN.reshape(-1,3)@W[:3,:3].T.astype(np.float32)
UV=np.empty(nl*2,np.float32);me.uv_layers[0].data.foreach_get('uv',UV);UV=UV.reshape(-1,2)
LV=np.empty(nl,np.int32);me.loops.foreach_get('vertex_index',LV)
MI=np.empty(nf,np.int32);me.polygons.foreach_get('material_index',MI);LS=np.empty(nf,np.int32);me.polygons.foreach_get('loop_start',LS)
F=np.stack([LS,LS+1,LS+2],1) # loop ids per triangle (gltf import = triangles)
mats=[m.name for m in me.materials];leafm=[i for i,m in enumerate(mats) if any(w in m for w in c['leaf'])]
isL=np.isin(MI,leafm);cen=V[LV[F]].mean(1)
LC=cen[isL];LF=np.where(isL)[0]
print(key,'leaf faces',len(LF),'wood',(~isL).sum(),mats)
# clusters
K=c['K'];S=LC[rng.choice(len(LC),min(40000,len(LC)),replace=False)];C=S[rng.choice(len(S),K,replace=False)].copy()
def near(P,C):
    out=np.empty(len(P),np.int32)
    for i in range(0,len(P),20000): out[i:i+20000]=((P[i:i+20000,None]-C[None])**2).sum(2).argmin(1)
    return out
for it in range(8):
    a=near(S,C)
    for k in range(K):
        m=a==k
        if m.any(): C[k]=S[m].mean(0)
a=near(S,C)
lo,hi=LC.min(0),LC.max(0);cc=(lo+hi)/2;cc[2]=lo[2]+(hi[2]-lo[2])*.42;ext=(hi-lo)/2;trunk=np.array([V[V[:,2]<V[:,2].min()+.5][:,0].mean(),V[V[:,2]<V[:,2].min()+.5][:,1].mean(),0])
fr=[]
for k in range(K):
    P=S[a==k]
    if len(P)<6: continue
    m=P.mean(0);u,s,vt=np.linalg.svd(P-m,full_matrices=False);ax,ay,az=vt
    out=m-np.array([trunk[0],trunk[1],m[2]*.8]);
    if ax@out<0: ax=-ax
    if az[2]<0: az=-az
    ay=np.cross(az,ax);q=(P-m);hx=np.percentile(np.abs(q@ax),93)*c['pad'];hy=np.percentile(np.abs(q@ay),93)*c['pad'];r=max(hx,hy)
    fr.append((m,ax,ay,az,r,len(P)/max(r,.01)**2,k))
R=np.array([f[4] for f in fr]);D=np.array([f[5] for f in fr]);med=np.median(R)
ok=[i for i in range(len(fr)) if .8*med<R[i]<1.3*med];ok=sorted(ok,key=lambda i:-D[i])[:max(8,len(ok)//4)];tiles=[ok[int(j*len(ok)/4)] for j in range(4)]
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=24;sc.cycles.use_denoising=False;sc.render.film_transparent=True;sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA';sc.render.resolution_percentage=100
sc.cycles.transparent_max_bounces=32;sc.cycles.max_bounces=0;sc.render.filter_size=1.0
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.clip_end=500
texs={}
def img(m,which):
    d=f"ph/{c['f']}/textures/";n=m.replace('jacaranda_tree','jacaranda_tree')
    for cand in (f'{n}_{which}_1k.jpg',f'{n.replace("branches","branch")}_{which}_1k.jpg',f'{n.replace("_trunk","")}_{which}_1k.jpg',f"{n.replace('branches_dead','branches')}_{which}_1k.jpg"):
        if os.path.exists(d+cand): return d+cand
    print('no tex',m);return None
def mat(m,mode,aod):
    M=bpy.data.materials.new(m+mode);M.use_nodes=True;n=M.node_tree;n.nodes.clear();o=n.nodes.new('ShaderNodeOutputMaterial');e=n.nodes.new('ShaderNodeEmission');n.links.new(e.outputs[0],o.inputs[0])
    if mode=='alb':
        t=n.nodes.new('ShaderNodeTexImage');p=img(m,'diff')
        if p: t.image=bpy.data.images.load(p,check_existing=True)
        ao=n.nodes.new('ShaderNodeAmbientOcclusion');ao.inputs['Distance'].default_value=aod;ao.samples=6
        mx=n.nodes.new('ShaderNodeMix');mx.data_type='RGBA';mx.blend_type='MULTIPLY';mx.inputs[0].default_value=.75
        cs=[i for i in mx.inputs if i.type=='RGBA'];n.links.new(t.outputs[0],cs[0]);n.links.new(ao.outputs['Color'],cs[1]);n.links.new([x for x in mx.outputs if x.type=='RGBA'][0],e.inputs[0])
        if 'jacaranda_tree_leaves' in m:
            h=n.nodes.new('ShaderNodeSeparateColor');n.links.new(t.outputs[0],h.inputs[0]);g=n.nodes.new('ShaderNodeMath');g.operation='GREATER_THAN';g.inputs[1].default_value=.012;n.links.new(h.outputs[1],g.inputs[0])
            tr=n.nodes.new('ShaderNodeBsdfTransparent');ms=n.nodes.new('ShaderNodeMixShader');n.links.new(g.outputs[0],ms.inputs[0]);n.links.new(tr.outputs[0],ms.inputs[1]);n.links.new(e.outputs[0],ms.inputs[2]);n.links.new(ms.outputs[0],o.inputs[0]);ao.only_local=True
    return M
def subset(faces,name,mode,aod):
    lp=F[faces].ravel();vi=LV[lp];u,inv=np.unique(vi,return_inverse=True)
    m=bpy.data.meshes.new(name);m.vertices.add(len(u));m.vertices.foreach_set('co',V[u].ravel());m.loops.add(len(lp));m.loops.foreach_set('vertex_index',inv.astype(np.int32));m.polygons.add(len(faces));m.polygons.foreach_set('loop_start',np.arange(0,len(lp),3,dtype=np.int32))
    m.uv_layers.new(name='u').data.foreach_set('uv',UV[lp].ravel())
    for x in mats: m.materials.append(mat(x,mode,aod))
    m.polygons.foreach_set('material_index',MI[faces].astype(np.int32));m.update();m.validate();o=bpy.data.objects.new(name,m);sc.collection.objects.link(o);return o
def shoot(o,origin,ax,ay,az,r,res,path,dist):
    M=Matrix.Identity(4)
    for i,v in enumerate((ax,ay,az)):
        for j in range(3): M[j][i]=float(v[j])
    for j in range(3): M[j][3]=float(origin[j]+az[j]*dist)
    cam.matrix_world=M;cam.data.ortho_scale=2*r;sc.render.resolution_x=res[0];sc.render.resolution_y=res[1];sc.view_settings.view_transform='Standard';sc.render.filepath=os.path.abspath(path);bpy.ops.render.render(write_still=True)
for x in list(bpy.data.objects):
    if x is not cam: bpy.data.objects.remove(x)
allf=np.arange(nf)
if 'slab' in c: # whole leaves only: no cut edges, thinner towards the rim
    lw=LV[F[LF]];cg=coo_matrix((np.ones(len(LF)*2),(np.concatenate([lw[:,0],lw[:,1]]),np.concatenate([lw[:,1],lw[:,2]]))),shape=(nv,nv));ncl,lb=connected_components(cg,directed=False);fl2=lb[lw[:,0]]
    cnt=np.bincount(fl2,minlength=ncl);cs=np.stack([np.bincount(fl2,LC[:,i],minlength=ncl) for i in range(3)],1)/np.maximum(cnt,1)[:,None];rr=rng.random(ncl)
for j,t in enumerate(tiles):
    m,ax,ay,az,r,_,k=fr[t];q=cen-m;ins=(np.abs(q@ax)<r*.98)&(np.abs(q@ay)<r*.98)&(np.abs(q@az)<r*.6)&((q**2).sum(1)<(r*1.02)**2)
    if 'slab' in c:
        q2=cs-m;rad=np.hypot(q2@ax,q2@ay)/r;kp=(cnt>0)&(np.abs(q2@az)<r*c['slab'])&(rad<.80)&(rr>np.clip((rad-.42)/.42,0,1)**1.2*.85);fi=LF[kp[fl2]]
        q3=cen-m;wi=(~isL)&(np.abs(q3@az)<r*c['slab'])&(np.hypot(q3@ax,q3@ay)<r*.7);fi=np.concatenate([fi,np.where(wi)[0]]);ins=np.zeros(nf,bool);ins[fi]=True;print('tile',j,len(fi),kp.sum())
    o=subset(np.where(ins)[0],f't{j}','alb',r*.35);shoot(o,m,ax,ay,az,r,(512,512),f'tree/{key}_t{j}.png',r*3);bpy.data.objects.remove(o)
# side picture for far trees
H=V[:,2].max();half=max(np.abs(V[:,0]-trunk[0]).max(),np.abs(V[:,1]-trunk[1]).max(),H/2)*1.02
o=subset(allf,'all','alb',H*.05);sc.cycles.samples=12
shoot(o,np.array([trunk[0],trunk[1],half]),np.array([1,0,0]),np.array([0,0,1]),np.array([0,-1,0]),half,(512,512),f'tree/{key}_far.png',60)
# leaf cards (Y up, +Z front in glTF: x=x, y=z, z=-y)
pos=[];nor=[];uv=[];col=[];idx=[]
def Y(p): p=np.asarray(p);return np.stack([p[...,0]-trunk[0],p[...,2],-(p[...,1]-trunk[1])],-1)
def Yn(p): p=np.asarray(p);return np.stack([p[...,0],p[...,2],-p[...,1]],-1)
for m,ax,ay,az,r,dn,k in fr:
    e=(m-cc)/ext;ao=np.clip(np.linalg.norm(e)*1.05,.25,1);t=rng.integers(4);tx,ty=(t%2)*.5,(t//2)*.5;ph=rng.random();ang0=0
    for ang in ([0,1.25] if key[:3]!='fir' else [0,1.1]):
        by=ay*np.cos(ang)+az*np.sin(ang);b=len(pos);bow=(np.cross(ax,by))
        for sx,sy in ((-1,-1),(1,-1),(1,1),(-1,1)):
            p=m+ax*r*sx+by*r*sy;n=(p-cc)/ext;n=n/np.linalg.norm(n)+np.array([0,0,.25]);n/=np.linalg.norm(n)
            pos.append(p);nor.append(n);uv.append((tx+(sx*.5+.5)*.5,ty+(.5-sy*.5)*.5));hgt=np.clip((p[2])/H,0,1);col.append((np.clip(.25*hgt+.55*np.linalg.norm(e[:2])*hgt+(sx>0)*.2,0,1),ao,ph,1))
        idx+= [b,b+1,b+2,b,b+2,b+3]
np.savez(f'tree/{key}_leaf.npz',pos=Y(pos),nor=Yn(nor),uv=np.array(uv),col=np.array(col),idx=np.array(idx),H=H,half=half)
# wood: keep the thick parts
WF=np.where(~isL)[0];wl=LV[F[WF]];co=coo_matrix((np.ones(len(WF)*2),(np.concatenate([wl[:,0],wl[:,1]]),np.concatenate([wl[:,1],wl[:,2]]))),shape=(nv,nv));nc,lab=connected_components(co,directed=False)
fl=lab[wl[:,0]];mn=np.full((nc,3),1e9,np.float32);mx=-mn;vw=np.unique(wl);np.minimum.at(mn,lab[vw],V[vw]);np.maximum.at(mx,lab[vw],V[vw]);sz=np.linalg.norm(mx-mn,axis=1);keep=sz[fl]>c['minw'];WF=WF[keep]
print(key,'cards',len(idx)//3,'median r',med,'wood comps',nc,'kept faces',len(WF),'H',H)
parts=[]
for mi in np.unique(MI[WF]):
    ff=WF[MI[WF]==mi];lp=F[ff].ravel();parts.append(dict(name=mats[mi],p=Y(V[LV[lp]]).astype(np.float32),n=Yn(VN[lp]).astype(np.float32),u=np.stack([UV[lp][:,0],1-UV[lp][:,1]],1).astype(np.float32),tex=[img(mats[mi],w) for w in('diff','nor_gl','arm')]))
import pickle;pickle.dump(parts,open(f'tree/{key}_wood.pkl','wb'))
