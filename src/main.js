// 啊捏 · Squish Lab — WebGL2 squishy toy: solid croissant + separate plastic bag + XPBD
import {XpbdCage} from './xpbd.js';
import {VS, FS} from './renderer.js';

const $ = id => document.getElementById(id);
const canvas = $('gl');
const gl = canvas.getContext('webgl2', {antialias:false, alpha:false, preserveDrawingBuffer:true});
if (!gl) { document.body.innerHTML = '<h2 style="padding:40px">需要 WebGL2 浏览器（Chrome / Edge）</h2>'; throw new Error('no webgl2'); }

const MATERIAL_ORDER = ["croissant","chocolate","mochi","gummy"];
const MATERIALS = {
  croissant: {label:'牛角包 · 酥皮', roughness:1.0, tint:[1,1,1], compliance:3.0e-5, plasticity:0.015, slimeRGB:[0.92,0.55,0.22], sound:'crisp'},
  chocolate: {label:'仿巧克力 · 脆壳', roughness:0.72, tint:[0.46,0.27,0.18], compliance:8e-6, plasticity:0.045, slimeRGB:[0.24,0.10,0.06], sound:'snap'},
  mochi:     {label:'麻薯 · 软糯', roughness:1.25, tint:[0.98,0.91,0.86], compliance:9e-5, plasticity:0.002, slimeRGB:[0.95,0.90,0.84], sound:'squish'},
  gummy:     {label:'软糖 · 弹胶', roughness:0.55, tint:[0.92,0.28,0.42], compliance:2.2e-5, plasticity:0.0, slimeRGB:[1.0,0.32,0.46], sound:'boing'},
};
let matKey = 'croissant';
let rig, cage, mesh, pouch, pouchVao, pouchCount, pouchMap, pouchInv;
let program, sceneTex, sceneFbo, sceneDepth, quadVao;
let camera = {yaw:-0.62, pitch:0.30, dist:1.75, target:[0,0.20,0]};
let pointer = {down:false, x:0, y:0, wx:0, wy:0, wz:0, squeeze:0};
let damage = 0, slimeAmt = 0.35, pouchOn = true, slimeOn = true;
let fps = 0, lastT = performance.now(), frame = 0;

function compile(type, src) {
  const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)+'\n'+src.slice(0,500));
  return s;
}
function makeProgram(vs,fs){
  const p=gl.createProgram(); gl.attachShader(p,compile(gl.VERTEX_SHADER,vs)); gl.attachShader(p,compile(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const mat4 = {
  ident:()=>new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]),
  mul(a,b){ const o=new Float32Array(16);
    for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s;} return o; },
  perspective(fov,asp,n,f){ const t=1/Math.tan(fov/2),o=new Float32Array(16);
    o[0]=t/asp;o[5]=t;o[10]=(f+n)/(n-f);o[11]=-1;o[14]=2*f*n/(n-f);return o; },
  lookAt(e,c,u){
    const z=[e[0]-c[0],e[1]-c[1],e[2]-c[2]]; let l=Math.hypot(...z); z[0]/=l;z[1]/=l;z[2]/=l;
    let x=[u[1]*z[2]-u[2]*z[1],u[2]*z[0]-u[0]*z[2],u[0]*z[1]-u[1]*z[0]]; l=Math.hypot(...x); x[0]/=l;x[1]/=l;x[2]/=l;
    const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
    return new Float32Array([x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
      -(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]),-(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]),-(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]),1]);
  }
};

