// Distinct squishy item definitions: each has its own geometry, finish, filling and crack behavior.
export const ITEMS = [
  {id:'egg', name:'流心咸鸭蛋', tag:'脆皮', hint:'捏裂青壳，挤出咸蛋黄',
   shape:'egg', base:[0.44,0.72,0.65], dark:[0.22,0.45,0.40], speck:[0.88,0.96,0.92],
   filling:[1.0,0.36,0.015], fillCore:[1.0,0.60,0.05], glaze:0.34, crack:0.95,
   stiffness:1.0e-5, plasticity:0.04, bagAspect:0.88, bagHeight:0.52, label:'咸鸭蛋'},
  {id:'choco', name:'海盐薄巧', tag:'脆皮', hint:'一片一片按碎薄巧',
   shape:'choco', base:[0.20,0.10,0.06], dark:[0.09,0.04,0.025], speck:[0.98,0.97,0.92],
   filling:[0.72,0.87,0.94], fillCore:[0.95,0.98,1.0], glaze:0.62, crack:0.62,
   stiffness:1.4e-5, plasticity:0.06, bagAspect:1.0, bagHeight:0.42, label:'海盐薄巧'},
  {id:'pineapple', name:'黄油菠萝包', tag:'酥皮', hint:'捏开酥皮，挤出黄油',
   shape:'pineapple', base:[0.91,0.63,0.28], dark:[0.62,0.34,0.12], speck:[0.99,0.83,0.48],
   filling:[1.0,0.84,0.36], fillCore:[1.0,0.94,0.62], glaze:0.30, crack:0.92,
   stiffness:2.2e-5, plasticity:0.035, bagAspect:0.94, bagHeight:0.48, label:'黄油菠萝包'},
  {id:'friedegg', name:'爆浆荷包蛋', tag:'流心', hint:'一捏爆出溏心',
   shape:'friedegg', base:[0.99,0.97,0.92], dark:[0.91,0.87,0.78], speck:[1.0,0.99,0.95],
   filling:[1.0,0.64,0.05], fillCore:[1.0,0.84,0.20], glaze:0.44, crack:0.50,
   stiffness:6.0e-5, plasticity:0.008, bagAspect:1.02, bagHeight:0.30, label:'爆浆荷包蛋'},
  {id:'donut', name:'黑巧甜甜圈', tag:'脆皮', hint:'捏碎巧克力壳',
   shape:'donut', base:[0.47,0.26,0.14], dark:[0.17,0.08,0.05], speck:[0.96,0.88,0.74],
   filling:[0.98,0.74,0.42], fillCore:[1.0,0.88,0.60], glaze:0.38, crack:0.82,
   stiffness:1.6e-5, plasticity:0.04, bagAspect:1.0, bagHeight:0.42, label:'黑巧甜甜圈'},
  {id:'croissant', name:'黄油牛角包', tag:'酥皮', hint:'捏开层层酥皮',
   shape:'croissant', base:[0.90,0.61,0.28], dark:[0.52,0.26,0.09], speck:[1.0,0.85,0.52],
   filling:[1.0,0.78,0.36], fillCore:[1.0,0.92,0.62], glaze:0.40, crack:0.88,
   stiffness:2.4e-5, plasticity:0.03, bagAspect:1.0, bagHeight:0.58, label:'黄油牛角包'},
];

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const hash3=(x,y,z)=>{const s=Math.sin(x*127.1+y*311.7+z*74.7)*43758.5453;return s-Math.floor(s);};
function noise3(x,y,z){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
  let fx=x-ix,fy=y-iy,fz=z-iz;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  const h=(a,b,c)=>hash3(ix+a,iy+b,iz+c);
  return mix(mix(mix(h(0,0,0),h(1,0,0),fx),mix(h(0,1,0),h(1,1,0),fx),fy),
             mix(mix(h(0,0,1),h(1,0,1),fx),mix(h(0,1,1),h(1,1,1),fx),fy),fz);
}
const fbm=(x,y,z)=>0.55*noise3(x,y,z)+0.28*noise3(x*2.1,y*2.1,z*2.1)+0.17*noise3(x*4.3,y*4.3,z*4.3);

