'use strict';

// The flat game keeps its own context, input and animation clock. Request
// immersive mode from the click itself, before any asynchronous setup.
function installVR(page){
  const xr=navigator.xr;
  if(!window.isSecureContext||!xr?.isSessionSupported||!xr.requestSession||!window.XRWebGLLayer)return;
  const $=id=>document.getElementById(id);
  const entry=$('vrEntry'),enter=$('enterVR'),flat=$('vrFlat'),back=$('vrReturn'),error=$('vrError');
  let available=false,compact=false,pending=false,probe=0;
  function layout(){
    entry.hidden=!available||compact;
    back.hidden=!available||!compact;
    document.body.toggleAttribute('data-vr-entry',!entry.hidden);
    flat.textContent=document.body.dataset.state==='explore'?'Explore in 2D':'Play in 2D';
    enter.disabled=flat.disabled=back.disabled=pending;
    enter.querySelector('span').textContent=pending?'Entering VR…':'Enter VR';
  }
  async function detect(){
    const token=++probe;
    let supported=false;
    try{supported=await xr.isSessionSupported('immersive-vr')}catch{}
    if(token===probe&&!pending){available=supported;layout()}
  }
  xr.addEventListener?.('devicechange',detect);
  window.addEventListener('hashchange',layout);
  flat.onclick=()=>{compact=true;error.textContent='';layout()};
  back.onclick=enter.onclick=async()=>{
    if(!available||pending||!page.ready())return;
    pending=true;error.textContent='';layout();
    let session,gl,closed=false,active=false;
    const events=new AbortController();
    const on=(target,type,fn)=>target.addEventListener(type,fn,{signal:events.signal});
    function close(){
      if(closed)return;
      closed=true;events.abort();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      if(active)page.leave();
      pending=false;layout();detect();
    }
    function failed(reason){
      if(closed)return;
      compact=false;
      error.textContent=reason?.name==='NotAllowedError'||reason?.name==='SecurityError'
        ?'VR permission is off. Allow VR in your browser or play in 2D.'
        :'Couldn’t start VR. Try again or play in 2D.';
      console.warn('VR session ended',reason);
      session?.end().catch(()=>{});
      close();
    }
    try{
      on(window,'pagehide',()=>{session?.end().catch(()=>{});close()});
      const request=xr.requestSession('immersive-vr',{optionalFeatures:['hand-tracking']});
      const options=page.enter();active=true;
      session=await request;
      if(closed){await session.end();return}
      on(session,'end',close);
      const canvas=document.createElement('canvas');
      gl=canvas.getContext('webgl2',{xrCompatible:true,antialias:false,alpha:false,depth:false,powerPreference:'high-performance'});
      if(!gl)throw Error('WebGL 2 unavailable');
      on(canvas,'webglcontextlost',failed);
      if(!gl.getContextAttributes()?.xrCompatible&&gl.makeXRCompatible)await gl.makeXRCompatible();
      if(closed)return;
      const layer=new XRWebGLLayer(session,gl,{alpha:false,antialias:false,depth:false,stencil:false});
      session.updateRenderState({baseLayer:layer});
      const space=await session.requestReferenceSpace('local');
      if(closed)return;
      const scene=makeVRScene(options,session,space,gl,layer,on);
      function frameLoop(time,frame){
        if(closed)return;
        try{
          scene(time,frame);
          session.requestAnimationFrame(frameLoop);
        }catch(e){failed(e)}
      }
      session.requestAnimationFrame(frameLoop);
    }catch(e){failed(e)}
  };
  detect();
}

