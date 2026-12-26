/** Set by boot.ts, before anything is drawn, on built-in graphics, phones and computers without a graphics card: the same city from far simpler shaders, so that it is sharp and smooth there too. */
export const SWIFT = !!(globalThis as any).lbSwift; /** ...and the processor does the drawing */ export const SOFT = (globalThis as any).lbSwift === 'soft';
/** what every material shares, at a tenth of the arithmetic: one shadow sample, no cloud shadows, plain fog */
export const SWIFT_COMMON = /* glsl */ `
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
uniform vec3 uSunDir,uSunCol,uSkyCol,uGndCol,uHorizon,uZenith,uFogCol,uMoonDir;
uniform float uFogDen,uHaze,uFocusDist,uNight,uLamps,uTime,uHour,uWet,uSnow,uLeaf,uAutumn,uSpring,uGrass,uShadowOn,uShadowTexel,uShadowWorld,uCloud,uXray,uPx,uMoon,uFlash,uPlain,uTraffic,uTrafficOn,uTide,uWave,uRefl,uReflOn;
uniform vec2 uCloudOff,uWind; uniform vec4 uHeightBox;
uniform sampler2DShadow uShadowMap; uniform sampler2D uNoise,uHeight; uniform mat4 uShadowMat;
bool farMasked(vec2 L,float mask){ vec2 c=floor((vec2(L.x,-L.y)+2000.)/1000.); if(c.x<0.||c.x>3.||c.y<0.||c.y>3.) return false; int b=int(c.y)*4+int(c.x); return ((int(mask+.5)>>b)&1)==1; }
#define REFLCLIP
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){return texture(uNoise,p).r;}
float shadowAt(vec3 wp, vec3 N){ if(uShadowOn<.5) return 1.; vec4 c=uShadowMat*vec4(wp+N*uShadowWorld*1.6,1.); vec3 s=c.xyz*.5+.5; if(s.z>1.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 1.; ${SOFT ? 'return texture(uShadowMap,vec3(s.xy,s.z-.0006));' : 'vec2 e=vec2(uShadowTexel*.75,uShadowTexel*.35); s.z-=.0006; return (texture(uShadowMap,vec3(s.xy+e,s.z))+texture(uShadowMap,vec3(s.xy-e,s.z))+texture(uShadowMap,vec3(s.xy+vec2(-e.y,e.x),s.z))+texture(uShadowMap,vec3(s.xy+vec2(e.y,-e.x),s.z)))*.25;'} }
float cloudAt(vec2 xz){ return smoothstep(.74-uCloud*.5,.98-uCloud*.42,noise(xz*.000055+uCloudOff)+.06); }
float cloudShadow(vec3 wp){ return 1.; }
vec3 sky(vec3 d){ return mix(uHorizon,uZenith,clamp(d.y*2.2,0.,1.)); }
vec3 lit(vec3 alb, vec3 N, vec3 wp, float ao){ float ndl=dot(N,uSunDir); float sh=ndl>0.?ndl*shadowAt(wp,N):0.; return alb*(uSunCol*sh+(mix(uGndCol,uSkyCol,N.y*.5+.5)+vec3(.05,.07,.12)*uMoon)*ao); }
vec3 fog(vec3 c, vec3 wp, vec3 cam){ float d=distance(wp,cam), x=max(0.,d-uFocusDist*.8); float f=max(1.-exp(-x*uFogDen*.6),uHaze*(1.-exp(-d/uFocusDist*1.1))*.7); f=max(f,smoothstep(9000.,26000.,d)); return mix(c,uFogCol,f); }
vec3 terrainN(vec2 xz,float k){ return vec3(0.,1.,0.); }
`;
