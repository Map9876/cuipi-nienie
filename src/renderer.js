// WebGL2 renderer: baked PBR croissant + separate crinkled plastic bag + slime + white studio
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
uniform int uMode;        // 0=body, 1=pouch, 3=floor, 4=slime
uniform vec4 uTint;       // rgb + roughness scale
uniform vec2 uResolution;
uniform float uDamage;
uniform float uIdeal;
uniform float uMat;       // 0=croissant 1=chocolate 2=mochi 3=gummy
out vec4 frag;

const float PI = 3.14159265359;

float hash(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0.,a=.5; for(int i=0;i<3;i++){s+=a*noise(p);p*=2.03;a*=.5;} return s; }
float D_GGX(float NoH,float a){ float a2=a*a; float d=NoH*NoH*(a2-1.)+1.; return a2/(PI*d*d+1e-6); }
float G_Schlick(float NoV,float NoL,float a){ float k=a*.5; return (NoV/(NoV*(1.-k)+k))*(NoL/(NoL*(1.-k)+k)); }
vec3 F_Schlick(float VoH,vec3 F0){ return F0+(1.-F0)*pow(1.-VoH,5.); }
vec3 envSpec(vec3 r,float rough){
  float t=clamp(r.y*.5+.5,0.,1.);
  vec3 sky=mix(vec3(.55,.56,.58),vec3(.98,.98,1.0),t);
  float box1=smoothstep(.84,.97,dot(r,normalize(vec3(-.45,.75,.5))));
  float box2=smoothstep(.90,.985,dot(r,normalize(vec3(.72,.42,-.55))));
  float box3=smoothstep(.94,.995,dot(r,normalize(vec3(.0,.95,.0))));
  vec3 e=sky + vec3(2.2,2.2,2.2)*box1 + vec3(1.4,1.5,1.7)*box2 + vec3(1.3,1.3,1.3)*box3;
  return mix(e,vec3(dot(sky,vec3(.333))),rough*rough*.75);
}
vec3 envDiff(vec3 n){ return mix(vec3(.68,.68,.70),vec3(.98,.98,.99),clamp(n.y*.5+.5,0.,1.)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }

void main(){
  vec3 N=normalize(vNormal);
  vec3 V=normalize(uCam-vWorld);
  vec3 L=normalize(uLightDir);
  if(!gl_FrontFacing) N=-N;
  vec2 suv=clamp(gl_FragCoord.xy/uResolution + N.xy*.028,vec2(0.),vec2(1.));

  if(uMode==0){ // croissant body: opaque baked PBR, completely solid
    vec3 tc=texture(uAlbedo,vUV).rgb;
    vec3 om=texture(uORM,vUV).rgb;
    vec3 albedo=pow(tc,vec3(1.35))*uTint.rgb*1.12;
    // soften the single red UV seam stripe baked into the cylindrical unwrap
    float seam=smoothstep(.12,.34,tc.r-tc.g);
    albedo=mix(albedo,vec3(.66,.36,.13),seam*.62);
    // UV cylindrical unwrap stretches one vertical stripe; even out extreme saturation
    float sat=max(albedo.r,max(albedo.g,albedo.b))-min(albedo.r,min(albedo.g,albedo.b));
    albedo=mix(albedo,vec3(dot(albedo,vec3(.333))),clamp(sat-.36,0.,.4)*.9);
    if(uMat>0.5&&uMat<1.5) albedo=vec3(.16,.075,.045)*(.65+.35*tc.r);
    if(uMat>1.5&&uMat<2.5) albedo=mix(albedo,vec3(.92,.86,.80)*pow(albedo.r,0.35),.72);
    if(uMat>2.5) albedo=mix(albedo,vec3(.95,.28,.42)*pow(albedo.r,0.4),.78);
    float rough=clamp((0.22+om.g*0.62)*uTint.a,.16,.95);
    float ao=mix(.62,1.,om.r);
    float grain=noise(vRest*54.0);
    albedo*=1.0+(grain-.5)*.10;
    float NoL=dot(N,L);
    float wrap=clamp((NoL+.35)/1.35,0.,1.);
    float back=clamp((dot(-N,L)+.3)/1.3,0.,1.);
    vec3 sss=vec3(1.0,.42,.16)*pow(back,2.0)*.16;
    vec3 diff=albedo*(envDiff(N)*ao*.62 + wrap*mix(.76,1.,ao)*vec3(1.1,1.05,.98)*1.55)+sss;
    vec3 H=normalize(V+L);
    float NoV=max(dot(N,V),1e-4), NoH=max(dot(N,H),0.), VoH=max(dot(V,H),0.);
    float a=max(rough*rough,.004);
    vec3 F=F_Schlick(VoH,vec3(.04));
    float spec=D_GGX(NoH,a)*G_Schlick(NoV,wrap,a)/(4.*NoV*max(wrap,1e-3)+1e-4);
    vec3 specular=spec*F*vec3(1.08,1.05,1.0)*mix(.76,1.,ao);
    vec3 iblSpec=envSpec(reflect(-V,N),rough)*F*(1.-rough*.6)*ao;
    vec3 col=(diff+specular+iblSpec)*1.25;
    col=mix(col,albedo*(0.58+wrap*1.05)*mix(.76,1.,ao),0.30);
    // baked albedo already contains studio shading; keep golden-brown pastry crisp
    col=mix(col,albedo*pow(wrap,.7)*1.75,0.72);
    // squeeze fracture lines
    float cr=noise(vRest*8.0)*.55+noise(vRest*20.0)*.30+noise(vRest*44.0)*.15;
    float crack=1.-smoothstep(.004,.018,abs(cr-(.5+fbm(vRest*7.0)*.08)));
    float crackActive=smoothstep(mix(.55,.28,step(.5,uMat)*step(uMat,1.5)),.99,uDamage*0.72+vStress*0.6)*(0.15+0.85*uDamage);
    if(uMat>1.5) crackActive*=0.15;
    col=mix(col,col*.35+vec3(.05,.02,.01),crack*crackActive*.55);
    col+=vec3(.14,.09,.05)*smoothstep(.25,.75,vStress)*.20;
    frag=vec4(pow(aces(col*1.65),vec3(1.0/2.2)),1.);
    return;
  }

  if(uMode==1){ // separate plastic bag: milky-white translucent LDPE with wrinkles
    vec3 p=vWorld;
    float wr=noise(p*6.0)*.6+noise(p*15.0)*.4;
    float crease=sin(p.x*15.0+wr*4.2)*sin(p.z*13.0+wr*3.4)+.45*sin(p.y*26.0+wr*5.0);
    float fold=abs(crease);
    N=normalize(N + vec3(crease*.26, .08*wr, crease*.22));
    float NoV=max(dot(N,V),1e-4), NoL=max(dot(N,L),0.);
    vec3 H=normalize(V+L);
    float F=.045+.955*pow(1.-NoV,5.);
    vec3 env=envSpec(reflect(-V,N),.13);
    vec3 behind=texture(uScene,suv).rgb;
    // LDPE haze: behind gets slightly desaturated + whitened, NOT a clear glass film
    vec3 slimeTint=mix(vec3(1.),uTint.rgb,uIdeal*.28*smoothstep(.42,.05,vWorld.y));
    vec3 haze=mix(behind*slimeTint,vec3(.97,.97,.96),.10+.08*(1.-NoV));
    float specOcc=mix(.45,1.,smoothstep(-.5,.6,crease));
    vec3 col=haze*(.97+.03*NoV) + env*(.06+.24*F)*specOcc;
    col+=vec3(1.,.99,.97)*pow(max(dot(N,H),0.),90.)*.30*specOcc;
    // creases: thin white stress ridges + grey fold valleys, visible only on bag
    col+=vec3(.14,.14,.14)*smoothstep(.62,.98,fold);
    col-=vec3(.07,.07,.07)*smoothstep(.45,.98,-crease);
    frag=vec4(pow(aces(col),vec3(1.0/2.2)),clamp(.13+.22*(1.-NoV)+.24*fold,.10,.62));
    return;
  }

  // white studio floor with soft shadow and subtle radial shading
  vec2 q=vWorld.xz;
  float d=length(q);
  float shadow=1.-.20*exp(-d*d*1.1);
  vec3 col=vec3(.97,.97,.96)*(envDiff(N)*.62+max(dot(N,L),0.)*.36)*shadow;
  frag=vec4(pow(aces(col),vec3(1.0/2.2)),1.);
}
`;