const vrMath=(()=>{
  const inverse=q=>({x:-q.x,y:-q.y,z:-q.z,w:q.w});
  function product(a,b){
    return {
      x:a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,
      y:a.w*b.y+a.y*b.w+a.z*b.x-a.x*b.z,
      z:a.w*b.z+a.z*b.w+a.x*b.y-a.y*b.x,
      w:a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z
    };
  }
  const rotate=(q,p)=>product(product(q,{x:p.x,y:p.y,z:p.z,w:0}),inverse(q));
  const relative=(p,c)=>({x:p.x-c.x,y:p.y-c.y,z:p.z-c.z});
  const forward=q=>rotate(q,{x:0,y:0,z:-1});
  // Same continuous 360° projection and 180° equidistant dome as Quest.
  // The browser camera measures y downwards, GLSL measures it upwards.
  function project(d,sphere){
    if(!sphere){
      const r=Math.hypot(d.x,d.y);
      const k=.8/Math.PI*Math.atan2(r,Math.max(.0001,-d.z))/Math.max(r,.00001);
      return {x:d.x*k,y:-d.y*k};
    }
    const v=.5+.5*d.z,a=v*2.4,k=.4*(1-.4*v);
    return {x:k*(Math.cos(a)*d.x-Math.sin(a)*d.y)+.132*v,
            y:-k*(Math.sin(a)*d.x+Math.cos(a)*d.y)+.056*v};
  }
  function ray(frame,source,space,origin,rotation){
    const pose=source.targetRaySpace&&frame.getPose(source.targetRaySpace,space);
    if(!pose)return null;
    return {o:rotate(rotation,relative(pose.transform.position,origin)),
            d:forward(product(rotation,pose.transform.orientation))};
  }
  function aim({o,d}){
    const b=o.x*d.x+o.y*d.y+o.z*d.z;
    const t=Math.sqrt(Math.max(0,b*b+3.2*3.2-o.x*o.x-o.y*o.y-o.z*o.z))-b;
    const v={x:(o.x+d.x*t)/3.2,y:(o.y+d.y*t)/3.2,z:(o.z+d.z*t)/3.2};
    return v.z<-.09?project(v,false):null;
  }
  function panel({o,d}){
    if(d.z>=-.01)return null;
    const t=(-1.8-o.z)/d.z;
    return t>0?{x:480+(o.x+d.x*t)*440,y:360-(o.y+d.y*t)*440}:null;
  }
  // Only convert the small displacement at the old field's scale to
  // floating point. Absolute coordinates can be far beyond double precision.
  function reprojection(camera,old){
    const bits=Math.max(camera.bits,old.bits),e=Math.floor(old.z);
    const a=BigInt(bits-camera.bits),b=BigInt(bits-old.bits),shift=BigInt(bits-e-52);
    const unit=2**(old.z-e-52)/old.span;
    const diff=(x,y)=>Number(((x<<a)-(y<<b))>>shift)*unit;
    return {x:diff(camera.x,old.x),y:diff(camera.y,old.y),scale:camera.span/old.span*2**(old.z-camera.z)};
  }
  return {inverse,product,rotate,relative,forward,project,ray,aim,panel,reprojection};
})();