// Build an enclosing pillowy plastic bag around the object, with loose top ridge and flat bottom.
// Key: it is a separate mesh, not a copy of the croissant surface.
function buildPouch(V,N,C){
  // horizontal sample footprint around croissant cage
  let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9,maxY=0;
  for(let i=0;i<C.length;i+=3){
    minX=Math.min(minX,C[i]);maxX=Math.max(maxX,C[i]);
    minZ=Math.min(minZ,C[i+2]);maxZ=Math.max(maxZ,C[i+2]);
    maxY=Math.max(maxY,C[i+1]);
  }
  const cx=(minX+maxX)/2, cz=(minZ+maxZ)/2;
  const a=(maxX-minX)/2+0.055, b=(maxZ-minZ)/2+0.055;
  const H=maxY+0.085;
  const NA=36, NZ=7, NL=6; // angular, side vertical, lid radial
  const verts=[], faces=[];
  const add=(x,y,z)=>{verts.push(x,y,z);return verts.length/3-1;};
  // side wall rings from bottom to top, plus slight crinkle in radial direction
  const rings=[];
  for(let j=0;j<=NZ;j++){
    const t=j/NZ;
    const y=0.001+t*H;
    const shrink=1.-0.16*Math.pow(Math.max(0,t-0.55)/0.45,1.6);
    const ring=[];
    for(let i=0;i<NA;i++){
      const th=i/NA*Math.PI*2;
      const cr=1.+0.022*Math.sin(th*7+t*4)+0.014*Math.sin(th*13-t*9);
      const x=cx+Math.cos(th)*a*shrink*cr;
      const z=cz+Math.sin(th)*b*shrink*cr;
      ring.push(add(x,y,z));
    }
    rings.push(ring);
  }
  for(let j=0;j<NZ;j++)for(let i=0;i<NA;i++){
    const i2=(i+1)%NA;
    faces.push(rings[j][i],rings[j][i2],rings[j+1][i2], rings[j][i],rings[j+1][i2],rings[j+1][i]);
  }
  // puffy top lid: rings from outer top edge to center ridge, with slight sealed crimp at center
  let prev=rings[NZ];
  for(let r=1;r<=NL;r++){
    const s=1-r/NL;
    const ring=[];
    for(let i=0;i<NA;i++){
      const th=i/NA*Math.PI*2;
      const x=cx+Math.cos(th)*a*0.84*s;
      const z=cz+Math.sin(th)*b*0.84*s;
      const puff=0.032*Math.sin(s*Math.PI)+0.010*Math.sin(th*9+s*12);
      ring.push(add(x,H+puff,z));
    }
    for(let i=0;i<NA;i++){
      const i2=(i+1)%NA;
      faces.push(prev[i],prev[i2],ring[i2], prev[i],ring[i2],ring[i]);
    }
    prev=ring;
  }
  // flat bottom cap (avoid z-fighting with table)
  const botCenter=add(cx,0.001,cz);
  for(let i=0;i<NA;i++) faces.push(botCenter,rings[0][(i+1)%NA],rings[0][i]);

  const nv=verts.length/3;
  const P=new Float32Array(verts), F=new Uint32Array(faces), Nrm=new Float32Array(nv*3);
  // smooth normals
  for(let f=0;f<F.length;f+=3){
    const a=F[f]*3,b=F[f+1]*3,c=F[f+2]*3;
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2];
    const vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
    for(const o of [a,b,c]){Nrm[o]+=nx;Nrm[o+1]+=ny;Nrm[o+2]+=nz;}
  }
  for(let i=0;i<nv*3;i+=3){const l=Math.hypot(Nrm[i],Nrm[i+1],Nrm[i+2])||1;Nrm[i]/=l;Nrm[i+1]/=l;Nrm[i+2]/=l;}

  // map each pouch vertex to nearest cage node (1-bone) for fast deformation
  const map=new Uint16Array(nv), inv=new Float32Array(nv);
  for(let i=0;i<nv;i++){
    let best=0,bd=1e9;
    for(let j=0;j<C.length;j+=3){
      const dx=P[i*3]-C[j],dy=P[i*3+1]-C[j+1],dz=P[i*3+2]-C[j+2];
      const d=dx*dx+dy*dy+dz*dz;
      if(d<bd){bd=d;best=j/3;}
    }
    map[i]=best;
    inv[i]=Math.sqrt(bd);
  }
  return {P,Nrm,F,map,inv,cx,cz,a,b,H};
}