export function itemSurface(item, x, y, z, nx, ny, nz){
  const base=item.base, dark=item.dark, speck=item.speck;
  const r=Math.hypot(x,z), th=Math.atan2(z,x);
  let c=[...base], rough=0.42, crack=0;
  const n=fbm(x*9+3,y*9+1,z*9+2);

  if(item.shape==='egg'){
    // Speckled duck-egg shell with a faint printed mark; minty ceramic shell
    const sp=smooth(0.80,0.88,noise3(x*46,y*46,z*46));
    c=c.map((v,i)=>mix(v,dark[i],0.18*n+0.30*smooth(0.5,0.9,y)));
    c=c.map((v,i)=>mix(v,speck[i],sp*0.32));
    // printed seal-like dark characters on front face
    const mark=(Math.abs(x)<0.15&&Math.abs(z-0.265)<0.04&&y>0.08&&y<0.36)?0.55:0;
    c=c.map((v,i)=>mix(v,0.08,mark));
    crack=smooth(0.58,0.82,fbm(x*12+1,y*12,z*12));
    rough=0.36;
  } else if(item.shape==='choco'){
    // Six dark chocolate squares on a sky-blue wafer tray
    const gx=x/0.26, gy=(y-0.17)/0.26;
    const fx=Math.abs(gx-Math.round(gx)), fy=Math.abs(gy-Math.round(gy));
    const onSquare=(Math.abs(gx)<1.45&&Math.abs(gy)<1.45&&fx<0.44&&fy<0.44&&nz>0.2);
    const tray=clamp(0.5+0.5*Math.sin(x*15)*Math.sin(y*15),0,1);
    if(onSquare){
      const bevel=smooth(0.36,0.44,Math.max(fx,fy));
      c=[mix(0.13,0.05,bevel),mix(0.055,0.022,bevel),mix(0.028,0.012,bevel)];
      c=c.map((v,i)=>mix(v,speck[i],smooth(0.91,0.97,noise3(x*52,y*52,z*52))*0.8)); // sea salt
      c=c.map((v,i)=>mix(v,dark[i],n*0.25));
      rough=0.30;
    } else {
      c=[0.46,0.77,0.88].map((v,i)=>mix(v,dark[i],0.12*n));
      rough=0.55;
    }
    crack=smooth(0.52,0.85,fbm(x*14,y*14,z*14));
  } else if(item.shape==='pineapple'){
    // Golden dome with diamond-cut crispy top crust and baked dark grooves
    const u=x*17+z*9, v=x*9-z*17;
    const a=Math.abs(Math.sin(u)), b=Math.abs(Math.sin(v));
    const grid=Math.min(a,b);
    const groove=smooth(0.20,0.02,grid)*smooth(0.12,0.40,y);
    c=c.map((v,i)=>mix(v,dark[i],groove*0.96+n*0.08));
    c=c.map((v,i)=>mix(v,speck[i],smooth(0.25,0.55,grid)*smooth(0.2,0.6,y)*0.35));
    // baked bottom bun
    c=c.map((v,i)=>mix(v,[0.94,0.79,0.56][i],smooth(0.22,0.02,y)*0.7));
    crack=smooth(0.52,0.8,fbm(x*11,y*11,z*11));
    rough=0.48;
  } else if(item.shape==='friedegg'){
    // White egg foam with browned crispy lace + glossy orange yolk center
    const yolk=smooth(0.18,0.10,r);
    const lace=smooth(0.30,0.44,r)*smooth(0.80,0.42,r);
    c=c.map((v,i)=>mix(v,dark[i],lace*0.7+n*0.12));
    c=c.map((v,i)=>mix(v,[1.0,0.62,0.06][i],yolk));
    rough=mix(0.48,0.18,yolk);
    crack=0;
  } else if(item.shape==='donut'){
    // Chocolate-frosted ring with sprinkles and golden dough exposed inside
    const frosting=smooth(0.14,0.23,y)*smooth(0.12,0.22,r);
    const sp2=smooth(0.93,0.97,noise3(x*38,y*38,z*38));
    c=c.map((v,i)=>mix(v,[0.84,0.60,0.34][i],1-frosting));
    c=c.map((v,i)=>mix(v,[0.09,0.04,0.025][i],frosting*0.95));
    c=c.map((v,i)=>mix(v,[0.98,0.85,0.45][i],sp2*0.6));
    rough=mix(0.58,0.28,frosting);
    crack=smooth(0.6,0.88,fbm(x*12,y*12,z*12));
  } else if(item.shape==='croissant'){
    // Laminated buttery layers: alternating pale dough and toasted ridges along the curve
    const band=Math.abs(Math.sin(th*8.5));
    const toast=smooth(0.25,0.85,band)*0.7+smooth(0.55,0.95,n)*0.3;
    c=c.map((v,i)=>mix(v,dark[i],toast*0.72));
    c=c.map((v,i)=>mix(v,speck[i],smooth(0.75,0.05,band)*0.30));
    crack=smooth(0.56,0.84,fbm(x*13,y*13,z*13));
    rough=0.42;
  }
  return {c,rough,crack};
}

