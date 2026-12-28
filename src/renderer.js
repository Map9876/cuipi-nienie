// WebGL2 renderer: procedural distinct pastry/toy shells, crisp fracture + filling,
// real crinkled LDPE pouch, warm beige studio with soft contact shadow.
export const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aColor;
layout(location=4) in vec2 aMat;  // roughness, crack
uniform mat4 uProj, uView, uModel;
out vec3 vWorld, vNormal, vColor, vRest;
out vec2 vUV, vMat;
void main(){
  vec4 wp = uModel*vec4(aPos,1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(uModel)*aNormal);
  vColor = aColor;
  vRest = aPos;
  vUV = aUV;
  vMat = aMat;
  gl_Position = uProj*uView*wp;
}`;

export const FS = `#version 300 es
precision highp float;
in vec3 vWorld, vNormal, vColor, vRest;
in vec2 vUV, vMat;
uniform sampler2D uScene;
uniform vec3 uCam, uLightDir;
uniform vec2 uResolution;
uniform int uMode;          // 0=body, 1=bag, 2=filling, 3=floor, 4=filling-front-glass
uniform float uTime, uDamage, uSqueeze, uCrack, uIdeal, uFillOn, uFillAlpha, uCroissant;
uniform vec4 uTint;         // rgb + roughScale
uniform vec3 uFill, uFillCore;
uniform float uGlaze;
out vec4 frag;

