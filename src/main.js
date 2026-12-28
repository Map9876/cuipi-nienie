// 啊捏 · Squish Lab — distinct squishy items in real crinkled bags + XPBD soft body
import {TopoSolver, buildCoarseTopology, sphereContact} from './topo.js';
import {VS, FS} from './renderer.js';
import {ITEMS, buildItem, buildCage} from './items.js';

const $ = id => document.getElementById(id);
const canvas = $('gl');
const gl = canvas.getContext('webgl2', {antialias:false, alpha:false, preserveDrawingBuffer:true});
if (!gl) { document.body.innerHTML = '<h2 style="padding:40px">需要 WebGL2 浏览器（Chrome / Edge）</h2>'; throw new Error('no webgl2'); }

let itemIdx=0, cage=null, active=null, pouch=null, program, sceneTex, sceneFbo, sceneDepth;
let camera={yaw:0.0, pitch:0.06, dist:1.65, target:[0,0.25,0]};
let pointer={down:false, x:0, y:0, wx:0, wy:0, wz:0, squeeze:0};
let damage=0, pouchOn=true, fillOn=true;
let fps=0, lastT=performance.now(), frame=0;
const uniformsCache=new Map();

function compile(type,src){
  const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s)+'\n'+src.slice(0,400));
  return s;
}
function makeProgram(vs,fs){
  const p=gl.createProgram();gl.attachShader(p,compile(gl.VERTEX_SHADER,vs));gl.attachShader(p,compile(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const mat4={
  ident:()=>new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;}return o;},
  perspective(fov,asp,n,f){const t=1/Math.tan(fov/2),o=new Float32Array(16);o[0]=t/asp;o[5]=t;o[10]=(f+n)/(n-f);o[11]=-1;o[14]=2*f*n/(n-f);return o;},
  lookAt(e,c,u){
    const z=[e[0]-c[0],e[1]-c[1],e[2]-c[2]];let l=Math.hypot(...z);z[0]/=l;z[1]/=l;z[2]/=l;
    let x=[u[1]*z[2]-u[2]*z[1],u[2]*z[0]-u[0]*z[2],u[0]*z[1]-u[1]*z[0]];l=Math.hypot(...x);x[0]/=l;x[1]/=l;x[2]/=l;
    const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
    return new Float32Array([x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
      -(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]),-(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]),-(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]),1]);
  }
};