async function loadRig(){
  const manifest=await (await fetch('assets/croissant.json')).json();
  const buf=await (await fetch('assets/croissant.bin')).arrayBuffer();
  const dv=new DataView(buf);
  const nv=dv.getUint32(0,true),nf=dv.getUint32(4,true),nc=dv.getUint32(8,true),ne=dv.getUint32(12,true),K=dv.getUint32(16,true);
  let o=20;
  const take=(ctor,count)=>{const a=new ctor(buf,o,count);o+=a.byteLength;return a;};
  const V=take(Float32Array,nv*3), N=take(Float32Array,nv*3), F=take(Uint32Array,nf*3);
  const C=take(Float32Array,nc*3), CE=take(Uint32Array,ne*2);
  const SKI=take(Uint16Array,nv*K), SKW=take(Float32Array,nv*K), UV=take(Float32Array,nv*2);
  rig={nv,nf,nc,ne,K,V,N,F,C,CE,SKI,SKW,UV,manifest};
  // physics runs at 30 Hz; 3 substeps x 2 iterations keeps croissant responsive without melting CPU
  cage=new XpbdCage({rest:C,edges:CE,compliance:MATERIALS[matKey].compliance,substeps:3,iterations:2});
  cage.plasticity=MATERIALS[matKey].plasticity;

  const dyn=new Float32Array(nv*9);
  for(let i=0;i<nv;i++){dyn[i*9+3]=N[i*3];dyn[i*9+4]=N[i*3+1];dyn[i*9+5]=N[i*3+2];dyn[i*9+6]=UV[i*2];dyn[i*9+7]=UV[i*2+1];}
  const vao=gl.createVertexArray(); gl.bindVertexArray(vao);
  const vbo=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,vbo); gl.bufferData(gl.ARRAY_BUFFER,dyn.byteLength,gl.DYNAMIC_DRAW);
  const stride=9*4;
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,stride,12);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,stride,24);
  const ebo=gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ebo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,F,gl.STATIC_DRAW);
  mesh={vao,vbo,ebo,dyn};

  // separate enclosing bag
  const bag=buildPouch(V,N,C);
  pouchMap=bag.map; pouchInv=bag.inv;
  const pv=new Float32Array(bag.P.length/3*9);
  for(let i=0;i<pv.length/9;i++){
    pv[i*9]=bag.P[i*3];pv[i*9+1]=bag.P[i*3+1];pv[i*9+2]=bag.P[i*3+2];
    pv[i*9+3]=bag.Nrm[i*3];pv[i*9+4]=bag.Nrm[i*3+1];pv[i*9+5]=bag.Nrm[i*3+2];
  }
  const pvao=gl.createVertexArray();gl.bindVertexArray(pvao);
  const pvbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,pvbo);gl.bufferData(gl.ARRAY_BUFFER,pv.byteLength,gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,stride,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,stride,12);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,stride,24);
  const pebo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,pebo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,bag.F,gl.STATIC_DRAW);
  pouchVao=pvao; pouchCount=bag.F.length; pouch={vao:pvao,vbo:pvbo,dyn:pv,rest:bag.P,nrm:bag.Nrm,ebo:pebo};

  const loadTex=(url,srgb)=>new Promise((res,rej)=>{
    const img=new Image(); img.onload=()=>{
      const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
      gl.texImage2D(gl.TEXTURE_2D,0,srgb?gl.SRGB8_ALPHA8:gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,img);
      gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
      res(t);
    }; img.onerror=rej; img.src=url;
  });
  const [albedo,orm,normalTex]=await Promise.all([
    loadTex('assets/croissant_0.webp',true),loadTex('assets/croissant_1.webp',false),loadTex('assets/croissant_2.webp',false)
  ]);
  rig.tex={albedo,orm,normalTex};
}

