import json, struct, numpy as np, trimesh, scipy.sparse as sp
from scipy.sparse.csgraph import connected_components, shortest_path

LO='assets/models/low_20261228101327_b0af0ce5.glb'
HI='assets/models/high_20261228100708_81fee9d9.glb'
scene=trimesh.load(LO,force='scene'); lo=list(scene.geometry.values())[0].copy()
lo.vertices=np.asarray(lo.vertices,dtype=np.float64); lo.faces=np.asarray(lo.faces,dtype=np.int64)
lo.merge_vertices(merge_tex=False,merge_norm=False)
n=len(lo.vertices)
Eall=np.concatenate([lo.faces[:,[0,1]],lo.faces[:,[1,2]],lo.faces[:,[2,0]]],axis=0)
adj=sp.coo_matrix((np.ones(len(Eall)),(Eall[:,0],Eall[:,1])),shape=(n,n))
nc,lab=connected_components(adj,directed=False)
keep=lab==np.argmax(np.bincount(lab))
remap=np.full(n,-1,dtype=np.int64); remap[keep]=np.arange(keep.sum())
faces_kept=lo.faces[keep[lo.faces].all(axis=1)]
lo.faces=remap[faces_kept]; lo.vertices=lo.vertices[keep]
e1=lo.vertices[lo.faces[:,1]]-lo.vertices[lo.faces[:,0]]
e2=lo.vertices[lo.faces[:,2]]-lo.vertices[lo.faces[:,0]]
lo.update_faces(np.linalg.norm(np.cross(e1,e2),axis=1)/2>1e-12)
lo.remove_unreferenced_vertices(); lo.fix_normals()
V=lo.vertices.copy(); F=lo.faces.copy()
center=(V.min(axis=0)+V.max(axis=0))/2; center[1]=V[:,1].min(); V-=center
V*=1.18/max(V.max(axis=0)-V.min(axis=0)); lo.vertices=V

# Pick seed for cut graph: vertex with max Y (top center of croissant)
seed=int(np.argmax(V[:,1]))
# shortest-path tree on edges (uniform weight 1) from seed
N=len(V)
E=np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]],axis=0)
graph=sp.csr_matrix((np.ones(len(E)),(E[:,0],E[:,1])),shape=(N,N))
dist,pred=shortest_path(graph,directed=False,indices=seed,return_predecessors=True)
# cut graph = edges (i, pred[i])
cut_edges=set()
for i in range(N):
    if pred[i]>=0: cut_edges.add((min(i,int(pred[i])),max(i,int(pred[i]))))
# harmonic parametrization on mesh with Dirichlet boundary on cut tree endpoints & rim
# Simpler robust approach: compute angle around the long X-axis (croissant axis) + graph distance along X
# for each vertex: u = normalized arclength along X (0..1), v = unwrapped angle around axis with seam at top.
axis=np.array([1.0,0.0,0.0])
cx,cy,cz=(V[:,0].min()+V[:,0].max())/2,(V[:,1].min()+V[:,1].max())/2,(V[:,2].min()+V[:,2].max())/2
ang=np.arctan2(V[:,2]-cz,V[:,1]-cy) # -pi..pi, seam at -Y (bottom)
u=(V[:,0]-V[:,0].min())/(V[:,0].max()-V[:,0].min()+1e-6)
v=(ang+np.pi)/(2*np.pi)
# unwrap angle per triangle to avoid wrap-around interpolation across seam
face_v=F[:, :].copy()
for fi in range(len(F)):
    vs=v[F[fi]]
    # if spread > 0.5 -> some verts near 0 and some near 1 -> normalize each to be consistent with first
    ref=vs[0]
    vs=vs.copy()
    for k in range(3):
        if vs[k]-ref>0.5: vs[k]-=1.0
        elif vs[k]-ref<-0.5: vs[k]+=1.0
    # push back to [0,1] range if needed by adding 1 globally
    if vs.min()<0: vs+=1.0
    face_v[fi]=vs
# assign per-vertex v by averaging neighbouring faces' unwrapped v
vv=np.zeros(N); vc=np.zeros(N)
for fi in range(len(F)):
    for k in range(3):
        vi=F[fi,k]; vv[vi]+=face_v[fi,k]; vc[vi]+=1
vv/=np.maximum(vc,1)
# verify distortion
print('u range',u.min(),u.max(),'v range',vv.min(),vv.max(),'seam crossing faces',int((np.ptp(face_v,axis=1)>0.6).sum()))

# Pack into existing croissant.bin: header + V,N,F,cage,ce,sk_idx,sk_w,UV
p='public/assets/croissant.bin'
with open(p,'rb') as f:
    nv,nf,nc,ne,K=struct.unpack('<5I',f.read(20))
    off=20
    def rd(dt,num):
        global off
        f.seek(off); a=np.frombuffer(f.read(num*np.dtype(dt).itemsize),dtype=dt).copy(); off+=num*np.dtype(dt).itemsize; return a
    V0=rd('<f4',nv*3); N0=rd('<f4',nv*3); F0=rd('<u4',nf*3)
    C0=rd('<f4',nc*3); CE0=rd('<u4',ne*2); SKI0=rd('<u2',nv*K); SKW0=rd('<f4',nv*K)
    tail=f.read()
assert nv==len(V) and nf==len(F), (nv,len(V),nf,len(F))
UV=np.stack([u,vv],axis=1).astype('<f4')
with open(p,'wb') as f:
    f.write(struct.pack('<5I',nv,nf,nc,ne,K))
    for a in [V0,N0,F0,C0,CE0,SKI0,SKW0,UV]: f.write(a.tobytes())
    f.write(tail)
m=json.load(open('public/assets/croissant.json')); m['bytes']=len(open(p,'rb').read()); m['textureMapping']='cylindrical unwrap around croissant long axis with per-face seam unwrapping'
json.dump(m,open('public/assets/croissant.json','w'),ensure_ascii=False,indent=2)
print('updated bin',m['bytes'])