// Real closed pillow-shaped LDPE pouch: front+back bulging faces, side walls, top crimp, bottom weld.
function buildPouch(bounds,item,cageRest,topoRest){
  const [minX,maxX,minY,maxY,minZ,maxZ]=bounds;
  const cx=(minX+maxX)/2, cy=(minY+maxY)/2, cz=(minZ+maxZ)/2;
  const halfW=(maxX-minX)/2+0.105, halfH=(maxY-minY)/2+0.145;
  const depth=(maxZ-minZ)/2+0.075;
  const N=24;
  const V=[],Nrm=[],F=[],UV=[],C=[],CR=[];
  const add=(x,y,z,u,v)=>{V.push(x,y,z);UV.push(u,v);Nrm.push(0,0,0);C.push(.97,.97,.96);CR.push(.12,.0,0);return V.length/3-1;};
  const sq=t=>Math.sign(t)*Math.pow(Math.abs(t),0.78);
  const crinkle=(u,v)=>0.009*Math.sin(u*11+v*7)+0.006*Math.sin(u*19-v*13)+0.004*Math.sin(v*23+u*5);
  const face=(sign)=>{
    const g=[];
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
      const u=i/N*2-1, v=j/N*2-1;
      const edge=(1-Math.pow(Math.abs(u),6))*(1-Math.pow(Math.abs(v),6));
      const bulge=Math.pow(Math.max(0,edge),0.28)*depth;
      g.push(add(cx+sq(u)*halfW, cy+sq(v)*halfH, cz+sign*(bulge+0.012)+crinkle(u,v), i/N, j/N));
    }
    return g;
  };
  const front=face(1), back=face(-1);
  const idx=(g,i,j)=>g[j*(N+1)+i];
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    F.push(idx(front,i,j),idx(front,i+1,j),idx(front,i+1,j+1), idx(front,i,j),idx(front,i+1,j+1),idx(front,i,j+1));
    F.push(idx(back,i,j),idx(back,i+1,j+1),idx(back,i+1,j), idx(back,i,j),idx(back,i,j+1),idx(back,i+1,j+1));
  }
  const stitch=(a,b,flip)=>{
    for(let i=0;i<N;i++){
      const a0=idx(a,i,0),a1=idx(a,i+1,0),b0=idx(b,i,0),b1=idx(b,i+1,0);
      if(flip)F.push(a0,b0,b1,a0,b1,a1);else F.push(a0,b1,b0,a0,a1,b1);
      const a2=idx(a,i,N),a3=idx(a,i+1,N),b2=idx(b,i,N),b3=idx(b,i+1,N);
      if(flip)F.push(a2,a3,b3,a2,b3,b2);else F.push(a2,b3,a3,a2,b2,b3);
    }
    for(let j=0;j<N;j++){
      const a0=idx(a,0,j),a1=idx(a,0,j+1),b0=idx(b,0,j),b1=idx(b,0,j+1);
      if(flip)F.push(a0,a1,b1,a0,b1,b0);else F.push(a0,b1,a1,a0,b0,b1);
      const a2=idx(a,N,j),a3=idx(a,N,j+1),b2=idx(b,N,j),b3=idx(b,N,j+1);
      if(flip)F.push(a2,b2,b3,a2,b3,a3);else F.push(a2,b3,b2,a2,a3,b3);
    }
  };
  stitch(front,back,false);
  // sealed top crimp fin and bottom weld lip
  const crimpTop=[],crimpBot=[];
  for(let i=0;i<=N;i++){
    const u=i/N*2-1;
    crimpTop.push(add(cx+sq(u)*halfW*1.02, cy+halfH+0.045+0.004*Math.sin(u*13), cz, i/N,1));
    crimpBot.push(add(cx+sq(u)*halfW*0.98, cy-halfH-0.018, cz, i/N,0));
  }
  for(let i=0;i<N;i++){
    const f0=idx(front,i,N),f1=idx(front,i+1,N),b0=idx(back,i,N),b1=idx(back,i+1,N);
    F.push(f0,f1,crimpTop[i+1],f0,crimpTop[i+1],crimpTop[i]);
    F.push(b1,b0,crimpTop[i],b1,crimpTop[i],crimpTop[i+1]);
    const g0=idx(front,i,0),g1=idx(front,i+1,0),h0=idx(back,i,0),h1=idx(back,i+1,0);
    F.push(g1,g0,crimpBot[i],g1,crimpBot[i],crimpBot[i+1]);
    F.push(h0,h1,crimpBot[i+1],h0,crimpBot[i+1],crimpBot[i]);
  }
  for(let f=0;f<F.length;f+=3){
    const a=F[f]*3,b=F[f+1]*3,c=F[f+2]*3;
    const ux=V[b]-V[a],uy=V[b+1]-V[a+1],uz=V[b+2]-V[a+2];
    const vx=V[c]-V[a],vy=V[c+1]-V[a+1],vz=V[c+2]-V[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const o of [a,b,c]){Nrm[o]+=nx;Nrm[o+1]+=ny;Nrm[o+2]+=nz;}
  }
  for(let i=0;i<Nrm.length;i+=3){const l=Math.hypot(Nrm[i],Nrm[i+1],Nrm[i+2])||1;Nrm[i]/=l;Nrm[i+1]/=l;Nrm[i+2]/=l;}
  const map=new Uint16Array(V.length/3);
  for(let i=0;i<map.length;i++){
    let best=0,bd=1e9;
    for(let j=0;j<topoRest.length;j+=3){
      const dx=V[i*3]-topoRest[j],dy=V[i*3+1]-topoRest[j+1],dz=V[i*3+2]-topoRest[j+2];
      const d=dx*dx+dy*dy+dz*dz;
      if(d<bd){bd=d;best=j/3;}
    }
    map[i]=best;
  }
  return {V:new Float32Array(V),N:new Float32Array(Nrm),F:new Uint32Array(F),UV:new Float32Array(UV),C:new Float32Array(C),CR:new Float32Array(CR),ST:new Float32Array(V.length/3),map};
}

function recomputeNormals(V,F,N){
  N.fill(0);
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
}