function makeSceneFbo(w,h){
  if(sceneFbo) { gl.deleteFramebuffer(sceneFbo);gl.deleteTexture(sceneTex);gl.deleteRenderbuffer(sceneDepth); }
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

// skinning: rigid cage displacement per vertex (fast, avoids normal recomputation over 64k faces)
function skin(){
  const {nv,K,V,N,SKI,SKW,UV}=rig;
  const P=cage.pos, C=rig.C, dyn=mesh.dyn;
  for(let i=0;i<nv;i++){
    let dx=0,dy=0,dz=0;
    const k=i*K, o=i*9;
    for(let j=0;j<K;j++){
      const c=SKI[k+j]*3, w=SKW[k+j];
      dx+=(P[c]-C[c])*w; dy+=(P[c+1]-C[c+1])*w; dz+=(P[c+2]-C[c+2])*w;
    }
    dyn[o]=V[i*3]+dx; dyn[o+1]=V[i*3+1]+dy; dyn[o+2]=V[i*3+2]+dz;
    dyn[o+3]=N[i*3];dyn[o+4]=N[i*3+1];dyn[o+5]=N[i*3+2];
    dyn[o+6]=UV[i*2];dyn[o+7]=UV[i*2+1];
    let s=0; for(let j=0;j<K;j++) s+=cage.stress[SKI[k+j]]*SKW[k+j];
    dyn[o+8]=Math.min(1,s*7);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,dyn);

  // bag deforms with cage: follows body displacement + inflation from squeeze
  const pd=pouch.dyn, bp=pouch.rest, P0=cage.pos;
  const squeeze=pointer.down?pointer.squeeze:0;
  const inflate=0.016+squeeze*0.014;
  const n=pouchMap.length;
  for(let i=0;i<n;i++){
    const c=pouchMap[i]*3, o=i*9;
    const dx=P0[c]-C[c], dy=P0[c+1]-C[c+1], dz=P0[c+2]-C[c+2];
    pd[o]=bp[i*3]+dx*0.92;
    pd[o+1]=Math.max(0.001,bp[i*3+1]+dy*0.92+inflate*0.35);
    pd[o+2]=bp[i*3+2]+dz*0.92;
    pd[o+3]=pouch.nrm[i*3];pd[o+4]=pouch.nrm[i*3+1];pd[o+5]=pouch.nrm[i*3+2];
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,pouch.vbo);gl.bufferSubData(gl.ARRAY_BUFFER,0,pd);
}

function screenToWorld(px,py){
  const asp=canvas.width/canvas.height, fov=0.72;
  const ndc=[px*2-1, 1-py*2];
  const eye=[Math.sin(camera.yaw)*Math.cos(camera.pitch)*camera.dist,
             camera.target[1]+Math.sin(camera.pitch)*camera.dist,
             Math.cos(camera.yaw)*Math.cos(camera.pitch)*camera.dist];
  const f=[camera.target[0]-eye[0],camera.target[1]-eye[1],camera.target[2]-eye[2]];
  let fl=Math.hypot(...f);f[0]/=fl;f[1]/=fl;f[2]/=fl;
  const r=[f[2],0,-f[0]];let rl=Math.hypot(...r)||1;r[0]/=rl;r[2]/=rl;
  const u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
  const t=Math.tan(fov/2);
  const dir=[f[0]+r[0]*ndc[0]*t*asp+u[0]*ndc[1]*t, f[1]+r[1]*ndc[0]*t*asp+u[1]*ndc[1]*t, f[2]+r[2]*ndc[0]*t*asp+u[2]*ndc[1]*t];
  const dl=Math.hypot(...dir);dir[0]/=dl;dir[1]/=dl;dir[2]/=dl;
  const planeY=0.16;
  const s=(planeY-eye[1])/(dir[1]||-1e-5);
  return [eye[0]+dir[0]*s, planeY, eye[2]+dir[2]*s];
}

function contactForPointer(){
  if(!pointer.down) return null;
  const x=pointer.wx, z=pointer.wz, r=0.13+pointer.squeeze*0.06;
  const depth=0.14+pointer.squeeze*0.16;
  return (p,n,h)=>{
    const R2=r*r;
    for(let i=0;i<n;i++){
      const k=i*3;
      const dx=p[k]-x, dz=p[k+2]-z;
      const q=(dx*dx+dz*dz)/R2;
      if(q>=1) continue;
      const w=(1-q)*(1-q);
      const cap=0.395-depth*w;
      if(p[k+1]>cap) p[k+1]=cap;
    }
  };
}

function audio(kind, intensity){
  try{
    if(!audio.ctx) audio.ctx=new (window.AudioContext||window.webkitAudioContext)();
    const ac=audio.ctx, t=ac.currentTime;
    const osc=ac.createOscillator(), gain=ac.createGain(), filt=ac.createBiquadFilter();
    filt.type='bandpass'; filt.frequency.value=kind==='snap'?2400:kind==='crisp'?1400:620;
    filt.Q.value=kind==='snap'?3:1.2;
    osc.type=kind==='snap'?'square':'triangle';
    osc.frequency.setValueAtTime(kind==='snap'?520:240,t);
    osc.frequency.exponentialRampToValueAtTime(kind==='boing'?420:90,t+0.09);
    gain.gain.setValueAtTime(0.0001,t);
    gain.gain.linearRampToValueAtTime(Math.min(0.22,0.04+intensity*0.18),t+0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001,t+0.13);
    osc.connect(filt);filt.connect(gain);gain.connect(ac.destination);osc.start(t);osc.stop(t+0.14);
  }catch(e){}
}

const uniformsCache=new Map();
function drawMesh(vao,count,mode,uniforms){
  gl.useProgram(program);
  gl.bindVertexArray(vao);
  for(const [k,v] of Object.entries(uniforms)){
    let loc=uniformsCache.get(k);
    if(loc===undefined){loc=gl.getUniformLocation(program,k);uniformsCache.set(k,loc);}
    if(loc===null) continue;
    if(v instanceof Float32Array){
      if(v.length===16) gl.uniformMatrix4fv(loc,false,v);
      else if(v.length===2) gl.uniform2fv(loc,v);
      else if(v.length===3) gl.uniform3fv(loc,v);
      else if(v.length===4) gl.uniform4fv(loc,v);
    } else if(typeof v==='number'){
      if(k==='uMode') gl.uniform1i(loc,v);
      else gl.uniform1f(loc,v);
    }
  }
  gl.drawElements(mode,count,gl.UNSIGNED_INT,0);
}

function render(){
  const w=canvas.width,h=canvas.height;
  const asp=w/h;
  const eye=[Math.sin(camera.yaw)*Math.cos(camera.pitch)*camera.dist,
             camera.target[1]+Math.sin(camera.pitch)*camera.dist,
             Math.cos(camera.yaw)*Math.cos(camera.pitch)*camera.dist];
  const proj=mat4.perspective(0.72,asp,0.05,20);
  const view=mat4.lookAt(eye,camera.target,[0,1,0]);
  const light=[-0.45,0.82,0.52];
  const common={uProj:proj,uView:view,uModel:mat4.ident(),uCam:new Float32Array(eye),uLightDir:new Float32Array(light),
    uResolution:new Float32Array([w,h]),uTime:performance.now()/1000};
  const M=MATERIALS[matKey];
  const bindBodyTex=()=>{gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,rig.tex.albedo);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,rig.tex.orm);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,rig.tex.normalTex);};
  const clearBodyTex=()=>{gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);};

  // pass 1: opaque body + white floor -> scene texture for bag/slime refraction
  gl.bindFramebuffer(gl.FRAMEBUFFER,sceneFbo);
  gl.viewport(0,0,w,h);
  gl.clearColor(0.968,0.968,0.960,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,null);
  bindBodyTex();
  drawMesh(mesh.vao,rig.nf*3,gl.TRIANGLES,{...common,uMode:0,uTint:new Float32Array([...M.tint,M.roughness]),uDamage:damage,uIdeal:0,uMat:MATERIAL_ORDER.indexOf(matKey)});
  clearBodyTex();
  drawMesh(makeFloor(),6,gl.TRIANGLES,{...common,uMode:3,uTint:new Float32Array([1,1,1,1]),uDamage:0,uIdeal:0});

  // pass 2: composite + translucent filling + separate bag
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,sceneFbo);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
  gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
  gl.viewport(0,0,w,h);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D,sceneTex);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  gl.depthMask(false);
  if(pouchOn) drawMesh(pouchVao,pouchCount,gl.TRIANGLES,{...common,uMode:1,uTint:new Float32Array([...M.slimeRGB,slimeAmt]),uDamage:damage,uIdeal:slimeOn?slimeAmt:0,uMat:MATERIAL_ORDER.indexOf(matKey)});
  gl.depthMask(true);gl.disable(gl.BLEND);
}

