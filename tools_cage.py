"""Add interior cage nodes + volumetric tetrahedron-free distance constraints for true 3D squish."""
import struct, numpy as np
from scipy.spatial import cKDTree
p='public/assets/croissant.bin'
with open(p,'rb') as f:
    nv,nf,nc,ne,K=struct.unpack('<5I',f.read(20))
    off=20
    def rd(dt,num):
        global off
        f.seek(off); a=np.frombuffer(f.read(num*np.dtype(dt).itemsize),dtype=dt).copy(); off+=num*np.dtype(dt).itemsize; return a
    V=rd('<f4',nv*3).reshape(nv,3); N=rd('<f4',nv*3).reshape(nv,3); F=rd('<u4',nf*3).reshape(nf,3)
    C=rd('<f4',nc*3).reshape(nc,3); CE=rd('<u4',ne*2).reshape(ne,2)
    SKI=rd('<u2',nv*K).reshape(nv,K); SKW=rd('<f4',nv*K).reshape(nv,K); UV=rd('<f4',nv*2).reshape(nv,2)
    tail=f.read()
# shrink shell cage toward interior centroid to form inner layer (0.62 toward center)
center=C.mean(axis=0)
inner=center+(C-center)*0.58
# add 5 longitudinal spine nodes along X axis inside the croissant
xs=np.linspace(V[:,0].min()+0.08,V[:,0].max()-0.08,7)
spine=np.stack([xs,np.full_like(xs,0.13),np.zeros_like(xs)],axis=1)
C2=np.concatenate([C,inner,spine],axis=0).astype(np.float32)
nc2=len(C2)
# distance constraints: shell edges + shell<->corresponding inner + inner kNN + spine chain + spine<->inner
E=set((int(a),int(b)) for a,b in CE)
for i in range(nc):
    E.add((i,nc+i))
    # link inner i to nearby inner nodes
itree=cKDTree(inner)
for a,b in itree.query_pairs(r=0.13,output_type='ndarray'): E.add((nc+int(a),nc+int(b)))
for i in range(len(xs)-1): E.add((2*nc+i,2*nc+i+1))
for i in range(len(xs)):
    for j in range(nc,nc+nc):
        if abs(C2[2*nc+i,0]-C2[j,0])<0.11: E.add((2*nc+i,j))
CE2=np.array(sorted(E),dtype=np.uint32)
# recompute skinning weights to full cage (4 nearest)
ctree=cKDTree(C2); dd,ii=ctree.query(V,k=K)
w=1.0/(dd+0.006)**2; w/=w.sum(axis=1,keepdims=True)
SKI2=ii.astype(np.uint16); SKW2=w.astype(np.float32)
with open(p,'wb') as f:
    f.write(struct.pack('<5I',nv,nf,nc2,len(CE2),K))
    for a in [V,N,F,C2,CE2,SKI2,SKW2,UV]: f.write(a.tobytes())
    f.write(tail)
import json
m=json.load(open('public/assets/croissant.json')); m['cageNodes']=nc2; m['cageEdges']=len(CE2); m['bytes']=len(open(p,'rb').read())
json.dump(m,open('public/assets/croissant.json','w'),ensure_ascii=False,indent=2)
print('cage',nc2,'edges',len(CE2),'avg deg',2*len(CE2)/nc2,'bin',m['bytes'])