function makeVao(geo,dynamic){
  const dyn=new Float32Array(geo.V.length/3*14);
  for(let i=0;i<geo.V.length/3;i++){
    dyn[i*13]=geo.V[i*3];dyn[i*13+1]=geo.V[i*3+1];dyn[i*13+2]=geo.V[i*3+2];
    dyn[i*13+3]=geo.N[i*3];dyn[i*13+4]=geo.N[i*3+1];dyn[i*13+5]=geo.N[i*3+2];
    dyn[i*13+6]=geo.UV[i*2];dyn[i*13+7]=geo.UV[i*2+1];
    dyn[i*14+8]=geo.C[i*3];dyn[i*14+9]=geo.C[i*3+1];dyn[i*14+10]=geo.C[i*3+2];
    dyn[i*14+11]=geo.CR[i*3];dyn[i*14+12]=geo.CR[i*3+1];dyn[i*14+13]=geo.ST?geo.ST[i]:0;
  }
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  gl.bufferData(gl.ARRAY_BUFFER,dyn.byteLength,dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,dyn);
  const stride=56;
  for(let a=0;a<5;a++)gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
  gl.vertexAttribPointer(1,3,gl.FLOAT,false,stride,12);
  gl.vertexAttribPointer(2,2,gl.FLOAT,false,stride,24);
  gl.vertexAttribPointer(3,3,gl.FLOAT,false,stride,32);
  gl.vertexAttribPointer(4,3,gl.FLOAT,false,stride,44);
  const ebo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ebo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,geo.F,gl.STATIC_DRAW);
  return {vao,vbo,ebo,dyn,count:geo.F.length,geo,Vn:new Float32Array(geo.V.length),Nn:new Float32Array(geo.N.length)};
}

// gooey filling blob: squashed sphere that oozes out of the cracks when squeezed
function makeFilling(){
  const nu=28,nv=20,V=[],N=[],F=[],UV=[],C=[],CR=[];
  for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
    const th=i/nu*Math.PI*2,ph=j/nv*Math.PI;
    const sp=Math.sin(ph),cp=Math.cos(ph);
    V.push(sp*Math.cos(th)*0.16, 0.21+cp*0.13, 0.12+sp*Math.sin(th)*0.09);
    UV.push(i/nu,j/nv);N.push(sp*Math.cos(th),cp,sp*Math.sin(th));
    C.push(1,.6,.2);CR.push(.2,.0,0);
  }
  const idx=(i,j)=>j*(nu+1)+i;
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
    const a=idx(i,j),b=idx(i+1,j),c=idx(i+1,j+1),d=idx(i,j+1);
    F.push(a,b,c,a,c,d);
  }
  return {V:new Float32Array(V),N:new Float32Array(N),F:new Uint32Array(F),UV:new Float32Array(UV),C:new Float32Array(C),CR:new Float32Array(CR),ST:new Float32Array(V.length/3)};
}

async function loadCroissantFront(){
  // Real croissant mesh baked from assets/croissant_front.bin + croissant_0.webp,
  // with a crescent view: two laminated arms facing the camera.
  const buf=await (await fetch('assets/croissant_front.bin')).arrayBuffer();
  const dv=new DataView(buf);
  const nv=dv.getUint32(0,true),nf=dv.getUint32(4,true),nc=dv.getUint32(8,true),ne=dv.getUint32(12,true),K=dv.getUint32(16,true);
  let o=20;
  const take=(ctor,count)=>{const a=new ctor(buf,o,count);o+=a.byteLength;return a;};
  const V=take(Float32Array,nv*3),N=take(Float32Array,nv*3),F=take(Uint32Array,nf*3);
  const C=take(Float32Array,nc*3),CE=take(Uint32Array,ne*2);
  const SKI=take(Uint16Array,nv*K),SKW=take(Float32Array,nv*K),UV=take(Float32Array,nv*2);
  const Cb=new Float32Array(nv*3),CR=new Float32Array(nv*3);
  const img=new Image();

  await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src='assets/croissant_0.webp';});
  const tc=document.createElement('canvas');tc.width=tc.height=1024;
  const ctx=tc.getContext('2d');ctx.drawImage(img,0,0);
  const tex=ctx.getImageData(0,0,1024,1024).data;
  const sample=(u,v)=>{
    const x=Math.min(1023,Math.max(0,Math.floor(u*1023)));
    const y=Math.min(1023,Math.max(0,Math.floor((1-v)*1023)));
    const k=(y*1024+x)*4;
    return [tex[k]/255,tex[k+1]/255,tex[k+2]/255];
  };
  for(let i=0;i<nv;i++){
    const t=sample(UV[i*2],UV[i*2+1]);
    const luma=t[0]*0.30+t[1]*0.59+t[2]*0.11;
    const toast=Math.min(1,Math.max(0,(0.80-luma)/0.40));
    Cb[i*3]=t[0]*(1-toast*0.45)+0.52*toast*0.45;
    Cb[i*3+1]=t[1]*(1-toast*0.45)+0.25*toast*0.45;
    Cb[i*3+2]=t[2]*(1-toast*0.45)+0.07*toast*0.45;
    CR[i*3]=0.40;CR[i*3+1]=0.72;CR[i*3+2]=0;
  }
  return {V,N,F,UV,C:Cb,CR,SKIC:CE,SKI,SKW,K,C,ne};
}
function noiseJS(x,y,z){
  const h=(a,b,c)=>{const s=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453;return s-Math.floor(s);};
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
  let fx=x-ix,fy=y-iy,fz=z-iz;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  const m=(a,b,t)=>a+(b-a)*t;
  return m(m(m(h(ix,iy,iz),h(ix+1,iy,iz),fx),m(h(ix,iy+1,iz),h(ix+1,iy+1,iz),fx),fy),
           m(m(h(ix,iy,iz+1),h(ix+1,iy,iz+1),fx),m(h(ix,iy+1,iz+1),h(ix+1,iy+1,iz+1),fx),fy),fz);
}