function gridMesh(nu,nv,fn,closedU){
  const V=[],F=[],N=[],U=[];
  const count=closedU?nu:nu+1;
  for(let j=0;j<=nv;j++)for(let i=0;i<count;i++){
    const u=i/nu, v=j/nv;
    const p=fn(u,v);
    V.push(p[0],p[1],p[2]);
    U.push(u,v);
    N.push(0,0,0);
  }
  const idx=(i,j)=>j*count+(closedU?i%nu:i);
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=idx(i,j),b=idx(i+1,j),c=idx(i+1,j+1),d=idx(i,j+1);
    F.push(a,b,c,a,c,d);
  }
  for(let t=0;t<F.length;t+=3){
    const a=F[t]*3,b=F[t+1]*3,c=F[t+2]*3;
    const ux=V[b]-V[a],uy=V[b+1]-V[a+1],uz=V[b+2]-V[a+2];
    const vx=V[c]-V[a],vy=V[c+1]-V[a+1],vz=V[c+2]-V[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    N[a]+=nx;N[a+1]+=ny;N[a+2]+=nz;
    N[b]+=nx;N[b+1]+=ny;N[b+2]+=nz;
    N[c]+=nx;N[c+1]+=ny;N[c+2]+=nz;
  }
  for(let i=0;i<N.length;i+=3){const l=Math.hypot(N[i],N[i+1],N[i+2])||1;N[i]/=l;N[i+1]/=l;N[i+2]/=l;}
  return {V:new Float32Array(V),N:new Float32Array(N),F:new Uint32Array(F),UV:new Float32Array(U)};
}

function ellipsoid(nu,nv,fn){
  const V=[],F=[],N=[],UV=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const th=i/nu*Math.PI*2, ph=j/nv*Math.PI;
    const p=fn(th,ph);
    V.push(p[0],p[1],p[2]);UV.push(i/nu,j/nv);N.push(0,0,0);
  }
  const idx=(i,j)=>j*(nu+1)+i;
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=idx(i,j),b=idx(i+1,j),c=idx(i+1,j+1),d=idx(i,j+1);
    F.push(a,b,c,a,c,d);
  }
  for(let t=0;t<F.length;t+=3){
    const a=F[t]*3,b=F[t+1]*3,c=F[t+2]*3;
    const ux=V[b]-V[a],uy=V[b+1]-V[a+1],uz=V[b+2]-V[a+2];
    const vx=V[c]-V[a],vy=V[c+1]-V[a+1],vz=V[c+2]-V[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const o of [a,b,c]){N[o]+=nx;N[o+1]+=ny;N[o+2]+=nz;}
  }
  for(let i=0;i<N.length;i+=3){const l=Math.hypot(N[i],N[i+1],N[i+2])||1;N[i]/=l;N[i+1]/=l;N[i+2]/=l;}
  return {V:new Float32Array(V),N:new Float32Array(N),F:new Uint32Array(F),UV:new Float32Array(UV)};
}

function bakeMesh(item,geo){
  const {V,N,F,UV}=geo, nv=V.length/3;
  const C=new Float32Array(nv*3), CR=new Float32Array(nv*3);
  for(let i=0;i<nv;i++){
    const x=V[i*3],y=V[i*3+1],z=V[i*3+2];
    const s=itemSurface(item,x,y,z,N[i*3],N[i*3+1],N[i*3+2]);
    C[i*3]=s.c[0];C[i*3+1]=s.c[1];C[i*3+2]=s.c[2];
    CR[i*3]=s.rough;CR[i*3+1]=s.crack;CR[i*3+2]=0;
  }
  return {V,N,F,UV,C,CR};
}

