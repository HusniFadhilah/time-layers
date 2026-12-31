/** Procedural surface detail. Everything drawn here is a visual enhancement on top of data-derived geometry. */
const COMMON = /* glsl */ `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.55+vn(p*2.3+7.)*.3+vn(p*5.1+3.)*.15;}
float box(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
`;
export const BUILDING_VS = /* glsl */ `
void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput){
  v_wuv=vsInput.attributes.fa; v_inf=vsInput.attributes.fb;
  float ymax=max(u_yearL,u_yearR);
  if(ymax>0.&&v_inf.z>ymax+.5) vsOutput.positionMC=vec3(0.,0.,-50.);
  float lm=floor((v_inf.x+.5)/8.);
  if(lm>.5&&(lm<1.5?u_cover.x:lm<2.5?u_cover.y:u_cover.z)>.5) vsOutput.positionMC=vec3(0.,0.,-50.);
}`;
export const BUILDING_FS =
  COMMON +
  /* glsl */ `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial m){
  // Interpolated constants differ by tiny amounts per pixel: snap them before hashing.
  float kind=mod(floor(v_inf.x+.5),8.), conf=floor(v_inf.y+.5), fy=floor(v_inf.z+.5), style=floor(v_inf.w+.5), seed=floor(v_wuv.z*2048.+.5)/2048., H=v_wuv.w; vec2 uv=v_wuv.xy;
  if(u_yearL>0.){ float y=gl_FragCoord.x<u_splitPx?u_yearL:u_yearR; if(fy>y+.5) discard; }
  vec3 base=fsInput.attributes.color_0.rgb;
  float d=length(fsInput.attributes.positionEC);
  if(u_hist>.5){ // a historical year is chosen: today's blocks are context only
    m.diffuse=kind<.5?vec3(.2,.22,.25):vec3(.27,.29,.32); m.roughness=.95; m.specular=vec3(.012); return;
  }
  if(u_view>.5){
    vec3 c=vec3(.42,.45,.5);
    if(u_view<1.5) c=kind<.5?vec3(.36,.4,.46):vec3(.52,.57,.64);
    else if(u_view<2.5) c=conf<1.5?vec3(.19,.62,1.):conf<2.5?vec3(.035,.19,.92):conf<3.5?vec3(.86,.46,.07):vec3(.3,.31,.34);
    else c=fy<1.?vec3(.13,.14,.17):mix(vec3(.05,.13,.3),vec3(1.,.55,.16),clamp((fy-2016.)/7.,0.,1.));
    if(kind<.5) c*=.82;
    m.diffuse=c; m.roughness=.9; m.specular=vec3(.02); return;
  }
  vec3 col=base; float rough=.88, glass=0.; vec3 em=vec3(0.); float fw=max(fwidth(uv.x),fwidth(uv.y));
  if(kind<.5){
    float fh=style>3.5&&style<4.5?6.:style>4.5?3.8:3.2, pitch=style<.5?3.4:style<1.5?3.:style<2.5?2.9:style<3.5?1.5:style<4.5?5.:3.6;
    float nf=max(1.,floor(H/fh+.35)); fh=H/nf; float fl=floor(uv.y/fh), fv=uv.y-fl*fh, cx=floor(uv.x/pitch), fx=uv.x-cx*pitch;
    float rnd=h21(vec2(cx+seed*91.,fl+seed*37.)), vis=1.-smoothstep(pitch*.22,pitch*.65,fw);
    float grime=fbm(vec2(uv.x*.35+seed*60.,uv.y*.22)); col*=.8+.34*grime;
    col*=1.-.22*smoothstep(.45,.8,vn(vec2(uv.x*2.2+seed*20.,uv.y*.14)))*smoothstep(H-4.,H,uv.y); // streaks below the roof line
    float aa=fw*.6+.012, win=0., ww=style<.5?1.25:style<1.5?1.5:style<2.5?1.7:style<3.5?1.34:style<4.5?2.6:1.3, a=(pitch-ww)*.5, sill=style<2.5?.95:style<3.5?.5:style<4.5?fh-1.9:.9, top=style<3.5&&style>2.5?fh-.18:min(fh-.45,sill+(style>4.5?2.2:1.35));
    win=box(fx,a,a+ww,aa)*box(fv,sill,top,aa); if(style<.5) win*=step(.26,rnd); if(style>3.5&&style<4.5) win*=step(.45,rnd);
    if(uv.y<0.||uv.y>H) win=0.;
    if(style<1.5&&fl<.5){
      if(style>.5){ float sh=box(fx,.12,pitch-.12,aa)*box(fv,.05,2.6,aa); vec3 sc=mix(vec3(.24,.27,.29),vec3(.1,.16,.24),step(.6,rnd))*(.82+.18*step(.5,fract(fv*6.))*vis+.05); col=mix(col,sc,sh); win*=1.-step(.01,sh); col=mix(col,vec3(.03,.035,.04),sh*step(rnd,.35)); }
      else { float dr=box(fx,a+.15,a+1.1,aa)*box(fv,0.,2.1,aa)*step(.8,rnd); col=mix(col,vec3(.09,.045,.025),dr); win*=1.-dr; }
    }
    if(style>1.5&&style<2.5){ col*=1.-.3*box(fv,0.,.22,aa); col=mix(col,col*1.12,box(fv,.22,.9,aa)); }
    if(style>2.5&&style<3.5){ col=mix(col,col*.55,.5); }
    if(style>3.5&&style<4.5){ col*=.88+.12*smoothstep(.3,.7,abs(fract(uv.x*2.5)-.5)*2.)*(1.-smoothstep(.1,.3,fw)); }
    float frame=win*(1.-box(fx,a+.07,a+ww-.07,aa)*box(fv,sill+.07,top-.07,aa)*(1.-box(fx,pitch*.5-.03,pitch*.5+.03,aa)));
    glass=(win-frame)*vis; vec3 gc=mix(vec3(.018,.026,.032),vec3(.05,.07,.085),rnd); if(style<1.5) gc=mix(gc,vec3(.16,.14,.11),step(.62,h21(vec2(rnd,seed))));
    vec3 avg=mix(col,gc*1.4,style>2.5&&style<3.5?.72:.2);
    col=mix(mix(avg,col,vis),gc,glass); col=mix(col,vec3(.5,.49,.46),frame*vis*.7);
    col*=mix(1.,.72,box(fv,top,top+.28,.08)*box(fx,a-.1,a+ww+.1,.05)*vis*step(style,2.4)); // shade under lintels
    rough=mix(.9,.1,glass); if(style>2.5&&style<3.5) rough=mix(.35,.08,glass);
    float ao=mix(.52,1.,smoothstep(-.2,2.4,uv.y)); m.occlusion=ao; col*=mix(.8,1.,ao);
    float lit=step(1.-u_night*.46,h21(vec2(cx*1.7+seed*11.,fl*3.1+seed*5.))); em=vec3(1.,.66,.33)*mix(.55,1.,rnd)*lit*u_night*mix(win*.13,glass,vis)*1.25;
  } else if(kind<1.5){
    float n=fbm(uv*.16+seed*31.), k=fbm(uv*1.3+seed*9.); col*=.7+.4*n+.12*k; col=mix(col,vec3(.085,.08,.072),.34*smoothstep(.5,.95,fbm(uv*.3+seed*77.)*.75+fbm(uv*1.9)*.3)); float jl=min(abs(fract(uv.x/6.)-.5),abs(fract(uv.y/6.)-.5)); col*=mix(1.,.86,(1.-smoothstep(.004,.012,jl))*(1.-smoothstep(.1,.35,fw)));
  } else if(kind<2.5){
    float vis=1.-smoothstep(.05,.2,fw), row=fract(uv.y/.3), cl=fract(uv.x/.23+floor(uv.y/.3)*.5);
    float sh=mix(1.,(.66+.34*smoothstep(0.,.4,row))*(.84+.16*sin(cl*6.283)),vis), t=h21(floor(vec2(uv.x/.23+floor(uv.y/.3)*.5,uv.y/.3)));
    col*=sh*(.86+.26*mix(.5,t,vis)); col*=.72+.5*fbm(uv*.42+seed*51.); col=mix(col,vec3(.055,.052,.042),.42*smoothstep(.52,.85,fbm(uv*.8+seed*13.))); rough=.92;
  } else {
    float vis=1.-smoothstep(.05,.2,fw); col*=mix(1.,.8+.2*sin(uv.x*25.),vis); col=mix(col,vec3(.17,.075,.035),.55*smoothstep(.55,.82,fbm(uv*.22+seed*41.))); col*=.8+.3*fbm(uv*.6+seed*3.); rough=.48;
  }
  col*=mix(1.,.78,u_wet); rough=mix(rough,rough*.45,u_wet*(kind>.5?1.:.35));
  m.diffuse=col; m.roughness=rough; m.specular=vec3(mix(.028,.05,glass)); m.emissive=em;
}`;
export const TREE_VS = /* glsl */ `
void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput){
  vec3 p=vsInput.attributes.positionMC; v_loc=p;
  float w=smoothstep(.2,1.,p.z)*.035*u_wind; vsOutput.positionMC=p+vec3(sin(czm_frameNumber*.03+p.x*4.),cos(czm_frameNumber*.024+p.y*4.),0.)*w;
}`;
export const TREE_FS =
  COMMON +
  /* glsl */ `
void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial m){
  if(u_view>.5&&u_view<1.5||u_view>2.5) discard;
  vec3 c=fsInput.attributes.color_0.rgb; float d=length(fsInput.attributes.positionEC);
  float k=1.-smoothstep(60.,420.,d), n=vn(v_loc.xy*13.+v_loc.z*9.), n2=vn(v_loc.yz*29.+v_loc.x*17.);
  if(v_loc.z>.3&&k>.02&&n*.6+n2*.4<.34*k) discard;
  c*=mix(1.,.6+.9*n2,k)*mix(1.,.8,u_wet);
  if(u_view>1.5) c=vec3(.33,.2,.62);
  m.diffuse=c; m.roughness=1.; m.specular=vec3(.012); m.occlusion=mix(.55,1.,smoothstep(.25,.85,v_loc.z));
}`;
/** Haze, fog, overcast sky and rain. Labelled as simulated in the interface. */
export const ATMOS_FS =
  COMMON +
  /* glsl */ `
uniform sampler2D colorTexture; uniform sampler2D depthTexture; in vec2 v_textureCoordinates;
uniform float u_ext; uniform vec3 u_fog; uniform float u_cloud; uniform float u_rain; uniform float u_t; uniform float u_agl;
void main(){
  vec4 c=texture(colorTexture,v_textureCoordinates); float z=texture(depthTexture,v_textureCoordinates).r; bool sky=z>=1.||z<=0.;
  vec4 r4=czm_inverseProjection*vec4(v_textureCoordinates*2.-1.,1.,1.); vec3 ray=normalize(r4.xyz/r4.w);
  float d=(exp2(z*czm_log2FarDepthFromNearPlusOne)-1.+czm_currentFrustum.x)/max(-ray.z,.05); // Cesium stores logarithmic depth
  vec3 dir=normalize(czm_inverseViewRotation*ray), up=normalize(czm_viewerPositionWC); float el=dot(dir,up);
  float low=1.-smoothstep(9000.,30000.,u_agl);
  if(sky){ float cl=u_cloud*low*smoothstep(-.02,.06,el); vec3 t=normalize(cross(vec3(0.,0.,1.),up)),n=cross(up,t); vec2 q=vec2(dot(dir,t),dot(dir,n))/max(el,.04); float f=fbm(q*1.1+u_t*.004)*.6+fbm(q*3.3)*.4; vec3 g=u_fog*(.8+.42*f); c.rgb=mix(c.rgb,g,cl*mix(.92,smoothstep(.36,.62,f),1.-smoothstep(.45,.9,u_cloud))); d=mix(4.e4,2500.,smoothstep(.18,.0,abs(el))); if(u_ext<4.e-4) d*=.15; }
  float a=1.-exp(-d*u_ext); if(!sky&&d>6.e4) a*=low; c.rgb=mix(c.rgb,u_fog,clamp(a,0.,1.)*low);
  if(u_rain>0.){ vec2 q=v_textureCoordinates*vec2(czm_viewport.z/czm_viewport.w,1.); float s=0.; for(float i=1.;i<4.;i++){ vec2 p=q*vec2(95.*i,4.5*i)+vec2(q.y*5.,u_t*(9.+i*2.5)); float r=h21(floor(p)+i*17.); vec2 f=fract(p); s+=step(.965-.02*i,r)*smoothstep(.5,.46,abs(f.x-.5))*smoothstep(0.,.5,f.y)*smoothstep(1.,.6,f.y)*.13/i; } c.rgb+=s*u_rain*low*(.35+u_fog); }
  out_FragColor=c;
}`;