async function selectItem(idx){
  itemIdx=idx;
  const item=ITEMS[idx];
  let geo, cageCfg, topo;
  if(item.shape==='croissant'){
    const r=await loadCroissantFront();
    geo={V:r.V,N:r.N,F:r.F,UV:r.UV,C:r.C,CR:r.CR};
    // Use original baked normals at rest; deformation recomputes smooth normals each frame.
    geo.N=r.N;
    topo=buildCoarseTopology(r.V,r.F,r.C);
    cageCfg={rest:r.C,SKI:r.SKI,SKW:r.SKW,K:r.K,bounds:[r.V.reduce((a,v,i)=>i%3===0?Math.min(a,v):a,1e9),r.V.reduce((a,v,i)=>i%3===0?Math.max(a,v):a,-1e9),r.V.reduce((a,v,i)=>i%3===1?Math.min(a,v):a,1e9),r.V.reduce((a,v,i)=>i%3===1?Math.max(a,v):a,-1e9),r.V.reduce((a,v,i)=>i%3===2?Math.min(a,v):a,1e9),r.V.reduce((a,v,i)=>i%3===2?Math.max(a,v):a,-1e9)]};
  } else {
    geo=buildItem(item,null);
    cageCfg=buildCage(item,geo);
    topo=buildCoarseTopology(geo.V,geo.F,cageCfg.rest);
  }
  cage=new TopoSolver(topo,{
    substeps:2, iterations:3,
    compliance:item.shape==='croissant'?Math.max(1e-4,item.stiffness*3):Math.max(8e-5,item.stiffness*2.5),
    bendCompliance:item.shape==='croissant'?Math.max(1e-3,item.stiffness*25):Math.max(5e-4,item.stiffness*12),
    volCompliance:3e-7,
    plasticity:item.plasticity*0.20,
    bendPlasticity:item.plasticity*0.30,
    shapeMemory:item.shape==='croissant'?0.055:item.shape==='friedegg'?0.09:0.08,
    gravity:-0.25, damping:0.97, floorY:0.006, volume:true
  });
  active={item,geo,cageCfg,topo,mesh:makeVao(geo,true),fill:makeVao(makeFilling(),false)};
  const bag=buildPouch(cageCfg.bounds,item,cageCfg.rest,topo.rest);
  pouch={...makeVao(bag,true),map:bag.map};
  damage=0;
  document.querySelectorAll('[data-item]').forEach(b=>b.classList.toggle('active',+b.dataset.item===idx));
  $('status').textContent=item.name;
  $('hint').textContent=item.hint;
}