let floorVao;
function makeFloor(){
  if(floorVao) return floorVao;
  const s=4, y=-0.002;
  const data=new Float32Array([
    -s,y,-s, 0,1,0, 0,0, 0,0,0,
     s,y,-s, 0,1,0, 1,0, 0,0,0,
     s,y, s, 0,1,0, 1,1, 0,0,0,
    -s,y,-s, 0,1,0, 0,0, 0,0,0,
     s,y, s, 0,1,0, 1,1, 0,0,0,
    -s,y, s, 0,1,0, 0,1, 0,0,0]);
  floorVao=gl.createVertexArray();gl.bindVertexArray(floorVao);
  const vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,36,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,36,12);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,36,24);
  return floorVao;
}

function loop(now){
  const dt=Math.min(0.05,(now-lastT)/1000);lastT=now;
  fps=fps*0.9+(1/Math.max(dt,1e-4))*0.1;
  if(cage){
    frame++;
    if(frame%2===1){
      const contacts=[];
      const c=contactForPointer(); if(c) contacts.push(c);
      cage.step(dt*2,contacts);
      skin();
    }
    render();
    if(pointer.down) damage=Math.min(1,damage+dt*(0.08+pointer.squeeze*0.25));
    else damage=Math.max(0,damage-dt*0.02);
    $('fps').textContent=`${Math.round(fps)} FPS`;
  }
  requestAnimationFrame(loop);
}

