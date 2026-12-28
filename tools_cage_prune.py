import struct, numpy as np, json
from scipy.spatial import cKDTree
p='public/assets/croissant.bin'
with open(p,'rb') as f:
    nv,nf,nc,ne,K=struct.unpack('<5I',f.read(20)); off=20
    def rd(dt,num):
        global off
        f.seek(off); a=np.frombuffer(f.read(num*np.dtype(dt).itemsize),dtype=dt).copy(); off+=num*np.dtype(dt).itemsize; return a
    V=rd('<f4',nv*3); N=rd('<f4',nv*3); F=rd('<u4',nf*3); C=rd('<f4',nc*3).reshape(nc,3)
    CE=rd('<u4',ne*2).reshape(ne,2); SKI=rd('<u2',nv*K); SKW=rd('<f4',nv*K); UV=rd('<f4',nv*2); tail=f.read()
S=1400; I=1400
E=set()
# shell-surface edges from mesh (already in CE, filter both<S) - keep short ones
for a,b in CE:
    a,b=int(a),int(b)
    if a<S and b<S:
        d=np.linalg.norm(C[a]-C[b])
        if d<0.105: E.add((a,b))
# radial shell-inner
for i in range(S): E.add((i,S+i))
# inner kNN 6
_,ii=cKDTree(C[S:2*S]).query(C[S:2*S],k=7)
for a in range(S):
    for b in ii[a,1:]: E.add((S+a,S+int(b)))
# spine chain + spine->inner nearest 8
for i in range(7):
    if i<6: E.add((2*S+i,2*S+i+1))
    d=np.linalg.norm(C[S:2*S]-C[2*S+i],axis=1)
    for j in np.argsort(d)[:8]: E.add((2*S+i,S+int(j)))
CE2=np.array(sorted(E),dtype=np.uint32)
ctree=cKDTree(C)
dd,idx=ctree.query(V.reshape(nv,3),k=K)
w=1.0/(dd+0.006)**2; w/=w.sum(axis=1,keepdims=True)
SKI2=idx.astype(np.uint16); SKW2=w.astype(np.float32)
with open(p,'wb') as f:
    f.write(struct.pack('<5I',nv,nf,nc,len(CE2),K))
    for a in [V,N,F,C.ravel(),CE2.ravel(),SKI2.ravel(),SKW2.ravel(),UV]: f.write(a.tobytes())
    f.write(tail)
m=json.load(open('public/assets/croissant.json')); m['cageEdges']=len(CE2); m['bytes']=len(open(p,'rb').read())
json.dump(m,open('public/assets/croissant.json','w'),ensure_ascii=False,indent=2)
print('edges',len(CE2),'avgdeg',2*len(CE2)/nc,'bin',m['bytes'])