function skin(){
  const {geo,cageCfg,mesh}=active;
  if(active.item.shape==='croissant')return skinCroissant();
  const P=cage.pos, R=cageCfg.rest, {SKI,SKW,K}=cageCfg; const {V,N,UV,C,CR}=geo;
  const dyn=mesh.dyn, Vn=mesh.Vn, Nn=mesh.Nn, nv=V.length/3;
  const strain=cage.strain;
  for(let i=0;i<nv;i++){
    let dx=0,dy=0,dz=0,ds=0;
    const k=i*K,o=i*14;
    for(let j=0;j<K;j++){
      const c=SKI[k+j],w=SKW[k+j],c3=c*3;
      dx+=(P[c3]-R[c3])*w;dy+=(P[c3+1]-R[c3+1])*w;dz+=(P[c3+2]-R[c3+2])*w;
      ds+=strain[c]*w;
    }
    const vx=V[i*3]+dx,vy=V[i*3+1]+dy,vz=V[i*3+2]+dz;
    dyn[o]=vx;dyn[o+1]=vy;dyn[o+2]=vz;
    Vn[i*3]=vx;Vn[i*3+1]=vy;Vn[i*3+2]=vz;
    dyn[o+6]=UV[i*2];dyn[o+7]=UV[i*2+1];
    dyn[o+8]=C[i*3];dyn[o+9]=C[i*3+1];dyn[o+10]=C[i*3+2];dyn[o+11]=CR[i*3];dyn[o+12]=CR[i*3+1];
    dyn[o+13]=ds;
  }
  recomputeNormals(Vn,geo.F,Nn);
  for(let i=0;i<nv;i++){
    const o=i*14;
    dyn[o+3]=Nn[i*3];dyn[o+4]=Nn[i*3+1];dyn[o+5]=Nn[i*3+2];
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,dyn);
  // Bag surface follows topological cage displacement; front/back bulge reacts to local pinch
  const pd=pouch.dyn,bp=pouch.geo.V,pm=pouch.map;
  const squeeze=pointer.down?pointer.squeeze:0;
  for(let i=0;i<pm.length;i++){
    const c=pm[i]*3,o=i*14;
    const dx=P[c]-R[c],dy=P[c+1]-R[c+1],dz=P[c+2]-R[c+2];
    pd[o]=bp[i*3]+dx*0.92;
    pd[o+1]=bp[i*3+1]+dy*0.92+squeeze*0.008;
    pd[o+2]=bp[i*3+2]+dz*0.92+squeeze*0.012;
    pd[o+3]=pouch.geo.N[i*3];pd[o+4]=pouch.geo.N[i*3+1];pd[o+5]=pouch.geo.N[i*3+2];
    pd[o+6]=pouch.geo.UV[i*2];pd[o+7]=pouch.geo.UV[i*2+1];
    pd[o+8]=pouch.geo.C[i*3];pd[o+9]=pouch.geo.C[i*3+1];pd[o+10]=pouch.geo.C[i*3+2];pd[o+11]=pouch.geo.CR[i*3];pd[o+12]=pouch.geo.CR[i*3+1];
    pd[o+13]=0;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,pouch.vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,pd);
}

function skinCroissant(){
  const {geo,cageCfg,mesh}=active;
  const P=cage.pos, R=cageCfg.rest, {SKI,SKW,K}=cageCfg;
  const {V,N,UV,C,CR}=geo, dyn=mesh.dyn, Vn=mesh.Vn, Nn=mesh.Nn, nv=V.length/3, strain=cage.strain;
  for(let i=0;i<nv;i++){
    let dx=0,dy=0,dz=0,ds=0;
    const k=i*K,o=i*14;
    for(let j=0;j<K;j++){
      const c=SKI[k+j],w=SKW[k+j],c3=c*3;
      dx+=(P[c3]-R[c3])*w;dy+=(P[c3+1]-R[c3+1])*w;dz+=(P[c3+2]-R[c3+2])*w;
      ds+=strain[c]*w;
    }
    const vx=V[i*3]+dx,vy=V[i*3+1]+dy,vz=V[i*3+2]+dz;
    dyn[o]=vx;dyn[o+1]=vy;dyn[o+2]=vz;
    Vn[i*3]=vx;Vn[i*3+1]=vy;Vn[i*3+2]=vz;
    dyn[o+6]=UV[i*2];dyn[o+7]=UV[i*2+1];
    dyn[o+8]=C[i*3];dyn[o+9]=C[i*3+1];dyn[o+10]=C[i*3+2];dyn[o+11]=CR[i*3];dyn[o+12]=CR[i*3+1];
    dyn[o+13]=ds;
  }
  for(let i=0;i<nv;i++){const o=i*14;dyn[o+3]=N[i*3];dyn[o+4]=N[i*3+1];dyn[o+5]=N[i*3+2];}
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,dyn);
  const pd=pouch.dyn,bp=pouch.geo.V,pm=pouch.map,squeeze=pointer.down?pointer.squeeze:0;
  for(let i=0;i<pm.length;i++){
    const c=pm[i]*3,o=i*14;
    const dx=P[c]-R[c],dy=P[c+1]-R[c+1],dz=P[c+2]-R[c+2];
    pd[o]=bp[i*3]+dx*0.92;pd[o+1]=bp[i*3+1]+dy*0.92+squeeze*0.008;pd[o+2]=bp[i*3+2]+dz*0.92+squeeze*0.012;
    pd[o+3]=pouch.geo.N[i*3];pd[o+4]=pouch.geo.N[i*3+1];pd[o+5]=pouch.geo.N[i*3+2];
    pd[o+6]=pouch.geo.UV[i*2];pd[o+7]=pouch.geo.UV[i*2+1];
    pd[o+8]=pouch.geo.C[i*3];pd[o+9]=pouch.geo.C[i*3+1];pd[o+10]=pouch.geo.C[i*3+2];pd[o+11]=pouch.geo.CR[i*3];pd[o+12]=pouch.geo.CR[i*3+1];pd[o+13]=0;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,pouch.vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,pd);
}