// Build bounding shape and cage for every item (all front-facing to camera, standing on table)
export function buildItem(item, croissantRig){
  let geo;
  const croissantColors=croissantRig;
  if(item.shape==='egg'){
    geo=ellipsoid(56,40,(th,ph)=>{
      const sp=Math.sin(ph), cp=Math.cos(ph);
      const egg=1-0.13*cp;
      const cr=1+0.012*Math.sin(th*9+ph*7);
      return [Math.sin(ph)*Math.cos(th)*0.265*egg*cr,
              0.025+0.25*(1+cp)*0.98,
              Math.sin(ph)*Math.sin(th)*0.265*egg*cr];
    });
  } else if(item.shape==='choco'){
    // Rounded slab with 6 raised chocolate tiles (front face at +Z)
    geo=gridMesh(64,64,(u,v)=>{
      const x=(u-0.5)*0.78, y=0.02+v*0.66;
      const gx=x/0.26, gy=(y-0.17)/0.26;
      const fx=Math.abs(gx-Math.round(gx)),fy=Math.abs(gy-Math.round(gy));
      const tile=(Math.abs(gx)<1.45&&Math.abs(gy)<1.45&&fx<0.43&&fy<0.43)?smooth(0.43,0.36,Math.max(fx,fy)):0;
      const bulge=0.05*Math.sqrt(Math.max(0,1-Math.pow((x/0.41),4)-Math.pow(((y-0.35)/0.35),4)));
      return [x,y,0.17+bulge+tile*0.055];
    },false);
  } else if(item.shape==='pineapple'){
    geo=ellipsoid(60,42,(th,ph)=>{
      const sp=Math.sin(ph),cp=Math.cos(ph);
      const dome=cp>0?1:0.86;
      return [sp*Math.cos(th)*0.29*dome,
              0.02+0.26*(1+cp),
              sp*Math.sin(th)*0.29*dome];
    });
  } else if(item.shape==='friedegg'){
    geo=gridMesh(64,64,(u,v)=>{
      const r=Math.sqrt((u-0.5)*(u-0.5)+(v-0.5)*(v-0.5))*2;
      const a=Math.atan2(v-0.5,u-0.5);
      const wob=1+0.04*Math.sin(a*5)+0.03*Math.sin(a*9+1.2);
      const x=(u-0.5)*0.86*wob, y=0.02+v*0.60*wob;
      const rad=Math.hypot(x,y-0.32)/0.30;
      const white=0.045*smooth(1.05,0.15,rad);
      const yolk=0.055*smooth(0.60,0.0,rad);
      return [x,y,0.12+white+yolk*0.6];
    },false);
  } else if(item.shape==='donut'){
    geo=gridMesh(64,32,(u,v)=>{
      const th=u*Math.PI*2, ph=v*Math.PI*2;
      const R=0.24, r=0.115;
      const rad=R+r*Math.cos(ph);
      return [Math.cos(th)*rad, 0.02+r+r*Math.sin(ph), Math.sin(th)*rad*0.52+0.07];
    },true);
  } else {
    geo=croissantRig;
  }
  const baked=bakeMesh(item,geo);
  if(item.shape==='croissant' && croissantRig.C){
    baked.C=croissantRig.C; baked.CR=croissantRig.CR;
  }
  // Keep croissant centered up front; behind the bag for visual layering
  return baked;
}

// Build procedural soft-body cage (lattice inside the item bounding box)
export function buildCage(item, geo){
  const {V}=geo;
  let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9,minZ=1e9,maxZ=-1e9;
  for(let i=0;i<V.length;i+=3){
    minX=Math.min(minX,V[i]);maxX=Math.max(maxX,V[i]);
    minY=Math.min(minY,V[i+1]);maxY=Math.max(maxY,V[i+1]);
    minZ=Math.min(minZ,V[i+2]);maxZ=Math.max(maxZ,V[i+2]);
  }
  const nx=7,ny=7,nz=5;
  const C=[],parents=[];
  for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const x=mix(minX,maxX,i/(nx-1)), y=mix(minY,maxY,j/(ny-1)), z=mix(minZ,maxZ,k/(nz-1));
    C.push(x,y,z);
    const id=(a,b,c)=>a+b*nx+c*nx*ny;
    const p=[];
    if(i>0)p.push(id(i-1,j,k));if(i<nx-1)p.push(id(i+1,j,k));
    if(j>0)p.push(id(i,j-1,k));if(j<ny-1)p.push(id(i,j+1,k));
    if(k>0)p.push(id(i,j,k-1));if(k<nz-1)p.push(id(i,j,k+1));
    if(i>0&&j>0)p.push(id(i-1,j-1,k));if(i<nx-1&&j<ny-1)p.push(id(i+1,j+1,k));
    if(i>0&&j<ny-1)p.push(id(i-1,j+1,k));if(i<nx-1&&j>0)p.push(id(i+1,j-1,k));
    parents.push(p);
  }
  const edges=[];
  for(let i=0;i<parents.length;i++)for(const j of parents[i])if(i<j)edges.push(i,j);
  // 4-nearest cage weights per vertex
  const K=4, SKI=new Uint16Array(V.length/3*K), SKW=new Float32Array(V.length/3*K);
  for(let v=0;v<V.length/3;v++){
    const best=[];
    for(let c=0;c<C.length/3;c++){
      const dx=V[v*3]-C[c*3],dy=V[v*3+1]-C[c*3+1],dz=V[v*3+2]-C[c*3+2];
      const d=dx*dx+dy*dy+dz*dz;
      best.push([d,c]);
    }
    best.sort((a,b)=>a[0]-b[0]);
    let sum=0;
    for(let k=0;k<K;k++){const w=1/Math.sqrt(best[k][0]+1e-5);SKI[v*K+k]=best[k][1];SKW[v*K+k]=w;sum+=w;}
    for(let k=0;k<K;k++)SKW[v*K+k]/=sum;
  }
  return {rest:new Float32Array(C),edges:new Uint32Array(edges),SKI,SKW,K,bounds:[minX,maxX,minY,maxY,minZ,maxZ]};
}