const float PI = 3.14159265359;
float hash(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0.,a=.55; for(int i=0;i<3;i++){s+=a*noise(p);p*=2.07;a*=.5;} return s; }
float D_GGX(float NoH,float a){ float a2=a*a; float d=NoH*NoH*(a2-1.)+1.; return a2/(PI*d*d+1e-6); }
float G_Schlick(float NoV,float NoL,float a){ float k=a*.5; return (NoV/(NoV*(1.-k)+k))*(NoL/(NoL*(1.-k)+k)); }
vec3 F_Schlick(float VoH,vec3 F0){ return F0+(1.-F0)*pow(1.-VoH,5.); }
vec3 envSpec(vec3 r,float rough){
  float t=clamp(r.y*.5+.5,0.,1.);
  vec3 sky=mix(vec3(.62,.58,.53),vec3(1.0,.99,.97),t);
  float box1=smoothstep(.80,.96,dot(r,normalize(vec3(-.45,.72,.52))));
  float box2=smoothstep(.88,.985,dot(r,normalize(vec3(.72,.42,-.55))));
  float box3=smoothstep(.93,.995,dot(r,normalize(vec3(.0,.96,.0))));
  vec3 e=sky + vec3(2.0,1.96,1.88)*box1 + vec3(1.2,1.25,1.30)*box2 + vec3(1.1,1.08,1.04)*box3;
  return mix(e,vec3(dot(sky,vec3(.333))),rough*rough*.72);
}
vec3 envDiff(vec3 n){ return mix(vec3(.72,.68,.63),vec3(1.0,.98,.95),clamp(n.y*.5+.5,0.,1.)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
vec3 finish(vec3 col){ return pow(aces(col*1.12),vec3(1.0/2.2)); }

void main(){
  vec3 N=normalize(vNormal);
  vec3 V=normalize(uCam-vWorld);
  vec3 L=normalize(uLightDir);
  if(!gl_FrontFacing) N=-N;
  vec2 suv=clamp(gl_FragCoord.xy/uResolution + N.xy*.022,vec2(0.),vec2(1.));

  if(uMode==0){ // opaque distinct object with crisp fracture + filling exposed
    vec3 albedo=vColor*uTint.rgb;
    float rough=clamp(vMat.x*uTint.a,.14,.82);
    // croissant: warm golden bun, keep toasted rim browned but not black
    if(uCroissant>0.5){
      albedo=max(albedo,vec3(.32,.18,.07));
      float radial=length(vRest.xz);
      float rim=smoothstep(.12,.22,radial);
      albedo=mix(albedo,vec3(.78,.48,.20),rim*.30);
    }
    float grain=noise(vRest*72.0);
    albedo*=1.0+(grain-.5)*.07;
    float inner=smoothstep(.16,.02,length(vRest.xz));
    albedo=mix(albedo,vec3(.02,.02,.02),inner*.0);
    float NoL=dot(N,L);
    float wrap=clamp((NoL+.32)/1.32,0.,1.);
    float NoV=max(dot(N,V),1e-4), NoH=max(dot(N,max(V+L,vec3(0.))),0.), VoH=max(dot(V,normalize(V+L)),0.);
    float a=max(rough*rough,.006);
    vec3 F=F_Schlick(VoH,vec3(.04));
    float spec=D_GGX(NoH,a)*G_Schlick(NoV,wrap,a)/(4.*NoV*max(wrap,1e-3)+1e-4);
    vec3 lighting=envDiff(N)*.52 + wrap*vec3(1.18,1.12,1.04)*1.32;
    vec3 col=albedo*lighting + spec*F*vec3(1.12,1.08,1.02)*.45
             + envSpec(reflect(-V,N),rough)*F*(1.-rough*.45)*.75;
    col=mix(col,albedo*.85*.65,.75);

    // Crisp fracture network: jagged, branching, only appears when squeezed
    float n1=fbm(vRest*5.0+3.0);
    float n2=fbm(vRest*15.0+9.0);
    float cr=n1*.68+n2*.32;
    float center=smoothstep(.24,.02,length(vRest.xz));
    float divide=abs(cr-(.50+fbm(vRest*4.0)*.05));
    float line=1.-smoothstep(.055,.135,divide);
    float branch=1.-smoothstep(.014,.042,abs(fbm(vRest*13.0+7.0)-.5));
    float crackMask=clamp(line+branch*.30,0.,1.)*(.12+.88*center);
    float cracked=smoothstep(.18,.58,uDamage*uCrack)*uCrack;
    if(uCroissant<0.5) cracked=max(cracked,smoothstep(.42,.78,uDamage)*0.65);
    float crackBoost=1.0+0.45*(1.0-uFillOn);
    float core=smoothstep(.20,.70,uDamage);
    vec3 shell=mix(col,col*.23,.88*clamp(cracked*crackBoost,0.,1.)*crackMask);
    // glossy glaze / butter sheen
    shell+=vec3(1.0,.96,.88)*pow(max(dot(N,normalize(V+L)),0.),42.)*uGlaze*.28;
    vec3 outc=finish(shell);
    vec3 goo=mix(uFill,uFillCore,core*.75+0.2*noise(vRest*16.0));
    goo=mix(goo,vec3(1.0,0.48,0.02),smoothstep(0.3,0.9,uFill.r)*0.35);
    goo=pow(clamp(goo,0.,1.),vec3(1.0/2.2))*(0.82+0.28*wrap);
    outc=mix(outc,goo,min(0.95,crackMask*cracked*(0.28+0.72*uFillOn)));
    frag=vec4(outc,1.);
    return;
  }

  if(uMode==2 || uMode==4){ // gooey filling burst visible under pouch
    vec3 H=normalize(V+L);
    float NoV=max(dot(N,V),1e-4);
    float n=noise(vRest*22.0)*.5+noise(vRest*48.0)*.5;
    vec3 col=mix(uFill,uFillCore,smoothstep(.25,.75,n+.25*uSqueeze));
    float wrap=clamp((dot(N,L)+.4)/1.4,0.,1.);
    col*=0.84+0.30*wrap;
    float spec=pow(max(dot(N,H),0.),48.)*(0.5+uGlaze);
    col+=vec3(1.,.97,.92)*spec*.65;
    float alpha=uFillAlpha;
    if(uMode==4) alpha*=.45;
    frag=vec4(pow(clamp(col,0.,1.),vec3(1.0/2.2)),alpha);
    return;
  }

  if(uMode==1){ // separate crinkled clear LDPE bag, not a film on the object
    vec3 p=vWorld;
    float w=noise(p*5.5)*.62+noise(p*13.0)*.38;
    float crease=sin(p.x*16.0+w*5.0)*sin(p.z*14.0+w*4.0)+.55*sin(p.y*24.0+w*6.0);
    float fold=abs(crease);
    N=normalize(N+vec3(crease*.09,.03*w,crease*.08));
    float NoV=max(dot(N,V),1e-4);
    vec3 H=normalize(V+L);
    float F=.04+.96*pow(1.-NoV,5.);
    vec3 behind=texture(uScene,suv).rgb;
    vec3 env=envSpec(reflect(-V,N),.10);
    vec3 col=behind + env*(.015+.045*F)*mix(.55,1.,smoothstep(-.3,.7,crease));
    col+=vec3(1.,.99,.97)*pow(max(dot(N,H),0.),120.)*.11*(.3+.7*smoothstep(.55,.98,fold));
    col+=vec3(.10,.10,.10)*smoothstep(.78,.99,fold);
    float alpha=clamp(.020+.045*(1.-NoV)+.085*smoothstep(.65,.99,fold),.015,.22);
    frag=vec4(finish(col),alpha);
    return;
  }

  // warm beige paper studio floor with soft contact shadow
  vec2 q=vWorld.xz;
  float d=length(q);
  float shadow=1.-.16*exp(-d*d*2.4)-.07*exp(-pow(d-.42,2.)*7.0);
  vec3 paper=vec3(.96,.90,.82)*(1.0+0.025*(noise(vec3(q*3.0,0.0))-.5));
  vec3 col=paper*(envDiff(N)*.62+max(dot(N,L),0.)*.34)*shadow;
  frag=vec4(finish(col),1.);
}
`;