function screenToWorld(px,py){
  const asp=canvas.width/canvas.height,fov=0.72;
  const ndc=[px*2-1,1-py*2];
  const eye=[Math.sin(camera.yaw)*Math.cos(camera.pitch)*camera.dist,
             camera.target[1]+Math.sin(camera.pitch)*camera.dist,
             Math.cos(camera.yaw)*Math.cos(camera.pitch)*camera.dist];
  const B=active.cageCfg.bounds;
  const frontZ=(B[4]+B[5])*0.5;
  const f=[camera.target[0]-eye[0],camera.target[1]-eye[1],camera.target[2]-eye[2]];
  let fl=Math.hypot(...f);f[0]/=fl;f[1]/=fl;f[2]/=fl;
  const r=[f[2],0,-f[0]];let rl=Math.hypot(...r)||1;r[0]/=rl;r[2]/=rl;
  const u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
  const t=Math.tan(fov/2);
  const dir=[f[0]+r[0]*ndc[0]*t*asp+u[0]*ndc[1]*t,f[1]+r[1]*ndc[0]*t*asp+u[1]*ndc[1]*t,f[2]+r[2]*ndc[0]*t*asp+u[2]*ndc[1]*t];
  const dl=Math.hypot(...dir);dir[0]/=dl;dir[1]/=dl;dir[2]/=dl;
  const planeZ=frontZ;
  const s=(planeZ-eye[2])/(dir[2]||-1e-5);
  return [eye[0]+dir[0]*s,eye[1]+dir[1]*s,planeZ];
}
function contactForPointer(){
  if(!pointer.down)return null;
  const R=active.cageCfg.rest;
  const x=pointer.wx,z=pointer.wz;
  const B=active.cageCfg.bounds;
  const midY=(B[2]+B[3])*0.52, midZ=(B[4]+B[5])*0.5;
  const px=Math.max(B[0]+0.06,Math.min(B[1]-0.06,x));
  const gap=0.165-pointer.squeeze*0.062;
  const SZ=(B[4]+B[5])*0.5;
  // Two opposing finger pads pinch from front and back through the bag,
  // plus a thumb pad pressing down at the pointer location: local topological
  // deformation with volume conservation instead of a uniform vertical squash.
  const fR=0.15+pointer.squeeze*0.03;
  const sh=active.item.shape;
  // Local pinch between two fingers plus a compliant backstop behind the bag.
  // The backstop is soft so flat items don't fold in half; the item's volume
  // constraint pushes the bulge sideways like a real squishy toy.
  const front=sphereContact(px,midY+0.02,midZ+gap+fR,0.15+pointer.squeeze*0.025,0.75,0.10);
  const backRadius=0.28;
  const backZ=sh==='croissant'?Math.max(B[4],midZ-gap-fR-backRadius+0.10):midZ-B[5]*0.42;
  const back=sphereContact(px,midY+0.02,backZ,backRadius,sh==='croissant'?0.45:0.62,0.08);
  // Fingers bracket the pinch point horizontally so dough folds into creases
  // instead of flattening into a single central plateau.
  return (p,q,n,h)=>{front(p,q,n,h);back(p,q,n,h);};
}