function setPointer(e){
  const r=canvas.getBoundingClientRect();
  const x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
  pointer.x=x;pointer.y=y;
  const w=screenToWorld(x,y);
  pointer.wx=w[0];pointer.wy=w[1];pointer.wz=w[2];
}
canvas.addEventListener('pointerdown',e=>{
  canvas.setPointerCapture(e.pointerId);
  pointer.down=true;pointer.squeeze=0.55;setPointer(e);
  audio(MATERIALS[matKey].sound,0.4);
});
canvas.addEventListener('pointermove',e=>{
  const prevx=pointer.x,prevy=pointer.y;setPointer(e);
  if(pointer.down){
    const speed=Math.hypot(pointer.x-prevx,pointer.y-prevy);
    pointer.squeeze=Math.min(1,pointer.squeeze+speed*2.4);
  }
});
canvas.addEventListener('pointerup',()=>{pointer.down=false;pointer.squeeze=0;});
canvas.addEventListener('pointercancel',()=>{pointer.down=false;pointer.squeeze=0;});
canvas.addEventListener('wheel',e=>{camera.dist=Math.max(0.9,Math.min(3.2,camera.dist+e.deltaY*0.0012));e.preventDefault();},{passive:false});
let dragCam=false,dragX=0,dragY=0;
canvas.addEventListener('contextmenu',e=>{e.preventDefault();dragCam=true;dragX=e.clientX;dragY=e.clientY;});
window.addEventListener('pointermove',e=>{if(dragCam){camera.yaw+=(e.clientX-dragX)*0.008;camera.pitch=Math.max(0.05,Math.min(1.35,camera.pitch+(e.clientY-dragY)*0.006));dragX=e.clientX;dragY=e.clientY;}});
window.addEventListener('pointerup',()=>dragCam=false);

function bindUI(){
  document.querySelectorAll('[data-mat]').forEach(b=>b.onclick=()=>{
    matKey=b.dataset.mat;
    document.querySelectorAll('[data-mat]').forEach(x=>x.classList.toggle('active',x===b));
    const M=MATERIALS[matKey];
    cage.compliance=M.compliance;cage.plasticity=M.plasticity;
    cage.reset();damage=0;
    $('status').textContent=M.label;
    audio(M.sound,0.3);
  });
  $('reset').onclick=()=>{cage.reset();damage=0;audio('squish',0.2);};
  $('togglePouch').onchange=e=>pouchOn=e.target.checked;
  $('toggleSlime').onchange=e=>slimeOn=e.target.checked;
  $('slimeAmt').oninput=e=>slimeAmt=+e.target.value;
  $('damage').oninput=e=>damage=+e.target.value;
}

function resize(){
  const dpr=(Math.min(window.devicePixelRatio||1,1.5)>1.0)?1.0:Math.min(window.devicePixelRatio||1,1);
  const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;makeSceneFbo(w,h);}
}

(async()=>{
  program=makeProgram(VS,FS);
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE0);gl.uniform1i(gl.getUniformLocation(program,'uAlbedo'),0);
  gl.activeTexture(gl.TEXTURE1);gl.uniform1i(gl.getUniformLocation(program,'uORM'),1);
  gl.activeTexture(gl.TEXTURE2);gl.uniform1i(gl.getUniformLocation(program,'uNormalTex'),2);
  gl.activeTexture(gl.TEXTURE3);gl.uniform1i(gl.getUniformLocation(program,'uScene'),3);
  await loadRig();
  window.__app={get cage(){return cage},set pouchOn(v){pouchOn=v},set slimeOn(v){slimeOn=v},get damage(){return damage},set damage(v){damage=v},get pointer(){return pointer},set matKey(v){matKey=v},get camera(){return camera}};
  resize();window.addEventListener('resize',resize);
  bindUI();
  requestAnimationFrame(loop);
})();
