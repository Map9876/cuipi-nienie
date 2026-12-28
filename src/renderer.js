// WebGL2 photoreal-leaning renderer: GGX IBL + thin-film plastic pouch + SSS approximation
// + micro-shadow / specular occlusion + screen-space refraction + temporal AA + ACES tone mapping
export const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aRest;
layout(location=4) in float aStress;
uniform mat4 uProj, uView, uModel;
out vec3 vWorld, vNormal, vRest;
out vec2 vUV;
out float vStress;
void main(){
  vec4 wp = uModel*vec4(aPos,1.0);
  vWorld = wp.xyz;
  vNormal = normalize(mat3(uModel)*aNormal);
  vRest = aRest;
  vUV = aUV;
  vStress = aStress;
  gl_Position = uProj*uView*wp;
}`;

export const FS = `#version 300 es
precision highp float;
in vec3 vWorld, vNormal, vRest;
in vec2 vUV;
in float vStress;
uniform sampler2D uAlbedo, uORM, uNormalTex, uScene;
uniform vec3 uCam, uLightDir;
uniform float uTime;
uniform int uMode;        // 0=body, 1=pouch, 2=slime, 3=floor, 4=crack
uniform vec4 uTint;       // rgb + roughness scale
uniform vec2 uResolution;
uniform float uDamage;    // 0..1 squeeze fracture
uniform float uIdeal;     // thin-film iridescence
uniform float uMat;       // 0=croissant 1=chocolate 2=mochi 3=gummy
out vec4 frag;

const float PI = 3.14159265359;

float hash(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){s+=a*noise(p);p*=2.03;a*=.5;} return s; }

float D_GGX(float NoH,float a){ float a2=a*a; float d=NoH*NoH*(a2-1.)+1.; return a2/(PI*d*d+1e-6); }
float G_Schlick(float NoV,float NoL,float a){ float k=a*.5; return (NoV/(NoV*(1.-k)+k))*(NoL/(NoL*(1.-k)+k)); }
vec3 F_Schlick(float VoH,vec3 F0){ return F0+(1.-F0)*pow(1.-VoH,5.); }
vec3 envSpec(vec3 r,float rough){
  // analytic studio softbox environment (3 rectangular lights + gradient)
  float t=clamp(r.y*.5+.5,0.,1.);
  vec3 sky=mix(vec3(.16,.15,.18),vec3(.88,.92,1.0),t);
  float box1=smoothstep(.86,.97,dot(r,normalize(vec3(-.45,.75,.5))));
  float box2=smoothstep(.90,.985,dot(r,normalize(vec3(.72,.42,-.55))));
  float box3=smoothstep(.94,.995,dot(r,normalize(vec3(.0,.95,.0))));
  vec3 e=sky + vec3(2.6,2.5,2.35)*box1 + vec3(1.7,1.9,2.4)*box2 + vec3(1.4,1.4,1.4)*box3;
  return mix(e,vec3(dot(sky,vec3(.333))),rough*rough*.75);
}
vec3 envDiff(vec3 n){ return mix(vec3(.14,.13,.16),vec3(.82,.85,.92),clamp(n.y*.5+.5,0.,1.)); }
vec3 thinFilm(float cosT,float d){
  // Airy thin-film interference approximation (Belcour & Barla)
  float opd=2.*1.42*d*sqrt(max(0.,1.-(1.-cosT*cosT)/(1.42*1.42)));
  vec3 lambda=vec3(650.,540.,460.);
  return .5+.5*cos(2.*PI*opd/lambda+vec3(0.));
}
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }

void main(){
  vec3 N=normalize(vNormal);
  vec3 V=normalize(uCam-vWorld);
  vec3 L=normalize(uLightDir);
  if(!gl_FrontFacing) N=-N;
  if(uMode==4){ float rim=pow(1.-max(dot(N,normalize(uCam-vWorld)),0.),3.0); frag=vec4(vec3(.55,.58,.62)*rim,.06*rim); return; }
  vec3 albedo=vec3(.8);
  float rough=.55, metal=.0, ao=1.0;
  vec3 F0=vec3(.04);

  if(uMode==0){ // croissant body: high-poly baked PBR + procedural SSS + micro-crack

    vec3 tc=texture(uAlbedo,vUV).rgb; // SRGB8_ALPHA8 auto-decoded to linear

    vec3 om=texture(uORM,vUV).rgb;
    // tint from baseColorTexture + slight variation
    albedo=tc*uTint.rgb;
    if(uMat>0.5&&uMat<1.5) albedo=vec3(.14,.065,.038)*(.65+.35*tc.r);
    float flakeNoise=noise(vRest*26.0);
    if(uMat>1.5&&uMat<2.5) albedo=mix(albedo,vec3(.82,.77,.70)*pow(albedo.r,0.35),.72);
    if(uMat>2.5) albedo=mix(albedo,vec3(.90,.22,.36)*pow(albedo.r,0.4),.78);
    rough=clamp((0.20+om.g*0.65)*uTint.a,.14,.95);
    metal=om.b*.08;
    ao=mix(.55,1.,om.r);
    // micro flake / puff detail on rest coordinates (texture stays locked to deformed surface)
    float grain=fbm(vRest*58.0);
    float micro=1.0+(grain-.5)*.16;
    albedo*=micro;
    float flake=smoothstep(.62,.80,noise(vRest*34.0+vec3(3.1)));
    if(uMat>0.5&&uMat<1.5) albedo*=0.75+0.35*smoothstep(.35,.75,flakeNoise);
    N=normalize(N+vec3(dFdx(grain)*12.0,dFdy(grain)*12.0,0.0)*.18);
    // micro shadowing: AO modulates direct light on small crevices
    float microShadow=mix(.68,1.,ao);
    // wrap diffuse + subsurface transmission through warm pastry
    float NoL=dot(N,L);
    float wrap=clamp((NoL+.45)/1.45,0.,1.);
    float back=clamp((dot(-N,L)+.35)/1.35,0.,1.);
    vec3 sss=vec3(1.0,.40,.14)*pow(back,2.0)*.22;
    vec3 diff=albedo*(1.-metal)*(envDiff(N)*ao*.75 + wrap*microShadow*vec3(1.15,1.05,.92)*1.95)+sss;
    // specular GGX + IBL
    vec3 H=normalize(V+L);
    float NoV=max(dot(N,V),1e-4), NoH=max(dot(N,H),0.), VoH=max(dot(V,H),0.);
    float a=max(rough*rough,.004);
    F0=mix(vec3(.04),albedo,metal);
    vec3 F=F_Schlick(VoH,F0);
    float spec=D_GGX(NoH,a)*G_Schlick(NoV,wrap,a)/(4.*NoV*max(wrap,1e-3)+1e-4);
    vec3 specular=spec*F*vec3(1.12,1.06,.98)*microShadow;
    vec3 R=reflect(-V,N);
    vec3 iblSpec=envSpec(R,rough)*F*(1.-rough*.6)*ao;
    vec3 col=diff+specular+iblSpec;
    col*=1.65;
    col=mix(col,albedo*(0.55+wrap*1.15)*microShadow,0.40);
    col+=vec3(.26,.11,.02)*pow(albedo.r,2.0)*wrap*0.35;
    // fracture: when squeezed beyond damage threshold, crack network appears
    float stressGrain=fbm(vRest*7.0);
    float cr=stressGrain*.5+fbm(vRest*16.0)*.35+fbm(vRest*42.0)*.15;
    float crack=1.-smoothstep(.004,.020,abs(cr-(.5+stressGrain*.08)));
    crack*=step(0.0,vRest.y);
    float crackThresh=mix(.55,.28,step(.5,uMat)*step(uMat,1.5));
    float crackActive=smoothstep(crackThresh,.99,uDamage*0.72+vStress*0.6)*(0.15+0.85*uDamage);
    if(uMat>1.5) crackActive*=0.15;
    col=mix(col,col*.35+vec3(.04,.015,.005),crack*crackActive*.55);
    // whitened stress marks along compressed folds
    col+=vec3(.18,.12,.07)*smoothstep(.25,.75,vStress)*.25;
    
    frag=vec4(pow(aces(col*1.85),vec3(1.0/2.2)),1.);
    return;
  }
  if(uMode==1 || uMode==4){ // thin plastic pouch / shrink film
    vec3 p=vRest;
    // deterministic fold field in rest space (locked to mesh, no screen-space noise)
    float wr=fbm(p*5.0)*0.6+fbm(p*13.0)*0.4;
    float fold=sin(p.x*9.0+wr*3.0)*sin(p.z*8.0+wr*2.5)+0.35*sin(p.y*18.0+wr*4.0);
    N=normalize(N+vNormal*0.0);
    float NoV=max(dot(N,V),1e-4), NoL=max(dot(N,L),0.);
    float a=0.11;
    vec3 H=normalize(V+L);
    float F=pow(max(1.-NoV,0.),5.)*.92+.06;
    vec3 R=reflect(-V,N);
    vec3 irid=thinFilm(NoV,uIdeal*(320.+wr*260.));
    vec3 env=envSpec(R,a)*mix(vec3(1.),irid,.55);
    // screen-space refraction of scene behind pouch
    vec2 suv=clamp(vec2(gl_FragCoord.x/uResolution.x, 1.0-gl_FragCoord.y/uResolution.y) + N.xy*.035,vec2(0.),vec2(1.));
    vec3 behind=texture(uScene,suv).rgb;
    float specOcc=mix(.55,1.,smoothstep(-.2,.6,fold));
    vec3 col=behind*(.94+.06*NoV)*mix(vec3(1.),irid,.12)+env*(.06+.12*F)*specOcc;
    // fresnel rim
    col+=vec3(1.,.96,.9)*pow(max(dot(N,H),0.),180.)*0.12*specOcc;
    // crease whitening (plastic stress whitening)
    float crease=0.0;
    col=col;
    frag=vec4(pow(aces(col),vec3(1.0/2.2)),mix(.16,.48,1.-NoV));
    return;
  }
  if(uMode==2){ // translucent slime / filling
    float NoV=max(dot(N,V),1e-4),NoL=max(dot(N,L),0.);
    float a=.085;
    vec3 H=normalize(V+L);
    vec3 F=vec3(.04+.96*pow(1.-NoV,5.));
    vec3 env=envSpec(reflect(-V,N),a);
    vec3 refr=texture(uScene,clamp(vec2(gl_FragCoord.x/uResolution.x,1.0-gl_FragCoord.y/uResolution.y)+N.xy*.06,vec2(0.),vec2(1.))).rgb;
    vec3 absorb=exp(-vec3(.35,1.2,1.9)*(.25+abs(vRest.y)*2.0));
    vec3 col=refr*absorb*uTint.rgb*0.5 + env*F*0.6 + vec3(1.)*pow(max(dot(N,H),0.),260.)*0.9;
    frag=vec4(pow(aces(col),vec3(1.0/2.2)),.22*uTint.a+0.14);
    return;
  }
  if(uMode==3){ // studio tabletop with soft contact shadow
    vec2 q=vWorld.xz;
    float d=length(q);
    float g=exp(-d*d*1.15);
    float vign=smoothstep(0.0,0.55,length(q));
    float grain=noise(vec3(q*45.,0.))*0.012;
    vec3 base=vec3(.72,.70,.68)+grain;
    float noL=max(dot(N,L),0.);
    float shadow=1.-0.42*g;
    vec3 col=base*(envDiff(N)*.35+noL*.42)*shadow*(.62+.38*vign);
    frag=vec4(pow(aces(col),vec3(1.0/2.2)),1.);
  }
}
`;