function audio(kind,intensity){
  try{
    if(!audio.ctx)audio.ctx=new (window.AudioContext||window.webkitAudioContext)();
    const ac=audio.ctx,t=ac.currentTime;
    const osc=ac.createOscillator(),gain=ac.createGain(),filt=ac.createBiquadFilter();
    filt.type='bandpass';filt.frequency.value=kind==='snap'?2600:1200;filt.Q.value=kind==='snap'?3:1.2;
    osc.type=kind==='snap'?'square':'triangle';
    osc.frequency.setValueAtTime(kind==='snap'?540:240,t);
    osc.frequency.exponentialRampToValueAtTime(90,t+0.09);
    gain.gain.setValueAtTime(0.0001,t);gain.gain.linearRampToValueAtTime(Math.min(0.16,0.03+intensity*0.12),t+0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001,t+0.12);
    osc.connect(filt);filt.connect(gain);gain.connect(ac.destination);osc.start(t);osc.stop(t+0.13);
  }catch(e){}
}

function drawMesh(mesh,count,mode,uniforms){
  gl.useProgram(program);gl.bindVertexArray(mesh.vao);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.ebo);
  for(const [k,v] of Object.entries(uniforms)){
    let loc=uniformsCache.get(k);
    if(loc===undefined){loc=gl.getUniformLocation(program,k);uniformsCache.set(k,loc);}
    if(loc===null)continue;
    if(v instanceof Float32Array){
      if(v.length===16)gl.uniformMatrix4fv(loc,false,v);
      else if(v.length===3)gl.uniform3fv(loc,v);
      else if(v.length===4)gl.uniform4fv(loc,v);
      else if(v.length===2)gl.uniform2fv(loc,v);
    }else if(typeof v==='number'){
      if(k==='uMode')gl.uniform1i(loc,v);else gl.uniform1f(loc,v);
    }
  }
  gl.drawElements(mode,count,gl.UNSIGNED_INT,0);
}

let floorVao;
function makeFloor(){
  if(floorVao)return floorVao;
  const s=5,y=-0.002;
  const data=new Float32Array([
    -s,y,-s, 0,1,0, 0,0, 1,1,1, 0,0,
     s,y,-s, 0,1,0, 1,0, 1,1,1, 0,0,
     s,y, s, 0,1,0, 1,1, 1,1,1, 0,0,
    -s,y,-s, 0,1,0, 0,0, 1,1,1, 0,0,
     s,y, s, 0,1,0, 1,1, 1,1,1, 0,0,
    -s,y, s, 0,1,0, 0,1, 1,1,1, 0,0]);
  floorVao=gl.createVertexArray();gl.bindVertexArray(floorVao);
  const vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  const ebo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ebo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array([0,1,2,3,4,5]),gl.STATIC_DRAW);
  floorVao.ebo=ebo;

  for(let a=0;a<5;a++)gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(0,3,gl.FLOAT,false,40,0);
  gl.vertexAttribPointer(1,3,gl.FLOAT,false,40,12);
  gl.vertexAttribPointer(2,2,gl.FLOAT,false,40,24);
  gl.vertexAttribPointer(3,3,gl.FLOAT,false,40,32);
  gl.vertexAttribPointer(4,2,gl.FLOAT,false,40,36);
  return floorVao;
}

function makeSceneFbo(w,h){
  if(sceneFbo){gl.deleteFramebuffer(sceneFbo);gl.deleteTexture(sceneTex);gl.deleteRenderbuffer(sceneDepth);}
  sceneTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,sceneTex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  sceneDepth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,sceneDepth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
  sceneFbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,sceneTex,0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,sceneDepth);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}