const vrProjection=`#version 300 es
precision highp float;
uniform highp sampler2D field,overlay,vehicle;
uniform vec4 frustum,orientation,interfaceRotation,pointers;
uniform vec3 translation,interfaceOffset,camera;
uniform vec2 ship;
uniform vec4 restricted;
uniform bool sphere,showShip,menu,showHUD;
uniform float relief;
in vec2 uv;
out vec4 color;
vec3 rotate(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 shell(vec3 d,float inv){
    vec3 o=translation*inv;
    float b=dot(o,d);
    return o+d*(sqrt(max(.001,1.-dot(o,o)+b*b))-b);
}
vec2 project(vec3 d){
    if(sphere){
        float v=.5+.5*d.z,a=2.4*v,c=cos(a),s=sin(a);
        return .4*(mat2(c,s,-s,c)*d.xy*(1.-.4*v)+vec2(.33,-.14)*v);
    }
    float r=length(d.xy);
    return d.xy*(.254647909*atan(r,max(.0001,-d.z))/max(.00001,r));
}
vec2 samplePoint(vec2 q){return .5+camera.xy+camera.z*q;}
void main(){
    vec3 eye=normalize(vec3((2.*uv-1.+frustum.zw)/frustum.xy,-1.));
    vec3 d=rotate(orientation,eye);
    if(!sphere)d=shell(d,1./3.2);
    vec2 q=project(d);
    if(sphere&&relief>0.){
        vec3 h=textureLod(field,samplePoint(q),2.4).rgb;
        q=project(shell(d,relief*(.16+.55*dot(h,vec3(.3,.58,.12)))));
    }
    vec2 at=samplePoint(q);
    vec2 dx=dFdx(at),dy=dFdy(at);
    vec3 rgb=textureGrad(field,at,dx*.84,dy*.84).rgb;
    if(!sphere){
        vec2 pos=vec2(q.x,-q.y);
        if(all(greaterThan(pos,restricted.xy))&&all(lessThan(pos,restricted.zw)))
            rgb=mix(rgb,vec3(.95,.04,.10),.5+.17*sin(560.*(pos.x+pos.y)));
        vec2 v=.5+(pos-ship)*16.;
        if(showShip&&all(lessThan(abs(v-.5),vec2(.5)))){
            vec4 icon=textureLod(vehicle,v,0.);
            rgb=rgb*(1.-icon.a)+icon.rgb;
        }
        rgb=mix(vec3(.004,.011,.031),rgb,smoothstep(0.,.07,-d.z));
    }
    if(menu)rgb*=.55;
    vec3 ray=rotate(interfaceRotation,eye);
    if(showHUD&&ray.z<-.01){
        float t=(-1.8-interfaceOffset.z)/ray.z;
        vec2 pixel=vec2(480,360)+(interfaceOffset.xy+ray.xy*t)*vec2(440,-440);
        vec2 st=pixel/vec2(960,720);
        bool onPanel=all(lessThan(abs(st-.5),vec2(.5)));
        if(onPanel){
            vec4 ui=textureLod(overlay,st,0.);
            rgb=rgb*(1.-ui.a)+ui.rgb;
        }
        if(menu&&onPanel){
            float r=min(distance(pixel,pointers.xy),distance(pixel,pointers.zw));
            rgb=mix(rgb,vec3(.01,.04,.08),1.-smoothstep(8.,9.,r));
            rgb=mix(rgb,vec3(1.),1.-smoothstep(5.,6.,r));
        }
    }
    color=vec4(rgb,1.);
}`;