function render(){
  if(!active)return;
  const w=canvas.width,h=canvas.height,asp=w/h;
  const eye=[Math.sin(camera.yaw)*Math.cos(camera.pitch)*camera.dist,
             camera.target[1]+Math.sin(camera.pitch)*camera.dist,
             Math.cos(camera.yaw)*Math.cos(camera.pitch)*camera.dist];
  const proj=mat4.perspective(0.72,asp,0.05,20);
  const view=mat4.lookAt(eye,camera.target,[0,1,0]);
  const item=active.item;
  const common={uProj:proj,uView:view,uModel:mat4.ident(),uCam:new Float32Array(eye),
    uLightDir:new Float32Array([-0.45,0.82,0.54]),uResolution:new Float32Array([w,h]),uTime:performance.now()/1000,
    uDamage:damage,uSqueeze:pointer.down?Math.min(1,0.35+pointer.squeeze):0,uFillOn:fillOn?1.0:0.0,uCroissant:item.shape==='croissant'?1.0:0.0,uCrack:item.crack,uIdeal:fillOn?1:0,
    uTint:new Float32Array([1,1,1,1]),uFill:new Float32Array(item.filling),uFillCore:new Float32Array(item.fillCore),uGlaze:item.glaze};

  gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);gl.viewport(0,0,w,h);
  gl.clearColor(0.96,0.90,0.82,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);
  drawMesh(active.mesh,active.mesh.count,gl.TRIANGLES,{...common,uMode:0});
  drawMesh(makeFloor(),6,gl.TRIANGLES,{...common,uMode:3});

  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,sceneFbo);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
  gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
  gl.viewport(0,0,w,h);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sceneTex);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  if(pouchOn)drawMesh(pouch,pouch.count,gl.TRIANGLES,{...common,uMode:1});
  gl.depthMask(true);gl.disable(gl.BLEND);
}

function loop(now){
  const dt=Math.min(0.05,(now-lastT)/1000);lastT=now;
  fps=fps*0.9+(1/Math.max(dt,1e-4))*0.1;
  if(active){
    frame++;
    const contacts=[];
    const c=contactForPointer();if(c)contacts.push(c);
    cage.step(dt,contacts);
    skin();
    render();
    if(pointer.down)damage=Math.min(1,damage+dt*(0.18+pointer.squeeze*0.35));
    else damage=Math.max(0,damage-dt*0.02);
    $('fps').textContent=`${Math.round(fps)} FPS`;
  }
  requestAnimationFrame(loop);
}

function setPointer(e){
  const r=canvas.getBoundingClientRect();
  const x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  pointer.x=x;pointer.y=y;
  const w=screenToWorld(x,y);pointer.wx=w[0];pointer.wy=w[1];pointer.wz=w[2];
}
canvas.addEventListener('pointerdown',e=>{
  canvas.setPointerCapture(e.pointerId);pointer.down=true;pointer.squeeze=0.6;setPointer(e);
  audio('crisp',0.4);
});
canvas.addEventListener('pointermove',e=>{
  const px=pointer.x,py=pointer.y;setPointer(e);
  if(pointer.down)pointer.squeeze=Math.min(1,pointer.squeeze+Math.hypot(pointer.x-px,pointer.y-py)*2.4);
});
canvas.addEventListener('pointerup',()=>{pointer.down=false;pointer.squeeze=0;});
canvas.addEventListener('pointercancel',()=>{pointer.down=false;pointer.squeeze=0;});
canvas.addEventListener('wheel',e=>{camera.dist=Math.max(0.9,Math.min(3.2,camera.dist+e.deltaY*0.0012));e.preventDefault();},{passive:false});
let dragCam=false,dragX=0,dragY=0;
canvas.addEventListener('contextmenu',e=>{e.preventDefault();dragCam=true;dragX=e.clientX;dragY=e.clientY;});
window.addEventListener('pointermove',e=>{if(dragCam){camera.yaw+=(e.clientX-dragX)*0.008;camera.pitch=Math.max(0.02,Math.min(1.3,camera.pitch+(e.clientY-dragY)*0.006));dragX=e.clientX;dragY=e.clientY;}});
window.addEventListener('pointerup',()=>dragCam=false);

function bindUI(){
  const bar=$('items');
  ITEMS.forEach((it,i)=>{
    const b=document.createElement('button');
    b.dataset.item=i;b.textContent=it.name;b.className=i===0?'active':'';
    b.onclick=()=>selectItem(i);
    bar.appendChild(b);
  });
  $('reset').onclick=()=>{cage.reset();damage=0;};
  $('togglePouch').onchange=e=>pouchOn=e.target.checked;
  $('toggleFill').onchange=e=>fillOn=e.target.checked;
}

function resize(){
  const dpr=Math.min(window.devicePixelRatio||1,1.0);
  const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;makeSceneFbo(w,h);}
}

(async()=>{
  program=makeProgram(VS,FS);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program,'uScene'),0);

  await selectItem(0);

  resize();window.addEventListener('resize',resize);

  bindUI();
  window.__app={selectItem,get active(){return active},get pouch(){return pouch},get cage(){return cage},get damage(){return damage},set damage(v){damage=v},get pointer(){return pointer},get camera(){return camera},ITEMS};
  requestAnimationFrame(loop);
})();