// One field for both eyes. Expensive updates can cross several XR frames.
// Until a whole image is ready, project the last one at the live camera.
function vrRenderer(gl,layer,ride,nSide){
  const render=Mandelbrot.xrField(gl);
  render.setPalette(vehicles[ride].colors);
  const program=render.program(vrProjection);
  const T=gl.TEXTURE_2D,F=gl.FRAMEBUFFER;
  const {product,inverse,relative,rotate,reprojection}=vrMath;
  const loc={};
  gl.useProgram(program);
  for(const name of ['field','overlay','vehicle','frustum','orientation','interfaceRotation','pointers',
    'translation','interfaceOffset','camera','ship','restricted','sphere','showShip','menu','showHUD','relief'])
    loc[name]=gl.getUniformLocation(program,name);
  gl.uniform1i(loc.field,0);gl.uniform1i(loc.overlay,1);gl.uniform1i(loc.vehicle,2);
  const n=Math.min(2048,Math.max(1536,Math.ceil(layer.framebufferHeight/256)*256));
  function texture(width,height,levels){
    const tex=gl.createTexture();
    gl.bindTexture(T,tex);
    gl.texStorage2D(T,levels,gl.RGBA8,width,height);
    gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,levels>1?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(T,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(T,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return tex;
  }
  const hud=texture(960,720,1),icon=texture(192,192,1);
  const fields=[0,1].map(()=>{
    const tex=texture(n,n,Math.floor(Math.log2(n))+1),fbo=gl.createFramebuffer();
    gl.bindFramebuffer(F,fbo);gl.framebufferTexture2D(F,gl.COLOR_ATTACHMENT0,T,tex,0);
    if(gl.checkFramebufferStatus(F)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete VR field');
    return {tex,fbo};
  });
  gl.bindFramebuffer(F,null);
  let current=null,work=null,parts=1,nextCheck=0,pressure=0;
  function reset(){
    current=work=null;nextCheck=pressure=0;parts=1;render.reset();
  }
  function field(c,check,time,dt,period){
    gl.activeTexture(gl.TEXTURE0);
    let tr=current&&reprojection(c,current.cam);
    // Limit work per XR callback without reducing field resolution.
    if(dt>period*1.45)pressure=Math.min(12,pressure+3);
    else pressure=Math.max(0,pressure-.15);
    if(!work){
      if(tr&&Math.abs(tr.scale-1)<.012&&Math.hypot(tr.x,tr.y)<.003)return {tr};
      parts=pressure>7?4:pressure>2?2:1;
      work=current===fields[0]?fields[1]:fields[0];
      work.cam={...c};work.row=0;
    }
    // Large reversals or scene jumps have no useful old border.
    const jump=!tr||Math.max(Math.abs(tr.x),Math.abs(tr.y))+.402*tr.scale>.495||tr.scale<.72;
    if(jump){work.cam={...c};work.row=0}
    const h=jump?n:n/parts;
    gl.bindFramebuffer(F,work.fbo);
    gl.enable(gl.SCISSOR_TEST);gl.scissor(0,work.row,n,h);
    work.row+=h;
    const probe=check&&current&&work.row===n&&time>=nextCheck&&{source:work.tex,target:current.fbo};
    const varied=render.draw(work.cam,n,n,probe);
    gl.disable(gl.SCISSOR_TEST);
    if(probe)nextCheck=time+.11;
    if(work.row===n){
      gl.bindFramebuffer(F,null);
      gl.bindTexture(T,work.tex);gl.generateMipmap(T);
      current=work;work=null;
      tr=reprojection(c,current.cam);
    }
    return {tr,varied};
  }
  function upload(unit,texture,canvas){
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(T,texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    gl.texSubImage2D(T,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  }
  function poseUniforms(q,v,k){
    const r=product(q,v.orientation),o=rotate(q,relative(v.position,k.center));
    gl.uniform4f(k.rotation,r.x,r.y,r.z,r.w);
    gl.uniform3f(k.offset,o.x,o.y,o.z);
  }
  function draw(pose,state){
    const {tr,sphere,relief,anchor,menu,menuPose,ui,iconCanvas,ship,needle,pointers}=state;
    gl.bindFramebuffer(F,layer.framebuffer);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(T,current.tex);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(T,hud);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(T,icon);
    if(ui)upload(1,hud,ui);
    if(iconCanvas)upload(2,icon,iconCanvas);
    gl.uniform1i(loc.sphere,sphere);
    gl.uniform1i(loc.menu,menu);
    gl.uniform1i(loc.showHUD,state.showHUD);
    gl.uniform1f(loc.relief,relief);
    gl.uniform3f(loc.camera,tr.x,tr.y,tr.scale);
    gl.uniform4f(loc.pointers,pointers[0]?.x??-99,pointers[0]?.y??-99,pointers[1]?.x??-99,pointers[1]?.y??-99);
    gl.uniform1i(loc.showShip,!!ship);
    if(ship)gl.uniform2f(loc.ship,ship.x,ship.y);
    if(needle)gl.uniform4f(loc.restricted,needle.left/nSide-.5,needle.top/nSide-.5,needle.right/nSide-.5,needle.bottom/nSide-.5);
    else gl.uniform4f(loc.restricted,0,0,0,0);
    const center=pose.transform.position;
    const panel=menu?menuPose:inverse(pose.transform.orientation);
    for(const view of pose.views){
      const v=layer.getViewport(view);
      if(!v)continue;
      gl.viewport(v.x,v.y,v.width,v.height);
      const p=view.projectionMatrix;
      gl.uniform4f(loc.frustum,p[0],p[5],p[8],p[9]);
      poseUniforms(anchor,view.transform,{center,rotation:loc.orientation,offset:loc.translation});
      poseUniforms(panel,view.transform,{center,rotation:loc.interfaceRotation,offset:loc.interfaceOffset});
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    gl.activeTexture(gl.TEXTURE0);gl.bindFramebuffer(F,null);
  }
  return {field,draw,reset};
}

// Menu coordinates are the same for drawing and both hands' ray tests.
// Re-upload the panel only when a label, focus or game state changes.
function vrPanel(accent){
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  canvas.width=960;canvas.height=720;
  let keys='',buttons=[];
  const hit=p=>p&&buttons.find(b=>Math.abs(p.x-b.x)<b.w/2&&Math.abs(p.y-b.y)<b.h/2)?.id;
  function box(x,y,w,h,r,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,r);ctx.fill();
  }
  function text(label,x,y,size,color='#f6fbff',weight=600){
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px system-ui, sans-serif';
    ctx.fillText(label,x,y);
  }
  function paint(s,pointers){
    const {mode,screen,speed,head,guide,depth,sound,reason,score,locked,inside,warning,count}=s;
    const focus=pointers.map(hit);
    const key=[...focus,mode,screen,speed,head,guide,depth,sound,reason,score,locked,inside,warning,count].join('/');
    if(key===keys)return null;
    keys=key;buttons=[];
    ctx.clearRect(0,0,960,720);
    function button(id,label,x,y,w,selected=false,primary=false){
      const h=primary?88:74;
      buttons.push({id,x,y,w,h});
      if(focus.includes(id))box(x,y,w+10,h+10,24,'#fff');
      box(x,y,w,h,19,primary?accent:selected?'#275065':'#183049');
      text(label,x,y,primary?35:29,primary?'#011723':selected?accent:'#f4faff',700);
    }
    const explore=mode==='explore',drop=mode==='drop';
    if(screen==='rewind'||(screen==='live'&&explore))return null;
    if(screen==='live'){
      const label=warning||(!locked?(drop?'Drop in ':'Shield ')+count:drop?'Drop':inside?'Stay inside':'Stay outside');
      box(480,58,600,72,36,'#041227e6');
      text(label,335,58,27,warning?'#ff8392':'#ffffff');
      text(score,630,58,29,accent);
      return canvas;
    }
    const paused=screen==='pause',over=screen==='over';
    box(480,360,888,664,44,'#051323f5');
    text(over?score:paused?'Paused':'Fractal Diver',480,93,52,accent,800);
    for(const [i,id] of ['dive','drop','explore'].entries())
      button(id,['Dive','Drop','Explore'][i],208+272*i,190,254,mode===id);
    text(over?reason:explore?'Choose how to zoom. Pinch or pull the trigger to pause.':
      drop?'Cross the edge freely. Keep the fractal in sight.':
      'Pick a side before the shield drops. Stay on that side.',480,269,25);
    if(explore){
      button('guide',['Auto zoom','Look to zoom','Zoom out'][guide],208,348,254,true);
      button('next','New view',480,348,254);
      button('relief',depth?'Depth on':'Depth off',752,348,254,depth);
    }else{
      text(drop?'Aim':'Steer',205,348,30);
      button('hand','Hand',480,348,254,!head);
      button('head','Head',752,348,254,head);
    }
    text('Speed',205,444,30);
    button('slower','−',418,444,130);
    text(speed+'%',616,444,34,accent,750);
    button('faster','+',814,444,130);
    const start=paused?'Resume':explore?'Explore':over?'Try again':drop?'Start drop':'Start dive';
    button('go',start,480,553,330,false,true);
    button('sound',sound?'Sound on':'Sound off',183,553,204);
    button('exit','Exit VR',777,553,204);
    text(explore?'Left stick to pan. Right stick to zoom.':
      head?'Look to steer. Pinch or pull the trigger to pause.':
      drop?'Point to zoom. Pinch or pull the trigger to pause.':
      'Point to steer. Look to zoom. Pinch or pull the trigger to pause.',480,642,23,'#bad1e5',500);
    return canvas;
  }
  return {hit,paint};
}

function makeVRScene(options,session,space,gl,layer,on){
  const {ride}=options;
  let music=options.music;
  const {product,inverse,project,ray,panel,aim,forward}=vrMath;
  const side=1536;
  const renderer=vrRenderer(gl,layer,ride,side),hud=vrPanel(vehicles[ride].accent);
  const icon=document.createElement('canvas'),model=diveCursor(icon,ride);
  // A small crop holds the ship at 2x. Collision coordinates remain in
  // the 1536-wide field used by the dome.
  model.change(side,side,2,192);
  const overview=()=>({...Mandelbrot.camera(1),span:4.1});
  const startView=()=>({...Mandelbrot.camera(1),x:-(1n<<128n)/5n,span:14.2});
  const spiral=()=>({...overview(),...explorePlace(exploreViews[0])});
  const s={mode:options.explore?'explore':options.drop?'drop':'dive',screen:'menu',
    speed:50,head:false,guide:0,depth:true,sound:options.sound,reason:'',score:'',count:4};
  let camera=options.explore?{...options.explore,aspect:1}:spiral();
  let origin,orientation,anchor,menuPose,steering,auto,rewind,poseTime=0,clock=0,elapsed=0;
  let ship,zoom,playing=false,flat=0,needle=null,place=1,lost=0,boost=false,armed=false;
  const presses=new Map();
  const menu=()=>s.screen!=='live'&&s.screen!=='rewind';
  function audio(){
    const active=s.sound&&s.screen==='live';
    if(playing!==active){playing=active;music?.play(active)}
  }
  function pause(){
    if(s.screen==='live'){
      s.screen='pause';menuPose=inverse(orientation);audio();
    }
    boost=false;presses.clear();poseTime=0;
  }
  function choose(mode){
    if(s.mode===mode)return;
    s.mode=mode;s.screen='menu';s.reason=s.score='';s.inside=s.fast=false;
    camera=spiral();anchor=inverse(orientation);renderer.reset();
  }
  function start(source){
    const resume=s.screen==='pause';
    if(!resume){
      if(s.mode!=='explore')camera=startView();
      elapsed=flat=0;armed=s.locked=false;s.inside=false;
      ship=needle=null;s.warning=s.reason=s.score='';s.count=4;s.fast=false;
      model.reset();
      anchor=inverse(orientation);renderer.reset();
    }
    steering=source;lost=0;boost=false;poseTime=0;
    if(s.mode==='explore')auto=autoDive(camera,overview());
    s.screen='live';audio();
  }
  function activate(id,source){
    if(!id)return;
    if(id==='exit'){session.end().catch(()=>{});return}
    if(id==='go'){start(source);return}
    if(['dive','drop','explore'].includes(id))choose(id);
    if(id==='hand'||id==='head')s.head=id==='head';
    if(id==='slower')s.speed=Math.max(20,s.speed-10);
    if(id==='faster')s.speed=Math.min(100,s.speed+10);
    if(id==='guide')s.guide=(s.guide+1)%3;
    if(id==='sound')({sound:s.sound,music}=options.setSound(!s.sound));
    if(id==='relief')s.depth=!s.depth;
    if(id==='next'){
      camera={...overview(),...explorePlace(exploreViews[place++%exploreViews.length])};
      anchor=inverse(orientation);renderer.reset();
    }
  }
  function pointing(frame,source,q){
    if(!source||source.targetRayMode==='gaze')return {o:{x:0,y:0,z:0},d:forward(product(q,orientation))};
    return ray(frame,source,space,origin,q);
  }
  on(session,'selectstart',e=>{
    if(!orientation||session.visibilityState!=='visible')return;
    const r=menu()&&pointing(e.frame,e.inputSource,menuPose);
    presses.set(e.inputSource,{time:clock,screen:s.screen,id:r&&hud.hit(panel(r))});
  });
  on(session,'select',e=>{
    if(!orientation||session.visibilityState!=='visible')return;
    const press=presses.get(e.inputSource);
    if(press&&press.screen!==s.screen)return;
    if(menu()){
      const r=pointing(e.frame,e.inputSource,menuPose),id=r&&hud.hit(panel(r));
      if(!press||press.id===id)activate(id,e.inputSource);
    }else if(!press||clock-press.time<.38)pause();
  });
  on(session,'selectend',e=>presses.delete(e.inputSource));
  on(session,'squeezestart',()=>{if(!menu())boost=true});
  on(session,'squeezeend',()=>{boost=false});
  on(session,'inputsourceschange',e=>{
    for(const source of e.removed){presses.delete(source);if(source===steering)boost=false}
  });
  on(session,'visibilitychange',()=>{if(session.visibilityState!=='visible')pause()});
  on(space,'reset',()=>{pause();orientation=null;anchor=menuPose=null});
  function crash(reason){
    if(s.screen!=='live')return;
    s.reason=reason;s.score=Mandelbrot.zoomText(camera.z);
    rewind={from:{...camera},at:clock,duration:Math.min(13,3.2+.06*camera.z)};
    s.screen='rewind';if(playing)music?.impact();audio();
  }
  function explore(dt,sources,look){
    let x=0,y=0,z=0;
    const axis=v=>Math.abs(v)>.14?v:0;
    for(const source of sources){
      const axes=source.gamepad?.axes;
      if(!axes||axes.length<2)continue;
      const a=axis(axes.at(-2)),b=axis(axes.at(-1));
      if(source.handedness==='left'){x=a;y=b}else z=-b;
    }
    if(x||y)Mandelbrot.pan(camera,x*dt*.42,y*dt*.42);
    if(!s.guide&&!x&&!y&&!z){auto(dt*s.speed/50);return}
    const rate=z?z*3:s.guide===1?1:s.guide===2?-1:0;
    const dz=Math.max(-camera.z,rate*dt*s.speed/50);
    if(dz)Mandelbrot.advance(camera,dz,look.x,look.y);
  }
  // Head direction is the zoom pivot. In hand mode the ship separately
  // follows the same target ray that operated the menu.
  function fly(dt,frame,sources,look){
    let target=look;
    if(!s.head&&steering?.targetRayMode!=='gaze'){
      if(!sources.includes(steering)){
        // A missing right hand must not teleport the ship to the left.
        steering=sources.find(src=>src.targetRayMode==='tracked-pointer'&&src.handedness===steering?.handedness)||steering;
      }
      const r=sources.includes(steering)&&pointing(frame,steering,anchor);
      target=r&&aim(r);
    }
    if(!target){
      if((lost+=dt)>.35)pause();
      return;
    }
    lost=0;
    const drop=s.mode==='drop',pivot=drop?target:look;
    const locked=s.locked=elapsed>=4;
    s.count=Math.max(1,Math.ceil(4-elapsed));
    s.fast=locked&&(boost||Array.from(presses.values()).some(p=>clock-p.time>.38));
    const t=Math.max(0,Math.min(1,(elapsed-4)/1.25));
    const cruise=(2.5+1.7*(1-Math.exp(-camera.z*.021)))*s.speed/100*(drop?2:1);
    const velocity=s.fast?cruise*2.8:.14+(cruise-.14)*t*t*(3-2*t);
    const dz=velocity*dt;
    const x=(.5+target.x)*side,y=(.5+target.y)*side;
    const prev=ship||{x,y,angle:0,pitch:0};
    const f=s.head||drop?1:1-Math.exp(-dt*44);
    const dx=(x-prev.x)*f,dy=(y-prev.y)*f;
    const turn=Math.atan2(dx,-dy)-prev.angle;
    const angle=prev.angle+(Math.hypot(dx,dy)>.45?Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*19)):0);
    ship={x:prev.x+dx,y:prev.y+dy,angle,pitch:model.pitch(velocity)};
    if(!drop&&locked){
      // Test the new ship position in the previous camera. With a
      // separate zoom pivot, even a stationary ship crosses terrain.
      const k=-Math.expm1(-dz*Math.LN2);
      const dest={...ship,x:ship.x+((.5+pivot.x)*side-ship.x)*k,
                          y:ship.y+((.5+pivot.y)*side-ship.y)*k};
      if(model.contact(camera,prev,dest,s.inside,!armed)){
        crash(s.inside?'Left the set':'Fractal contact');return;
      }
    }
    Mandelbrot.advance(camera,dz,pivot.x,pivot.y);
    elapsed+=dt;
    needle=Mandelbrot.needle(camera,side,side);
    const restricted=needle&&ship.x>=needle.left&&ship.x<=needle.right&&ship.y>=needle.top&&ship.y<=needle.bottom;
    if(locked&&restricted){crash('Needle off limits');return}
    if(!drop&&(!locked||!armed)){
      if(!locked)s.inside=Mandelbrot.distanceAt(camera,side,side)(ship.x,ship.y)===0;
      armed=!model.contact(camera,ship,ship,s.inside);
    }
    s.warning=restricted?'Off limits':!locked&&!drop&&!armed?'Clear the edge':'';
    if(!s.score||clock>=zoom){s.score=Mandelbrot.zoomText(camera.z);zoom=clock+.125}
  }
  return (time,frame)=>{
    if(session.visibilityState==='hidden')return;
    const pose=frame.getViewerPose(space);
    if(!pose){poseTime=0;return}
    const dt=poseTime?Math.min(.05,Math.max(0,(time-poseTime)*.001)):0;
    poseTime=time;clock+=dt;
    origin=pose.transform.position;orientation=pose.transform.orientation;
    anchor??=inverse(orientation);menuPose??=inverse(orientation);
    const sources=Array.from(session.inputSources);
    const sphere=s.mode==='explore';
    if(s.screen==='live'){
      const look=project(forward(product(anchor,orientation)),sphere);
      if(sphere)explore(dt,sources,look);
      else fly(dt,frame,sources,look);
      if(playing)music?.update(camera,side,side,s.inside,s.fast,clock,look.x,look.y);
    }else if(s.screen==='rewind'){
      const age=clock-rewind.at,t=Math.min(1,age/rewind.duration);
      camera=Mandelbrot.pullback(rewind.from,startView(),t*(1.3-.3*t));
      if(age>rewind.duration+.65){s.screen='over';menuPose=inverse(orientation)}
    }else model.prepare();
    const check=s.screen==='live'&&!sphere&&s.locked;
    const {tr,varied}=renderer.field(camera,check,clock,dt,1/(session.frameRate||72));
    if(check&&varied!=null){
      if(varied)flat=0;
      else if(!flat)flat=clock;
      else if(clock-flat>.31)crash('Lost the edge');
    }
    const pointers=[];
    if(menu())for(const source of sources){
      if(source.targetRayMode==='gaze')continue;
      const r=pointing(frame,source,menuPose),p=r&&panel(r);
      if(p)pointers.push(p);
    }
    const focus=menu()&&!pointers.length?[panel(pointing(frame,null,menuPose))]:pointers;
    const showShip=s.screen==='live'&&s.mode==='dive'&&ship;
    if(showShip)model.draw({...ship,x:48,y:48},elapsed,s.fast,false,0,0,!!s.warning);
    renderer.draw(pose,{tr,sphere:sphere||s.screen==='menu',relief:s.depth?1:0,anchor,
      menu:menu(),menuPose,pointers,ui:hud.paint(s,focus),showHUD:menu()||(s.screen==='live'&&!sphere),
      iconCanvas:showShip?icon:null,ship:showShip?{x:ship.x/side-.5,y:ship.y/side-.5}:null,
      needle:s.screen==='live'&&!sphere?needle:null});
  };
}
